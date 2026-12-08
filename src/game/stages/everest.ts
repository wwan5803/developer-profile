// Stage 6, 2026, Everest Engineering with Amber Electric: "The live grid".
// The player dives into a night energy grid, the CV hero's Live Grid seen from
// inside: thousands of device nodes and power lines with pulses flowing to a
// colossal Amber hub on the horizon. Vendor clusters (parsed from the
// amber-oem-platform case study) send up energy streams to fly through, and
// vendor quirks glitch in the way. In the last three seconds every collected
// spark streams into the hub and the grid comes online in a volt shockwave.
// The grid is decoration (muted nodes and packets); vendor streams carry the
// shared gate ring and reticle, quirks carry hazard tape. In comfort mode the
// floor never ripples, nothing flashes on collect, and the finale fades in
// gently without a shockwave or a white-out.
import {
  AdditiveBlending,
  BoxGeometry,
  NormalBlending,
  Euler,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  LineSegments,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  PlaneGeometry,
  Points,
  Quaternion,
  ShaderMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector3,
} from 'three';
import type { Stage, StageContext } from '../contract';
import meta from './everest.meta';
import { profile } from '../../data/profile';
import {
  GLSL_OUT,
  GLSL_UTIL,
  bloomProbe,
  clamp01,
  col,
  count,
  geometry,
  instanced,
  pixelScale,
  rng,
  smooth,
  textAtlas,
  type U,
} from './_shared-c/kit';
import { Pilot } from './_pilot';
import { GLSL_DECOR, GOOD, LabelPills, Markers, decor } from './_shared/interactive';

const GROUND = -3.9;
const LOOP = 140;
const WRAP_NEAR = 14;
const STREAMS = 10;
const STREAM_D0 = 62;
const STREAM_GAP = 31;
const STREAM_X = [-2.2, 2.4, -0.6, 3.0, -2.8, 1.0, -1.8, 2.8, -3.0, 0.4];
const QUIRKS = STREAMS - 1;
const QUIRK_Y = [0.1, 0.8, -0.7, 0.3, -0.9, 0.6, 0.0, -0.5, 0.7];
const RIPPLES = 4;
const HUB_R = 8;
const DURATION = meta.duration;
/** Progress at which play ends and the convergence begins (the last 3 s). */
const CONVERGE_AT = (DURATION - 3) / DURATION;
const FACT_AT = [0.1, 0.42, 0.66];
/** Orbit ring tilts, chosen so no ring is seen edge-on. */
const RING_TILT = [1.2, 0.85, 0.5];

const amber = profile.caseStudies.find((c) => c.id === 'amber-oem-platform');
const harness = profile.caseStudies.find((c) => c.id === 'agentic-harness');

/** Vendor names from the case-study diagram, e.g. 'GoodWe · Sungrow · …'. */
function vendorNames(): string[] {
  const sub = amber?.diagram.nodes.find((n) => n.id === 'vendors')?.sub ?? '';
  const names = sub.split(/\s*·\s*/).map((s) => s.trim()).filter(Boolean);
  return names.length ? names : ['Vendor'];
}

/**
 * Quirk names from the case study's problem statement ("different auth,
 * units, sign conventions, rate limits and command semantics"), phrased as
 * the failure each one causes.
 */
function quirkNames(): string[] {
  const m = amber?.problem.match(/different ([^.]+)\./);
  const parts = m ? m[1].split(/,\s*|\s+and\s+/).map((s) => s.trim().toLowerCase()) : [];
  const phrase: [RegExp, string][] = [
    [/^units?$/, 'Unit mismatch'],
    [/^sign/, 'Sign flip'],
    [/^rate/, 'Rate limit'],
    [/^auth/, 'Auth expiry'],
    [/^command/, 'Command drift'],
  ];
  const out: string[] = [];
  for (const [re, name] of phrase) if (parts.some((p) => re.test(p))) out.push(name);
  return out.length ? out : ['Unit mismatch', 'Sign flip', 'Rate limit'];
}

// ─── GLSL ───────────────────────────────────────────────────────────────────

const COMMON = /* glsl */ `
uniform float uTime;
uniform float uTravel;
uniform vec2 uFog;
uniform vec3 uFogColor;
uniform vec3 uVolt;
uniform vec3 uFlow;
uniform vec3 uHeat;
uniform vec3 uInk;
uniform float uFade;
uniform float uDive;
uniform float uReduced;
/** 1 in comfort mode: a still floor, no flashes, a soft finale. */
uniform float uCalm;
/** Decoration tones (see _shared/interactive.ts): muted volt and flow. */
uniform vec3 uDecVolt;
uniform vec3 uDecFlow;
${GLSL_UTIL}
${GLSL_DECOR}
const vec3 WIRE = vec3(0.30, 0.42, 1.0);

float terrain(vec2 p) {
  float t = uTime * (1.0 - uCalm);
  float h = sin(p.x * 0.17 + t * 0.13) * 0.35
          + sin(p.y * 0.21 - t * 0.09 + p.x * 0.06) * 0.3
          + sin((p.x + p.y) * 0.47 + t * 0.27) * 0.08;
  float side = smoothstep(12.0, 62.0, abs(p.x));
  return h + side * side * 16.0;
}
float groundY(vec2 p) {
  return ${GROUND.toFixed(2)} + terrain(p) - uDive * uDive * 30.0;
}
`;

const FIELD = /* glsl */ `
uniform vec3 uRip[${RIPPLES}]; // x, world z, start time
uniform vec3 uShock;           // x, world z, start time
uniform float uPower;          // radius of the power-up front
uniform float uRush;           // pulse speed-up during the convergence

float energy(vec2 g) {
  float s = 0.0;
  for (int i = 0; i < ${RIPPLES}; i++) {
    float age = uTime - uRip[i].z;
    if (age > 0.0 && age < 3.0) {
      float w = distance(g, uRip[i].xy) - age * 16.0;
      s += exp(-w * w * 0.3) * exp(-age * 1.2) * 1.4;
    }
  }
  float sa = uTime - uShock.z;
  if (sa > 0.0 && sa < 4.0) {
    float w = distance(g, uShock.xy) - sa * 55.0;
    s += exp(-w * w * 0.02) * 2.0 * exp(-sa * 0.4);
  }
  return s;
}

/** Wraps a grid z into the loop; returns the view z and writes the world z. */
float wrapZ(float z0, float mid, out float wz) {
  float shift = floor((mid + uTravel - ${(WRAP_NEAR - LOOP).toFixed(1)}) / ${LOOP.toFixed(1)}) * ${LOOP.toFixed(1)};
  wz = z0 - shift;
  return z0 + uTravel - shift;
}
`;

const nodeVert = /* glsl */ `
${COMMON}
${FIELD}
uniform float uScale;
attribute vec4 aData; // phase, size, type
varying vec3 vColor;
varying float vAlpha;
varying float vHot;

void main() {
  float wz;
  float z = wrapZ(position.z, position.z, wz);
  vec2 g = vec2(position.x, wz);
  float e = energy(g);
  vec3 p = vec3(position.x, groundY(g) + e * 0.25 * (1.0 - uCalm), z);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  float d0 = length(g);
  float on = step(d0, uPower);
  float fw = (uPower - d0) * 0.25;
  float flash = exp(-fw * fw) * step(d0, uPower) * (1.0 - step(250.0, uPower)) * (1.0 - uCalm * 0.7);

  float rate = 0.6 + fract(aData.x * 13.7) * 2.2;
  float tw = 0.6 + 0.4 * sin(uTime * rate + aData.x * 6.2831);
  // Decoration: device nodes are muted so they never read as pickups.
  vColor = aData.z > 1.5 ? uDecFlow : aData.z > 0.5 ? uDecVolt : vec3(0.45, 0.52, 0.75);
  vColor = mix(vColor, uDecVolt, clamp(e * 0.7, 0.0, 1.0));
  vHot = clamp(e + flash, 0.0, 1.5);
  float fog = 1.0 - fogAmt(-mv.z, uFog);
  vAlpha = on * (tw * 0.7 + e * 1.2 + flash * 1.6) * fog * uFade;
  float size = 0.11 * aData.y * (1.0 + e * 0.8 + flash);
#ifdef GLOW
  size *= 4.5;
  vAlpha *= 0.04 * (1.0 - uBloom * 0.6);
#endif
  gl_PointSize = clamp(size * uScale / -mv.z, 1.0, 72.0);
}
`;

const nodeFrag = /* glsl */ `
${COMMON}
varying vec3 vColor;
varying float vAlpha;
varying float vHot;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
#ifdef GLOW
  float a = exp(-d * d * 4.5);
  gl_FragColor = vec4(vColor * a * vAlpha, 1.0);
#else
  float halo = smoothstep(1.0, 0.0, d);
  float core = exp(-d * d * 16.0);
  float a = halo * halo * 0.45 + core;
  vec3 c = mix(vColor, vec3(1.0), core * (0.35 + vHot * 0.4));
  gl_FragColor = vec4(c * a * vAlpha, 1.0);
#endif
  ${GLSL_OUT}
}
`;

const lineVert = /* glsl */ `
${COMMON}
${FIELD}
attribute float aProg;
attribute vec4 aEdge; // phase, speed, colour, mid z
varying float vProg;
varying vec4 vEdge;
varying float vGlow;
varying float vFog;
void main() {
  float wz;
  float z = wrapZ(position.z, aEdge.w, wz);
  vec2 g = vec2(position.x, wz);
  float e = energy(g);
  vec3 p = vec3(position.x, groundY(g) + e * 0.25 * (1.0 - uCalm), z);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vProg = aProg;
  vEdge = aEdge;
  vGlow = e;
  float on = step(length(g), uPower);
  vFog = (1.0 - fogAmt(-mv.z, uFog)) * uFade * on;
}
`;

const lineFrag = /* glsl */ `
${COMMON}
uniform float uRush;
varying float vProg;
varying vec4 vEdge;
varying float vGlow;
varying float vFog;
void main() {
  if (vFog < 0.002) discard;
  vec3 pc = vEdge.z > 1.5 ? uInk * 0.6 : vEdge.z > 0.5 ? uDecFlow : uDecVolt;
  float head = fract(uTime * vEdge.y * (1.0 + uRush * mix(3.0, 1.0, uCalm)) + vEdge.x) * 2.6 - 0.8;
  float d = vProg - head;
  float packet = exp(-d * d * 140.0) * 1.6;
  float tail = d < 0.0 ? exp(d * 8.0) * 0.35 : 0.0;
  vec3 c = WIRE * (0.09 + vGlow * 0.3) + pc * (packet + tail) * (0.8 + uRush * (1.0 - uCalm * 0.6)) + uDecVolt * vGlow * 0.25;
  gl_FragColor = vec4(c * vFog, 1.0);
  ${GLSL_OUT}
}
`;

const skyVert = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = vec4(position.xy, 0.99999, 1.0);
}
`;

const skyFrag = /* glsl */ `
${COMMON}
uniform float uHubGlow;
varying vec2 vP;
void main() {
  float h = vP.y;
  vec3 c = uFogColor;
  c += vec3(0.004, 0.006, 0.02) * smoothstep(0.0, 1.0, h);
  float band = exp(-abs(h - 0.06) * 7.0);
  c += (uFlow * 0.05 + uVolt * 0.02 * uHubGlow) * band * (1.0 - smoothstep(0.0, 1.1, abs(vP.x)) * 0.6);
  vec2 cell = floor(gl_FragCoord.xy / 2.5);
  float s = hash21(cell);
  float star = step(0.9972, s) * smoothstep(0.08, 0.5, h) * (0.55 + 0.45 * sin(uTime * (1.0 + s * 3.0) + s * 90.0));
  c += vec3(0.75, 0.85, 1.0) * star * 0.7;
  gl_FragColor = vec4(c, uFade);
  ${GLSL_OUT}
}
`;

const boxVert = /* glsl */ `
${COMMON}
attribute vec4 aKind; // kind (0 house, 1 panel, 2 battery), stream (-1 none), seed
varying vec2 vUv;
varying vec2 vDim;
varying vec3 vN;
varying vec4 vKind;
varying float vFog;
void main() {
  vec4 base = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
  vec4 wp = instanceMatrix * vec4(position, 1.0);
  vec2 g = vec2(base.x, base.z);
  wp.y += groundY(g) - ${GROUND.toFixed(2)};
  wp.z += uTravel;
  vec4 mv = viewMatrix * wp;
  gl_Position = projectionMatrix * mv;
  if (wp.z < -140.0 || wp.z > 16.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
  vN = normal;
  vDim = abs(normal.x) > 0.5 ? sc.zy : abs(normal.y) > 0.5 ? sc.xz : sc.xy;
  vUv = uv;
  vKind = aKind;
  vFog = (1.0 - fogAmt(-mv.z, uFog)) * uFade;
}
`;

const boxFrag = /* glsl */ `
${COMMON}
uniform float uDrainT[${STREAMS}];
varying vec2 vUv;
varying vec2 vDim;
varying vec3 vN;
varying vec4 vKind;
varying float vFog;
void main() {
  vec2 L = clamp(vUv, 0.0, 1.0) * vDim;
  vec2 dd = min(L, vDim - L);
  float ed = min(dd.x, dd.y);
  float edge = exp(-ed * 40.0);
  float kind = vKind.x;
  vec3 c = vec3(0.006, 0.008, 0.016);
  float drained = 0.0;
  if (vKind.y >= 0.0) {
    for (int i = 0; i < ${STREAMS}; i++) if (abs(float(i) - vKind.y) < 0.5) drained = uDrainT[i] > 0.0 ? clamp((uTime - uDrainT[i]) * 2.0, 0.0, 1.0) : 0.0;
  }
  if (kind < 0.5) {
    // House: dark body with a lit window or two.
    c += WIRE * 0.35 * edge;
    vec2 w = fract(L / vec2(0.55, 0.5));
    float win = step(0.3, w.x) * step(w.x, 0.7) * step(0.35, w.y) * step(w.y, 0.7) * step(0.5, abs(vN.z) + abs(vN.x));
    float lit = step(0.55, hash21(floor(L / vec2(0.55, 0.5)) + vKind.z * 17.0));
    c += decor(uInk, 0.3, 0.6) * win * lit * 0.3;
  } else if (kind < 1.5) {
    // Solar panel: blue cells with cyan grid lines and a moving glint.
    vec2 cell = abs(fract(L / vec2(0.2, 0.17)) - 0.5);
    float gridL = step(0.42, max(cell.x, cell.y));
    float top = step(0.5, vN.y);
    float gp = fract((L.x + L.y) * 0.4 - uTime * 0.5 + vKind.z) - 0.5;
    float glint = exp(-gp * gp * 120.0);
    c += top * (vec3(0.02, 0.05, 0.16) + uFlow * gridL * 0.35 + uFlow * glint * 0.5);
    c += uFlow * edge * 0.9;
  } else {
    // Home battery: charge bars that fill when its vendor's stream is collected.
    c += uDecVolt * edge * 0.8;
    float front = step(0.5, vN.z);
    vec2 q = L / vDim;
    float bar = step(0.25, q.x) * step(q.x, 0.75);
    float slot = fract(q.y * 5.0);
    float lvl = 0.35 + drained * 0.65;
    float filled = step(q.y, lvl) * step(0.18, slot) * step(slot, 0.82);
    c += front * bar * (filled * mix(uDecVolt, uVolt, drained) * (0.6 + drained * 0.4) + (1.0 - filled) * WIRE * 0.06);
  }
  c *= 1.0 + drained * 0.6;
  gl_FragColor = vec4(c * vFog + uFogColor * (1.0 - vFog), 1.0);
  ${GLSL_OUT}
}
`;

const streamVert = /* glsl */ `
${COMMON}
uniform vec3 uStream[${STREAMS}]; // x, world z, unused
uniform float uDrainT[${STREAMS}];
uniform vec3 uPlayer;
uniform float uScale;
attribute vec4 aP; // stream, angle, radius, phase
varying float vA;
varying float vHot;
void main() {
  int si = int(aP.x + 0.5);
  vec3 s = vec3(0.0);
  float dt0 = 0.0;
  for (int i = 0; i < ${STREAMS}; i++) if (i == si) { s = uStream[i]; dt0 = uDrainT[i]; }
  float h = fract(aP.w + uTime * (0.35 + fract(aP.w * 7.1) * 0.3));
  float y0 = groundY(vec2(s.x, s.y));
  float ang = aP.y + uTime * (1.4 + aP.z) + h * 4.0;
  float r = aP.z * (1.0 - h * 0.45);
  vec3 p = vec3(s.x + cos(ang) * r, mix(y0, 6.5, h), s.y + uTravel + sin(ang) * r);
  // Once collected, the column's particles are pulled into the player.
  float k = dt0 > 0.0 ? clamp((uTime - dt0) * 2.4 - fract(aP.w * 3.7) * 0.5, 0.0, 1.0) : 0.0;
  p = mix(p, uPlayer + vec3(cos(ang), sin(ang), 0.0) * 0.3, k * k);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float fog = 1.0 - fogAmt(-mv.z, uFog);
  float fadeH = smoothstep(0.0, 0.08, h) * (1.0 - smoothstep(0.7, 1.0, h));
  vA = fog * uFade * mix(fadeH, 1.0 - k, step(0.001, k)) * (dt0 > 0.0 && k >= 1.0 ? 0.0 : 1.0);
  vHot = 1.0 - h;
  gl_PointSize = clamp((0.16 + 0.12 * (1.0 - h)) * uScale / -mv.z, 1.5, 40.0);
}
`;

const streamFrag = /* glsl */ `
${COMMON}
varying float vA;
varying float vHot;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = exp(-d * d * 5.0);
  vec3 c = mix(uVolt, vec3(1.0), exp(-d * d * 20.0) * 0.6 * vHot);
  gl_FragColor = vec4(c * a * vA * 1.3, 1.0);
  ${GLSL_OUT}
}
`;

const beamVert = /* glsl */ `
${COMMON}
uniform vec3 uStream[${STREAMS}];
uniform float uDrainT[${STREAMS}];
attribute float aStream;
varying vec2 vUv;
varying float vA;
varying float vFlash;
void main() {
  int si = int(aStream + 0.5);
  vec3 s = vec3(0.0);
  float dt0 = 0.0;
  for (int i = 0; i < ${STREAMS}; i++) if (i == si) { s = uStream[i]; dt0 = uDrainT[i]; }
  float y0 = groundY(vec2(s.x, s.y));
  vec3 p = vec3(s.x + position.x * 1.6, mix(y0, 7.0, position.y + 0.5), s.y + uTravel);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  float since = dt0 > 0.0 ? uTime - dt0 : -1.0;
  vFlash = since >= 0.0 ? exp(-since * 5.0) : 0.0;
  float drained = since >= 0.0 ? 0.18 : 1.0;
  vA = (1.0 - fogAmt(-mv.z, uFog)) * uFade * drained * (1.0 - smoothstep(-2.0, 4.0, p.z));
}
`;

const beamFrag = /* glsl */ `
${COMMON}
varying vec2 vUv;
varying float vA;
varying float vFlash;
void main() {
  float x = (vUv.x - 0.5) * 2.0;
  float core = exp(-x * x * 40.0);
  float glow = exp(-x * x * 5.0);
  float bands = 0.6 + 0.4 * sin(vUv.y * 40.0 - uTime * mix(9.0, 3.0, uCalm));
  float top = 1.0 - smoothstep(0.6, 1.0, vUv.y);
  float bottom = smoothstep(0.0, 0.06, vUv.y);
  vec3 c = uVolt * (glow * 0.22 * bands + core * 0.6) + vec3(1.0) * core * 0.25;
  // The collect flash happens right at the camera, so keep it volt, not white.
  // Comfort mode: no collect flash at all.
  float fl = vFlash * (1.0 - uCalm);
  c += mix(uVolt, vec3(1.0), 0.25) * fl * glow * 0.9;
  gl_FragColor = vec4(c * top * bottom * (vA + fl * 0.5), 1.0);
  ${GLSL_OUT}
}
`;

const shardVert = /* glsl */ `
${COMMON}
uniform float uHitT[${QUIRKS}];
attribute vec4 aQ;  // centre x, y, world z, quirk index
attribute vec4 aQ2; // offset x, y, z, seed
varying float vSeed;
varying float vA;
varying vec3 vN;
mat3 rotY(float a) { float c = cos(a), s = sin(a); return mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c); }
mat3 rotX(float a) { float c = cos(a), s = sin(a); return mat3(1.0, 0.0, 0.0, 0.0, c, s, 0.0, -s, c); }
void main() {
  int qi = int(aQ.w + 0.5);
  float hitT = -1.0;
  for (int i = 0; i < ${QUIRKS}; i++) if (i == qi) hitT = uHitT[i];
  float since = hitT > 0.0 ? uTime - hitT : -1.0;
  float s = aQ2.w;
  mat3 R = rotY(uTime * (0.8 + s * 2.0) + s * 6.0) * rotX(s * 9.0 + uTime * 0.7);
  vec3 lp = R * (position * vec3(0.55, 1.7, 0.4) * (0.55 + s * 0.6));
  vec3 off = aQ2.xyz;
  // Glitch: shards jump sideways on quantised frames.
  float q = floor(uTime * 12.0 + s * 5.0);
  float jump = step(0.82, hash21(vec2(q, s * 31.0))) * (1.0 - max(uReduced, uCalm));
  off.x += (hash21(vec2(s, q)) - 0.5) * 0.7 * jump;
  if (since >= 0.0) off *= 1.0 + since * 7.0;
  vec3 p = vec3(aQ.x, aQ.y, aQ.z + uTravel) + off + lp;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vSeed = s;
  vN = normalize(R * normal);
  vA = (1.0 - fogAmt(-mv.z, uFog)) * uFade * (since >= 0.0 ? clamp(1.0 - since * 2.0, 0.0, 1.0) : 1.0) * (1.0 - smoothstep(0.5, 3.0, p.z));
}
`;

const shardFrag = /* glsl */ `
${COMMON}
varying float vSeed;
varying float vA;
varying vec3 vN;
void main() {
  if (vA < 0.002) discard;
  float stat = hash21(floor(gl_FragCoord.xy / 2.0) + floor(uTime * 30.0) * (1.0 - max(uReduced, uCalm)) * 13.1);
  float facet = 0.45 + 0.55 * abs(vN.z);
  float scan = mix(0.7 + 0.3 * step(0.5, fract(gl_FragCoord.y * 0.33)), 0.9, uCalm);
  vec3 red = mix(uHeat, vec3(1.0, 0.08, 0.12), 0.55);
  vec3 c = red * (0.25 + stat * mix(0.9, 0.5, uCalm)) * facet * scan + vec3(1.0, 0.6, 0.5) * step(0.97, stat) * 0.5 * (1.0 - uCalm);
  gl_FragColor = vec4(c * vA, 1.0);
  ${GLSL_OUT}
}
`;

const sparkVert = /* glsl */ `
${COMMON}
uniform vec3 uPlayer;
uniform vec3 uHub;
uniform float uCharge;
uniform float uConverge;
uniform float uScale;
uniform float uN;
attribute vec4 aS; // index, trail step, seed a, seed b
varying float vA;
varying float vC;
void main() {
  float i = aS.x;
  float k = aS.y;
  float vis = clamp(uCharge - i, 0.0, 1.0);
  float tt = uTime - k * 0.03;
  float sp = (2.2 + aS.z * 2.6) * (1.0 - uCalm * 0.5);
  float ang = tt * sp + aS.w * 6.2832;
  float rad = 0.62 + aS.z * 0.5;
  float tilt = aS.w * 3.1416;
  vec3 o = vec3(cos(ang) * rad, sin(ang) * rad * cos(tilt), sin(ang) * rad * sin(tilt));
  vec3 orbit = uPlayer + o;
  float delay = i / max(uN, 1.0) * 0.4;
  float c = clamp((uConverge - delay - k * 0.02) / 0.45, 0.0, 1.0);
  float e = c * c;
  vec3 target = uHub + vec3(o.x, o.y, 0.0) * 1.5;
  vec3 mid = mix(orbit, target, 0.35) + vec3((aS.z - 0.5) * 8.0, 4.0 + aS.w * 6.0, 0.0);
  vec3 p = mix(mix(orbit, mid, e), mix(mid, target, e), e);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vA = vis * (1.0 - k * 0.24) * (1.0 - smoothstep(0.92, 1.0, c));
  vC = c;
  gl_PointSize = clamp((0.12 - k * 0.025) * (1.0 + c * 2.5) * uScale / -mv.z, 1.0, 40.0);
}
`;

const sparkFrag = /* glsl */ `
${COMMON}
varying float vA;
varying float vC;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float a = exp(-d * d * 6.0);
  vec3 c = mix(uVolt, vec3(1.0), exp(-d * d * 24.0) * 0.8);
  gl_FragColor = vec4(c * a * vA * 1.2, 1.0);
  ${GLSL_OUT}
}
`;

const HUB = /* glsl */ `
uniform float uHubVis;
uniform float uHubGlow;
uniform float uGroundLocal;
/** Finale brightness: 1 normally, lower in comfort mode so the hub never whites out. */
uniform float uFinaleK;
`;

const orbVert = /* glsl */ `
${COMMON}
${HUB}
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vN = normalize(normalMatrix * normal);
  vV = normalize(-mv.xyz);
  vO = normalize(position);
}
`;

const orbFrag = /* glsl */ `
${COMMON}
${HUB}
varying vec3 vN;
varying vec3 vV;
varying vec3 vO;
void main() {
  float facing = abs(dot(normalize(vN), normalize(vV)));
  float fres = 1.0 - facing;
  float rim = fres * fres * fres;
  float lon = atan(vO.z, vO.x) + uTime * 0.12;
  float lat = asin(clamp(vO.y, -1.0, 1.0));
  float gLon = smoothstep(0.96, 1.0, abs(cos(lon * 9.0)));
  float gLat = smoothstep(0.96, 1.0, abs(cos(lat * 8.0)));
  float lane = floor((lon + 3.1416) / 6.2832 * 18.0);
  float ph = fract(lat / 3.1416 + 0.5 - uTime * 0.35 - hash11(lane) );
  float pulse = exp(-(ph - 0.5) * (ph - 0.5) * 200.0) * gLon;
  float core = pow(facing, 4.0);
  float charge = smoothstep(0.6, 1.4, uHubGlow);
  vec3 c = uVolt * 0.03 + uVolt * rim * 1.1
         + uFlow * (gLon + gLat) * 0.3 * (0.3 + facing)
         + mix(uVolt, vec3(1.0), 0.4) * pulse * 1.2
         + mix(uVolt, vec3(1.0), 0.6 * uFinaleK) * core * (0.05 + charge * 0.9 * uFinaleK);
  gl_FragColor = vec4(c * uHubVis, 1.0);
  ${GLSL_OUT}
}
`;

const quadVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const haloFrag = /* glsl */ `
${COMMON}
${HUB}
varying vec2 vUv;
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  float a = atan(p.y, p.x);
  float rr = r * 3.6; // in orb radii
  float glow = exp(-max(rr - 1.0, 0.0) * 2.2) * 0.5;
  float wash = exp(-rr * 0.7) * 0.12;
  float rays = pow(abs(sin(a * 9.0 + uTime * 0.15) * sin(a * 5.0 - uTime * 0.11)), 5.0) * exp(-rr * 0.45) * 0.4;
  float ring = exp(-(rr - 1.02) * (rr - 1.02) * 300.0) * 0.6;
  float fade = 1.0 - smoothstep(0.8, 1.0, r);
  float outside = smoothstep(0.85, 1.05, rr);
  vec3 c = (mix(uVolt, vec3(1.0), 0.25) * (glow + rays) + mix(uFlow, vec3(1.0), 0.4) * wash) * outside + mix(uVolt, vec3(1.0), uFinaleK) * ring;
  c *= (0.5 + uHubGlow * 0.4 * uFinaleK) * fade * uHubVis * mix(0.6, 1.0, uFinaleK);
  gl_FragColor = vec4(c, 1.0);
  ${GLSL_OUT}
}
`;

const ringVert = /* glsl */ `
${COMMON}
${HUB}
attribute float aRing;
varying float vU;
varying float vRing;
void main() {
  vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  vU = atan(position.y, position.x) / 6.2832 + 0.5;
  vRing = aRing;
}
`;

const ringFrag = /* glsl */ `
${COMMON}
${HUB}
varying float vU;
varying float vRing;
void main() {
  float ph = fract(vU - uTime * (0.12 + vRing * 0.05));
  float arc = exp(-(ph - 0.5) * (ph - 0.5) * 60.0);
  vec3 tc = vRing > 0.5 ? uFlow : uVolt;
  vec3 c = tc * (0.12 + arc * 1.1);
  gl_FragColor = vec4(c * uHubVis * (0.6 + uHubGlow * 0.4), 1.0);
  ${GLSL_OUT}
}
`;

const pylonVert = /* glsl */ `
${COMMON}
${HUB}
attribute float aH; // 0 at the foot, 1 at the orb
varying float vH;
varying float vWorldY;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vWorldY = w.y;
  gl_Position = projectionMatrix * viewMatrix * w;
  vH = aH;
}
`;

const pylonFrag = /* glsl */ `
${COMMON}
${HUB}
uniform float uGroundW;
varying float vH;
varying float vWorldY;
void main() {
  if (vWorldY < uGroundW) discard;
  float ph = fract(vH * 3.0 - uTime * 0.8);
  float pulse = exp(-(ph - 0.5) * (ph - 0.5) * 120.0);
  vec3 c = WIRE * 0.25 + uVolt * pulse * 1.2 + uFlow * vH * 0.2;
  gl_FragColor = vec4(c * uHubVis, 1.0);
  ${GLSL_OUT}
}
`;

const shockFrag = /* glsl */ `
${COMMON}
uniform float uShockR;  // 0..1 expansion
varying vec2 vUv;
void main() {
  if (uShockR <= 0.0 || uShockR >= 1.0) discard;
  // The quad is scaled so the wavefront always sits at r = 0.9.
  float r = length(vUv - 0.5) * 2.0;
  float w = (r - 0.9) * mix(40.0, 14.0, uShockR);
  float ring = exp(-w * w);
  float trail = smoothstep(0.3, 0.9, r) * step(r, 0.9) * 0.18;
  float k = 1.0 - uShockR;
  vec3 c = mix(uVolt, vec3(1.0), 0.3) * (ring * 2.6 + trail) * k;
  gl_FragColor = vec4(c, 1.0);
  ${GLSL_OUT}
}
`;

const flashVert = /* glsl */ `
varying vec2 vP;
void main() {
  vP = position.xy;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}
`;

const flashFrag = /* glsl */ `
${COMMON}
uniform float uFlash;
uniform float uFinaleK;
uniform vec3 uHubNdc; // x, y, aspect
varying vec2 vP;
void main() {
  if (uFlash <= 0.001) discard;
  // Light floods outwards from the hub until it fills the screen.
  float d = length((vP - uHubNdc.xy) * vec2(uHubNdc.z, 1.0));
  float rad = uFlash * 3.4;
  float k = smoothstep(rad, rad - 1.3, d);
  // Pale volt rather than pure white, so the frame never clips to a blank sheet.
  vec3 tint = mix(mix(uVolt, vec3(1.0), 0.6 * uFinaleK), mix(uVolt, uFlow, 0.35), smoothstep(0.0, max(rad, 0.01), d));
  // Comfort mode: a soft volt wash (about a fifth of full brightness), never a white sheet.
  vec3 c = tint * k * (0.6 + uFlash) * 0.45 * mix(0.35, 1.0, uFinaleK);
  gl_FragColor = vec4(c, 1.0);
  ${GLSL_OUT}
}
`;

// ─── Builders ─────────────────────────────────────────────────────────────

interface GridBuild { nodePos: Float32Array; nodeData: Float32Array; linePos: Float32Array; lineProg: Float32Array; lineEdge: Float32Array }

/**
 * A jittered device grid on a z loop. Columns bunch up near the corridor so
 * the valley floor is dense. Edges point away from the camera and towards the
 * centre line, so pulses flow to the hub.
 */
function buildGrid(q: StageContext['quality']): GridBuild {
  const f = q === 'high' ? 1 : q === 'medium' ? 0.65 : 0.35;
  const cols = Math.round(64 * Math.sqrt(f));
  const rows = Math.round(120 * Math.sqrt(f));
  const r = rng(2026);
  const dz = LOOP / rows;
  const xs = new Float32Array(cols * rows);
  const zs = new Float32Array(cols * rows);
  const xAt = (s: number) => 70 * (0.4 * s + 0.6 * s * s * s);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const s = (i / (cols - 1)) * 2 - 1;
      const ds = 2 / (cols - 1);
      const k = j * cols + i;
      xs[k] = xAt(s + (r() - 0.5) * ds * 0.6);
      zs[k] = WRAP_NEAR - (j + 0.5 + (r() - 0.5) * 0.6) * dz;
    }
  }
  const n = cols * rows;
  const nodePos = new Float32Array(n * 3);
  const nodeData = new Float32Array(n * 4);
  for (let k = 0; k < n; k++) {
    nodePos[k * 3] = xs[k];
    nodePos[k * 3 + 2] = zs[k];
    const roll = r();
    nodeData[k * 4] = r();
    nodeData[k * 4 + 1] = (0.7 + r() * 0.8) * (roll > 0.85 ? 1.5 : 1);
    nodeData[k * 4 + 2] = roll > 0.93 ? 2 : roll > 0.85 ? 1 : 0;
  }
  const lp: number[] = [];
  const pr: number[] = [];
  const ed: number[] = [];
  const add = (a: number, b: number) => {
    // a is nearer the camera (or further out); b is towards the hub.
    const phase = r();
    const speed = 0.25 + r() * 0.35;
    const roll = r();
    const c = roll > 0.85 ? 2 : roll > 0.4 ? 1 : 0;
    const mid = (zs[a] + zs[b]) / 2;
    lp.push(xs[a], 0, zs[a], xs[b], 0, zs[b]);
    pr.push(0, 1);
    ed.push(phase, speed, c, mid, phase, speed, c, mid);
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const k = j * cols + i;
      if (j + 1 < rows && r() < 0.62) add(k, k + cols);
      if (i + 1 < cols && r() < 0.5) {
        const s = (i / (cols - 1)) * 2 - 1;
        if (s < 0) add(k, k + 1);
        else add(k + 1, k);
      }
      if (j + 1 < rows && i + 1 < cols && r() < 0.1) add(k, k + cols + 1);
    }
  }
  return { nodePos, nodeData, linePos: new Float32Array(lp), lineProg: new Float32Array(pr), lineEdge: new Float32Array(ed) };
}

// ─── Stage state ──────────────────────────────────────────────────────────

let ctx: StageContext | null = null;
let travel = 0;
let uniforms: Record<string, U<unknown>> = {};
const owned: { dispose(): void }[] = [];
const streamPrev = new Float32Array(STREAMS);
const quirkHit = new Uint8Array(QUIRKS);
const quirkX = new Float32Array(QUIRKS);
let vendors: string[] = [];
let collectLabels: string[] = [];
let quirkLabels: string[] = [];
let facts: string[] = [];
let factsDone = 0;
let collected = 0;
let charge = 0;
let ripNext = 0;
let shockFired = false;
let sparkN = 1;
let hub: Group | null = null;
let rings: InstancedMesh | null = null;
let shock: Mesh | null = null;
let markers: Markers | null = null;
let pills: LabelPills | null = null;
let calm = true;
const pilot = new Pilot();
const ringM = new Matrix4();
const ringQ = new Quaternion();
const ringE = new Euler();
const ringS = new Vector3();
const ringP = new Vector3();
const hubWorld = new Vector3();
const hubNdc = new Vector3();

const stage: Stage = {
  meta,

  enter(c) {
    ctx = c;
    const q = c.quality;
    const low = q === 'low';
    const pal = c.palette;
    calm = c.comfort !== false || c.reduced;
    travel = 0;
    factsDone = 0;
    collected = 0;
    charge = 0;
    ripNext = 0;
    shockFired = false;
    quirkHit.fill(0);
    streamPrev.fill(-1e3);
    pilot.reset();

    vendors = vendorNames();
    collectLabels = vendors.map((v) => `${v} telemetry`);
    quirkLabels = quirkNames();
    const role = c.role;
    const lc = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
    const o0 = amber?.outcomes[0];
    const o2 = amber?.outcomes.find((o) => /restored/i.test(o.label)) ?? amber?.outcomes[1];
    facts = [
      amber && o0 ? `${amber.title}: ${o0.value} ${lc(o0.label)}` : role.highlights[0] ?? role.summary,
      harness?.hook ?? role.highlights[4] ?? role.summary,
      o2 ? `${o2.value} ${lc(o2.label)}` : role.highlights[2] ?? role.summary,
    ];

    const fogC = col(stage.meta.fog.color);
    uniforms = {
      uTime: { value: 0 },
      uTravel: { value: 0 },
      uFog: { value: [stage.meta.fog.near, stage.meta.fog.far] },
      uFogColor: { value: fogC },
      uVolt: { value: col(pal.volt) },
      uFlow: { value: col(pal.flow) },
      uHeat: { value: col(pal.heat) },
      uInk: { value: col(pal.ink) },
      uFade: { value: 0 },
      uDive: { value: 1 },
      uReduced: { value: c.reduced ? 1 : 0 },
      uCalm: { value: calm ? 1 : 0 },
      uDecVolt: { value: col(decor(pal.volt, 0.7, 0.5)) },
      uDecFlow: { value: col(decor(pal.flow, 0.55, 0.6)) },
      uFinaleK: { value: calm ? 0.35 : 1 },
      uBloom: { value: 0 },
      uScale: { value: 1 },
      uRip: { value: Array.from({ length: RIPPLES }, () => new Vector3(0, 0, -1e3)) },
      uShock: { value: new Vector3(0, 0, -1e3) },
      uPower: { value: 0 },
      uRush: { value: 0 },
      uDrainT: { value: new Array<number>(STREAMS).fill(-1) },
      uStream: { value: STREAM_X.map((x, i) => new Vector3(x, -(STREAM_D0 + i * STREAM_GAP), 0)) },
      uPlayer: { value: new Vector3() },
      uHub: { value: new Vector3() },
      uCharge: { value: 0 },
      uConverge: { value: 0 },
      uHitT: { value: new Array<number>(QUIRKS).fill(-1) },
      uHubVis: { value: 0 },
      uHubGlow: { value: 0 },
      uGroundLocal: { value: 0 },
      uGroundW: { value: GROUND },
      uShockR: { value: 0 },
      uFlash: { value: 0 },
      uHubNdc: { value: new Vector3() },
    };
    const U = uniforms;
    const add = { transparent: true, depthWrite: false, blending: AdditiveBlending };
    const mat = (
      vertexShader: string,
      fragmentShader: string,
      extra: Partial<ConstructorParameters<typeof ShaderMaterial>[0]> = {},
      own: Record<string, U<unknown>> = {},
      defines: Record<string, number> = {},
    ) => {
      const m = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { ...U, ...own },
        defines: low ? { LOW: 1, ...defines } : defines,
        ...add,
        ...extra,
      });
      owned.push(m);
      return m;
    };
    const group = new Group();

    // Night sky.
    const skyGeo = new PlaneGeometry(2, 2);
    owned.push(skyGeo);
    const sky = new Mesh(skyGeo, mat(skyVert, skyFrag, { blending: 1 /* Normal */ }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;

    // The grid: power lines, device nodes and a soft glow pass.
    const gb = buildGrid(q);
    const lineGeo = geometry({ position: { data: gb.linePos, size: 3 }, aProg: { data: gb.lineProg, size: 1 }, aEdge: { data: gb.lineEdge, size: 4 } });
    const nodeGeo = geometry({ position: { data: gb.nodePos, size: 3 }, aData: { data: gb.nodeData, size: 4 } });
    owned.push(lineGeo, nodeGeo);
    const lines = new LineSegments(lineGeo, mat(lineVert, lineFrag));
    const nodes = new Points(nodeGeo, mat(nodeVert, nodeFrag));
    lines.frustumCulled = nodes.frustumCulled = false;
    group.add(sky, lines, nodes);
    if (!low) {
      const glow = new Points(nodeGeo, mat(nodeVert, nodeFrag, {}, {}, { GLOW: 1 }));
      glow.frustumCulled = false;
      group.add(glow);
    }

    // Vendor clusters (houses, rooftop panels, home batteries) plus scenery.
    const r = rng(8);
    const boxes: { x: number; y: number; z: number; sx: number; sy: number; sz: number; ry: number; rx: number; kind: number; stream: number }[] = [];
    const cluster = (cx: number, cz: number, stream: number, houses: number) => {
      for (let h = 0; h < houses; h++) {
        const a = (h / houses) * Math.PI * 2 + r() * 0.8;
        const d = 1.6 + r() * 1.2;
        const x = cx + Math.cos(a) * d;
        const z = cz + Math.sin(a) * d * 0.8;
        const w = 1.1 + r() * 0.5;
        const hh = 0.55 + r() * 0.35;
        const ry = (r() - 0.5) * 0.6;
        boxes.push({ x, y: GROUND + hh / 2, z, sx: w, sy: hh, sz: 0.9 + r() * 0.3, ry, rx: 0, kind: 0, stream });
        boxes.push({ x, y: GROUND + hh + 0.12, z: z + 0.05, sx: w * 0.85, sy: 0.05, sz: 0.7, ry, rx: -0.45, kind: 1, stream });
      }
      for (let b = 0; b < 2; b++) {
        boxes.push({ x: cx + (b ? 0.7 : -0.7), y: GROUND + 0.45, z: cz + 1.4, sx: 0.42, sy: 0.9, sz: 0.25, ry: 0, rx: 0, kind: 2, stream });
      }
    };
    for (let s = 0; s < STREAMS; s++) cluster(STREAM_X[s], -(STREAM_D0 + s * STREAM_GAP), s, 3);
    const deco = count(q, 30, 8);
    for (let i = 0; i < deco; i++) {
      const side = i % 2 ? 1 : -1;
      cluster(side * (7 + r() * 22), -(10 + r() * 420), -1, 2);
    }
    const boxGeo = new BoxGeometry(1, 1, 1);
    const kinds = new Float32Array(boxes.length * 4);
    const boxMesh = new InstancedMesh(boxGeo, mat(boxVert, boxFrag, { transparent: false, depthWrite: true, blending: 1 }), boxes.length);
    const m4 = new Matrix4();
    const qq = new Quaternion();
    const ee = new Euler();
    const sv = new Vector3();
    const pv = new Vector3();
    boxes.forEach((b, i) => {
      ee.set(b.rx, b.ry, 0, 'YXZ');
      qq.setFromEuler(ee);
      m4.compose(pv.set(b.x, b.y, b.z), qq, sv.set(b.sx, b.sy, b.sz));
      boxMesh.setMatrixAt(i, m4);
      kinds[i * 4] = b.kind;
      kinds[i * 4 + 1] = b.stream;
      kinds[i * 4 + 2] = r();
    });
    boxGeo.setAttribute('aKind', new InstancedBufferAttribute(kinds, 4));
    boxMesh.frustumCulled = false;
    owned.push(boxGeo, boxMesh);

    // Energy streams: rising particles and a light beam per vendor cluster.
    const per = count(q, 110, 36);
    const sp = new Float32Array(STREAMS * per * 4);
    for (let s = 0; s < STREAMS; s++) {
      for (let k = 0; k < per; k++) {
        const o = (s * per + k) * 4;
        sp[o] = s;
        sp[o + 1] = r() * Math.PI * 2;
        sp[o + 2] = 0.15 + Math.pow(r(), 0.7) * 0.7;
        sp[o + 3] = r();
      }
    }
    const streamGeo = geometry({ position: { data: new Float32Array(STREAMS * per * 3), size: 3 }, aP: { data: sp, size: 4 } });
    owned.push(streamGeo);
    const streamPts = new Points(streamGeo, mat(streamVert, streamFrag));
    streamPts.frustumCulled = false;
    const beamGeo = instanced(new PlaneGeometry(1, 1), STREAMS, {
      aStream: { data: Float32Array.from({ length: STREAMS }, (_, i) => i), size: 1 },
    });
    owned.push(beamGeo);
    const beams = new Mesh(beamGeo, mat(beamVert, beamFrag));
    beams.frustumCulled = false;

    // Vendor quirks: glitching red shards between the streams.
    const shardsPer = count(q, 9, 4);
    const qa = new Float32Array(QUIRKS * shardsPer * 4);
    const qb = new Float32Array(QUIRKS * shardsPer * 4);
    for (let k = 0; k < QUIRKS; k++) {
      const x = (STREAM_X[k] + STREAM_X[k + 1]) / 2;
      const y = QUIRK_Y[k];
      const z = -(STREAM_D0 + (k + 0.5) * STREAM_GAP);
      quirkX[k] = x;
      for (let s = 0; s < shardsPer; s++) {
        const o = (k * shardsPer + s) * 4;
        qa[o] = x;
        qa[o + 1] = y;
        qa[o + 2] = z;
        qa[o + 3] = k;
        const a = r() * Math.PI * 2;
        const d = Math.sqrt(r()) * 0.75;
        qb[o] = Math.cos(a) * d;
        qb[o + 1] = Math.sin(a) * d;
        qb[o + 2] = (r() - 0.5) * 0.6;
        qb[o + 3] = r();
      }
    }
    const shardGeo = instanced(new OctahedronGeometry(0.5, 0), QUIRKS * shardsPer, {
      aQ: { data: qa, size: 4 },
      aQ2: { data: qb, size: 4 },
    });
    owned.push(shardGeo);
    const shards = new Mesh(shardGeo, mat(shardVert, shardFrag));
    shards.frustumCulled = false;
    // Shared interactivity language: stream gates, quirk hazard tape, pills.
    markers = new Markers(STREAMS + QUIRKS, pal, { near: stage.meta.fog.near, far: stage.meta.fog.far * 0.9 }, calm);
    pills = new LabelPills(
      [...vendors.map((text) => ({ text })), ...quirkLabels.map((text) => ({ text, tone: 'bad' as const }))],
      c.renderer,
      pal,
      3,
    );
    owned.push(markers, pills);

    // Collected charge: sparks orbiting the player, each with a short trail.
    sparkN = count(q, 80, 28);
    const sk = new Float32Array(sparkN * 4 * 4);
    for (let i = 0; i < sparkN; i++) {
      const a = r();
      const b = r();
      for (let k = 0; k < 4; k++) {
        const o = (i * 4 + k) * 4;
        sk[o] = i;
        sk[o + 1] = k;
        sk[o + 2] = a;
        sk[o + 3] = b;
      }
    }
    const sparkGeo = geometry({ position: { data: new Float32Array(sparkN * 4 * 3), size: 3 }, aS: { data: sk, size: 4 } });
    owned.push(sparkGeo);
    const sparks = new Points(sparkGeo, mat(sparkVert, sparkFrag, {}, { uN: { value: sparkN } }));
    sparks.frustumCulled = false;
    sparks.renderOrder = 8;

    // The Amber hub: orb, halo, orbit rings, pylon and converging beams.
    hub = new Group();
    const orbGeo = new SphereGeometry(HUB_R, low ? 40 : 64, low ? 28 : 44);
    owned.push(orbGeo);
    const orb = new Mesh(orbGeo, mat(orbVert, orbFrag));
    const haloGeo = new PlaneGeometry(HUB_R * 7.2, HUB_R * 7.2);
    owned.push(haloGeo);
    const halo = new Mesh(haloGeo, mat(quadVert, haloFrag));
    halo.renderOrder = 2;
    const ringGeo = new TorusGeometry(1, 0.006, 6, 200);
    ringGeo.setAttribute('aRing', new InstancedBufferAttribute(new Float32Array([0, 1, 2]), 1));
    owned.push(ringGeo);
    rings = new InstancedMesh(ringGeo, mat(ringVert, ringFrag), 3);
    rings.frustumCulled = false;
    owned.push(rings);

    // Pylon: four tapering legs with cross braces, from the orb to the ground.
    const pl: number[] = [];
    const ph: number[] = [];
    const top = -HUB_R * 0.8;
    const bottom = -80;
    const levels = 16;
    const leg = (t: number) => 1.2 + (1 - t) * 9;
    const corner = (t: number, c4: number): [number, number, number] => {
      const w = leg(t);
      const a = c4 * Math.PI / 2 + Math.PI / 4;
      return [Math.cos(a) * w, bottom + (top - bottom) * t, Math.sin(a) * w];
    };
    for (let l = 0; l < levels; l++) {
      const t0 = l / levels;
      const t1 = (l + 1) / levels;
      for (let c4 = 0; c4 < 4; c4++) {
        const a0 = corner(t0, c4);
        const a1 = corner(t1, c4);
        const b1 = corner(t1, (c4 + 1) % 4);
        const b0 = corner(t0, (c4 + 1) % 4);
        pl.push(...a0, ...a1, ...a1, ...b1, ...a0, ...b1, ...b0, ...a1);
        ph.push(t0, t1, t1, t1, t0, t1, t0, t1);
      }
    }
    // Beams: arcs from the far grid into the orb.
    const nBeams = count(q, 30, 12);
    const segs = 22;
    for (let b = 0; b < nBeams; b++) {
      const ang = (b / nBeams) * Math.PI * 2 + r() * 0.2;
      const rad = 60 + r() * 110;
      const ax = Math.cos(ang) * rad;
      const az = Math.sin(ang) * rad * 0.5 - 20;
      const ay = -14;
      const dir = new Vector3(ax, 0, az).normalize();
      const ex = dir.x * HUB_R * 0.95;
      const ez = dir.z * HUB_R * 0.95;
      const ey = -HUB_R * 0.35;
      const cx = ax * 0.45;
      const cz = az * 0.45;
      const cy = 6 + r() * 14;
      let px = ax;
      let py = ay;
      let pz = az;
      for (let s = 1; s <= segs; s++) {
        const t = s / segs;
        const u = 1 - t;
        const x = u * u * ax + 2 * u * t * cx + t * t * ex;
        const y = u * u * ay + 2 * u * t * cy + t * t * ey;
        const z = u * u * az + 2 * u * t * cz + t * t * ez;
        pl.push(px, py, pz, x, y, z);
        ph.push((s - 1) / segs + b * 0.37, t + b * 0.37);
        px = x;
        py = y;
        pz = z;
      }
    }
    const pylonGeo = geometry({ position: { data: new Float32Array(pl), size: 3 }, aH: { data: new Float32Array(ph), size: 1 } });
    owned.push(pylonGeo);
    const pylon = new LineSegments(pylonGeo, mat(pylonVert, pylonFrag));
    pylon.frustumCulled = false;

    // Hub label: the retailer and its optimiser, from the profile.
    const company = /Amber[\w ]*/.exec(role.company)?.[0]?.trim() ?? 'Amber';
    const smart = amber?.diagram.nodes.find((n) => n.id === 'smartshift');
    const hAtlas = textAtlas([{ text: company.toUpperCase(), sub: smart ? `${smart.label} · ${smart.sub ?? ''}`.toUpperCase() : undefined }], { w: 2048, rowH: 400, spacing: 0.16, glow: 0 });
    const hLabelGeo = new PlaneGeometry(HUB_R * 3.2, HUB_R * 3.2 * 200 / 1024);
    owned.push(hAtlas, hLabelGeo);
    const hLabel = new Mesh(hLabelGeo, mat(quadVert, hubLabelFrag, { blending: NormalBlending, premultipliedAlpha: true }, { uAtlas: { value: hAtlas } }));
    hLabel.renderOrder = 4;
    hLabel.position.set(0, HUB_R * 1.55, 0);

    const shockGeo = new PlaneGeometry(1, 1);
    owned.push(shockGeo);
    shock = new Mesh(shockGeo, mat(quadVert, shockFrag, { depthTest: false }));
    shock.renderOrder = 50;
    shock.frustumCulled = false;

    hub.add(pylon, orb, halo, rings, hLabel);
    group.add(hub, shock);

    const flashGeo = new PlaneGeometry(2, 2);
    owned.push(flashGeo);
    const flash = new Mesh(flashGeo, mat(flashVert, flashFrag, { depthTest: false }));
    flash.frustumCulled = false;
    flash.renderOrder = 100;

    group.add(boxMesh, beams, streamPts, shards, sparks, flash, markers.mesh, pills.mesh);
    const probe = bloomProbe(uniforms.uBloom as U<number>);
    boxMesh.onBeforeRender = sky.onBeforeRender = lines.onBeforeRender = probe;
    c.root.add(group);
  },

  update(t, dt, p) {
    const c = ctx;
    if (!c || !hub || !rings || !shock) return;
    const U = uniforms as Record<string, U<number>>;
    const V = uniforms as Record<string, U<Vector3>>;
    const A = uniforms as Record<string, U<number[]>>;
    const R = uniforms as Record<string, U<Vector3[]>>;
    const conv = clamp01((p - CONVERGE_AT) / (1 - CONVERGE_AT));
    travel += c.speed * dt;
    U.uTime.value = t;
    U.uTravel.value = travel;
    U.uFade.value = smooth(0, 0.7, t);
    const dive = clamp01(1 - t / 1.8);
    U.uDive.value = calm ? dive * 0.4 : dive;
    // The power-up front sweeps out from the start; afterwards everything stays on.
    U.uPower.value = t < 0.35 ? 0 : t < 3.5 ? (t - 0.35) * 90 : 1e6;
    U.uScale.value = pixelScale(c.renderer, c.camera);
    U.uRush.value = smooth(0, 0.6, conv);
    const pos = c.player.pos;
    V.uPlayer.value.copy(pos);

    // Streams: fly through a column to take its vendor's telemetry.
    for (let s = 0; s < STREAMS; s++) {
      const z = travel - (STREAM_D0 + s * STREAM_GAP);
      const prev = streamPrev[s];
      streamPrev[s] = z;
      if (prev < 0 && z >= 0 && A.uDrainT.value[s] < 0 && Math.abs(pos.x - STREAM_X[s]) < 1.0 + c.player.radius) {
        A.uDrainT.value[s] = t;
        collected++;
        const label = collectLabels[s % collectLabels.length];
        c.emit({ type: 'collect', label, points: 100 });
        // Comfort mode: no ripple through the floor.
        if (!calm) {
          const rp = R.uRip.value[ripNext];
          ripNext = (ripNext + 1) % RIPPLES;
          rp.set(STREAM_X[s], -(STREAM_D0 + s * STREAM_GAP), t);
        }
      }
    }
    charge += (collected * (sparkN / STREAMS) - charge) * (1 - Math.exp(-dt * 6));
    U.uCharge.value = charge;

    // Quirks: analytic check of the shard cluster around the player.
    for (let k = 0; k < QUIRKS; k++) {
      if (quirkHit[k]) continue;
      const z = travel - (STREAM_D0 + (k + 0.5) * STREAM_GAP);
      if (Math.abs(z) > 0.9) continue;
      const dx = pos.x - quirkX[k];
      const dy = pos.y - QUIRK_Y[k];
      const rr = 0.85 + c.player.radius;
      if (dx * dx + dy * dy < rr * rr) {
        quirkHit[k] = 1;
        A.uHitT.value[k] = t;
        c.emit({ type: 'hit', label: quirkLabels[k % quirkLabels.length] });
      }
    }

    // Shared signatures: the next streams (gate reticle at the player's height,
    // since only x matters), quirks (hazard tape) and their labels.
    if (markers && pills) {
      const drained = A.uDrainT.value;
      const gy = Math.max(-1.6, Math.min(1.6, pos.y));
      markers.begin(pos);
      pills.begin();
      for (let s = 0; s < STREAMS; s++) {
        const z = travel - (STREAM_D0 + s * STREAM_GAP);
        if (z < -100 || z > 2 || drained[s] >= 0) continue;
        markers.gate(STREAM_X[s], gy, z, 1.0, GOOD, 1, s);
        pills.add(s % vendors.length, STREAM_X[s], gy + 1.55, z, 0.4);
      }
      for (let k = 0; k < QUIRKS; k++) {
        const z = travel - (STREAM_D0 + (k + 0.5) * STREAM_GAP);
        if (z < -100 || z > 2 || quirkHit[k]) continue;
        markers.hazard(quirkX[k], QUIRK_Y[k], z, 0.85, 1, k);
        pills.add(vendors.length + (k % quirkLabels.length), quirkX[k], QUIRK_Y[k] + 1.3, z, 0.36);
      }
      markers.end(t);
      pills.end(c.camera);
    }

    // The hub: far beacon during play, then it rushes in and fills the view.
    const play = smooth(0, CONVERGE_AT, p);
    const approach = smooth(0, 0.62, conv);
    // Comfort mode: the hub stops further out, so it never fills the whole view.
    const hz = -200 + 88 * play + (calm ? 112 - 58 : 112 - 30) * approach;
    const hy = 9 - 6.5 * approach;
    const hs = 1 + 0.25 * approach;
    hub.position.set(0, hy, hz);
    hub.scale.setScalar(hs);
    U.uGroundW.value = GROUND - 30 * dive * dive;
    U.uHubVis.value = smooth(0, 1.2, t) * (0.55 + 0.45 * play);
    U.uHubGlow.value = 0.15 + 0.35 * play + 0.5 * smooth(0.2, 0.6, conv) + 0.5 * smooth(0.62, 0.8, conv) - 0.4 * smooth(0.8, 0.9, conv);
    hubWorld.set(0, hy, hz);
    V.uHub.value.copy(hubWorld);
    U.uConverge.value = smooth(0.04, 0.72, conv);

    // Orbit rings.
    for (let i = 0; i < 3; i++) {
      const rad = HUB_R * (1.35 + i * 0.42);
      ringE.set(RING_TILT[i] + Math.sin(t * 0.3 + i) * 0.08, t * (0.15 + i * 0.07) * (i % 2 ? -1 : 1), 0.35 * i - 0.3);
      ringQ.setFromEuler(ringE);
      ringM.compose(ringP.set(0, 0, 0), ringQ, ringS.set(rad, rad, rad));
      rings.setMatrixAt(i, ringM);
    }
    rings.instanceMatrix.needsUpdate = true;

    // Grid online: shockwave, ripple across the grid and the closing flash.
    const shockAt = 0.76;
    if (!shockFired && conv >= shockAt) {
      shockFired = true;
      if (!calm) V.uShock.value.set(0, hz - travel, t);
      c.emit({ type: 'gate', label: 'Delivered to Amber', points: 100 + collected * 50 });
    }
    const sr = shockFired ? clamp01((conv - shockAt) / (1 - shockAt)) : 0;
    U.uShockR.value = calm ? 0 : sr;
    shock.position.set(0, hy, hz + HUB_R * hs * 1.05);
    shock.scale.setScalar((2 * HUB_R * hs * (1 + sr * 2.6)) / 0.9);
    U.uFlash.value = calm ? smooth(0.62, 1, conv) : smooth(0.8, 1, conv);
    hubNdc.copy(hubWorld).project(c.camera);
    V.uHubNdc.value.set(hubNdc.x, hubNdc.y, c.camera.aspect);

    if (factsDone < FACT_AT.length && p >= FACT_AT[factsDone]) {
      c.emit({ type: 'fact', text: facts[factsDone] });
      factsDone++;
    }
  },


  autopilot(out) {
    const c = ctx;
    if (!c || !uniforms.uDrainT) return false;
    const drained = (uniforms as Record<string, U<number[]>>).uDrainT.value;
    pilot.begin(c.player, c.speed);
    // Streams are full-height columns, so only x matters; keep the current height.
    const y = Math.max(-1.6, Math.min(1.6, c.player.pos.y));
    for (let s = 0; s < STREAMS; s++) {
      if (drained[s] < 0) pilot.goal(STREAM_X[s], y, travel - (STREAM_D0 + s * STREAM_GAP), true);
    }
    for (let k = 0; k < QUIRKS; k++) {
      if (!quirkHit[k]) pilot.sphere(quirkX[k], QUIRK_Y[k], travel - (STREAM_D0 + (k + 0.5) * STREAM_GAP), 0.85);
    }
    return pilot.resolve(out);
  },

  exit() {
    for (const o of owned) o.dispose();
    owned.length = 0;
    ctx?.root.clear();
    ctx = null;
    hub = null;
    rings = null;
    shock = null;
    markers = null;
    pills = null;
    uniforms = {};
  },
};

const hubLabelFrag = /* glsl */ `
${COMMON}
${HUB}
uniform sampler2D uAtlas;
varying vec2 vUv;
void main() {
  // A dark plate with a volt hairline and light text (premultiplied, normal
  // blending), kept below the bloom threshold so it reads against the glow.
  vec2 p = (vUv - 0.5) * vec2(2.0 * ${(1024 / 200).toFixed(3)}, 2.0);
  vec2 q = abs(p) - vec2(${(1024 / 200).toFixed(3)} - 1.0, 0.0);
  float d = length(max(q, 0.0)) - 0.92;
  float plate = 1.0 - smoothstep(-0.02, 0.02, d);
  float line = 1.0 - smoothstep(0.0, 0.05, abs(d + 0.03));
  float t = texture2D(uAtlas, vUv).a;
  float vis = uHubVis * (1.0 - smoothstep(0.6, 1.0, uHubGlow));
  vec3 c = vec3(0.012, 0.018, 0.03) * plate + uVolt * 0.45 * line + uInk * 0.6 * t * plate;
  float a = max(plate * 0.9, line);
  gl_FragColor = vec4(c * vis, a * vis);
  ${GLSL_OUT}
}
`;

export default stage;
