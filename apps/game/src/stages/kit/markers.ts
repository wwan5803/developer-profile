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
  Color,
  type InstancedBufferAttribute,
  type InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  ShaderMaterial,
  Vector2,
  Vector3,
  type PerspectiveCamera,
  type WebGLRenderer,
} from 'three';
import { OVERLAY_LAYER, type Palette } from '../../contract';
import { GLSL_OUT, instanced, labelAtlas, pixelScale, smooth, type FogSpec, type LabelAtlas } from './core';

/** Distance at which a good marker's reticle starts to brighten. */
const APPROACH = 8;

/** Colour slots shared by markers: 0 volt, 1 flow (both good), 2 heat (bad). */
export const GOOD = 0;
export const GOOD_ALT = 1;
const BAD = 2;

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
  ${GLSL_OUT}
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
  private readonly attrs: InstancedBufferAttribute[];
  private n = 0;
  private px = 0;
  private py = 0;
  private pz = 0;

  /** Markers fade out with the stage fog, reaching zero at `farK` of its far distance. */
  constructor(
    private readonly max: number,
    palette: Palette,
    calm: boolean,
    fog: FogSpec,
    farK = 0.9,
  ) {
    this.p = new Float32Array(max * 4);
    this.k = new Float32Array(max * 4);
    this.e = new Float32Array(max * 4);
    this.geo = instanced(new PlaneGeometry(1, 1), 0, {
      aP: { data: this.p, size: 4, dynamic: true },
      aK: { data: this.k, size: 4, dynamic: true },
      aE: { data: this.e, size: 4, dynamic: true },
    });
    this.attrs = ['aP', 'aK', 'aE'].map((a) => this.geo.getAttribute(a) as InstancedBufferAttribute);
    this.mat = new ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uCalm: { value: calm ? 1 : 0 },
        uFog: { value: new Vector2(fog.near, fog.far * farK) },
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

  private push(
    kind: number,
    x: number,
    y: number,
    z: number,
    r: number,
    colour: number,
    alpha: number,
    seed: number,
  ): number {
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
    for (let i = 0; i < this.attrs.length; i++) this.attrs[i].needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
  }
}

// ─── Label pills ────────────────────────────────────────────────────────────

type Tone = 'good' | 'bad';
export interface PillSpec {
  text: string;
  tone?: Tone;
}

/** Glyph size in the atlas (rendered at 2x so text stays crisp up close). */
const PX = 64;
const CELL_H = 112;
/** Candidate labels per frame. */
const SLOTS = 32;
/** Minimum on-screen pill height in CSS pixels. */
const MIN_PX = 32;
/** Fade window in world z: in over [farIn, farFull], out over [nearOut, nearGone]. */
const FADE = { farIn: -64, farFull: -50, nearOut: -6, nearGone: -2.5 };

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
varying vec2 vUv;
varying float vA;
void main() {
  vec4 t = texture2D(uMap, vUv);
  float a = t.a * vA;
  if (a < 0.004) discard;
  // Premultiplied, normal blending.
  gl_FragColor = vec4(t.rgb * vA, a);
  ${GLSL_OUT}
}`;

const _v = new Vector3();
const hexCss = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Renders each pill once: dark body, coloured hairline, light text. */
function pillAtlas(specs: readonly PillSpec[], palette: Palette): LabelAtlas {
  const padX = PX * 0.62;
  return labelAtlas(
    specs.map((s) => s.text),
    {
      width: 2048,
      cellH: CELL_H,
      px: PX,
      font: `600 ${PX}px "Space Grotesk", Inter, system-ui, -apple-system, "Segoe UI", sans-serif`,
      gap: 4,
      rowGap: 4,
      cellW: (tw) => tw + padX * 2,
      premultiply: true,
      draw(g, text, x, y, w, i) {
        g.beginPath();
        g.roundRect(x + 4, y + 4, w - 8, CELL_H - 8, (CELL_H - 8) / 2);
        g.fillStyle = 'rgba(5, 7, 13, 0.92)';
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = hexCss(specs[i].tone === 'bad' ? palette.heat : palette.volt);
        g.stroke();
        g.fillStyle = hexCss(palette.ink);
        g.fillText(text, x + w / 2, y + CELL_H / 2 + PX * 0.04, w - padX);
      },
    },
  );
}

/**
 * Billboarded, legible labels: light text on a dark pill with a volt (good) or
 * heat (bad) hairline. Labels fade in at a readable distance, fade out just
 * before the player passes, never overlap and are capped in number.
 * Each frame: begin(), add() each candidate, then end(camera).
 */
export class LabelPills {
  readonly mesh: Mesh;
  private readonly atlas: LabelAtlas;
  private readonly geo: InstancedBufferGeometry;
  private readonly mat: ShaderMaterial;
  private readonly aP: InstancedBufferAttribute;
  private readonly aR: InstancedBufferAttribute;
  private readonly aS: InstancedBufferAttribute;
  // Candidates for this frame.
  private readonly cIdx = new Int16Array(SLOTS);
  private readonly cX = new Float32Array(SLOTS);
  private readonly cY = new Float32Array(SLOTS);
  private readonly cZ = new Float32Array(SLOTS);
  private readonly cH = new Float32Array(SLOTS);
  private readonly cA = new Float32Array(SLOTS);
  private readonly order = new Int16Array(SLOTS);
  // Accepted screen boxes (NDC) for overlap tests.
  private readonly bx0: Float32Array;
  private readonly bx1: Float32Array;
  private readonly by0: Float32Array;
  private readonly by1: Float32Array;
  private n = 0;

  constructor(
    specs: readonly PillSpec[],
    private readonly renderer: WebGLRenderer,
    palette: Palette,
    private readonly maxVisible = 4,
  ) {
    this.atlas = pillAtlas(specs, palette);
    this.bx0 = new Float32Array(maxVisible);
    this.bx1 = new Float32Array(maxVisible);
    this.by0 = new Float32Array(maxVisible);
    this.by1 = new Float32Array(maxVisible);
    this.geo = instanced(new PlaneGeometry(1, 1), 0, {
      aP: { data: new Float32Array(maxVisible * 4), size: 4, dynamic: true },
      aR: { data: new Float32Array(maxVisible * 4), size: 4, dynamic: true },
      aS: { data: new Float32Array(maxVisible * 2), size: 2, dynamic: true },
    });
    this.aP = this.geo.getAttribute('aP') as InstancedBufferAttribute;
    this.aR = this.geo.getAttribute('aR') as InstancedBufferAttribute;
    this.aS = this.geo.getAttribute('aS') as InstancedBufferAttribute;
    this.mat = new ShaderMaterial({
      uniforms: {
        uMap: { value: this.atlas.texture },
        uScale: { value: 600 },
        uMinPx: { value: MIN_PX * renderer.getPixelRatio() },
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
    if (this.n >= SLOTS || index < 0) return;
    const k = smooth(FADE.farIn, FADE.farFull, z) * (1 - smooth(FADE.nearOut, FADE.nearGone, z)) * alpha;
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
    const scale = pixelScale(this.renderer, camera);
    const minPx = this.mat.uniforms.uMinPx.value as number;
    this.mat.uniforms.uScale.value = scale;
    const sy = camera.projectionMatrix.elements[5];
    const sx = camera.projectionMatrix.elements[0];
    const { rects, aspects } = this.atlas;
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
      const w = h * aspects[li];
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
      for (let k = 0; k < 4; k++) R[m * 4 + k] = rects[li * 4 + k];
      S[m * 2] = aspects[li];
      S[m * 2 + 1] = this.cH[i];
      m++;
    }
    this.geo.instanceCount = m;
    if (m > 0) this.aP.needsUpdate = this.aR.needsUpdate = this.aS.needsUpdate = true;
  }

  dispose(): void {
    this.geo.dispose();
    this.mat.dispose();
    this.atlas.texture.dispose();
  }
}
