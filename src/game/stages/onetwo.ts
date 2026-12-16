// Stage 5, 2023, OneTwo: "Ticket storm". The player flies down the nave of
// Conductor, a cathedral of DSL code columns, catches incoming tickets and
// routes each one through the matching lane gate: routine tickets left to
// Automate, complex tickets right to Escalate. An operator time
// meter falls over the flight, from the old system to the real result in the
// Conductor V2 case study, however well the player sorts. The code walls and
// the ticket storm overhead are decoration (muted); live tickets carry the
// shared ring and reticle, and while a ticket is carried the matching gate gets
// the gate reticle and the wrong one gets hazard tape.
import {
  AdditiveBlending,
  BoxGeometry,
  Group,
  InstancedBufferAttribute,
  LineSegments,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  type BufferGeometry,
  type CanvasTexture,
  type Material,
  type Vector3,
} from 'three';
import type { Stage, StageContext } from '../contract';
import meta from './onetwo.meta';
import { profile } from '../../data/profile';
import {
  GLSL_OUT,
  GLSL_UTIL,
  clamp01,
  col,
  count,
  finishTexture,
  geometry,
  instanced,
  pixelScale,
  rng,
  smooth,
  type U,
} from './_shared-c/kit';
import { CONDUCTOR } from './_lookups';
import { Pilot } from './_pilot';
import { GLSL_DECOR, GOOD, GOOD_ALT, LabelPills, Markers, bob as goodBob } from './_shared/interactive';

const FLOOR_Y = -4.6;
/** Columns live in a z loop that wraps behind the camera. */
const LOOP = 132;
const WRAP_NEAR = 16;
const TICKETS = 6;
const TICKET_D0 = 42;
const TICKET_GAP = 52;
const GATE_AFTER = 30;
/** Routine (0, automate, left) or complex (1, escalate, right). */
const TYPES = [0, 1, 1, 0, 1, 0];
const TX = [0, 0.9, -1.1, 1.4, -0.6, 1.0];
const TY = [0, 0.5, -0.4, 0.6, -0.5, 0.2];
const GATE_W = 3.9;
const GATE_H = 7.0;
const GATE_BOTTOM = -2.75;
const BURSTS = 4;
const FACT_AT = [0.12, 0.5, 0.88];

const caseStudy = profile.caseStudies.find((c) => c.id === CONDUCTOR.id);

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
uniform float uReduced;
/** Distance of the closing automation wave from the camera, or < 0 when idle. */
uniform float uWave;
/** 1 in comfort mode: calm glyph rain, no execution flashes, no white surges. */
uniform float uCalm;
${GLSL_UTIL}
${GLSL_DECOR}
`;

const columnVert = /* glsl */ `
${COMMON}
attribute vec4 aBox;  // centre x, bottom y, base z, seed
attribute vec3 aSize;
varying vec2 vFace;
varying vec2 vFaceSize;
varying float vCode;
varying float vDepth;
varying float vSeed;
varying float vY;
varying float vFront;

void main() {
  vec3 p = position * aSize;
  float rise = clamp(uTime * 1.3 - aBox.w * 0.7 - 0.05, 0.0, 1.0);
  rise = 1.0 - (1.0 - rise) * (1.0 - rise) * (1.0 - rise);
  p.y += aSize.y * 0.5 + aBox.y - (1.0 - rise) * (aSize.y + 10.0);
  float zc = aBox.z + uTravel;
  zc -= floor((zc - (${WRAP_NEAR.toFixed(1)} - ${LOOP.toFixed(1)})) / ${LOOP.toFixed(1)}) * ${LOOP.toFixed(1)};
  p.x += aBox.x;
  p.z += zc;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vDepth = -mv.z;
  vSeed = aBox.w;
  vY = p.y;
  vec3 n = normal;
  if (abs(n.x) > 0.5) { vFace = vec2(uv.x * aSize.z, uv.y * aSize.y); vFaceSize = aSize.zy; }
  else if (abs(n.z) > 0.5) { vFace = vec2(uv.x * aSize.x, uv.y * aSize.y); vFaceSize = aSize.xy; }
  else { vFace = vec2(uv.x * aSize.x, uv.y * aSize.z); vFaceSize = aSize.xz; }
  // The face that looks into the nave carries the code.
  vCode = step(0.5, -n.x * sign(aBox.x));
  vFront = step(0.5, n.z);
}
`;

const columnFrag = /* glsl */ `
${COMMON}
uniform sampler2D uCode;
varying vec2 vFace;
varying vec2 vFaceSize;
varying float vCode;
varying float vDepth;
varying float vSeed;
varying float vY;
varying float vFront;

void main() {
  vec3 c = vec3(0.003, 0.005, 0.011);
  c += uFlow * 0.05 * exp(-max(vY - ${FLOOR_Y.toFixed(1)}, 0.0) * 0.45);
  float ex = min(vFace.x, vFaceSize.x - vFace.x);
  // max() guards against MSAA extrapolating varyings past the face edge.
  float edge = exp(-max(ex, 0.0) * 26.0);
  if (vCode > 0.5) {
    float scroll = uTime * (0.35 + vSeed * 0.7);
    vec2 cu = vec2((vFace.x - 0.3) / 8.0 + vSeed * 3.0, (vFace.y - scroll) / 8.0 + vSeed * 7.0);
    vec4 tx = texture2D(uCode, cu);
    float inset = step(0.3, vFace.x) * step(0.3, vFaceSize.x - vFace.x);
#ifdef LOW
    float rain = 0.25;
#else
    // Glyph rain: each glyph column has a falling bright head and a fading trail.
    float ci = floor(vFace.x / 0.078);
    float rate = (2.0 + hash11(ci + vSeed * 50.0) * 5.0) * (1.0 - uCalm * 0.7);
    float head = fract(hash11(ci * 1.7 + vSeed * 13.0) - uTime * rate / 24.0) * 24.0;
    float dy = mod(vFace.y - head, 24.0);
    float rain = (exp(-dy * 0.5) * 1.8 + exp(-dy * 6.0) * 1.5) * (1.0 - uCalm * 0.7);
#endif
    // Now and then a line of DSL "executes" and flashes (never in comfort mode).
    float li = floor((vFace.y - scroll) / 0.2);
    float exec = step(0.992, hash21(vec2(li, floor(uTime * 2.5) + vSeed * 31.0))) * (1.0 - max(uReduced * 0.7, uCalm));
    float wv = uWave > 0.0 ? exp(-abs(vDepth - uWave) * 0.3) : 0.0;
    // Decoration: the code is muted so its volt and heat tokens never read as gameplay.
    vec3 code = decor(tx.rgb, 0.55, 0.75);
    c += (code * (0.45 + rain + wv * mix(3.0, 0.8, uCalm)) + exec * tx.a * uInk * 1.1) * inset;
    // Faint scan band sweeping up the wall.
    float band = fract(vFace.y / 30.0 - uTime * 0.12 - vSeed);
    c += uFlow * 0.04 * exp(-(band - 0.5) * (band - 0.5) * 324.0) * inset;
  }
  // Glowing vertical edges, and floor seams on the front faces.
  float wave = uWave > 0.0 ? exp(-abs(vDepth - uWave) * 0.3) : 0.0;
  c += (uFlow * 0.4 + vec3(0.15) + uFlow * wave * mix(1.5, 0.5, uCalm)) * edge;
  if (vFront > 0.5) {
    float seam = abs(fract(vFace.y / 4.0) - 0.5) * 4.0;
    c += uFlow * 0.05 * exp(-seam * 30.0);
  }
  c = mix(c, uFogColor, fogAmt(vDepth, uFog));
  gl_FragColor = vec4(c, 1.0);
  ${GLSL_OUT}
}
`;

const floorVert = /* glsl */ `
${COMMON}
varying vec3 vW;
varying float vDepth;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vW = w.xyz;
  vec4 mv = viewMatrix * w;
  vDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}
`;

const floorFrag = /* glsl */ `
${COMMON}
varying vec3 vW;
varying float vDepth;

float grid(vec2 g, float s) {
  vec2 fw = fwidth(g);
  vec2 d = abs(fract(g / s + 0.5) - 0.5) * s;
  vec2 l = 1.0 - smoothstep(vec2(0.0), fw * 1.2, d);
  vec2 fade = 1.0 - smoothstep(vec2(0.25), vec2(0.9), fw / s * 3.0);
  return max(l.x * fade.x, l.y * fade.y);
}

void main() {
  float wz = vW.z - uTravel;
  vec2 g = vec2(vW.x, wz);
  float ax = abs(vW.x);
  vec3 c = vec3(0.002, 0.004, 0.009);
  c += uFlow * 0.10 * grid(g, 2.0);
  c += uInk * 0.12 * grid(g, 10.0);
  // Lane tint: Automate (left) is cyan, Escalate (right) is volt. Heat is
  // kept for mistakes, as in every other world.
  float lane = (1.0 - smoothstep(3.0, 5.0, ax)) * 0.018;
  c += (vW.x < 0.0 ? uFlow : uVolt) * lane;
  // Corridor rails and the dashed centre divider.
  float fw = fwidth(vW.x);
  float rail = 1.0 - smoothstep(0.0, fw * 1.5 + 0.02, abs(ax - 4.0));
  float centre = 1.0 - smoothstep(0.0, fw * 1.5 + 0.03, ax);
  float dash = step(0.45, fract(wz / 3.0));
  c += uInk * 0.3 * rail + uInk * 0.3 * centre * dash;
  // Data packets travelling towards the player on the rails.
  float pk = fract(wz / 24.0 + uTime * 0.9 * (1.0 - uCalm * 0.6) + step(0.0, vW.x) * 0.5);
  c += decor(uFlow, 0.4, 0.8) * rail * exp(-(pk - 0.5) * (pk - 0.5) * 900.0) * 0.8;
  if (uWave > 0.0) c += uFlow * mix(0.3, 0.1, uCalm) * exp(-abs(vDepth - uWave) * 0.4);
  // Light pools under the code walls.
  c += uFlow * 0.07 * exp(-(ax - 6.4) * (ax - 6.4) * 0.4);
  c = mix(c, uFogColor, fogAmt(vDepth, uFog));
  gl_FragColor = vec4(c * uFade + uFogColor * (1.0 - uFade), 1.0);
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
varying vec2 vP;
void main() {
  float h = vP.y;
  vec3 c = uFogColor;
  c += uFlow * 0.05 * exp(-(h - 0.02) * (h - 0.02) * 16.0) * (1.0 - smoothstep(0.0, 1.0, abs(vP.x)));
  c += vec3(0.01, 0.012, 0.03) * smoothstep(0.0, 1.0, h);
  // Volumetric shafts from above the nave.
  float shaft = pow(abs(sin(vP.x * 5.0 + 0.7)), 18.0) * smoothstep(-0.1, 0.9, h);
  c += uFlow * 0.025 * shaft;
  gl_FragColor = vec4(c, uFade);
  ${GLSL_OUT}
}
`;

const graphVert = /* glsl */ `
${COMMON}
uniform float uScale;
attribute vec4 aInfo; // seq, phase, cycle, type
varying float vLit;
varying float vPacket;
varying float vType;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  float front = mod(uTime * 1.7 + aInfo.y, aInfo.z);
  float d = front - aInfo.x;
  vLit = d > 0.0 ? exp(-d * 0.35) : 0.0;
  vPacket = exp(-d * d * 30.0);
  vType = aInfo.w;
  gl_PointSize = clamp(2.6 * uScale / -mv.z * (1.0 + vPacket * 0.6), 2.0, 48.0);
}
`;

const graphLineFrag = /* glsl */ `
${COMMON}
varying float vLit;
varying float vPacket;
void main() {
  vec3 c = uInk * 0.12 + uFlow * vLit * 0.7 + mix(uFlow, uInk, 0.5) * vPacket * 1.0;
  gl_FragColor = vec4(c * uFade * 0.9, 1.0);
  ${GLSL_OUT}
}
`;

const graphNodeFrag = /* glsl */ `
${COMMON}
varying float vLit;
varying float vPacket;
varying float vType;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  // Step boxes, decision diamonds and round start/end nodes, as in a workflow diagram.
  float d = vType < 0.5 ? max(abs(p.x), abs(p.y) * 1.25)
          : vType < 1.5 ? (abs(p.x) + abs(p.y)) * 0.85
          : length(p);
  if (d > 1.0) discard;
  float rim = smoothstep(0.66, 0.78, d) * (1.0 - smoothstep(0.86, 1.0, d));
  float fill = 1.0 - smoothstep(0.6, 0.66, d);
  vec3 tint = mix(uInk * 0.25, uFlow, clamp(vLit * 1.4, 0.0, 1.0));
  vec3 c = tint * rim * (0.6 + vLit) + uFlow * fill * vLit * 0.35 + mix(uFlow, uInk, 0.5) * vPacket * (fill + rim) * 0.8;
  gl_FragColor = vec4(c * uFade, 1.0);
  ${GLSL_OUT}
}
`;

const glowVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/** Light at the far end of the nave, behind the workflow window. */
const glowFrag = /* glsl */ `
${COMMON}
varying vec2 vUv;
void main() {
  vec2 p = (vUv - vec2(0.5, 32.0 / 120.0)) * vec2(90.0, 120.0);
  float r = length(p * vec2(1.0, 0.7));
  float g = exp(-r * 0.07) * 0.5 + exp(-r * 0.25) * 0.4;
  float beam = exp(-abs(p.x) * 0.35) * smoothstep(-4.0, 16.0, p.y) * exp(-max(p.y, 0.0) * 0.012) * 0.22;
  float horizon = exp(-abs(p.y) * 0.9) * exp(-abs(p.x) * 0.04) * 0.35;
  vec3 c = mix(uFlow, vec3(1.0), 0.35) * (g + beam) + mix(uFlow, uInk, 0.5) * horizon;
  gl_FragColor = vec4(c * uFade, 1.0);
  ${GLSL_OUT}
}
`;

const CARD = /* glsl */ `
float sdBox(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
float sdGear(vec2 p) {
  float a = atan(p.y, p.x);
  float r = length(p);
  float teeth = smoothstep(-0.3, 0.3, sin(a * 8.0));
  return max(r - (0.74 + 0.26 * teeth), 0.34 - r);
}
float sdPerson(vec2 p) {
  float head = length(p - vec2(0.0, 0.42)) - 0.36;
  vec2 b = p - vec2(0.0, -0.95);
  float body = max(length(b * vec2(1.0, 1.15)) - 0.9, -b.y);
  return min(head, body);
}
float fillOf(float d) { return 1.0 - smoothstep(-0.006, 0.006, d); }

vec4 ticketCard(vec2 uv, float type, float glow, float dimText) {
  vec3 tc = type < 0.5 ? uFlow : uVolt;
  vec2 p = (uv - 0.5) * vec2(1.6, 1.0);
  float d = sdBox(p, vec2(0.68, 0.38), 0.07);
  float inside = fillOf(d);
  float border = exp(-abs(d) * 80.0);
  float halo = exp(-max(d, 0.0) * 14.0) * (1.0 - inside);
  vec3 c = mix(vec3(0.01, 0.012, 0.02), tc * 0.16, 0.8) * inside;
  c += tc * 0.4 * inside * step(0.25, p.y);
  vec2 ip = p - vec2(-0.4, -0.07);
  float badge = fillOf(length(ip) - 0.2);
  c += tc * 0.22 * badge;
  float g = type < 0.5 ? sdGear(ip / 0.15) * 0.15 : sdPerson(ip / 0.15) * 0.15;
  c += mix(tc, vec3(1.0), 0.45) * fillOf(g) * 1.4;
  float bars = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float len = 0.46 - fi * 0.12;
    bars += fillOf(sdBox(p - vec2(-0.13 + len * 0.5, 0.08 - fi * 0.13), vec2(len * 0.5, 0.024), 0.024));
  }
  c += uInk * 0.5 * bars * inside * dimText;
  c += tc * border * 1.6 + tc * halo * 0.55;
  c += (tc * 0.6 + 0.4) * glow * (inside * 0.5 + halo * 1.2 + border);
  float a = clamp(inside * 0.94 + border + halo * 0.6, 0.0, 1.0);
  return vec4(c, a);
}
`;

const stormVert = /* glsl */ `
${COMMON}
attribute vec4 aStorm; // x, y, z phase, speed
attribute vec4 aSeed;  // type, phase, scale, spin
varying vec2 vUv;
varying float vType;
varying float vAlpha;
void main() {
  float span = 130.0;
  float z = mod(aStorm.z + uTravel * aStorm.w + uTime * 4.0, span) - (span - 14.0);
  vec3 c = vec3(aStorm.x + sin(uTime * 0.6 + aSeed.y * 6.3) * 0.5, aStorm.y + cos(uTime * 0.45 + aSeed.y * 4.1) * 0.35, z);
  float ang = sin(uTime * aSeed.w + aSeed.y * 6.3) * 0.35;
  vec2 q = position.xy * vec2(1.6, 1.0) * aSeed.z;
  q = mat2(cos(ang), sin(ang), -sin(ang), cos(ang)) * q;
  vec4 mv = modelViewMatrix * vec4(c + vec3(q, 0.0), 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vType = aSeed.x;
  vAlpha = (1.0 - fogAmt(-mv.z, uFog)) * (1.0 - smoothstep(4.0, 10.0, z)) * uFade;
}
`;

const stormFrag = /* glsl */ `
${COMMON}
${CARD}
varying vec2 vUv;
varying float vType;
varying float vAlpha;
void main() {
  vec4 k = ticketCard(vUv, vType, 0.0, 0.6);
  // Decoration: ambient tickets are grey ghosts, so only live tickets look catchable.
  gl_FragColor = vec4(decor(k.rgb, 0.85, 0.5) * k.a * vAlpha * 0.6, 1.0);
  ${GLSL_OUT}
}
`;

const ticketVert = /* glsl */ `
${COMMON}
attribute vec4 aT; // x, y, z, scale
attribute vec4 aS; // type, glow, alpha, tilt
varying vec2 vUv;
varying vec4 vS;
varying float vFog;
void main() {
  float a = aS.w;
  vec2 q = position.xy * vec2(1.6, 1.0) * aT.w;
  q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
  vec4 mv = modelViewMatrix * vec4(aT.xyz + vec3(q, 0.0), 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vS = aS;
  vFog = 1.0 - fogAmt(-mv.z, uFog);
}
`;

const ticketFrag = /* glsl */ `
${COMMON}
${CARD}
varying vec2 vUv;
varying vec4 vS;
varying float vFog;
void main() {
  vec4 k = ticketCard(vUv, vS.x, vS.y, 1.0);
  float a = k.a * vS.z * vFog;
  if (a < 0.003) discard;
  gl_FragColor = vec4(k.rgb, a);
  ${GLSL_OUT}
}
`;

const gateVert = /* glsl */ `
${COMMON}
attribute vec4 aG; // centre x, z offset, type, layer brightness
attribute vec4 aZ; // z, good flash, bad flash, visible
varying vec2 vUv;
varying vec4 vG;
varying vec4 vZ;
varying float vFade;
void main() {
  vec3 p = vec3(position.xy * vec2(${GATE_W.toFixed(2)}, ${GATE_H.toFixed(2)}), 0.0);
  float grow = 1.0 + (1.0 - aG.w) * 0.06;
  p.xy *= grow;
  p.x += aG.x;
  p.y += ${(GATE_BOTTOM + GATE_H / 2).toFixed(3)};
  p.z = aZ.x + aG.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vG = aG;
  vZ = aZ;
  vFade = (1.0 - fogAmt(-mv.z, uFog)) * (1.0 - smoothstep(-0.5, 3.0, p.z)) * aZ.w * uFade;
}
`;

const gateFrag = /* glsl */ `
${COMMON}
${CARD}
varying vec2 vUv;
varying vec4 vG;
varying vec4 vZ;
varying float vFade;
void main() {
  if (vFade < 0.002) discard;
  float type = vG.z;
  vec3 tc = type < 0.5 ? uFlow : uVolt;
  vec2 L = vUv * vec2(${GATE_W.toFixed(2)}, ${GATE_H.toFixed(2)});
  float top = 6.0;
  float inF = step(L.y, top);
  float dx = max(min(L.x, ${GATE_W.toFixed(2)} - L.x), 0.0);
  float dy = min(L.y, top - L.y);
  float d = min(dx, abs(dy));
  float frame = inF * (smoothstep(0.08, 0.04, d) * 1.2 + exp(-d * 5.0) * 0.25);
  float bracket = inF * step(d, 0.17) * step(dx, 0.9) * step(dy, 0.9);
  float di = abs(min(dx, dy) - 0.38);
  float dash = step(0.5, fract((L.x + L.y) * 1.4 - uTime * 1.8));
  float inner = inF * smoothstep(0.035, 0.0, di) * dash * 0.55;
  vec2 ip = (L - vec2(${(GATE_W / 2).toFixed(3)}, 3.0)) / 1.25;
  float ic = type < 0.5 ? sdGear(ip) : sdPerson(ip);
  float icon = inF * (fillOf(ic * 0.2) * 0.07 + exp(-abs(ic) * 22.0) * 0.28);
  // The lane label is a shared pill above the frame (see update()).
  vec3 c = tc * (frame + bracket * 1.4 + inner + icon + inF * 0.035) + vec3(1.0) * bracket * 0.3;
  // Feedback: a volt glow when sorted correctly (a white surge outside comfort
  // mode), slow heat when misrouted.
  float good = vZ.y;
  c += mix(tc, vec3(1.0), 0.5 * (1.0 - uCalm)) * good * (frame * mix(1.5, 0.7, uCalm) + inF * mix(0.25, 0.08, uCalm) + bracket);
  float bad = vZ.z;
  float stat = mix(hash21(floor(L * 9.0) + floor(uTime * 24.0)), 0.6 + 0.2 * sin(uTime * 3.0), max(uReduced, uCalm));
  c += uHeat * bad * inF * (0.15 + stat * 0.5);
  gl_FragColor = vec4(c * vFade * vG.w, 1.0);
  ${GLSL_OUT}
}
`;

const burstVert = /* glsl */ `
${COMMON}
attribute vec4 aB;  // x, y, z, age 0..1
attribute vec4 aB2; // type, size
varying vec2 vUv;
varying vec4 vB;
varying vec4 vB2;
void main() {
  float s = aB2.y * (0.4 + aB.w * 1.6);
  vec4 mv = modelViewMatrix * vec4(aB.xyz + vec3(position.xy * s, 0.0), 1.0);
  gl_Position = projectionMatrix * mv;
  vUv = uv;
  vB = aB;
  vB2 = aB2;
}
`;

const burstFrag = /* glsl */ `
${COMMON}
varying vec2 vUv;
varying vec4 vB;
varying vec4 vB2;
void main() {
  if (vB.w >= 1.0) discard;
  float r = length(vUv - 0.5) * 2.0;
  float w = (r - 0.82) * 14.0;
  float ring = exp(-w * w) + exp(-r * r * 6.0) * 0.4 * (1.0 - vB.w);
  // 0 automate (flow), 1 escalate (volt), 2 misrouted (heat).
  vec3 tc = vB2.x < 0.5 ? uFlow : vB2.x < 1.5 ? uVolt : uHeat;
  float k = (1.0 - vB.w) * (1.0 - vB.w);
  gl_FragColor = vec4(mix(tc, vec3(1.0), 0.3 * (1.0 - uCalm)) * ring * k * mix(1.4, 0.8, uCalm), 1.0);
  ${GLSL_OUT}
}
`;

const meterVert = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

const meterFrag = /* glsl */ `
${COMMON}
uniform sampler2D uAtlas;
uniform float uPct;
uniform float uPulse;
varying vec2 vUv;

float region(vec2 L, vec4 box, vec4 uvr) {
  vec2 q = (L - box.xy) / (box.zw - box.xy);
  if (q.x < 0.0 || q.y < 0.0 || q.x > 1.0 || q.y > 1.0) return 0.0;
  return texture2D(uAtlas, mix(uvr.xy, uvr.zw, q)).a;
}
float digit(vec2 L, vec2 at, float idx) {
  if (idx < 0.0) return 0.0;
  float cw = 80.0 / 1024.0;
  return region(L, vec4(at, at + vec2(0.5, 0.8)), vec4(idx * cw, 0.5, idx * cw + cw, 1.0));
}

void main() {
  vec2 L = vUv * vec2(4.4, 1.8);
  float dx = min(L.x, 4.4 - L.x);
  float dy = min(L.y, 1.8 - L.y);
  float d = min(dx, dy);
  vec3 c = vec3(0.004, 0.008, 0.016);
  float a = 0.7;
  c += uFlow * (smoothstep(0.03, 0.0, d) * 0.7 + step(d, 0.06) * step(dx, 0.4) * step(dy, 0.4) * 1.2);
  // Labels.
  float lab = region(L, vec4(0.2, 1.24, 2.2, 1.62), vec4(0.0, 0.25, 0.5, 0.5));
  float tgt = region(L, vec4(0.2, 0.8, 2.2, 1.1), vec4(0.5, 0.25, 1.0, 0.5));
  c += uInk * lab * 0.9 + uFlow * tgt * 0.9;
  // Percentage, right aligned.
  float n = floor(uPct + 0.5);
  float h = floor(n / 100.0);
  float t = mod(floor(n / 10.0), 10.0);
  float o = mod(n, 10.0);
  float num = digit(L, vec2(2.2, 0.82), h > 0.5 ? 1.0 : -1.0)
            + digit(L, vec2(2.7, 0.82), t)
            + digit(L, vec2(3.2, 0.82), o)
            + digit(L, vec2(3.7, 0.82), 10.0);
  c += mix(uVolt, vec3(1.0), 0.35) * num * (1.0 + uPulse * 0.8);
  // Bar: track, fill, ticks and the target marker.
  float inBar = step(0.2, L.x) * step(L.x, 4.2) * step(0.3, L.y) * step(L.y, 0.52);
  float fx = (L.x - 0.2) / 4.0;
  float fill = inBar * step(fx, uPct / 100.0);
  float tick = inBar * step(abs(fract(fx * 10.0 + 0.5) - 0.5), 0.012);
  float target = step(abs(fx - 0.6), 0.006) * step(0.22, L.y) * step(L.y, 0.62);
  c += uInk * 0.06 * inBar + uVolt * fill * (0.75 + uPulse * 0.6 + 0.15 * sin(fx * 30.0 - uTime * 6.0)) + uInk * tick * 0.25;
  c += uFlow * target * 1.4;
  a = max(a, clamp(num + lab + fill + target, 0.0, 1.0));
  gl_FragColor = vec4(c, a * uFade);
  ${GLSL_OUT}
}
`;

// ─── Content builders ──────────────────────────────────────────────────────

/** Fictional Conductor DSL source for the code walls. */
const DSL = [
  'workflow triage.v2 {',
  '  on ticket.created -> classify(ticket)',
  '  step classify {',
  '    when ticket.kind == "routine" => automate(runbook)',
  '    when ticket.kind == "complex" => escalate(team: "ops")',
  '  }',
  '  retry { max: 3, backoff: "exp" }',
  '}',
  '// routine work goes to the runbook, people get the rest',
  'step automate(runbook) {',
  '  let plan = runbook.match(ticket.signals)',
  '  emit audit.log(plan.id, "auto")',
  '  await plan.execute(timeout: 30s)',
  '}',
  'step escalate(team) {',
  '  assign ticket -> team.oncall',
  '  notify slack("#triage", ticket.summary)',
  '}',
  'rule sla.breach when age > 4h => escalate(team: "l2")',
  'extract fields { amount, account, reason } from ticket.body',
  'validate schema("ticket.v2") else reject("malformed")',
  'route feedback -> viewer.annotate(ticket.id)',
  'emit metrics.ops_time(delta: -0.40)',
  'test "routine ticket is automated" {',
  '  given ticket { kind: "routine" }',
  '  then route == "automate"',
  '}',
  'parallel { fetch.av(ticket), fetch.fv(ticket) }',
  'when confidence < 0.8 => escalate(team: "review")',
  'schedule nightly -> reconcile(queue: "backlog")',
];

function codeTexture(palette: StageContext['palette']): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
  const kw = /^(workflow|on|step|when|retry|let|emit|await|assign|notify|rule|extract|from|validate|else|route|test|given|then|parallel|schedule)$/;
  g.font = 'bold 17px ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  g.textBaseline = 'middle';
  const r = rng(77);
  const lineH = 1024 / 40;
  const charW = g.measureText('M').width;
  for (let i = 0; i < 40; i++) {
    const src = DSL[Math.floor(r() * DSL.length)];
    const y = (i + 0.5) * lineH;
    // A gutter of line numbers, then the tokenised line.
    g.fillStyle = hex(palette.dim);
    g.globalAlpha = 0.45;
    g.fillText(String(100 + Math.floor(r() * 800)).padStart(4, ' '), 8, y);
    g.globalAlpha = 1;
    let x = 8 + charW * 6;
    if (src.trim().startsWith('//')) {
      g.fillStyle = hex(palette.dim);
      g.globalAlpha = 0.7;
      g.fillText(src, x, y);
      g.globalAlpha = 1;
      continue;
    }
    for (const tok of src.split(/(\s+|"[^"]*"|[{}()\[\],.:])/)) {
      if (!tok) continue;
      g.fillStyle = kw.test(tok)
        ? hex(palette.ink)
        : tok.startsWith('"')
          ? hex(palette.flow)
          : /^[-\d]/.test(tok)
            ? hex(palette.heat)
            : /^[{}()\[\],.:=>-]+$/.test(tok)
              ? hex(palette.dim)
              : hex(palette.volt);
      g.fillText(tok, x, y);
      x += g.measureText(tok).width;
    }
  }
  const t = finishTexture(c);
  t.wrapS = t.wrapT = 1000; // RepeatWrapping
  return t;
}

function meterTexture(result: string): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 256;
  const g = c.getContext('2d');
  if (!g) throw new Error('2D canvas unavailable');
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = '700 112px "Inter", "Helvetica Neue", Arial, sans-serif';
  '0123456789%'.split('').forEach((ch, i) => g.fillText(ch, i * 80 + 40, 66));
  g.textAlign = 'left';
  g.font = '600 46px "Inter", "Helvetica Neue", Arial, sans-serif';
  const spaced = (s: string) => s.split('').join(' ');
  // Each label gets half the texture's width.
  g.fillText(spaced('OPERATOR TIME'), 8, 160, 496);
  g.fillText(spaced(result), 520, 160, 496);
  return finishTexture(c);
}

interface GraphBuild { lines: Float32Array; lineInfo: Float32Array; nodes: Float32Array; nodeInfo: Float32Array }

/**
 * A tall workflow DAG at the far end of the nave, like a window of light.
 * Layers stack upwards and edges are routed with elbows, as in a flowchart.
 */
function buildGraphs(): GraphBuild {
  const r = rng(2023);
  const specs = [
    { cx: 0, y0: 3, len: 46, span: 8.4, layers: 10, phase: 0, z: -104 },
    { cx: 0, y0: 52, len: 30, span: 11, layers: 6, phase: 4.5, z: -104 },
  ];
  const lp: number[] = [];
  const li: number[] = [];
  const np: number[] = [];
  const ni: number[] = [];
  for (const s of specs) {
    const z = s.z;
    const cycle = s.layers + 3;
    type N = { x: number; y: number; type: number };
    const layers: N[][] = [];
    for (let l = 0; l < s.layers; l++) {
      const end = l === 0 || l === s.layers - 1;
      const n = end ? 1 : 1 + Math.floor(r() * 3);
      const y = s.y0 + (l * s.len) / (s.layers - 1);
      const row: N[] = [];
      for (let k = 0; k < n; k++) row.push({ x: s.cx + (n === 1 ? 0 : (k / (n - 1) - 0.5) * s.span), y, type: end ? 2 : 0 });
      layers.push(row);
    }
    const edge = (a: N, b: N, l: number) => {
      const ym = (a.y + b.y) / 2;
      const pts = [a.x, a.y, a.x, ym, b.x, ym, b.x, b.y];
      const lens = [Math.abs(ym - a.y), Math.abs(b.x - a.x), Math.abs(b.y - ym)];
      const total = lens[0] + lens[1] + lens[2] || 1;
      let acc = 0;
      for (let k = 0; k < 3; k++) {
        if (lens[k] < 1e-3) continue;
        const s0 = l + acc / total;
        acc += lens[k];
        lp.push(pts[k * 2], pts[k * 2 + 1], z, pts[k * 2 + 2], pts[k * 2 + 3], z);
        li.push(s0, s.phase, cycle, 0, l + acc / total, s.phase, cycle, 0);
      }
    };
    for (let l = 0; l < s.layers - 1; l++) {
      const a = layers[l];
      const b = layers[l + 1];
      const hit = new Set<number>();
      a.forEach((na, ia) => {
        const outs = new Set<number>([Math.min(b.length - 1, Math.round((ia / Math.max(1, a.length - 1)) * (b.length - 1)))]);
        if (b.length > 1 && r() < 0.55) outs.add(Math.floor(r() * b.length));
        if (outs.size > 1) na.type = 1;
        outs.forEach((ib) => {
          hit.add(ib);
          edge(na, b[ib], l);
        });
      });
      b.forEach((nb, ib) => {
        if (!hit.has(ib)) edge(a[Math.min(a.length - 1, ib)], nb, l);
      });
    }
    layers.forEach((row, l) => row.forEach((n) => {
      np.push(n.x, n.y, z);
      ni.push(l, s.phase, cycle, n.type);
    }));
  }
  return { lines: new Float32Array(lp), lineInfo: new Float32Array(li), nodes: new Float32Array(np), nodeInfo: new Float32Array(ni) };
}

// ─── Stage ────────────────────────────────────────────────────────────────

interface Ticket { state: number; x: number; y: number; z: number; s: number; glow: number; alpha: number; tilt: number; age: number; gx: number }

const tickets: Ticket[] = Array.from({ length: TICKETS }, () => ({ state: 0, x: 0, y: 0, z: 0, s: 1, glow: 0, alpha: 0, tilt: 0, age: 0, gx: 0 }));
const gateGood = new Float32Array(TICKETS * 2);
const gateBad = new Float32Array(TICKETS * 2);
const gatePrevZ = new Float32Array(TICKETS);
const bursts = new Float32Array(BURSTS * 2); // age, active
let burstNext = 0;

let ctx: StageContext | null = null;
let travel = 0;
let carrying = -1;
let pulse = 0;
let factsDone = 0;
let waveAt = -1;
const owned: (BufferGeometry | Material | CanvasTexture | { dispose(): void })[] = [];
let uniforms: Record<string, U<unknown>> = {};
let ticketT: InstancedBufferAttribute | null = null;
let ticketS: InstancedBufferAttribute | null = null;
let gateZ: InstancedBufferAttribute | null = null;
let burstA: InstancedBufferAttribute | null = null;
let burstB: InstancedBufferAttribute | null = null;
let facts: string[] = [];
const pilot = new Pilot();
let markers: Markers | null = null;
let pills: LabelPills | null = null;
let calm = true;
/** Pill indices: lane names (good tone), the same in bad tone, then ticket kinds. */
const PILL_LANE = 0;
const PILL_WRONG = 2;
const PILL_TICKET = 4;

const stage: Stage = {
  meta,

  enter(c) {
    ctx = c;
    const q = c.quality;
    const low = q === 'low';
    const pal = c.palette;
    calm = c.comfort !== false || c.reduced;
    travel = 0;
    carrying = -1;
    pilot.reset();
    pulse = 0;
    factsDone = 0;
    waveAt = -1;
    burstNext = 0;
    bursts.fill(0);
    gateGood.fill(0);
    gateBad.fill(0);
    for (let i = 0; i < TICKETS; i++) {
      const tk = tickets[i];
      tk.state = 0;
      tk.glow = 0;
      tk.alpha = 0;
      gatePrevZ[i] = -1e3;
    }

    const role = c.role;
    const outcome = caseStudy?.outcomes.find((o) => CONDUCTOR.outcome.test(o.label)) ?? caseStudy?.outcomes[0];
    const short = caseStudy?.title.split(':')[0] ?? role.company;
    facts = [
      caseStudy?.hook ?? role.summary,
      caseStudy ? `${short}: ${caseStudy.decisions[0]?.chosen ?? caseStudy.approach[0]}` : role.highlights[1] ?? role.summary,
      outcome ? `${short}: ${outcome.value} ${outcome.label.charAt(0).toLowerCase()}${outcome.label.slice(1)}` : role.highlights[0] ?? role.summary,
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
      uScale: { value: 1 },
      uReduced: { value: c.reduced ? 1 : 0 },
      uBloom: { value: 0 },
      uWave: { value: -1 },
      uCalm: { value: calm ? 1 : 0 },
    };
    const U = uniforms;
    const mat = (vertexShader: string, fragmentShader: string, extra: Partial<ConstructorParameters<typeof ShaderMaterial>[0]> = {}, own: Record<string, U<unknown>> = {}) => {
      const m = new ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: { ...U, ...own },
        defines: low ? { LOW: 1 } : {},
        ...extra,
      });
      owned.push(m);
      return m;
    };
    const add = { transparent: true, depthWrite: false, blending: AdditiveBlending };

    // Sky: a far-plane quad that fills only the background.
    const sky = new Mesh(new PlaneGeometry(2, 2), mat(skyVert, skyFrag, { transparent: true, depthWrite: false }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;
    owned.push(sky.geometry);

    // Code columns: two rows per side, wrapping in a z loop.
    const r = rng(5);
    const cols: number[] = [];
    const sizes: number[] = [];
    const rows = low ? [{ face: 5.3, w: [1.4, 2.4], h: [36, 70], d: [5, 8.5], gap: [2.5, 5] }]
      : [
          { face: 5.3, w: [1.4, 2.4], h: [36, 70], d: [5, 8.5], gap: [2.5, 5] },
          { face: 11, w: [3, 6], h: [55, 95], d: [6, 9], gap: [2, 6] },
        ];
    for (const side of [-1, 1]) {
      for (const row of rows) {
        let z = WRAP_NEAR;
        while (z > WRAP_NEAR - LOOP + 4) {
          const d = row.d[0] + r() * (row.d[1] - row.d[0]);
          const w = row.w[0] + r() * (row.w[1] - row.w[0]);
          const h = row.h[0] + r() * (row.h[1] - row.h[0]);
          const face = row.face + r() * 0.9;
          const zc = z - d / 2;
          cols.push(side * (face + w / 2), FLOOR_Y, zc, r());
          sizes.push(w, h, d);
          z -= d + row.gap[0] + r() * (row.gap[1] - row.gap[0]);
        }
      }
    }
    const nCols = cols.length / 4;
    const colGeo = instanced(new BoxGeometry(1, 1, 1), nCols, {
      aBox: { data: new Float32Array(cols), size: 4 },
      aSize: { data: new Float32Array(sizes), size: 3 },
    });
    const code = codeTexture(pal);
    owned.push(colGeo, code);
    const columns = new Mesh(colGeo, mat(columnVert, columnFrag, {}, { uCode: { value: code } }));
    columns.frustumCulled = false;

    // Floor.
    const floorGeo = new PlaneGeometry(170, LOOP, 1, 1);
    owned.push(floorGeo);
    const floor = new Mesh(floorGeo, mat(floorVert, floorFrag));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, FLOOR_Y, WRAP_NEAR - LOOP / 2);
    floor.frustumCulled = false;

    // Workflow graphs on the horizon.
    const gb = buildGraphs();
    const gLineGeo = geometry({ position: { data: gb.lines, size: 3 }, aInfo: { data: gb.lineInfo, size: 4 } });
    const gNodeGeo = geometry({ position: { data: gb.nodes, size: 3 }, aInfo: { data: gb.nodeInfo, size: 4 } });
    owned.push(gLineGeo, gNodeGeo);
    const gLines = new LineSegments(gLineGeo, mat(graphVert, graphLineFrag, add));
    const gNodes = new Points(gNodeGeo, mat(graphVert, graphNodeFrag, add));
    gLines.frustumCulled = gNodes.frustumCulled = false;
    const glowGeo = new PlaneGeometry(90, 120);
    owned.push(glowGeo);
    const glow = new Mesh(glowGeo, mat(glowVert, glowFrag, add));
    glow.position.set(0, 28, -110);
    glow.renderOrder = -5;

    // Ambient ticket storm overhead and beyond the inner columns.
    const nStorm = count(q, 180, 50);
    const sA = new Float32Array(nStorm * 4);
    const sB = new Float32Array(nStorm * 4);
    for (let i = 0; i < nStorm; i++) {
      const nave = r() < 0.6;
      const side = r() < 0.5 ? -1 : 1;
      sA[i * 4] = nave ? (r() * 2 - 1) * 4.4 : side * (8.2 + r() * 2.2);
      sA[i * 4 + 1] = nave ? 3.8 + r() * 6 : -3 + r() * 14;
      sA[i * 4 + 2] = r() * 130;
      sA[i * 4 + 3] = 1.15 + r() * 0.7;
      sB[i * 4] = r() < 0.55 ? 0 : 1;
      sB[i * 4 + 1] = r();
      sB[i * 4 + 2] = 0.55 + r() * 0.6;
      sB[i * 4 + 3] = 0.4 + r() * 1.2;
    }
    const stormGeo = instanced(new PlaneGeometry(1, 1), nStorm, {
      aStorm: { data: sA, size: 4 },
      aSeed: { data: sB, size: 4 },
    });
    owned.push(stormGeo);
    const storm = new Mesh(stormGeo, mat(stormVert, stormFrag, add));
    storm.frustumCulled = false;

    // Gameplay tickets.
    const tGeo = instanced(new PlaneGeometry(1, 1), TICKETS, {
      aT: { data: new Float32Array(TICKETS * 4), size: 4, dynamic: true },
      aS: { data: new Float32Array(TICKETS * 4), size: 4, dynamic: true },
    });
    owned.push(tGeo);
    ticketT = tGeo.getAttribute('aT') as InstancedBufferAttribute;
    ticketS = tGeo.getAttribute('aS') as InstancedBufferAttribute;
    const ticketMesh = new Mesh(tGeo, mat(ticketVert, ticketFrag, { transparent: true, depthWrite: false, blending: NormalBlending }));
    ticketMesh.frustumCulled = false;
    ticketMesh.renderOrder = 5;

    // Gates: per pair, left (automate) and right (escalate), each with a back layer for depth.
    const nGate = TICKETS * 4;
    const gA = new Float32Array(nGate * 4);
    for (let i = 0; i < TICKETS; i++) {
      for (let s = 0; s < 2; s++) {
        for (let l = 0; l < 2; l++) {
          const k = (i * 4 + s * 2 + l) * 4;
          gA[k] = (s === 0 ? -1 : 1) * (GATE_W / 2 + 0.05);
          gA[k + 1] = l === 0 ? 0 : -1.1;
          gA[k + 2] = s;
          gA[k + 3] = l === 0 ? 1 : 0.38;
        }
      }
    }
    const gateGeo = instanced(new PlaneGeometry(1, 1), nGate, {
      aG: { data: gA, size: 4 },
      aZ: { data: new Float32Array(nGate * 4), size: 4, dynamic: true },
    });
    gateZ = gateGeo.getAttribute('aZ') as InstancedBufferAttribute;
    owned.push(gateGeo);
    const gates = new Mesh(gateGeo, mat(gateVert, gateFrag, add));
    gates.frustumCulled = false;
    gates.renderOrder = 4;

    // Catch and sort bursts.
    const bGeo = instanced(new PlaneGeometry(1, 1), BURSTS, {
      aB: { data: new Float32Array(BURSTS * 4).fill(1), size: 4, dynamic: true },
      aB2: { data: new Float32Array(BURSTS * 4), size: 4, dynamic: true },
    });
    burstA = bGeo.getAttribute('aB') as InstancedBufferAttribute;
    burstB = bGeo.getAttribute('aB2') as InstancedBufferAttribute;
    owned.push(bGeo);
    const burstMesh = new Mesh(bGeo, mat(burstVert, burstFrag, add));
    burstMesh.frustumCulled = false;
    burstMesh.renderOrder = 6;

    // Operator time meter, fixed above the nave.
    const meterTex = meterTexture(`V2 VS OLD ${outcome?.value ?? '−40%'}`);
    const meterGeo = new PlaneGeometry(4.4, 1.8);
    owned.push(meterTex, meterGeo);
    const meter = new Mesh(meterGeo, mat(meterVert, meterFrag, { transparent: true, depthWrite: false, depthTest: false }, {
      uAtlas: { value: meterTex },
      uPct: { value: 100 },
      uPulse: { value: 0 },
    }));
    meter.position.set(0, 5.2, -24);
    meter.scale.setScalar(1.25);
    meter.renderOrder = 20;
    uniforms.uPct = (meter.material as ShaderMaterial).uniforms.uPct;
    uniforms.uPulse = (meter.material as ShaderMaterial).uniforms.uPulse;


    // Shared interactivity language: rings, reticles, hazard tape and pills.
    markers = new Markers(TICKETS * 3, pal, { near: stage.meta.fog.near, far: stage.meta.fog.far * 0.9 }, calm);
    pills = new LabelPills(
      [
        { text: 'Automate' },
        { text: 'Escalate' },
        { text: 'Wrong lane', tone: 'bad' },
        { text: 'Wrong lane', tone: 'bad' },
        { text: 'Routine ticket' },
        { text: 'Complex ticket' },
      ],
      c.renderer,
      pal,
      3,
    );
    owned.push(markers, pills);

    const group = new Group();
    group.add(sky, floor, columns, glow, gLines, gNodes, storm, gates, ticketMesh, burstMesh, meter, markers.mesh, pills.mesh);
    c.root.add(group);
  },

  update(t, dt, p) {
    const c = ctx;
    if (!c || !ticketT || !ticketS || !gateZ || !burstA || !burstB) return;
    const U = uniforms as Record<string, U<number>>;
    travel += c.speed * dt;
    U.uTime.value = t;
    U.uTravel.value = travel;
    U.uFade.value = smooth(0, 0.9, t);
    U.uScale.value = pixelScale(c.renderer, c.camera);
    const pos: Vector3 = c.player.pos;
    const k = 1 - Math.exp(-dt * 14);

    // Tickets.
    for (let i = 0; i < TICKETS; i++) {
      const tk = tickets[i];
      const z = travel - (TICKET_D0 + i * TICKET_GAP);
      if (tk.state === 0 && z > -95) {
        tk.state = 1;
        tk.x = TX[i];
        tk.y = TY[i];
        tk.s = 1.25;
        tk.glow = 0;
      }
      if (tk.state === 1) {
        tk.z = z;
        tk.tilt = Math.sin(t * 2 + i) * 0.12;
        tk.alpha = 1;
        tk.y = TY[i] + goodBob(t, i * 1.7, calm);
        if (Math.abs(z) < 3) {
          const dx = pos.x - tk.x;
          const dy = pos.y - tk.y;
          // Generous catch: the card is big and the point is to sort, not to aim.
          if (z > -1.2 && dx * dx + dy * dy < (2.0 + c.player.radius) ** 2 && carrying < 0) {
            tk.state = 2;
            tk.glow = 1;
            carrying = i;
            burst(tk.x, tk.y, 0, TYPES[i], 2.4);
          } else if (z > 1.5) {
            tk.state = 4;
          }
        }
      } else if (tk.state === 2) {
        // Carried: trail just above and behind the pulse.
        tk.x += (pos.x - tk.x) * k;
        tk.y += (pos.y + 1.15 - tk.y) * k;
        tk.z += (pos.z - 0.3 - tk.z) * k;
        tk.s += (0.55 - tk.s) * k;
        tk.tilt = Math.sin(t * 5) * 0.08 + (pos.x - tk.x) * -0.15;
      } else if (tk.state === 3) {
        // Delivered: fly into the gate and vanish.
        tk.age += dt;
        tk.x += (tk.gx - tk.x) * k;
        tk.z -= dt * 6;
        tk.s *= 1 - dt * 3;
        tk.alpha = clamp01(1 - tk.age * 2.5);
        if (tk.age > 0.5) tk.state = 5;
      } else if (tk.state === 4) {
        tk.z = z;
        tk.alpha = clamp01(1 - (z - 1.5) / 4);
        if (z > 10) tk.state = 5;
      }
      tk.glow = Math.max(0, tk.glow - dt * 2.2);
      const vis = tk.state >= 1 && tk.state <= 4;
      const o = i * 4;
      const ta = ticketT.array as Float32Array;
      const sa = ticketS.array as Float32Array;
      ta[o] = tk.x;
      ta[o + 1] = tk.y;
      ta[o + 2] = tk.z;
      ta[o + 3] = vis ? tk.s : 0;
      sa[o] = TYPES[i];
      sa[o + 1] = tk.glow + (tk.state === 2 ? 0.25 + Math.sin(t * 8) * 0.1 : 0);
      sa[o + 2] = tk.alpha;
      sa[o + 3] = tk.tilt;
    }
    ticketT.needsUpdate = true;
    ticketS.needsUpdate = true;

    // Gates.
    const za = gateZ.array as Float32Array;
    for (let i = 0; i < TICKETS; i++) {
      const z = travel - (TICKET_D0 + i * TICKET_GAP + GATE_AFTER);
      const prev = gatePrevZ[i];
      gatePrevZ[i] = z;
      if (prev < 0 && z >= 0) {
        const side = pos.x < 0 ? 0 : 1;
        if (carrying >= 0) {
          const tk = tickets[carrying];
          const type = TYPES[carrying];
          tk.state = 3;
          tk.age = 0;
          tk.gx = side === 0 ? -2 : 2;
          if (type === side) {
            gateGood[i * 2 + side] = 1;
            pulse = 1;
            c.emit({ type: 'gate', label: side === 0 ? 'Automated' : 'Escalated', points: 150 });
            burst(pos.x, pos.y, 0.2, side, 4.5);
          } else {
            gateBad[i * 2 + side] = 1;
            c.emit({ type: 'hit', label: 'Misrouted' });
            burst(pos.x, pos.y, 0.2, 2, 3.2);
          }
          carrying = -1;
        }
      }
      for (let s = 0; s < 2; s++) {
        gateGood[i * 2 + s] = Math.max(0, gateGood[i * 2 + s] - dt * 2.5);
        gateBad[i * 2 + s] = Math.max(0, gateBad[i * 2 + s] - dt * 2);
        for (let l = 0; l < 2; l++) {
          const o = (i * 4 + s * 2 + l) * 4;
          za[o] = z;
          za[o + 1] = gateGood[i * 2 + s];
          za[o + 2] = gateBad[i * 2 + s];
          // While a ticket is carried, the wrong gate dims so the right one stands out.
          const focus = carrying >= 0 && TYPES[carrying] !== s ? 0.45 : 1;
          za[o + 3] = z > -110 && z < 8 ? focus : 0;
        }
      }
    }
    gateZ.needsUpdate = true;

    // Shared signatures: live tickets (good, tethered while carried), and the
    // next gate pair (good for the matching lane, bad for the wrong one).
    if (markers && pills) {
      markers.begin(pos);
      pills.begin();
      for (let i = 0; i < TICKETS; i++) {
        const tk = tickets[i];
        if (tk.state === 1 && tk.z > -95) {
          markers.good(tk.x, tk.y, tk.z, 1.05 * tk.s, TYPES[i] === 0 ? GOOD_ALT : GOOD, 1, i);
          pills.add(PILL_TICKET + TYPES[i], tk.x, tk.y + 0.8 * tk.s, tk.z, 0.36);
        } else if (tk.state === 2) {
          markers.tether(tk.x, tk.y, tk.z, TYPES[i] === 0 ? GOOD_ALT : GOOD, 0.8);
        }
      }
      for (let i = 0; i < TICKETS; i++) {
        const z = travel - (TICKET_D0 + i * TICKET_GAP + GATE_AFTER);
        if (z < -100 || z > 1) continue;
        const gy = GATE_BOTTOM + 3.0;
        for (let sd = 0; sd < 2; sd++) {
          const gx = (sd === 0 ? -1 : 1) * (GATE_W / 2 + 0.05);
          const wrong = carrying >= 0 && TYPES[carrying] !== sd;
          if (carrying >= 0) {
            if (wrong) markers.hazard(gx, gy, z, 1.2, 0.9, sd);
            else markers.gate(gx, gy, z, 1.55, sd === 0 ? GOOD_ALT : GOOD, 1, sd);
          }
          pills.add(wrong ? PILL_WRONG + sd : PILL_LANE + sd, gx, GATE_BOTTOM + 6.15, z, 0.42);
        }
        break;
      }
      markers.end(t);
      pills.end(c.camera);
    }

    // Bursts.
    const ba = burstA.array as Float32Array;
    for (let i = 0; i < BURSTS; i++) {
      if (bursts[i * 2 + 1] < 0.5) continue;
      bursts[i * 2] += dt * 1.8;
      ba[i * 4 + 3] = Math.min(1, bursts[i * 2]);
      if (bursts[i * 2] >= 1) bursts[i * 2 + 1] = 0;
    }
    burstA.needsUpdate = true;

    // Meter: falls with the flight, not with each sort, because the result compares
    // the whole new system with the old one. Sorts only make it pulse.
    const goal = 100 - 40 * clamp01(p / 0.86);
    U.uPct.value += (goal - U.uPct.value) * (1 - Math.exp(-dt * 5));
    pulse = Math.max(0, pulse - dt * 1.6);
    U.uPulse.value = c.reduced ? pulse * 0.4 : pulse;

    // Facts: the hook, the key design decision, then the measured outcome.
    if (factsDone < FACT_AT.length && p >= FACT_AT[factsDone]) {
      c.emit({ type: 'fact', text: facts[factsDone] });
      factsDone++;
      if (factsDone === FACT_AT.length) waveAt = t;
    }
    // The closing wave: automation sweeps down the nave with the final fact.
    U.uWave.value = waveAt >= 0 && t - waveAt < 3 ? (t - waveAt) * 45 + 2 : -1;
  },


  autopilot(out) {
    const c = ctx;
    if (!c) return false;
    pilot.begin(c.player, c.speed);
    if (carrying >= 0) {
      // Carry the ticket through its lane: routine left, complex right.
      const z = travel - (TICKET_D0 + carrying * TICKET_GAP + GATE_AFTER);
      pilot.goal(TYPES[carrying] === 0 ? -GATE_W * 0.6 : GATE_W * 0.6, 0, z, true);
    } else {
      for (let i = 0; i < TICKETS; i++) if (tickets[i].state === 1) pilot.goal(tickets[i].x, tickets[i].y, tickets[i].z, true);
    }
    return pilot.resolve(out);
  },

  exit() {
    for (const o of owned) o.dispose();
    owned.length = 0;
    ctx?.root.clear();
    ctx = null;
    ticketT = ticketS = gateZ = burstA = burstB = null;
    markers = null;
    pills = null;
    uniforms = {};
  },
};

function burst(x: number, y: number, z: number, type: number, size: number) {
  if (!burstA || !burstB) return;
  const i = burstNext;
  burstNext = (burstNext + 1) % BURSTS;
  const a = burstA.array as Float32Array;
  const b = burstB.array as Float32Array;
  a[i * 4] = x;
  a[i * 4 + 1] = y;
  a[i * 4 + 2] = z;
  a[i * 4 + 3] = 0;
  b[i * 4] = type;
  b[i * 4 + 1] = size;
  bursts[i * 2] = 0;
  bursts[i * 2 + 1] = 1;
  burstB.needsUpdate = true;
}

export default stage;
