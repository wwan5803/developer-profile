// Stage 2, ACY Capital (2017): "Market canyon". A pitch-black trading floor
// where giant candlesticks breathe like a live chart on both sides and in a sea
// below, a ticker line is drawn overhead in real time and prices flicker in the
// air. Mechanic: dodge the red candles that print across the corridor (each is
// telegraphed as a pulsing outline in the fog) and ride the green boost lanes,
// each tagged with part of the role's real stack. The canyon walls are
// decoration, so they are muted grey-green and grey-red; only hazard candles are
// heat (with hazard tape) and only lanes are volt (with the shared gate ring).
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  ShaderMaterial,
  Vector3,
  type Texture,
} from 'three';
import { BOUNDS, DESPAWN_Z, SPAWN_Z, type Stage, type StageContext } from '../contract';
import meta from './acy.meta';
import {
  Bin,
  GLSL_FOG_FRAG,
  GLSL_FOG_VERT,
  GLSL_HASH,
  GLSL_OUT,
  HIDDEN,
  makeFogUniforms,
  makeLabelAtlas,
  mergeParts,
  rng,
  smoothstep,
  Sparks,
  syncFog,
  type FogUniforms,
} from './_shared-a/kit';
import { HIGHLIGHTS } from './_lookups';
import { Pilot } from './_pilot';
import { GLSL_HAZARD, GOOD, LabelPills, Markers, decor } from './_shared/interactive';


const FALLBACK_STACK = ['React', 'Redux', 'React Native', 'Node.js'];
const TICKS_UP = ['+0.42%', '+1.18%', '+2.41%', '▲ 1.0832', 'BUY', '+128 pips', 'AUD/USD 0.7612', 'BTC 4,217', '+0.07'];
const TICKS_DOWN = ['-0.37%', '-1.92%', '▼ 0.9921', 'SELL', '-64 pips', 'XAU 1,282', 'SPX 2,575', '-0.15'];

const Z_MIN = -150;
const SPAN = 166;
const COLS = 5;
const COL_W = (BOUNDS.x * 2) / COLS; // 1.6
const MAX_H = 32;
const MAX_L = 8;
const HAZ_DEPTH = 1.3;
const LANE_TOP = -1.7;
const LANE_LEN = 12;
const HEAD_Z = -54;

// ---------------------------------------------------------------- shaders

const WRAP = `mod(z0 + uTravel - ${Z_MIN.toFixed(1)}, ${SPAN.toFixed(1)}) + ${Z_MIN.toFixed(1)}`;

const CANDLE_VERT = /* glsl */ `
attribute float aPart;  // 0 body, 1 wick
attribute vec4 aC0;     // x, z0, width, baseline y
attribute vec4 aC1;     // seed, amplitude, speed, sign (+1 green, -1 red)
uniform float uTravel;
uniform float uTime;
uniform float uMotion;
uniform float uNearMotion;
varying vec3 vN;
varying vec2 vUv;
varying float vY01;
varying float vSign;
varying float vPart;
varying float vH;
varying float vSeed;
${GLSL_FOG_VERT}
void main() {
  float z0 = aC0.y;
  float z = ${WRAP};
  float t = uTime * aC1.z * uMotion + aC1.x * 10.0;
  // A live chart: bodies breathe and the mid price drifts, less so near the
  // corridor where the motion would sit in the player's peripheral view.
  float calmNear = mix(uNearMotion, 1.0, smoothstep(7.0, 15.0, abs(aC0.x)));
  float bodyH = aC1.y * (0.6 + 0.4 * sin(t) * calmNear) + 0.2;
  float mid = aC0.w + aC1.y * 0.5 * sin(t * 0.63 + aC1.x * 4.0) * calmNear;
  // Candles print in as they come out of the fog.
  float grow = smoothstep(-140.0, -92.0, z);
  bodyH *= grow;
  float wickH = (bodyH + aC1.y * (0.7 + 0.5 * sin(t * 1.3 + 1.0) * calmNear)) * grow;
  float h = aPart < 0.5 ? bodyH : wickH;
  vec3 p = position;
  p.xz *= aC0.z;
  p.y *= h;
  p += vec3(aC0.x, mid, z);
  vN = normal;
  vUv = uv;
  vY01 = position.y + 0.5;
  vSign = aC1.w;
  vPart = aPart;
  vH = h;
  vSeed = aC1.x;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const CANDLE_FRAG = /* glsl */ `
uniform vec3 uDecUpLo;
uniform vec3 uDecUpHi;
uniform vec3 uDecDnLo;
uniform vec3 uDecDnHi;
uniform float uIntro;
varying vec3 vN;
varying vec2 vUv;
varying float vY01;
varying float vSign;
varying float vPart;
varying float vH;
varying float vSeed;
${GLSL_FOG_FRAG}
void main() {
  bool green = vSign > 0.0;
  // The close end glows: top for green, bottom for red.
  float k = clamp(green ? vY01 : 1.0 - vY01, 0.0, 1.0);
  float hh = clamp(vH, 0.3, 40.0);
  vec3 lo = green ? uDecUpLo : uDecDnLo;
  vec3 hi = green ? uDecUpHi : uDecDnHi;
  vec3 base = mix(lo, hi, k);
  vec3 col;
  if (vPart > 0.5) {
    col = base * 0.8;
  } else {
    // Dark glass with lit edges, a glowing close and a faint open.
    bool capFace = vN.y > 0.5 || vN.y < -0.5;
    float face = capFace ? 1.0 : (abs(vN.x) > 0.5 ? 0.6 : 1.0);
    float rim = smoothstep(0.36, 0.48, abs(vUv.x - 0.5));
    float cap = exp(-(1.0 - k) * hh * 9.0);
    float open = exp(-k * hh * 12.0);
    col = base * (0.035 + 0.22 * k * k * k) * face;
    col += base * rim * 0.55 * (0.4 + 0.6 * k);
    col += base * cap * 0.8 + base * open * 0.2;
    if (capFace) col = base * (0.06 + 0.5 * k * k);
  }
  // A single NaN pixel would spread over the whole frame through the bloom blur.
  col = max(col, vec3(0.0)) * uIntro;
  col = mix(col, uFogColor, fogAmount());
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

const HAZ_VERT = /* glsl */ `
attribute float aPart;
attribute vec2 aState; // hit flash, seed
varying vec3 vLocal;
varying vec3 vScale;
varying float vPart;
varying vec2 vState;
varying float vWZ;
${GLSL_FOG_VERT}
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vWZ = (m * vec4(position, 1.0)).z;
  vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vLocal = position;
  vPart = aPart;
  vState = aState;
  vec4 mv = viewMatrix * m * vec4(position, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const HAZ_FRAG = /* glsl */ `
${GLSL_HAZARD}
uniform float uTime;
uniform float uPulse;
uniform float uFlashK;
uniform vec3 uRedLo;
uniform vec3 uRedHi;
varying vec3 vLocal;
varying vec3 vScale;
varying float vPart;
varying vec2 vState;
varying float vWZ;
${GLSL_FOG_FRAG}
void main() {
  // Clear out of the way once a candle is past the player (z = 0), so it never fills the camera.
  float gone = 1.0 - smoothstep(0.9, 3.2, vWZ);
  float near = smoothstep(58.0, 30.0, vFogDepth); // 0 far (telegraph), 1 close (solid)
  float pulse = mix(0.85, hazardPulse(uTime + vState.y * 2.0), uPulse);
  vec3 base = mix(uRedLo, uRedHi, 1.0 - (vLocal.y + 0.5));
  if (vPart > 0.5) {
    float a = 0.9 * (1.0 - fogAmount() * 0.6) * gone;
    gl_FragColor = vec4(base * 1.2, a);
  } else {
    vec3 d = (0.5 - abs(vLocal)) * vScale;
    float mn = min(d.x, min(d.y, d.z));
    float mx = max(d.x, max(d.y, d.z));
    float mid = d.x + d.y + d.z - mn - mx;
    float edge = 1.0 - smoothstep(0.04, 0.04 + fwidth(mid) * 1.5 + 0.01, mid);
    float glow = exp(-mid * 7.0);
    // Hazard tape: static diagonal stripes, strong while far, kept up close.
    float hatch = hazardStripes(vec2(vLocal.y * vScale.y, vLocal.x * vScale.x + vLocal.z * vScale.z));
    vec3 col = base * (0.2 + 0.35 * (1.0 - (vLocal.y + 0.5))) * near;
    col += base * hatch * mix(0.35, 0.22, near) * pulse;
    col += mix(base, vec3(1.0, 0.85, 0.75), 0.12) * (edge * 1.2 + glow * 0.4) * pulse;
    col += mix(base, vec3(1.0), 0.5) * vState.x * uFlashK;
    float a = mix(max(edge, glow * 0.6) + hatch * 0.25, 0.92, near);
    a = max(a, vState.x * 0.8);
    float f = fogAmount() * 0.55; // hazards read through the fog early
    a *= gone;
    gl_FragColor = vec4(mix(col, uFogColor, f), a * (1.0 - f * 0.5));
  }
  ${GLSL_OUT}
}`;

const LANE_VERT = /* glsl */ `
attribute float aLit;
varying vec3 vLocal;
varying vec3 vScale;
varying vec3 vN;
varying float vLit;
${GLSL_FOG_VERT}
void main() {
  vScale = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vLocal = position;
  vN = normal;
  vLit = aLit;
  vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const LANE_FRAG = /* glsl */ `
uniform float uTime;
uniform float uChev;
uniform vec3 uGreenLo;
uniform vec3 uGreenHi;
varying vec3 vLocal;
varying vec3 vScale;
varying vec3 vN;
varying float vLit;
${GLSL_FOG_FRAG}
void main() {
  vec3 lp = vLocal * vScale;
  float y01 = vLocal.y + 0.5;
  vec3 base = mix(uGreenLo, uGreenHi, y01);
  vec3 col;
  if (vN.y > 0.5) {
    // Boost pad: chevrons racing forward.
    float c = fract((lp.z + abs(lp.x) * 1.1) * 0.45 + uTime * uChev);
    float chev = smoothstep(0.0, 0.08, c) * smoothstep(0.42, 0.3, c);
    float side = smoothstep(0.38, 0.5, abs(vLocal.x));
    col = base * (0.12 + chev * 0.75 + side * 0.6) * (1.0 + vLit * 0.8);
  } else {
    vec2 fc = abs(vN.x) > 0.5 ? vLocal.zy * vScale.zy : vLocal.xy * vScale.xy;
    vec2 hs = abs(vN.x) > 0.5 ? vScale.zy * 0.5 : vScale.xy * 0.5;
    vec2 de = hs - abs(fc);
    float rim = 1.0 - smoothstep(0.03, 0.08, min(de.x, de.y));
    col = base * (0.04 + 0.4 * pow(clamp(y01, 0.0, 1.0), 6.0) + rim * 0.3 * y01) * (1.0 + vLit * 0.6);
  }
  col = mix(col, uFogColor, fogAmount());
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

const TICKER_VERT = /* glsl */ `
attribute float aS;     // 0..1 along the line
attribute float aSide;  // -1..1 across the line
attribute float aLine;  // 0 price, 1 moving average, 2 head dot
uniform float uTravel;
uniform float uHead;
varying float vSide;
varying float vS;
varying float vLine;
varying vec2 vQuad;
${GLSL_FOG_VERT}
${GLSL_HASH}
float jag(float u) {
  float v = u * 0.55;
  float i = floor(v);
  return mix(hash11(i), hash11(i + 1.0), fract(v)) - 0.5;
}
vec3 P(float zw, float line) {
  float u = zw - uTravel;
  float trend = 6.3 + 1.3 * sin(u * 0.045) + 0.7 * sin(u * 0.13 + 1.7);
  float y = line < 0.5 ? trend + jag(u) * 1.3 : trend - 0.35;
  return vec3(3.2 * sin(u * 0.021 + 0.6), y, zw);
}
void main() {
  vSide = aSide;
  vS = aS;
  vLine = aLine;
  vQuad = position.xy;
  vec4 mv;
  if (aLine > 1.5) {
    mv = modelViewMatrix * vec4(P(uHead, 0.0), 1.0);
    mv.xy += position.xy * 1.6;
  } else {
    float zw = mix(14.0, uHead, aS);
    vec4 a = modelViewMatrix * vec4(P(zw, aLine), 1.0);
    vec4 b = modelViewMatrix * vec4(P(zw - 0.5, aLine), 1.0);
    vec2 dir = normalize(b.xy / max(-b.z, 0.1) - a.xy / max(-a.z, 0.1) + vec2(1e-5, 0.0));
    vec2 n = vec2(-dir.y, dir.x);
    float w = aLine < 0.5 ? 0.11 : 0.06;
    a.xy += n * aSide * w;
    mv = a;
  }
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const TICKER_FRAG = /* glsl */ `
uniform vec3 uDecUpHi;
uniform vec3 uDecFlow;
varying float vSide;
varying float vS;
varying float vLine;
varying vec2 vQuad;
${GLSL_FOG_FRAG}
void main() {
  float fade = 1.0 - fogAmount() * 0.75;
  vec3 col;
  if (vLine > 1.5) {
    float r = length(vQuad) * 2.0;
    float a = exp(-r * r * 6.0) * 1.4 + exp(-r * 3.0) * 0.4;
    col = uDecUpHi * 1.4 * a * smoothstep(1.0, 0.8, r);
  } else {
    float core = exp(-vSide * vSide * 3.0);
    float head = smoothstep(0.75, 1.0, vS);
    col = (vLine < 0.5 ? uDecUpHi * (1.0 + head * 0.6) : uDecFlow * 0.7) * core;
  }
  gl_FragColor = vec4(col * fade, 1.0);
  ${GLSL_OUT}
}`;

const NUM_VERT = /* glsl */ `
attribute vec4 aN;    // x, y, z0, seed
attribute vec4 aRect;
attribute vec3 aCol;
attribute float aW;   // width
uniform float uTravel;
uniform float uTime;
uniform float uFlicker;
varying vec2 vUv;
varying vec3 vCol;
varying float vA;
${GLSL_FOG_VERT}
${GLSL_HASH}
void main() {
  float z0 = aN.z;
  float z = ${WRAP};
  float flick = hash11(floor(uTime * 5.0 + aN.w * 13.0) + aN.w * 71.0);
  vA = mix(0.75, 0.35 + 0.65 * step(0.25, flick), uFlicker);
  vec3 p = vec3(position.x * aW + aN.x, position.y * 0.7 + aN.y, z);
  vUv = mix(aRect.xy, aRect.zw, uv);
  vCol = aCol;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const NUM_FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vCol;
varying float vA;
${GLSL_FOG_FRAG}
void main() {
  vec4 t = texture2D(uMap, vUv);
  float f = 1.0 - fogAmount();
  gl_FragColor = vec4(vCol * t.rgb * 0.45 * vA * f, 1.0);
  ${GLSL_OUT}
}`;

const SKY_VERT = /* glsl */ `
varying vec3 vWorld;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uIntro;
uniform vec3 uDecUpHi;
uniform vec3 uDecDnHi;
uniform vec3 uInk;
varying vec3 vWorld;
void main() {
  vec2 p = vWorld.xy;
  // Price ladder: dotted horizontal levels like a chart's grid.
  float lv = abs(fract(p.y / 6.0) - 0.5) * 6.0;
  float line = smoothstep(0.25, 0.0, lv) * step(0.5, fract(p.x * 0.25));
  vec3 col = uInk * line * 0.05;
  // Glow on the horizon, green bias with a faint red undertow.
  col += uDecUpHi * exp(-abs(p.y + 6.0) * 0.06) * 0.08;
  col += uDecDnHi * exp(-abs(p.y + 18.0) * 0.08) * 0.04;
  gl_FragColor = vec4(col * uIntro, 1.0);
  ${GLSL_OUT}
}`;

// ---------------------------------------------------------------- state

interface Wave {
  t: number;
  kind: 'cols' | 'low' | 'high';
  gap: number;
  reds: number[]; // column indices with a red candle
  y0: number[];
  y1: number[];
  dz: number[];
  lane: number; // column for a green lane, or -1
}

let ctx: StageContext | null = null;
const bin = new Bin();
let U: ({ [k: string]: { value: unknown } } & FogUniforms) | null = null;
let travel = 0;
let waves: Wave[] = [];
let nextWave = 0;
let stack: readonly string[] = [];
let laneCursor = 0;
let facts: string[] = [];
let factsDone = 0;
let calm = true;
let markers: Markers | null = null;
let pills: LabelPills | null = null;

let hazMesh: InstancedMesh | null = null;
let laneMesh: InstancedMesh | null = null;
let sparks: Sparks | null = null;
const pilot = new Pilot();

const hX = new Float32Array(MAX_H);
const hY0 = new Float32Array(MAX_H);
const hY1 = new Float32Array(MAX_H);
const hZ = new Float32Array(MAX_H);
const hW = new Float32Array(MAX_H);
const hLive = new Uint8Array(MAX_H);
const hHit = new Float32Array(MAX_H);

const lX = new Float32Array(MAX_L);
const lZ = new Float32Array(MAX_L);
const lRide = new Float32Array(MAX_L);
const lLabel = new Int16Array(MAX_L);
const lLive = new Uint8Array(MAX_L);

const _m = new Matrix4();
const _p = new Vector3();
const _s = new Vector3();
const _q = new Quaternion();

function u<T>(value: T): { value: T } {
  return { value };
}

function material(params: ConstructorParameters<typeof ShaderMaterial>[0]): ShaderMaterial {
  return bin.add(new ShaderMaterial(params));
}

/** A unit candle: a body box plus a thin wick that pokes `wick` beyond it. */
function candleGeometry(wick: number): BufferGeometry {
  return mergeParts([new BoxGeometry(1, 1, 1), new BoxGeometry(0.08, wick, 0.08)]);
}

function buildWaves(r: () => number): Wave[] {
  const out: Wave[] = [];
  let gap = 2;
  const plan: [number, Wave['kind'], number][] = [
    [0.4, 'cols', 2],
    [1.75, 'low', 0],
    [2.95, 'cols', 3],
    [4.05, 'high', 0],
    [5.1, 'cols', 3],
    [6.0, 'cols', 3],
    [6.95, 'low', 0],
    [7.75, 'cols', 4],
    [8.55, 'high', 0],
    [9.3, 'cols', 4],
    [10.0, 'cols', 4],
    [10.65, 'cols', 4],
  ];
  for (const [t, kind, n] of plan) {
    const w: Wave = { t, kind, gap: -1, reds: [], y0: [], y1: [], dz: [], lane: -1 };
    if (kind === 'cols') {
      // Move the gap at most two columns so it is always reachable.
      const step = Math.floor(r() * 5) - 2;
      gap = Math.max(0, Math.min(COLS - 1, gap + (step === 0 ? 1 : step)));
      w.gap = gap;
      const others = [0, 1, 2, 3, 4].filter((c) => c !== gap);
      // Prefer columns next to the gap so the gap is framed.
      others.sort((a, b) => Math.abs(a - gap) - Math.abs(b - gap) + (r() - 0.5) * 1.5);
      for (let i = 0; i < Math.min(n, others.length); i++) {
        w.reds.push(others[i]);
        const tall = r() < 0.75;
        w.y0.push(-3.2);
        w.y1.push(tall ? 3.2 : 0.6 + r() * 1.2);
        w.dz.push((r() - 0.5) * 1.2);
      }
      w.lane = gap;
    } else if (kind === 'low') {
      for (let c = 0; c < COLS; c++) {
        w.reds.push(c);
        w.y0.push(-3.2);
        w.y1.push(-0.4 + r() * 0.35);
        w.dz.push((r() - 0.5) * 1.5);
      }
    } else {
      for (let c = 0; c < COLS; c++) {
        w.reds.push(c);
        w.y0.push(0.35 - r() * 0.3);
        w.y1.push(3.2);
        w.dz.push((r() - 0.5) * 1.5);
      }
      w.lane = 1 + Math.floor(r() * 3);
    }
    out.push(w);
  }
  return out;
}

function spawnWave(w: Wave): void {
  if (!ctx || !hazMesh) return;
  const state = hazMesh.geometry.getAttribute('aState') as InstancedBufferAttribute;
  for (let i = 0; i < w.reds.length; i++) {
    for (let h = 0; h < MAX_H; h++) {
      if (hLive[h]) continue;
      hLive[h] = 1;
      hHit[h] = 0;
      hX[h] = -BOUNDS.x + COL_W * (w.reds[i] + 0.5);
      hW[h] = COL_W * 0.42;
      hY0[h] = w.y0[i];
      hY1[h] = w.y1[i];
      hZ[h] = SPAWN_Z + w.dz[i];
      state.setXY(h, 0, (h * 0.618) % 1);
      break;
    }
  }
  state.needsUpdate = true;
  if (w.lane >= 0) {
    for (let l = 0; l < MAX_L; l++) {
      if (lLive[l]) continue;
      lLive[l] = 1;
      lX[l] = -BOUNDS.x + COL_W * (w.lane + 0.5);
      // The lane leads into the gap: it starts well before the wall and ends just past it.
      lZ[l] = SPAWN_Z + LANE_LEN * 0.5 - 2.5;
      lRide[l] = 0;
      lLabel[l] = laneCursor++ % stack.length;
      break;
    }
  }
}

// ---------------------------------------------------------------- stage

const stage: Stage = {
  meta,

  enter(c) {
    ctx = c;
    const q = c.quality === 'low' ? 0.4 : c.quality === 'medium' ? 0.7 : 1;
    const low = c.quality === 'low';
    calm = c.comfort !== false || c.reduced;
    const r = rng(2017);
    travel = 0;
    nextWave = 0;
    laneCursor = 0;
    pilot.reset();
    factsDone = 0;
    hLive.fill(0);
    lLive.fill(0);

    stack = c.role.stack.length ? c.role.stack : FALLBACK_STACK;
    const hl = c.role.highlights;
    const lib = hl.find((h) => HIGHLIGHTS['acy-capital'].library.test(h)) ?? hl[1];
    const rn = hl.find((h) => HIGHLIGHTS['acy-capital'].mobile.test(h)) ?? hl[3];
    facts = [lib, rn].filter((x): x is string => !!x);

    const volt = new Color(c.palette.volt);
    const flow = new Color(c.palette.flow);
    const heat = new Color(c.palette.heat);
    const decUp = new Color(decor(c.palette.volt, 0.72, 0.5));
    const decDn = new Color(decor(c.palette.heat, 0.72, 0.45));
    U = {
      ...makeFogUniforms(meta.fog),
      uTime: u(0),
      uTravel: u(0),
      uIntro: u(0),
      uHead: u(8),
      uMotion: u(c.reduced ? 0.35 : calm ? 0.6 : 1),
      // Breathing amplitude of the candles nearest the corridor.
      uNearMotion: u(calm ? 0.15 : 0.6),
      uFlicker: u(calm ? 0 : 1),
      uPulse: u(c.reduced ? 0 : 1),
      uFlashK: u(calm ? 0.15 : 0.45),
      uChev: u(calm ? 0.9 : 2.4),
      // Decoration: the canyon's candles are muted, so they never read as hazards or lanes.
      uDecUpLo: u(new Color(decor(c.palette.flow, 0.7, 0.32))),
      uDecUpHi: u(decUp),
      uDecDnLo: u(new Color(decor(0xff1f3d, 0.75, 0.3))),
      uDecDnHi: u(decDn),
      uDecFlow: u(new Color(decor(c.palette.flow, 0.5, 0.55))),
      uVolt: u(volt),
      uFlow: u(flow),
      uInk: u(new Color(c.palette.ink)),
      uGreenLo: u(flow.clone().lerp(volt, 0.25).multiplyScalar(0.7)),
      uGreenHi: u(volt.clone()),
      uRedLo: u(new Color(0xff1f3d).multiplyScalar(0.8)),
      uRedHi: u(heat.clone()),
    };

    // Backdrop price ladder.
    const sky = new Mesh(
      bin.add(new PlaneGeometry(520, 220)),
      material({ uniforms: U, vertexShader: SKY_VERT, fragmentShader: SKY_FRAG, blending: AdditiveBlending, transparent: true, depthWrite: false }),
    );
    sky.position.set(0, 40, -165);
    sky.renderOrder = -2;
    sky.frustumCulled = false;

    // Canyon walls and the candle sea below the corridor: one instanced draw.
    const c0: number[] = [];
    const c1: number[] = [];
    const wallRows = [
        { x: 6.0, w: 0.75, sp: 1.5, base: -0.6, amp: 3.2 },
      { x: 8.2, w: 1.0, sp: 1.9, base: 1.8, amp: 4.6 },
      { x: 11.4, w: 1.4, sp: 2.5, base: 4.6, amp: 6.2 },
      { x: 16.5, w: 2.0, sp: 3.3, base: 8.5, amp: 8.5 },
    ];
    for (const side of [-1, 1]) {
      wallRows.forEach((row, k) => {
        const sp = row.sp / q;
        const n = Math.floor(SPAN / sp);
        for (let i = 0; i < n; i++) {
          const z0 = Z_MIN + i * sp;
          const trend = Math.sin(z0 * 0.045 + k * 1.3 + side) * (1.6 + k * 0.6) + Math.sin(z0 * 0.17 + k) * 0.6;
          c0.push(side * (row.x + (r() - 0.5) * 0.2), z0, row.w, row.base + trend * (1 + k * 0.5));
          c1.push(r(), row.amp * (0.5 + r() * 0.7), 0.4 + r() * 1.0, r() < 0.56 ? 1 : -1);
        }
      });
    }
    // The sea below: kept under y = -3.4 so it never intrudes into the corridor.
    const seaCols = low ? [-2.4, 2.4] : [-3.2, -1.6, 0, 1.6, 3.2];
    for (const x of seaCols) {
      const sp = 2.2 / q;
      const n = Math.floor(SPAN / sp);
      for (let i = 0; i < n; i++) {
        const z0 = Z_MIN + i * sp + (r() - 0.5) * 0.6;
        c0.push(x, z0, 0.7, -7.6 + Math.sin(z0 * 0.09 + x) * 0.8);
        c1.push(r(), 0.9 + r() * 0.5, 0.6 + r() * 1.2, r() < 0.55 ? 1 : -1);
      }
    }
    const wallGeo = bin.add(candleGeometry(1));
    wallGeo.setAttribute('aC0', new InstancedBufferAttribute(new Float32Array(c0), 4));
    wallGeo.setAttribute('aC1', new InstancedBufferAttribute(new Float32Array(c1), 4));
    const walls = new InstancedMesh(
      wallGeo,
      material({ uniforms: U, vertexShader: CANDLE_VERT, fragmentShader: CANDLE_FRAG }),
      c0.length / 4,
    );
    walls.frustumCulled = false;

    // Ticker overhead: two camera-facing ribbons plus the drawing head, one draw.
    const N = low ? 160 : 320;
    const tS: number[] = [];
    const tSide: number[] = [];
    const tLine: number[] = [];
    const tPos: number[] = [];
    const tIdx: number[] = [];
    let v = 0;
    for (const line of [0, 1]) {
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        for (const side of [-1, 1]) {
          tS.push(s);
          tSide.push(side);
          tLine.push(line);
          tPos.push(0, 0, 0);
        }
        if (i < N - 1) {
          const a = v + i * 2;
          tIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
        }
      }
      v += N * 2;
    }
    for (const [x, y] of [[-0.5, -0.5], [0.5, -0.5], [-0.5, 0.5], [0.5, 0.5]]) {
      tS.push(1);
      tSide.push(0);
      tLine.push(2);
      tPos.push(x, y, 0);
    }
    tIdx.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    const tGeo = bin.add(new BufferGeometry());
    tGeo.setAttribute('position', new BufferAttribute(new Float32Array(tPos), 3));
    tGeo.setAttribute('aS', new BufferAttribute(new Float32Array(tS), 1));
    tGeo.setAttribute('aSide', new BufferAttribute(new Float32Array(tSide), 1));
    tGeo.setAttribute('aLine', new BufferAttribute(new Float32Array(tLine), 1));
    tGeo.setIndex(tIdx);
    const ticker = new Mesh(
      tGeo,
      material({
        uniforms: U,
        vertexShader: TICKER_VERT,
        fragmentShader: TICKER_FRAG,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
        side: DoubleSide,
      }),
    );
    ticker.frustumCulled = false;
    ticker.renderOrder = 1;

    // Floating prices.
    const ticks = [...TICKS_UP, ...TICKS_DOWN];
    const numAtlas = makeLabelAtlas(ticks, { mono: true, px: 40 });
    bin.add(numAtlas.texture);
    const nCount = Math.round(40 * q);
    const nN = new Float32Array(nCount * 4);
    const nRect = new Float32Array(nCount * 4);
    const nCol = new Float32Array(nCount * 3);
    const nW = new Float32Array(nCount);
    for (let i = 0; i < nCount; i++) {
      const li = Math.floor(r() * ticks.length);
      const up = li < TICKS_UP.length;
      const side = r() < 0.5 ? -1 : 1;
      const overhead = r() < 0.25;
      nN.set([overhead ? (r() * 2 - 1) * 4 : side * (5.5 + r() * 5), overhead ? 3.8 + r() * 2 : -1 + r() * 6, Z_MIN + r() * SPAN, r()], i * 4);
      nRect.set(numAtlas.rects.subarray(li * 4, li * 4 + 4), i * 4);
      const col = up ? decUp : decDn;
      nCol.set([col.r, col.g, col.b], i * 3);
      nW[i] = 0.7 * numAtlas.aspects[li];
    }
    const nGeo = bin.add(new PlaneGeometry(1, 1));
    nGeo.setAttribute('aN', new InstancedBufferAttribute(nN, 4));
    nGeo.setAttribute('aRect', new InstancedBufferAttribute(nRect, 4));
    nGeo.setAttribute('aCol', new InstancedBufferAttribute(nCol, 3));
    nGeo.setAttribute('aW', new InstancedBufferAttribute(nW, 1));
    const nums = new InstancedMesh(
      nGeo,
      material({
        uniforms: { ...U, uMap: u<Texture>(numAtlas.texture) },
        vertexShader: NUM_VERT,
        fragmentShader: NUM_FRAG,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      nCount,
    );
    nums.frustumCulled = false;

    // Red hazard candles.
    const hGeo = bin.add(candleGeometry(1.7));
    hGeo.setAttribute('aState', new InstancedBufferAttribute(new Float32Array(MAX_H * 2), 2).setUsage(DynamicDrawUsage));
    hazMesh = new InstancedMesh(
      hGeo,
      material({ uniforms: U, vertexShader: HAZ_VERT, fragmentShader: HAZ_FRAG, transparent: true, depthWrite: false }),
      MAX_H,
    );
    hazMesh.renderOrder = 2;

    // Green boost lanes and their stack tags.
    const lGeo = bin.add(new BoxGeometry(1, 1, 1));
    lGeo.setAttribute('aLit', new InstancedBufferAttribute(new Float32Array(MAX_L), 1).setUsage(DynamicDrawUsage));
    laneMesh = new InstancedMesh(
      lGeo,
      material({ uniforms: U, vertexShader: LANE_VERT, fragmentShader: LANE_FRAG }),
      MAX_L,
    );
    pills = bin.add(new LabelPills(stack.map((text) => ({ text })), c.renderer, c.palette, 3));
    markers = bin.add(new Markers(MAX_H + MAX_L, c.palette, { near: meta.fog.near, far: meta.fog.far * 0.85 }, calm));
    sparks = bin.add(new Sparks(low ? 120 : 280, c.renderer.getPixelRatio(), 0.6));

    for (const m of [hazMesh, laneMesh]) {
      for (let i = 0; i < m.count; i++) m.setMatrixAt(i, HIDDEN);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
    }
    c.root.add(sky, walls, ticker, nums, laneMesh, hazMesh, sparks.points, markers.mesh, pills.mesh);
    waves = buildWaves(r);
  },

  update(t, dt, p) {
    if (!ctx || !U || !hazMesh || !laneMesh || !sparks || !markers || !pills) return;
    const c = ctx;
    const move = c.speed * dt;
    travel += move;
    syncFog(U, c.scene, meta.fog);
    (U.uTime as { value: number }).value = t;
    (U.uTravel as { value: number }).value = travel;
    (U.uIntro as { value: number }).value = smoothstep(0, 0.9, t);
    // The ticker head races out to its station, then the chart keeps drawing there.
    const hk = Math.min(1, t / 2.2);
    (U.uHead as { value: number }).value = 8 + (HEAD_Z - 8) * (1 - Math.pow(1 - hk, 3));

    if (factsDone < facts.length && p >= (factsDone === 0 ? 0.3 : 0.7)) {
      c.emit({ type: 'fact', text: facts[factsDone] });
      factsDone++;
    }

    while (nextWave < waves.length && t >= waves[nextWave].t) spawnWave(waves[nextWave++]);

    const pp = c.player.pos;
    const pr = c.player.radius;
    const state = hazMesh.geometry.getAttribute('aState') as InstancedBufferAttribute;
    let stateDirty = false;
    markers.begin(pp);
    pills.begin();

    // Red candles.
    for (let i = 0; i < MAX_H; i++) {
      if (!hLive[i]) continue;
      hZ[i] += move;
      const z = hZ[i];
      if (z > DESPAWN_Z) {
        hLive[i] = 0;
        hazMesh.setMatrixAt(i, HIDDEN);
        continue;
      }
      const y0 = hY0[i];
      const y1 = hY1[i];
      if (hHit[i] === 0 && z > -3 && z < 3) {
        // AABB vs sphere.
        const cx = Math.max(hX[i] - hW[i], Math.min(pp.x, hX[i] + hW[i]));
        const cy = Math.max(y0, Math.min(pp.y, y1));
        const cz = Math.max(z - HAZ_DEPTH * 0.5, Math.min(pp.z, z + HAZ_DEPTH * 0.5));
        const dx = pp.x - cx;
        const dy = pp.y - cy;
        const dz = pp.z - cz;
        if (dx * dx + dy * dy + dz * dz < pr * pr) {
          hHit[i] = 1;
          c.emit({ type: 'hit', label: 'Red candle' });
          sparks.burst(pp.x, pp.y, pp.z - 0.4, c.palette.heat, 36, 7);
        }
      }
      if (hHit[i] > 0) {
        hHit[i] = Math.max(0.0001, hHit[i] - dt * 2.5);
        state.setX(i, hHit[i] > 0.001 ? hHit[i] : 0);
        stateDirty = true;
      }
      // The body prints in from its middle while far away: a telegraph.
      const grow = 0.08 + 0.92 * smoothstep(SPAWN_Z + 2, -52, z);
      const h = (y1 - y0) * grow;
      _p.set(hX[i], (y0 + y1) * 0.5, z);
      _s.set(hW[i] * 2, Math.max(h, 0.05), HAZ_DEPTH);
      _q.identity();
      _m.compose(_p, _q, _s);
      hazMesh.setMatrixAt(i, _m);
      // Shared bad signature on the face of the candle the player can reach.
      if (hHit[i] === 0 && z > -70) {
        const my = Math.max(-BOUNDS.y, Math.min(BOUNDS.y, (y0 + y1) * 0.5));
        markers.hazard(hX[i], my, z + HAZ_DEPTH * 0.5 + 0.05, hW[i] * 0.95, grow, i);
      }
    }
    if (stateDirty) state.needsUpdate = true;

    // Green lanes.
    const lit = laneMesh.geometry.getAttribute('aLit') as InstancedBufferAttribute;
    const laneBottom = -6.5;
    for (let l = 0; l < MAX_L; l++) {
      if (!lLive[l]) continue;
      lZ[l] += move;
      const z = lZ[l];
      const back = z - LANE_LEN * 0.5;
      if (back > DESPAWN_Z) {
        lLive[l] = 0;
        laneMesh.setMatrixAt(l, HIDDEN);
        continue;
      }
      let riding = 0;
      if (lRide[l] >= 0 && pp.z > back && pp.z < z + LANE_LEN * 0.5) {
        if (Math.abs(pp.x - lX[l]) < COL_W * 0.5 + 0.2 && pp.y > LANE_TOP - 0.4 && pp.y < LANE_TOP + 1.8) {
          lRide[l] += move;
          riding = 1;
        }
      }
      if (lRide[l] >= 0 && back > pp.z + 0.5) {
        if (lRide[l] >= LANE_LEN * 0.35) {
          c.emit({ type: 'gate', label: stack[lLabel[l]], points: 25 });
          sparks.burst(pp.x, pp.y, pp.z - 0.5, c.palette.volt, 30, 6);
        }
        lRide[l] = -1;
      }
      const target = riding ? 1 : 0;
      const cur = lit.getX(l);
      lit.setX(l, cur + (target - cur) * Math.min(1, dt * 10));
      const grow = smoothstep(SPAWN_Z + 2, -60, back);
      const top = laneBottom + (LANE_TOP - laneBottom) * grow;
      _p.set(lX[l], (top + laneBottom) * 0.5, z);
      _s.set(COL_W * 0.78, top - laneBottom, LANE_LEN);
      _q.identity();
      _m.compose(_p, _q, _s);
      laneMesh.setMatrixAt(l, _m);
      // Shared good signature: a gate ring at the mouth of the lane, label above it.
      const front = z + LANE_LEN * 0.5;
      if (lRide[l] >= 0) {
        markers.gate(lX[l], LANE_TOP + 0.75, Math.min(front, -0.5), 0.72, GOOD, grow, l);
        pills.add(lLabel[l], lX[l], LANE_TOP + 1.75, Math.min(front, -0.5), 0.36, grow);
      }
    }
    lit.needsUpdate = true;

    sparks.update(dt, move);
    markers.end(t);
    pills.end(c.camera);
    hazMesh.instanceMatrix.needsUpdate = true;
    laneMesh.instanceMatrix.needsUpdate = true;
  },


  autopilot(out) {
    if (!ctx) return false;
    pilot.begin(ctx.player, ctx.speed);
    // Ride the green lane: sit in its band until its far end passes.
    for (let l = 0; l < MAX_L; l++) {
      if (lLive[l] && lRide[l] >= 0) pilot.goal(lX[l], LANE_TOP + 0.7, lZ[l] - LANE_LEN * 0.5, true);
    }
    for (let i = 0; i < MAX_H; i++) {
      if (hLive[i] && hHit[i] === 0) pilot.box(hX[i] - hW[i], hX[i] + hW[i], hY0[i], hY1[i], hZ[i] - HAZ_DEPTH * 0.5);
    }
    return pilot.resolve(out);
  },

  exit() {
    if (ctx) for (const o of [...ctx.root.children]) o.removeFromParent();
    bin.dispose();
    hazMesh = laneMesh = null;
    sparks = null;
    markers = null;
    pills = null;
    U = null;
    ctx = null;
  },
};

export default stage;
