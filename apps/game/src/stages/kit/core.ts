// Helpers shared by every stage: maths, quality tiers, disposal, geometry,
// canvas textures, fog and GLSL snippets. Imports only from 'three' and the contract.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  LinearFilter,
  LinearMipmapLinearFilter,
  Matrix4,
  SRGBColorSpace,
  ShaderMaterial,
  Vector2,
  type Fog,
  type LineSegments,
  type Material,
  type Mesh,
  type PerspectiveCamera,
  type Points,
  type Scene,
  type ShaderMaterialParameters,
  type WebGLRenderer,
} from 'three';
import { GLSL_OUT, type Quality, type StageContext, type StageMeta } from '../../contract';

export type FogSpec = StageMeta['fog'];

// ─── Maths ──────────────────────────────────────────────────────────────────

/** Deterministic PRNG (mulberry32), so layouts are the same on every run. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const clamp01 = (v: number): number => clamp(v, 0, 1);

export function smooth(a: number, b: number, x: number): number {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
}

// ─── Context ────────────────────────────────────────────────────────────────

/** Picks the value for a quality tier. */
export const tier = <T>(q: Quality, high: T, medium: T, low: T): T =>
  q === 'high' ? high : q === 'medium' ? medium : low;

const SCALE: Record<Quality, number> = { high: 1, medium: 0.65, low: 0.35 };

/** Scales an object count for the quality tier. */
export const count = (q: Quality, high: number, min = 1): number => Math.max(min, Math.round(high * SCALE[q]));

/** Comfort mode or reduced motion: no flicker, flashes, sideways sweeps or dense streaks. */
export const calmMode = (c: StageContext): boolean => c.comfort !== false || c.reduced;

const _size = new Vector2();

/** Emits each fact once progress passes its mark, at most one per frame. */
export class Facts {
  private texts: readonly string[] = [];
  private at: readonly number[] = [];
  private done = 0;

  start(texts: readonly string[], at: readonly number[]): void {
    this.texts = texts;
    this.at = at;
    this.done = 0;
  }

  /** Returns true on the frame the last fact goes out. */
  update(c: StageContext, p: number): boolean {
    if (this.done >= this.texts.length || p < this.at[this.done]) return false;
    c.emit({ type: 'fact', text: this.texts[this.done++] });
    return this.done === this.texts.length;
  }
}

/** Drawing-buffer pixels per world unit at distance 1, for gl_PointSize = size * scale / depth. */
export function pixelScale(renderer: WebGLRenderer, camera: PerspectiveCamera): number {
  renderer.getDrawingBufferSize(_size);
  return _size.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
}

/** A zero-scale matrix that hides a pooled instance. */
export const HIDDEN = new Matrix4().makeScale(0, 0, 0);

// ─── Disposal ───────────────────────────────────────────────────────────────

type Disposable = { dispose(): void };

/** Tracks everything a stage creates, so exit() can dispose it in one call. */
export class Bin {
  private items: Disposable[] = [];

  add<T extends Disposable>(x: T): T {
    this.items.push(x);
    return x;
  }

  shader(params: ShaderMaterialParameters): ShaderMaterial {
    return this.add(new ShaderMaterial(params));
  }

  /** Tracks an object's geometry, material and instance buffers. Stage objects are never frustum culled. */
  track<T extends Mesh | Points | LineSegments>(o: T, renderOrder = 0): T {
    this.add(o.geometry);
    this.add(o.material as Material);
    if (o instanceof InstancedMesh) this.add(o);
    o.frustumCulled = false;
    o.renderOrder = renderOrder;
    return o;
  }

  dispose(): void {
    for (const x of this.items) x.dispose();
    this.items.length = 0;
  }
}

// ─── Geometry ───────────────────────────────────────────────────────────────

type Attrs = Record<string, { data: Float32Array; size: number; dynamic?: boolean }>;

/** Wraps a base geometry for GPU instancing with per-instance attributes. */
export function instanced(base: BufferGeometry, n: number, attrs: Attrs): InstancedBufferGeometry {
  const g = new InstancedBufferGeometry();
  g.index = base.index;
  for (const name of Object.keys(base.attributes)) g.setAttribute(name, base.attributes[name]);
  for (const [name, a] of Object.entries(attrs)) {
    const attr = new InstancedBufferAttribute(a.data, a.size);
    if (a.dynamic) attr.setUsage(DynamicDrawUsage);
    g.setAttribute(name, attr);
  }
  g.instanceCount = n;
  return g;
}

/** A plain BufferGeometry from named float attributes (for Points and LineSegments). */
export function geometry(attrs: Attrs): BufferGeometry {
  const g = new BufferGeometry();
  for (const [name, a] of Object.entries(attrs)) g.setAttribute(name, new BufferAttribute(a.data, a.size));
  return g;
}

/** Points whose positions come from the shader; three still needs a position attribute. */
export function pointCloud(n: number, attrs: Attrs): BufferGeometry {
  return geometry({ ...attrs, position: { data: new Float32Array(n * 3), size: 3 } });
}

// ─── Canvas textures ────────────────────────────────────────────────────────

/** A canvas of the given size and its 2D context. Throws when 2D canvas is unavailable. */
export function canvas2d(w: number, h: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  return { canvas, g };
}

/** A 0xRRGGBB colour as a CSS hex string. */
export const hexCss = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

export function canvasTexture(
  canvas: HTMLCanvasElement,
  { mipmaps = false, anisotropy = 4, premultiply = false } = {},
): CanvasTexture {
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.generateMipmaps = mipmaps;
  t.minFilter = mipmaps ? LinearMipmapLinearFilter : LinearFilter;
  t.magFilter = LinearFilter;
  t.anisotropy = anisotropy;
  t.premultiplyAlpha = premultiply;
  return t;
}

export interface LabelAtlas {
  texture: CanvasTexture;
  /** u0, v0, u1, v1 per label. */
  rects: Float32Array;
  /** Width / height per label cell. */
  aspects: Float32Array;
}

/**
 * Shelf-packs one cell per label into a canvas atlas `width` wide (its height
 * a power of two) and calls `draw` for each cell, with the font set and text
 * centred. `cellW` turns a measured text width into a cell width.
 */
export function labelAtlas(
  labels: readonly string[],
  o: {
    width: number;
    cellH: number;
    px: number;
    font: string;
    gap: number;
    rowGap: number;
    cellW: (textWidth: number) => number;
    draw: (g: CanvasRenderingContext2D, label: string, x: number, y: number, w: number, i: number) => void;
    premultiply?: boolean;
  },
): LabelAtlas {
  const canvas = document.createElement('canvas');
  const g = canvas.getContext('2d');
  if (g) g.font = o.font;
  const widths = labels.map((l) =>
    Math.min(o.width - 4, Math.ceil(o.cellW(g ? g.measureText(l).width : o.px * l.length * 0.6))),
  );
  const pos: number[] = [];
  let x = 0;
  let y = 0;
  for (const w of widths) {
    if (x + w > o.width) {
      x = 0;
      y += o.cellH + o.rowGap;
    }
    pos.push(x, y);
    x += w + o.gap;
  }
  let H = 1;
  while (H < y + o.cellH) H *= 2;
  canvas.width = o.width;
  canvas.height = H;
  const rects = new Float32Array(labels.length * 4);
  const aspects = new Float32Array(labels.length);
  labels.forEach((l, i) => {
    const [cx, cy, w] = [pos[i * 2], pos[i * 2 + 1], widths[i]];
    if (g) {
      g.font = o.font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      o.draw(g, l, cx, cy, w, i);
    }
    rects.set([cx / o.width, 1 - (cy + o.cellH) / H, (cx + w) / o.width, 1 - cy / H], i * 4);
    aspects[i] = w / o.cellH;
  });
  return { texture: canvasTexture(canvas, { premultiply: o.premultiply }), rects, aspects };
}

// ─── Fog ────────────────────────────────────────────────────────────────────

export type FogUniforms = ReturnType<typeof fogUniforms>;

/** Manual fog uniforms, so additive materials can fade to black instead of to the fog colour. */
export function fogUniforms(f: FogSpec) {
  return {
    uFogColor: { value: new Color(f.color) },
    uFogNear: { value: f.near },
    uFogFar: { value: f.far },
  };
}

/** Uniforms most stage shaders share: time, distance travelled, fog, palette and comfort flags. */
export function baseUniforms(c: StageContext, fog: FogSpec) {
  const p = c.palette;
  return {
    uTime: { value: 0 },
    uTravel: { value: 0 },
    ...fogUniforms(fog),
    uVolt: { value: new Color(p.volt) },
    uFlow: { value: new Color(p.flow) },
    uHeat: { value: new Color(p.heat) },
    uInk: { value: new Color(p.ink) },
    /** 1 in comfort mode (see calmMode()). */
    uCalm: { value: calmMode(c) ? 1 : 0 },
    uReduced: { value: c.reduced ? 1 : 0 },
  };
}

/** Copies the scene fog (which the engine cross-fades) into the uniforms, else uses the stage fog. */
export function syncFog(u: FogUniforms, scene: Scene, fallback: FogSpec): void {
  const fog = scene.fog as Fog | null;
  u.uFogColor.value.set(fog ? fog.color : fallback.color);
  u.uFogNear.value = fog ? fog.near : fallback.near;
  u.uFogFar.value = fog ? fog.far : fallback.far;
}

/** Material options for additive glow: transparent, no depth writes. Spread into a material. */
export const ADDITIVE = { transparent: true, depthWrite: false, blending: AdditiveBlending };

// ─── GLSL ───────────────────────────────────────────────────────────────────

/** Fog factor from view depth (0 clear, 1 fully fogged), for the uniforms from fogUniforms(). */
export const GLSL_FOG = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
float fogF(float depth) { return smoothstep(uFogNear, uFogFar, depth); }
`;

/** For shaders whose vertex stage writes vFogDepth and whose fragment stage reads fogAmount(). */
export const GLSL_FOG_VERT = /* glsl */ `varying float vFogDepth;`;
export const GLSL_FOG_FRAG = /* glsl */ `${GLSL_FOG}${GLSL_FOG_VERT}
float fogAmount() { return fogF(vFogDepth); }
`;

/** Plain mesh vertex shader that passes uv through as vUv. */
export const GLSL_UV_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Fullscreen quad on the far plane (use with a 2x2 PlaneGeometry); vP is clip-space xy. */
export const GLSL_SKY_VERT = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}
`;

export const GLSL_HASH = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

/** Distance from p to the segment from a to b. */
export const GLSL_SEG = /* glsl */ `
float seg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
`;

/** GLSL_OUT that first keeps every value finite, for worlds tuned on the half-float bloom target. */
export const GLSL_OUT_CLAMPED = /* glsl */ `
gl_FragColor = clamp(gl_FragColor, 0.0, 16.0);
${GLSL_OUT}`;

export { GLSL_OUT };
