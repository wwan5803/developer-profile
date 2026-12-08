// Private helpers for the sk8tech and acy stages: fog that follows the engine's
// cross-fade, shared GLSL snippets, canvas label atlases and a tiny geometry
// merger. Imports only from 'three'.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  LinearFilter,
  Matrix4,
  Points,
  SRGBColorSpace,
  ShaderMaterial,
  type Scene,
} from 'three';

export interface FogSpec {
  color: number;
  near: number;
  far: number;
}

export interface FogUniforms {
  uFogColor: { value: Color };
  uFogNear: { value: number };
  uFogFar: { value: number };
}

export function makeFogUniforms(f: FogSpec): FogUniforms {
  return {
    uFogColor: { value: new Color(f.color) },
    uFogNear: { value: f.near },
    uFogFar: { value: f.far },
  };
}

interface FogLike {
  color?: Color;
  near?: number;
  far?: number;
  density?: number;
}

/** Copies the scene fog (which the engine cross-fades) into the shader uniforms, else uses the stage fog. */
export function syncFog(u: FogUniforms, scene: Scene, fallback: FogSpec): void {
  const fog = scene.fog as unknown as FogLike | null;
  if (fog && fog.color) {
    u.uFogColor.value.copy(fog.color);
    if (typeof fog.near === 'number' && typeof fog.far === 'number') {
      u.uFogNear.value = fog.near;
      u.uFogFar.value = fog.far;
    } else if (typeof fog.density === 'number' && fog.density > 0) {
      u.uFogNear.value = 0;
      u.uFogFar.value = 2.2 / fog.density;
    }
  } else {
    u.uFogColor.value.setHex(fallback.color);
    u.uFogNear.value = fallback.near;
    u.uFogFar.value = fallback.far;
  }
}

export const GLSL_FOG_VERT = /* glsl */ `varying float vFogDepth;`;

export const GLSL_FOG_FRAG = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
varying float vFogDepth;
float fogAmount() { return smoothstep(uFogNear, uFogFar, vFogDepth); }
`;

export const GLSL_HASH = /* glsl */ `
float hash11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash21(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
`;

export const GLSL_OUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

/** A zero-scale matrix that hides a pooled instance. */
export const HIDDEN = new Matrix4().makeScale(0, 0, 0);

/** Deterministic PRNG so layouts are the same on every run. */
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

export interface LabelAtlas {
  texture: CanvasTexture;
  /** u0, v0, u1, v1 per label. */
  rects: Float32Array;
  /** Width / height per label cell. */
  aspects: Float32Array;
}

/**
 * Renders each label once into a shared canvas atlas (one cell per label), in
 * white so the shader can tint it. `pill` draws a chip outline around the text.
 */
export function makeLabelAtlas(
  labels: readonly string[],
  opts: { pill?: boolean; mono?: boolean; px?: number } = {},
): LabelAtlas {
  const px = opts.px ?? 44;
  const padX = opts.pill ? px * 0.7 : px * 0.3;
  const cellH = Math.ceil(px * 1.9);
  const font = opts.mono
    ? `600 ${px}px "JetBrains Mono", ui-monospace, Menlo, monospace`
    : `600 ${px}px "Space Grotesk", Inter, system-ui, -apple-system, "Segoe UI", sans-serif`;
  const W = 1024;
  const measure = document.createElement('canvas').getContext('2d');
  const widths: number[] = [];
  for (const l of labels) {
    let w = px * l.length * 0.6;
    if (measure) {
      measure.font = font;
      w = measure.measureText(l).width;
    }
    widths.push(Math.min(W - 4, Math.ceil(w + padX * 2 + 12)));
  }
  // Shelf packing.
  const pos: { x: number; y: number }[] = [];
  let x = 0;
  let y = 0;
  for (const w of widths) {
    if (x + w > W) {
      x = 0;
      y += cellH;
    }
    pos.push({ x, y });
    x += w + 2;
  }
  let H = 1;
  while (H < y + cellH) H *= 2;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  const rects = new Float32Array(labels.length * 4);
  const aspects = new Float32Array(labels.length);
  labels.forEach((l, i) => {
    const { x: cx, y: cy } = pos[i];
    const w = widths[i];
    if (g) {
      g.save();
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      if (opts.pill) {
        const r = cellH * 0.34;
        const bx = cx + 6;
        const by = cy + cellH * 0.14;
        const bw = w - 12;
        const bh = cellH * 0.72;
        g.beginPath();
        g.moveTo(bx + r, by);
        g.arcTo(bx + bw, by, bx + bw, by + bh, r);
        g.arcTo(bx + bw, by + bh, bx, by + bh, r);
        g.arcTo(bx, by + bh, bx, by, r);
        g.arcTo(bx, by, bx + bw, by, r);
        g.closePath();
        g.fillStyle = 'rgba(0,0,0,0.55)';
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(255,255,255,0.85)';
        g.shadowColor = 'rgba(255,255,255,0.9)';
        g.shadowBlur = 8;
        g.stroke();
      }
      g.shadowColor = 'rgba(255,255,255,0.75)';
      g.shadowBlur = opts.mono ? 0 : px * 0.2;
      g.fillStyle = '#ffffff';
      g.fillText(l, cx + w / 2, cy + cellH / 2 + px * 0.04);
      g.restore();
    }
    rects[i * 4] = cx / W;
    rects[i * 4 + 1] = 1 - (cy + cellH) / H;
    rects[i * 4 + 2] = (cx + w) / W;
    rects[i * 4 + 3] = 1 - cy / H;
    aspects[i] = w / cellH;
  });
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.generateMipmaps = false;
  texture.anisotropy = 4;
  return { texture, rects, aspects };
}

/**
 * Concatenates indexed geometries (position, normal, uv) and adds an `aPart`
 * attribute holding the source index, so one shader can treat parts differently.
 */
export function mergeParts(parts: BufferGeometry[]): BufferGeometry {
  let vCount = 0;
  let iCount = 0;
  for (const p of parts) {
    vCount += p.getAttribute('position').count;
    iCount += p.index ? p.index.count : p.getAttribute('position').count;
  }
  const pos = new Float32Array(vCount * 3);
  const nor = new Float32Array(vCount * 3);
  const uv = new Float32Array(vCount * 2);
  const part = new Float32Array(vCount);
  const idx = new Uint32Array(iCount);
  let vo = 0;
  let io = 0;
  parts.forEach((p, pi) => {
    const pa = p.getAttribute('position');
    const na = p.getAttribute('normal');
    const ua = p.getAttribute('uv');
    for (let i = 0; i < pa.count; i++) {
      pos.set([pa.getX(i), pa.getY(i), pa.getZ(i)], (vo + i) * 3);
      nor.set([na.getX(i), na.getY(i), na.getZ(i)], (vo + i) * 3);
      uv.set([ua.getX(i), ua.getY(i)], (vo + i) * 2);
      part[vo + i] = pi;
    }
    if (p.index) {
      for (let i = 0; i < p.index.count; i++) idx[io + i] = p.index.getX(i) + vo;
      io += p.index.count;
    } else {
      for (let i = 0; i < pa.count; i++) idx[io + i] = vo + i;
      io += pa.count;
    }
    vo += pa.count;
    p.dispose();
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('normal', new BufferAttribute(nor, 3));
  g.setAttribute('uv', new BufferAttribute(uv, 2));
  g.setAttribute('aPart', new BufferAttribute(part, 1));
  g.setIndex(new BufferAttribute(idx, 1));
  return g;
}

/** Tracks everything a stage creates so exit() can dispose it in one call. */
export class Bin {
  private items: { dispose(): void }[] = [];
  add<T extends { dispose(): void }>(x: T): T {
    this.items.push(x);
    return x;
  }
  dispose(): void {
    for (const x of this.items) x.dispose();
    this.items.length = 0;
  }
}

export const clamp = (v: number, a: number, b: number): number => (v < a ? a : v > b ? b : v);
export const smoothstep = (a: number, b: number, v: number): number => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

const SPARK_VERT = /* glsl */ `
attribute float aLife;
attribute vec3 aCol;
uniform float uScale;
varying float vLife;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vLife = aLife;
  vCol = aCol;
  gl_PointSize = aLife > 0.0 ? uScale * (0.4 + aLife) / max(-mv.z, 0.5) : 0.0;
  gl_Position = projectionMatrix * mv;
}`;

const SPARK_FRAG = /* glsl */ `
varying float vLife;
varying vec3 vCol;
void main() {
  if (vLife <= 0.0) discard;
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-r * r * 4.0) * vLife;
  gl_FragColor = vec4(mix(vCol, vec3(1.0), 0.35 * vLife) * a * 1.6, 1.0);
  ${GLSL_OUT}
}`;

const _spark = new Color();

/** A pooled additive particle system for pops and impacts. One draw call. */
export class Sparks {
  readonly points: Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private col: Float32Array;
  private cursor = 0;
  private alive = 0;
  private lifetime: number;

  constructor(
    private max: number,
    pixelRatio: number,
    lifetime = 0.7,
  ) {
    this.lifetime = lifetime;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.col = new Float32Array(max * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aLife', new BufferAttribute(this.life, 1).setUsage(DynamicDrawUsage));
    g.setAttribute('aCol', new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    const m = new ShaderMaterial({
      uniforms: { uScale: { value: pixelRatio * 90 } },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.points = new Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  burst(x: number, y: number, z: number, hex: number, n: number, power: number): void {
    _spark.setHex(hex);
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const a = Math.random() * Math.PI * 2;
      const c = Math.random() * 2 - 1;
      const s = Math.sqrt(1 - c * c);
      const sp = power * (0.5 + Math.random() * 0.7);
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = s * Math.cos(a) * sp;
      this.vel[i * 3 + 1] = s * Math.sin(a) * sp;
      this.vel[i * 3 + 2] = c * sp;
      this.life[i] = 1;
      const w = Math.random() * 0.4;
      this.col[i * 3] = _spark.r + (1 - _spark.r) * w;
      this.col[i * 3 + 1] = _spark.g + (1 - _spark.g) * w;
      this.col[i * 3 + 2] = _spark.b + (1 - _spark.b) * w;
    }
    this.alive = this.max;
    (this.points.geometry.getAttribute('aCol') as BufferAttribute).needsUpdate = true;
  }

  /** `drift` is how far the world moved this frame; sparks keep part of it so they trail behind. */
  update(dt: number, drift: number): void {
    if (this.alive <= 0) return;
    let alive = 0;
    const drag = Math.exp(-dt * 3);
    const { pos, vel, life } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt / this.lifetime;
      if (life[i] <= 0) {
        life[i] = 0;
        continue;
      }
      alive++;
      vel[i * 3] *= drag;
      vel[i * 3 + 1] *= drag;
      vel[i * 3 + 2] *= drag;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt + drift * 0.35;
    }
    this.alive = alive + 1; // one extra frame so dead particles upload as hidden
    if (alive === 0) this.alive = 0;
    const g = this.points.geometry;
    (g.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (g.getAttribute('aLife') as BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as ShaderMaterial).dispose();
  }
}
