// Small helpers shared by the 'onetwo' and 'everest' stages: a seeded PRNG,
// quality scaling, instanced geometry, canvas text atlases and GLSL snippets.
import {
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  LinearMipmapLinearFilter,
  SRGBColorSpace,
  Vector2,
  type IUniform,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import type { Quality } from '../../contract';

/** Deterministic PRNG, so each run of a stage looks the same. */
export function rng(seed: number): () => number {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SCALE: Record<Quality, number> = { high: 1, medium: 0.65, low: 0.35 };

/** Scales an object count for the quality tier. */
export function count(q: Quality, high: number, min = 1): number {
  return Math.max(min, Math.round(high * SCALE[q]));
}

export function clamp01(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function smooth(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

/** Wraps a base geometry for GPU instancing with per-instance attributes. */
export function instanced(
  base: BufferGeometry,
  n: number,
  attrs: Record<string, { data: Float32Array; size: number; dynamic?: boolean }>,
): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.attributes[name]);
  for (const [name, a] of Object.entries(attrs)) {
    const attr = new InstancedBufferAttribute(a.data, a.size);
    if (a.dynamic) attr.setUsage(35048); // DynamicDrawUsage
    g.setAttribute(name, attr);
  }
  g.instanceCount = n;
  return g;
}

/** A plain BufferGeometry from named float attributes (for Points and LineSegments). */
export function geometry(attrs: Record<string, { data: Float32Array; size: number }>): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(attrs)) g.setAttribute(name, new BufferAttribute(a.data, a.size));
  return g;
}

export interface AtlasRow {
  text: string;
  /** Optional smaller second line. */
  sub?: string;
}

/**
 * Renders one label per row in white with a soft glow, so shaders can tint it.
 * Row i spans v ∈ [1 - (i + 1) / n, 1 - i / n] (canvas textures are flipped).
 */
export function textAtlas(
  rows: AtlasRow[],
  opts: { w?: number; rowH?: number; font?: string; weight?: number; spacing?: number; glow?: number } = {},
): CanvasTexture {
  const w = opts.w ?? 1024;
  const rowH = opts.rowH ?? 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = rowH * rows.length;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const font = opts.font ?? '"Inter", "Helvetica Neue", Arial, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  g.shadowColor = 'rgba(255,255,255,0.9)';
  g.shadowBlur = opts.glow ?? 14;
  rows.forEach((r, i) => {
    const y = i * rowH;
    const main = r.sub ? rowH * 0.42 : rowH * 0.6;
    let size = main;
    g.font = `${opts.weight ?? 700} ${size}px ${font}`;
    if ('letterSpacing' in g) (g as unknown as { letterSpacing: string }).letterSpacing = `${(opts.spacing ?? 0.12) * size}px`;
    while (g.measureText(r.text).width > w * 0.9 && size > 8) {
      size -= 2;
      g.font = `${opts.weight ?? 700} ${size}px ${font}`;
    }
    g.fillText(r.text, w / 2, y + (r.sub ? rowH * 0.36 : rowH * 0.5));
    if (r.sub) {
      const s = rowH * 0.2;
      g.font = `500 ${s}px ${font}`;
      if ('letterSpacing' in g) (g as unknown as { letterSpacing: string }).letterSpacing = `${0.3 * s}px`;
      g.globalAlpha = 0.75;
      g.fillText(r.sub, w / 2, y + rowH * 0.8);
      g.globalAlpha = 1;
    }
  });
  return finishTexture(c);
}

export function finishTexture(c: HTMLCanvasElement, mip = true): CanvasTexture {
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = mip;
  t.minFilter = mip ? LinearMipmapLinearFilter : LinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** Linear-space colour from a palette hex value. */
export function col(hex: number): Color {
  return new Color(hex);
}

const tmpSize = new Vector2();
/** Drawing-buffer pixels per world unit at distance 1, for point sprites. */
export function pixelScale(renderer: WebGLRenderer, camera: PerspectiveCamera): number {
  renderer.getDrawingBufferSize(tmpSize);
  return tmpSize.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
}

export type U<T> = IUniform<T>;

/**
 * Returns an onBeforeRender hook that sets `u` to 1 while the renderer draws
 * into a render target (the engine's bloom composer) and 0 when it draws to
 * the screen. Attach it to the stage's first-drawn objects. Use it only for
 * fake-glow sprites that stand in for bloom; overall brightness is the same
 * either way, and the engine sets each world's bloom strength from its meta.
 */
export function bloomProbe(u: IUniform<number>) {
  return (r: WebGLRenderer) => {
    u.value = r.getRenderTarget() ? 1 : 0;
  };
}

/** Shared GLSL: hashes, fog and output conversion. */
export const GLSL_UTIL = /* glsl */ `
/** 1 while the engine renders through its bloom composer (see bloomProbe). */
uniform float uBloom;
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float fogAmt(float d, vec2 f) { return smoothstep(f.x, f.y, d); }
`;

/** Ends every fragment shader. */
export const GLSL_OUT = /* glsl */ `
// Bloom runs on a half-float target, so keep any stray value finite.
gl_FragColor = clamp(gl_FragColor, 0.0, 16.0);
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
