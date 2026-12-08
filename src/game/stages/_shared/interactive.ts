// One interactivity language for every world, so a player can tell what to fly
// into, what to avoid and what is only scenery at a glance (even in a still):
//
// - GOOD (pickups, gates): volt or flow. A bright core shape (the stage's own),
//   a thin rotating ring, a target reticle that brightens within APPROACH units
//   of the player, and a gentle bob (bob()). Magnetised pickups show a short
//   tether to the player. Gates get the same ring and reticle at their radius.
// - BAD (hazards): heat. An angular silhouette (the stage's own), an octagon of
//   hazard stripes with four inward chevrons, and a slow pulse. Never volt/cyan.
// - DECORATION: desaturated and dim (decor() / GLSL_DECOR), no rings, no
//   reticles, never volt-bright.
//
// Markers draws every ring, reticle, chevron and tether of a stage in one
// instanced draw call; LabelPills draws every in-world label in one more.
// Both are allocation free per frame.
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  SRGBColorSpace,
  ShaderMaterial,
  Vector2,
  Vector3,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import { OVERLAY_LAYER, type Palette } from '../../contract';

/** Distance at which a good marker's reticle starts to brighten. */
export const APPROACH = 8;

/** Colour slots shared by markers: 0 volt, 1 flow (both good), 2 heat (bad). */
export const GOOD = 0;
export const GOOD_ALT = 1;
export const BAD = 2;

/**
 * The shared bob for good things, in world units. Hazards do not bob, so a
 * gentle float reads as "collectable".
 */
export function bob(t: number, seed: number, calm: boolean): number {
  return Math.sin(t * 2.2 + seed) * (calm ? 0.1 : 0.13);
}

const _c = new Color();
const _g = new Color();
/**
 * A decoration colour: the hex pulled towards grey by `desat` (0..1) and dimmed
 * by `dim`. Returns a hex number.
 */
export function decor(hex: number, desat = 0.6, dim = 0.55): number {
  _c.setHex(hex);
  const l = _c.r * 0.2126 + _c.g * 0.7152 + _c.b * 0.0722;
  _g.setRGB(l, l, l);
  _c.lerp(_g, desat).multiplyScalar(dim);
  return _c.getHex();
}

/** GLSL twin of decor(), for shaders that colour decoration from palette uniforms. */
export const GLSL_DECOR = /* glsl */ `
vec3 decor(vec3 c, float desat, float dim) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return mix(c, vec3(l), desat) * dim;
}
`;

/**
 * GLSL hazard stripes for large hazard bodies (e.g. a wall of red candles):
 * static diagonal tape with a slow pulse, the same rhythm as the markers.
 * `p` is a surface coordinate in world units.
 */
export const GLSL_HAZARD = /* glsl */ `
float hazardStripes(vec2 p) { return step(0.5, fract((p.x + p.y) * 1.25)); }
float hazardPulse(float t) { return 0.85 + 0.15 * sin(t * 3.0); }
`;

// ─── Markers ────────────────────────────────────────────────────────────────

export interface FogSpec {
  near: number;
  far: number;
}

const KIND_PICKUP = 0;
const KIND_GATE = 1;
const KIND_HAZARD = 2;
const KIND_TETHER = 3;

const MARK_VERT = /* glsl */ `
attribute vec4 aP; // x, y, z, radius
attribute vec4 aK; // kind, colour, proximity, seed
attribute vec4 aE; // tether end x, y, z, alpha
uniform vec2 uFog;
varying vec2 vL;
varying vec4 vK;
varying float vA;
varying float vT;
void main() {
  float kind = aK.x;
  vec4 mv;
  if (kind > 2.5) {
    // Tether: a thin camera-facing strip from the pickup to the player.
    vec4 a = modelViewMatrix * vec4(aP.xyz, 1.0);
    vec4 b = modelViewMatrix * vec4(aE.xyz, 1.0);
    vec2 d = b.xy - a.xy;
    vec2 n = normalize(vec2(-d.y, d.x) + vec2(1e-5, 0.0));
    float t = position.y + 0.5;
    mv = mix(a, b, t);
    mv.xy += n * position.x * 0.07;
    vL = vec2(position.x * 2.0, t);
    vT = t;
  } else {
    float s = kind > 1.5 ? 2.0 : kind > 0.5 ? 1.45 : 1.95;
    mv = modelViewMatrix * vec4(aP.xyz, 1.0);
    mv.xy += position.xy * 2.0 * aP.w * s;
    vL = position.xy * 2.0 * s;
    vT = 0.0;
  }
  gl_Position = projectionMatrix * mv;
  vK = aK;
  float depth = -mv.z;
  // Fade with fog, and clear out just before the player passes so nothing fills the camera.
  // Large markers (gates) clear out earlier, so they never balloon across the view.
  float gone = kind > 2.5 ? smoothstep(-1.5, 1.5, aP.z) : smoothstep(-1.0 - aP.w * 1.6, 0.6, aP.z);
  vA = aE.w * (1.0 - smoothstep(uFog.x, uFog.y, depth)) * (1.0 - gone);
}`;

const MARK_FRAG = /* glsl */ `
uniform float uTime;
uniform float uCalm;
uniform vec3 uCol[3];
varying vec2 vL;
varying vec4 vK;
varying float vA;
varying float vT;
float band(float d, float w) { return 1.0 - smoothstep(w * 0.5, w * 0.5 + fwidth(d) * 1.5, abs(d)); }
float bracket(vec2 l, float h, float arm, float w) {
  vec2 q = abs(l);
  float bx = band(q.x - h, w) * step(h - arm, q.y) * step(q.y, h + w);
  float by = band(q.y - h, w) * step(h - arm, q.x) * step(q.x, h + w);
  return max(bx, by);
}
void main() {
  float kind = vK.x;
  vec3 col = uCol[int(vK.y + 0.5)];
  float prox = vK.z;
  float a = 0.0;
  if (kind > 2.5) {
    // Tether: brightest at the pickup, fading towards the player.
    a = (1.0 - smoothstep(0.3, 1.0, abs(vL.x))) * (1.0 - vT * 0.7) * 0.8;
  } else if (kind > 1.5) {
    // Hazard: octagon of hazard tape, four chevrons pointing in, slow pulse.
    vec2 q = abs(vL);
    float oct = max(max(q.x, q.y), (q.x + q.y) * 0.7071);
    float tape = band(oct - 1.42, 0.2);
    float stripes = step(0.5, fract((vL.x + vL.y) * 2.6));
    float edge = band(oct - 1.31, 0.03) + band(oct - 1.53, 0.03);
    // Chevrons on the axes, pointing at the hazard.
    vec2 c = q.x > q.y ? vec2(q.x, vL.y) : vec2(q.y, vL.x);
    float chev = band(c.x - 1.72 + abs(c.y) * 0.9, 0.1) * step(abs(c.y), 0.26);
    float pulse = 0.82 + 0.18 * sin(uTime * 3.0 + vK.w);
    a = (tape * (0.35 + 0.65 * stripes) + edge * 0.8 + chev) * pulse * (0.75 + 0.35 * prox);
  } else if (kind > 0.5) {
    // Gate: thin dashed ring turning slowly, corner reticle brightening on approach.
    float r = length(vL);
    float ang = atan(vL.y, vL.x) / 6.28318 + 0.5;
    float dash = step(0.35, fract(ang * 24.0 + uTime * 0.12 + vK.w));
    float ring = band(r - 1.12, 0.035) * dash;
    float ret = bracket(vL, 1.3, 0.34, 0.05);
    a = ring * 0.7 + ret * (0.2 + 0.8 * prox);
  } else {
    // Pickup: thin ring with three gaps turning slowly, and a target reticle.
    float r = length(vL);
    float ang = atan(vL.y, vL.x) / 6.28318 + 0.5;
    float gaps = step(0.12, fract(ang * 3.0 + uTime * (0.25 - uCalm * 0.1) + vK.w));
    float ring = band(r - 1.45, 0.07) * gaps;
    float ret = bracket(vL, 1.75, 0.42, 0.08);
    float disc = (1.0 - smoothstep(0.0, 1.25, r)) * 0.1;
    a = ring * 0.85 + ret * (0.18 + 0.82 * prox) + disc * prox;
  }
  a *= vA;
  if (a < 0.002) discard;
  gl_FragColor = vec4(col * a, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

/**
 * Rings, reticles, hazard chevrons and tethers for one stage, in one draw call.
 * Each frame: begin(player), then good()/gate()/hazard()/tether(), then end(t).
 */
export class Markers {
  readonly mesh: Mesh;
  private readonly geo: InstancedBufferGeometry;
  private readonly mat: ShaderMaterial;
  private readonly p: Float32Array;
  private readonly k: Float32Array;
  private readonly e: Float32Array;
  private readonly aP: InstancedBufferAttribute;
  private readonly aK: InstancedBufferAttribute;
  private readonly aE: InstancedBufferAttribute;
  private n = 0;
  private px = 0;
  private py = 0;
  private pz = 0;

  constructor(
    private readonly max: number,
    palette: Palette,
    fog: FogSpec,
    calm: boolean,
  ) {
    this.p = new Float32Array(max * 4);
    this.k = new Float32Array(max * 4);
    this.e = new Float32Array(max * 4);
    const base = new PlaneGeometry(1, 1);
    this.geo = new InstancedBufferGeometry();
    this.geo.index = base.index;
    this.geo.setAttribute('position', base.getAttribute('position'));
    this.aP = new InstancedBufferAttribute(this.p, 4).setUsage(DynamicDrawUsage);
    this.aK = new InstancedBufferAttribute(this.k, 4).setUsage(DynamicDrawUsage);
    this.aE = new InstancedBufferAttribute(this.e, 4).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('aP', this.aP);
    this.geo.setAttribute('aK', this.aK);
    this.geo.setAttribute('aE', this.aE);
    this.geo.instanceCount = 0;
    base.dispose();
    this.mat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCalm: { value: calm ? 1 : 0 },
        uFog: { value: new Vector2(fog.near, fog.far) },
        uCol: { value: [new Color(palette.volt), new Color(palette.flow), new Color(palette.heat)] },
      },
      vertexShader: MARK_VERT,
      fragmentShader: MARK_FRAG,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
  }

  begin(player: Vector3): void {
    this.n = 0;
    this.px = player.x;
    this.py = player.y;
    this.pz = player.z;
  }

  private push(kind: number, x: number, y: number, z: number, r: number, colour: number, alpha: number, seed: number): number {
    if (this.n >= this.max) return -1;
    const i = this.n++;
    const o = i * 4;
    const dx = x - this.px;
    const dy = y - this.py;
    const dz = z - this.pz;
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const prox = d >= APPROACH ? 0 : 1 - d / APPROACH;
    this.p[o] = x;
    this.p[o + 1] = y;
    this.p[o + 2] = z;
    this.p[o + 3] = r;
    this.k[o] = kind;
    this.k[o + 1] = colour;
    this.k[o + 2] = prox * prox * (3 - 2 * prox);
    this.k[o + 3] = seed;
    this.e[o + 3] = alpha;
    return i;
  }

  /** A pickup of core radius r: ring at 1.45 r, reticle at 1.75 r. colour: GOOD or GOOD_ALT. */
  good(x: number, y: number, z: number, r: number, colour = GOOD, alpha = 1, seed = 0): void {
    this.push(KIND_PICKUP, x, y, z, r, colour, alpha, seed);
  }

  /** A gate or ring of radius r: dashed ring just outside it and a corner reticle. */
  gate(x: number, y: number, z: number, r: number, colour = GOOD, alpha = 1, seed = 0): void {
    this.push(KIND_GATE, x, y, z, r, colour, alpha, seed);
  }

  /** A hazard of radius r: hazard-tape octagon and chevrons, always heat. */
  hazard(x: number, y: number, z: number, r: number, alpha = 1, seed = 0): void {
    this.push(KIND_HAZARD, x, y, z, r, BAD, alpha, seed);
  }

  /** A short line from a magnetised pickup at (x, y, z) to the player. */
  tether(x: number, y: number, z: number, colour = GOOD, alpha = 1): void {
    const i = this.push(KIND_TETHER, x, y, z, 0, colour, alpha, 0);
    if (i < 0) return;
    this.e[i * 4] = this.px;
    this.e[i * 4 + 1] = this.py;
    this.e[i * 4 + 2] = this.pz;
  }

  end(time: number): void {
    this.mat.uniforms.uTime.value = time;
    this.geo.instanceCount = this.n;
    if (this.n === 0) return;
    this.aP.needsUpdate = this.aK.needsUpdate = this.aE.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ─── Label pills ────────────────────────────────────────────────────────────

export type Tone = 'good' | 'bad';
export interface PillSpec {
  text: string;
  tone?: Tone;
}

/** Glyph size in the atlas (rendered at 2x so text stays crisp up close). */
const PX = 64;
const CELL_H = 112;
const ATLAS_W = 2048;

const PILL_VERT = /* glsl */ `
attribute vec4 aP; // x, y, z, alpha
attribute vec4 aR; // atlas rect
attribute vec2 aS; // aspect, world height
uniform float uScale;
uniform float uMinPx;
varying vec2 vUv;
varying float vA;
void main() {
  vec4 mv = modelViewMatrix * vec4(aP.xyz, 1.0);
  float depth = max(-mv.z, 0.1);
  // At least uMinPx tall on screen, so far labels stay readable.
  float h = max(aS.y, uMinPx * depth / uScale);
  // Sit above the anchor, never on top of the object's glowing core.
  mv.xy += vec2(position.x * aS.x, position.y + 0.5) * h;
  gl_Position = projectionMatrix * mv;
  vUv = mix(aR.xy, aR.zw, uv);
  vA = aP.w;
}`;

const PILL_FRAG = /* glsl */ `
uniform sampler2D uMap;
uniform float uGain;
varying vec2 vUv;
varying float vA;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vA;
  if (a < 0.004) discard;
  // Premultiplied, normal blending.
  gl_FragColor = vec4(t.rgb * uGain * vA, a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

const _v = new Vector3();
const _size = new Vector2();

/**
 * Billboarded, legible labels: light text on a dark pill with a volt (good) or
 * heat (bad) hairline. Labels fade in at a readable distance, fade out just
 * before the player passes, never overlap and are capped in number.
 * Each frame: begin(), add() each candidate, then end(camera).
 */
export class LabelPills {
  readonly mesh: Mesh;
  private readonly tex: CanvasTexture;
  private readonly rects: Float32Array;
  private readonly aspects: Float32Array;
  private readonly geo: InstancedBufferGeometry;
  private readonly mat: ShaderMaterial;
  private readonly aP: InstancedBufferAttribute;
  private readonly aR: InstancedBufferAttribute;
  private readonly aS: InstancedBufferAttribute;
  // Candidates for this frame.
  private readonly cIdx: Int16Array;
  private readonly cX: Float32Array;
  private readonly cY: Float32Array;
  private readonly cZ: Float32Array;
  private readonly cH: Float32Array;
  private readonly cA: Float32Array;
  private readonly order: Int16Array;
  // Accepted screen boxes (NDC) for overlap tests.
  private readonly bx0: Float32Array;
  private readonly bx1: Float32Array;
  private readonly by0: Float32Array;
  private readonly by1: Float32Array;
  private n = 0;
  /** Fade window in world z: in over [farIn, farFull], out over [nearOut, nearGone]. */
  fade = { farIn: -64, farFull: -50, nearOut: -6, nearGone: -2.5 };

  constructor(
    specs: readonly PillSpec[],
    private readonly renderer: WebGLRenderer,
    palette: Palette,
    private readonly maxVisible = 4,
    private readonly slots = 32,
    /** Minimum on-screen pill height in CSS pixels. */
    minPx = 32,
  ) {
    const n = specs.length;
    this.rects = new Float32Array(n * 4);
    this.aspects = new Float32Array(n);
    this.tex = pillAtlas(specs, palette, this.rects, this.aspects);
    this.cIdx = new Int16Array(slots);
    this.cX = new Float32Array(slots);
    this.cY = new Float32Array(slots);
    this.cZ = new Float32Array(slots);
    this.cH = new Float32Array(slots);
    this.cA = new Float32Array(slots);
    this.order = new Int16Array(slots);
    this.bx0 = new Float32Array(maxVisible);
    this.bx1 = new Float32Array(maxVisible);
    this.by0 = new Float32Array(maxVisible);
    this.by1 = new Float32Array(maxVisible);

    const base = new PlaneGeometry(1, 1);
    this.geo = new InstancedBufferGeometry();
    this.geo.index = base.index;
    this.geo.setAttribute('position', base.getAttribute('position'));
    this.geo.setAttribute('uv', base.getAttribute('uv'));
    this.aP = new InstancedBufferAttribute(new Float32Array(maxVisible * 4), 4).setUsage(DynamicDrawUsage);
    this.aR = new InstancedBufferAttribute(new Float32Array(maxVisible * 4), 4).setUsage(DynamicDrawUsage);
    this.aS = new InstancedBufferAttribute(new Float32Array(maxVisible * 2), 2).setUsage(DynamicDrawUsage);
    this.geo.setAttribute('aP', this.aP);
    this.geo.setAttribute('aR', this.aR);
    this.geo.setAttribute('aS', this.aS);
    this.geo.instanceCount = 0;
    base.dispose();
    this.mat = new ShaderMaterial({
      uniforms: {
        uMap: { value: this.tex },
        uScale: { value: 600 },
        uMinPx: { value: minPx * renderer.getPixelRatio() },
        uGain: { value: 1 },
      },
      vertexShader: PILL_VERT,
      fragmentShader: PILL_FRAG,
      transparent: true,
      depthWrite: false,
      blending: NormalBlending,
      premultipliedAlpha: true,
      // Drawn after bloom on the overlay layer, on top of everything and at true ink colour.
      depthTest: false,
      toneMapped: false,
    });
    this.mesh = new Mesh(this.geo, this.mat);
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(OVERLAY_LAYER);
  }

  begin(): void {
    this.n = 0;
  }

  /**
   * A candidate label `index` anchored at (x, y, z); the pill's bottom edge
   * sits there. `h` is its world height when close; `alpha` scales its fade.
   */
  add(index: number, x: number, y: number, z: number, h = 0.36, alpha = 1): void {
    if (this.n >= this.slots || index < 0) return;
    const f = this.fade;
    const k = smooth(f.farIn, f.farFull, z) * (1 - smooth(f.nearOut, f.nearGone, z)) * alpha;
    if (k <= 0.01) return;
    const i = this.n++;
    this.cIdx[i] = index;
    this.cX[i] = x;
    this.cY[i] = y;
    this.cZ[i] = z;
    this.cH[i] = h;
    this.cA[i] = k;
  }

  end(camera: PerspectiveCamera): void {
    const n = this.n;
    // Nearest upcoming first (largest z), by insertion sort.
    for (let i = 0; i < n; i++) {
      let j = i;
      while (j > 0 && this.cZ[this.order[j - 1]] < this.cZ[i]) {
        this.order[j] = this.order[j - 1];
        j--;
      }
      this.order[j] = i;
    }
    this.renderer.getDrawingBufferSize(_size);
    const scale = _size.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
    const minPx = this.mat.uniforms.uMinPx.value as number;
    this.mat.uniforms.uScale.value = scale;
    const sy = camera.projectionMatrix.elements[5];
    const sx = camera.projectionMatrix.elements[0];
    const P = this.aP.array as Float32Array;
    const R = this.aR.array as Float32Array;
    const S = this.aS.array as Float32Array;
    let m = 0;
    for (let o = 0; o < n && m < this.maxVisible; o++) {
      const i = this.order[o];
      _v.set(this.cX[i], this.cY[i], this.cZ[i]).applyMatrix4(camera.matrixWorldInverse);
      const depth = -_v.z;
      if (depth < 0.5) continue;
      const li = this.cIdx[i];
      const h = Math.max(this.cH[i], (minPx * depth) / scale);
      const w = h * this.aspects[li];
      // Screen box in NDC, with a little padding.
      const cx = (_v.x * sx) / depth;
      const y0 = (_v.y * sy) / depth;
      const hw = ((w * 0.5 + h * 0.15) * sx) / depth;
      const hh = (h * 1.15 * sy) / depth;
      let clash = false;
      for (let b = 0; b < m; b++) {
        if (cx - hw < this.bx1[b] && cx + hw > this.bx0[b] && y0 < this.by1[b] && y0 + hh > this.by0[b]) {
          clash = true;
          break;
        }
      }
      if (clash) continue;
      this.bx0[m] = cx - hw;
      this.bx1[m] = cx + hw;
      this.by0[m] = y0;
      this.by1[m] = y0 + hh;
      P[m * 4] = this.cX[i];
      P[m * 4 + 1] = this.cY[i];
      P[m * 4 + 2] = this.cZ[i];
      P[m * 4 + 3] = this.cA[i];
      R[m * 4] = this.rects[li * 4];
      R[m * 4 + 1] = this.rects[li * 4 + 1];
      R[m * 4 + 2] = this.rects[li * 4 + 2];
      R[m * 4 + 3] = this.rects[li * 4 + 3];
      S[m * 2] = this.aspects[li];
      S[m * 2 + 1] = this.cH[i];
      m++;
    }
    this.geo.instanceCount = m;
    if (m > 0) this.aP.needsUpdate = this.aR.needsUpdate = this.aS.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.tex.dispose();
  }
}

function smooth(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

const hexCss = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Renders each pill once: dark body, coloured hairline, light text. */
function pillAtlas(specs: readonly PillSpec[], palette: Palette, rects: Float32Array, aspects: Float32Array): CanvasTexture {
  const font = `600 ${PX}px "Space Grotesk", Inter, system-ui, -apple-system, "Segoe UI", sans-serif`;
  const measure = document.createElement('canvas').getContext('2d');
  const padX = PX * 0.62;
  const widths: number[] = [];
  for (const s of specs) {
    let w = PX * s.text.length * 0.58;
    if (measure) {
      measure.font = font;
      w = measure.measureText(s.text).width;
    }
    widths.push(Math.min(ATLAS_W - 4, Math.ceil(w + padX * 2)));
  }
  const pos: number[] = [];
  let x = 0;
  let y = 0;
  for (const w of widths) {
    if (x + w > ATLAS_W) {
      x = 0;
      y += CELL_H + 4;
    }
    pos.push(x, y);
    x += w + 4;
  }
  let H = 1;
  while (H < y + CELL_H) H *= 2;
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_W;
  canvas.height = H;
  const g = canvas.getContext('2d');
  specs.forEach((s, i) => {
    const cx = pos[i * 2];
    const cy = pos[i * 2 + 1];
    const w = widths[i];
    if (g) {
      const inset = 4;
      const bx = cx + inset;
      const by = cy + inset;
      const bw = w - inset * 2;
      const bh = CELL_H - inset * 2;
      const r = bh / 2;
      g.beginPath();
      g.moveTo(bx + r, by);
      g.arcTo(bx + bw, by, bx + bw, by + bh, r);
      g.arcTo(bx + bw, by + bh, bx, by + bh, r);
      g.arcTo(bx, by + bh, bx, by, r);
      g.arcTo(bx, by, bx + bw, by, r);
      g.closePath();
      g.fillStyle = 'rgba(5, 7, 13, 0.92)';
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = hexCss(s.tone === 'bad' ? palette.heat : palette.volt);
      g.stroke();
      g.font = font;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = hexCss(palette.ink);
      g.fillText(s.text, cx + w / 2, cy + CELL_H / 2 + PX * 0.04, w - padX);
    }
    rects[i * 4] = cx / ATLAS_W;
    rects[i * 4 + 1] = 1 - (cy + CELL_H) / H;
    rects[i * 4 + 2] = (cx + w) / ATLAS_W;
    rects[i * 4 + 3] = 1 - cy / H;
    aspects[i] = w / CELL_H;
  });
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.minFilter = LinearFilter;
  t.magFilter = LinearFilter;
  t.generateMipmaps = false;
  t.anisotropy = 4;
  t.premultiplyAlpha = true;
  return t;
}
