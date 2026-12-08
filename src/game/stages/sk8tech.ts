// Stage 1, SK8Tech (2015): "Neon boot city". The player bursts out of the dark
// into a wireframe city that boots up around them: edge-lit towers rise out of
// the grid as they approach, a scrolling grid floor carries data packets, and a
// giant power glyph sits on the horizon. Mechanic: collect glowing component
// tokens labelled with the role's real stack, strung along sinuous trails. Near
// the end a few "jQuery spaghetti" tangles teach dodging.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Euler,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  ShaderMaterial,
  TorusGeometry,
  TorusKnotGeometry,
  Vector3,
  BoxGeometry,
  type Texture,
} from 'three';
import { BOUNDS, DESPAWN_Z, SPAWN_Z, type Stage, type StageContext } from '../contract';
import meta from './sk8tech.meta';
import {
  Bin,
  GLSL_FOG_FRAG,
  GLSL_FOG_VERT,
  GLSL_HASH,
  GLSL_OUT,
  HIDDEN,
  makeFogUniforms,
  makeLabelAtlas,
  rng,
  Sparks,
  syncFog,
  type FogUniforms,
  type LabelAtlas,
} from './_shared-a/kit';
import { Pilot } from './_pilot';


const FALLBACK_STACK = ['AngularJS', 'React', 'Node.js', 'MongoDB'];
const HAZARD_LABEL = 'jQuery spaghetti';

const FLOOR_Y = -3.4;
const Z_MIN = -150;
const SPAN = 166; // world wraps from Z_MIN to Z_MIN + SPAN (= +16, behind the camera)
const MAX_TOK = 56;
const MAX_HAZ = 6;
const TOKEN_R = 0.36;
const HAZ_R = 0.8;
const SPACING = 4.2;

// ---------------------------------------------------------------- shaders

const BUILDING_VERT = /* glsl */ `
attribute vec4 aBox;   // x, z0, width, depth
attribute vec4 aMeta;  // height, seed, tint, baseY (> -50 marks a bridge)
uniform float uTravel;
uniform float uFloorY;
varying vec3 vLocal;
varying vec3 vScale;
varying float vSeed;
varying float vTint;
varying float vZ;
varying float vWorldY;
${GLSL_FOG_VERT}
void main() {
  float z = mod(aBox.y + uTravel - ${Z_MIN.toFixed(1)}, ${SPAN.toFixed(1)}) + ${Z_MIN.toFixed(1)};
  // The city boots up: towers grow out of the grid as they come out of the fog.
  float rise = smoothstep(-128.0, -58.0, z);
  bool bridge = aMeta.w > -50.0;
  float h = bridge ? aMeta.x : aMeta.x * mix(0.03, 1.0, rise * rise * (3.0 - 2.0 * rise));
  float w = bridge ? aBox.z * mix(0.05, 1.0, rise) : aBox.z;
  vec3 scale = vec3(w, h, aBox.w);
  vec3 p = position * scale;
  p.y += (bridge ? aMeta.w : uFloorY) + h * 0.5;
  p.x += aBox.x;
  p.z += z;
  vLocal = position;
  vScale = scale;
  vSeed = aMeta.y;
  vTint = aMeta.z;
  vZ = z;
  vWorldY = p.y;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const BUILDING_FRAG = /* glsl */ `
uniform float uTime;
uniform float uBoot;
uniform float uFlicker;
uniform vec3 uCyan;
uniform vec3 uVolt;
uniform vec3 uInk;
varying vec3 vLocal;
varying vec3 vScale;
varying float vSeed;
varying float vTint;
varying float vZ;
varying float vWorldY;
${GLSL_FOG_FRAG}
${GLSL_HASH}
void main() {
  vec3 lp = vLocal * vScale;
  vec3 d = (0.5 - abs(vLocal)) * vScale;
  float mn = min(d.x, min(d.y, d.z));
  float mx = max(d.x, max(d.y, d.z));
  float mid = d.x + d.y + d.z - mn - mx; // distance to the nearest edge on this face
  float aa = fwidth(mid) * 1.2 + 0.004;
  float edge = 1.0 - smoothstep(0.03, 0.03 + aa, mid);
  float halo = exp(-mid * 14.0) * 0.2;
  vec3 tint = vTint < 0.5 ? uCyan : (vTint < 1.5 ? uVolt : uInk);
  vec3 col = vec3(0.004, 0.009, 0.024);
  bool top = d.y <= mn + 1e-4;
#ifndef LOW
  if (!top) {
    vec2 fc = d.x <= mn + 1e-4 ? lp.zy : lp.xy;
    vec2 cellSize = vec2(0.6, 0.85);
    vec2 cell = floor(fc / cellSize);
    vec2 f = fract(fc / cellSize);
    float win = step(0.2, f.x) * step(f.x, 0.8) * step(0.3, f.y) * step(f.y, 0.7);
    float h = hash21(cell + vSeed * 37.0);
    float lit = step(0.7, h);
    float blink = 1.0 - uFlicker * step(0.995, hash11(floor(uTime * 3.0) + h * 91.0));
    col += mix(tint, uInk, 0.25) * win * lit * (0.05 + 0.14 * fract(h * 13.0)) * blink;
  }
  // A slow scan band climbs each tower.
  float sweep = pow(max(0.0, sin(vWorldY * 0.35 - uTime * 2.2 + vSeed * 6.283)), 30.0);
  col += tint * sweep * 0.22;
#endif
  // Static CRT scanlines.
  col *= 0.82 + 0.18 * sin(gl_FragCoord.y * 1.7);
  float drop = uFlicker * step(0.988, hash11(floor(uTime * 16.0) + vSeed * 97.0));
  float topBoost = top ? 1.35 : 1.0;
  col += tint * (edge * 0.8 * topBoost + halo) * (1.0 - 0.75 * drop);
  // Boot wave: the city is revealed from the player outwards, with a bright front.
  float front = uBoot * 175.0;
  float dist = -vZ;
  float rv = smoothstep(front, front - 10.0, dist);
  col *= rv;
  col += uVolt * (edge + halo) * exp(-abs(dist - front) * 0.22) * (1.0 - uBoot) * 1.5;
  col = mix(col, uFogColor, fogAmount());
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

const FLOOR_VERT = /* glsl */ `
varying vec3 vWorld;
${GLSL_FOG_VERT}
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  vec4 mv = viewMatrix * wp;
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const FLOOR_FRAG = /* glsl */ `
uniform float uTravel;
uniform float uTime;
uniform float uBoot;
uniform vec3 uCyan;
uniform vec3 uVolt;
varying vec3 vWorld;
${GLSL_FOG_FRAG}
${GLSL_HASH}
float gridLine(float c, float width) {
  float d = abs(fract(c - 0.5) - 0.5) / max(fwidth(c), 1e-4);
  return 1.0 - min(d / width, 1.0);
}
void main() {
  float x = vWorld.x;
  float z = vWorld.z - uTravel;
  float depth = vFogDepth;
  float minor = max(gridLine(x / 2.0, 0.9), gridLine(z / 2.0, 0.9));
  float majX = gridLine(x / 8.0, 1.4);
  float major = max(majX, gridLine(z / 8.0, 1.4));
  vec3 col = vec3(0.003, 0.006, 0.016);
  // Fake reflection: a soft sheen that brightens towards the horizon.
  col += uCyan * 0.03 * smoothstep(20.0, 95.0, depth);
  col += uCyan * minor * 0.16;
  col += mix(uCyan, uVolt, 0.35) * major * 0.35;
  // Volt rails along the corridor edges.
  float rail = exp(-abs(abs(x) - 4.7) * (6.0 - depth * 0.04));
  col += uVolt * rail * 0.7;
  // Data packets racing along the major lines.
  float lane = floor(x / 8.0 + 0.5);
  float pk = fract(z * 0.03 - uTime * 0.55 + hash11(lane + 3.0) * 7.0);
  col += mix(uVolt, uCyan, step(0.5, hash11(lane))) * majX * smoothstep(0.9, 1.0, pk) * 2.2;
  // Boot reveal: a wavefront sweeps out from the player.
  float front = uBoot * 175.0;
  float dist = -vWorld.z;
  col *= smoothstep(front, front - 12.0, dist);
  col += uVolt * (major + 0.15) * exp(-abs(dist - front) * 0.18) * (1.0 - uBoot) * 2.0;
  col = mix(col, uFogColor, fogAmount());
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

const SKY_FRAG = /* glsl */ `
uniform float uTime;
uniform float uBoot;
uniform float uFlicker;
uniform float uHorizon;
uniform vec3 uCyan;
uniform vec3 uVolt;
varying vec3 vWorld;
${GLSL_HASH}
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a, ba = b - a;
  float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
  return length(pa - ba * h);
}
void main() {
  vec2 p = vWorld.xy;
  float above = p.y - uHorizon;
  vec3 col = vec3(0.0);
  // Horizon glow.
  col += uCyan * exp(-max(above, 0.0) * 0.12) * 0.1;
  col += mix(uCyan, uVolt, 0.4) * exp(-abs(above) * 0.9) * 0.1;
  // A giant power glyph rising from the horizon: the machine booting.
  vec2 c = vec2(0.0, uHorizon + 9.0);
  vec2 q = p - c;
  float R = 24.0;
  float ang = atan(q.x, q.y);              // 0 at the top
  float drawn = step((ang + 3.14159) / 6.28318, uBoot);
  float gap = smoothstep(0.52, 0.6, abs(ang));
  float dRing = abs(length(q) - R) + (1.0 - gap * drawn) * 100.0;
  float dBar = sdSeg(q, vec2(0.0, R * 0.08), vec2(0.0, R * 1.02)) + (1.0 - step(0.6, uBoot)) * 100.0;
  float dd = min(dRing, dBar);
  float stroke = smoothstep(1.5, 0.6, dd);
  float glow = exp(-dd * 0.16) * 0.35 + exp(-dd * 0.04) * 0.12;
  // Sliced lower half, slits drifting down.
  float slit = 1.0;
  if (q.y < 4.0) {
    float k = (4.0 - q.y) / (R + 4.0);
    slit = step(k * 0.55, fract(q.y * 0.16 + uTime * 0.35 * (1.0 - uFlicker * 0.0)));
  }
  vec3 gcol = mix(uCyan, uVolt, smoothstep(-R, R, q.y));
  float pulse = 0.85 + 0.15 * sin(uTime * 2.0);
  col += gcol * (stroke * 0.9 + glow * 0.3) * slit * pulse * 0.4;
  // Pixel stars.
  vec2 cell = floor(p / 5.0);
  float h = hash21(cell);
  vec2 f = fract(p / 5.0) - 0.5;
  float star = smoothstep(0.08, 0.0, length(f)) * step(0.82, h) * smoothstep(0.0, 20.0, above);
  float tw = 1.0 - uFlicker * 0.6 * step(0.5, fract(h * 17.0 + uTime * 0.7));
  col += mix(uCyan, vec3(1.0), 0.4) * star * 0.5 * tw;
  col *= smoothstep(0.0, 0.25, uBoot);
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

const STREAK_VERT = /* glsl */ `
attribute vec4 aS;  // x, y, z0, length
attribute vec2 aS2; // width, speed multiplier
uniform float uTravel;
varying float vV;
varying float vTint;
${GLSL_FOG_VERT}
void main() {
  float z = mod(aS.z + uTravel * aS2.y - ${Z_MIN.toFixed(1)}, ${SPAN.toFixed(1)}) + ${Z_MIN.toFixed(1)};
  vec3 p = vec3(position.x * aS2.x + aS.x, position.y * aS2.x + aS.y, position.z * aS.w + z);
  vV = uv.y;
  vTint = fract(aS.w * 7.13);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const STREAK_FRAG = /* glsl */ `
uniform vec3 uCyan;
uniform vec3 uVolt;
uniform float uBoot;
varying float vV;
varying float vTint;
${GLSL_FOG_FRAG}
void main() {
  float a = (1.0 - vV) * (1.0 - vV);
  vec3 col = mix(uCyan, uVolt, step(0.75, vTint)) * a * 0.7 * uBoot;
  col *= 1.0 - fogAmount();
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

const ORB_VERT = /* glsl */ `
attribute vec3 aCol;
varying vec3 vN;
varying vec3 vV;
varying vec3 vCol;
varying float vY;
${GLSL_FOG_VERT}
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 mv = viewMatrix * m * vec4(position, 1.0);
  vN = normalize(mat3(viewMatrix) * mat3(m) * normal);
  vV = normalize(-mv.xyz);
  vCol = aCol;
  vY = position.y;
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const ORB_FRAG = /* glsl */ `
uniform float uTime;
varying vec3 vN;
varying vec3 vV;
varying vec3 vCol;
varying float vY;
${GLSL_FOG_FRAG}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float rim = 1.0 - ndv;
  vec3 col = mix(mix(vCol, vec3(1.0), 0.55) * 0.95, vCol * 1.5, smoothstep(0.1, 0.85, rim));
  // Circuit bands sliding over the surface.
  float band = smoothstep(0.85, 1.0, sin(vY * 26.0 - uTime * 5.0));
  col += vCol * band * 0.6 * ndv;
  col = mix(col, uFogColor, fogAmount());
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

const ADD_VERT = /* glsl */ `
attribute vec3 aCol;
varying vec3 vCol;
varying vec2 vUv;
varying float vInstScale;
${GLSL_FOG_VERT}
void main() {
  vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  vCol = aCol;
  vUv = uv;
  vInstScale = length(instanceMatrix[0].xyz);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const HALO_FRAG = /* glsl */ `
varying vec3 vCol;
varying vec2 vUv;
${GLSL_FOG_FRAG}
void main() {
  float r = length(vUv - 0.5) * 2.0;
  float a = exp(-r * r * 5.0) * 0.4 + exp(-r * 9.0) * 0.45;
  a *= smoothstep(1.0, 0.7, r);
  gl_FragColor = vec4(vCol * a * (1.0 - fogAmount()), 1.0);
  ${GLSL_OUT}
}`;

const RING_FRAG = /* glsl */ `
uniform float uAlpha;
varying vec3 vCol;
varying vec2 vUv;
${GLSL_FOG_FRAG}
void main() {
  gl_FragColor = vec4(vCol * 1.4 * uAlpha * (1.0 - fogAmount()), 1.0);
  ${GLSL_OUT}
}`;

const SHOCK_FRAG = /* glsl */ `
varying vec3 vCol;
varying vec2 vUv;
varying float vInstScale;
${GLSL_FOG_FRAG}
void main() {
  float k = clamp((vInstScale - 0.4) / 1.4, 0.0, 1.0);
  float a = (1.0 - k) * (1.0 - k);
  gl_FragColor = vec4(vCol * 1.6 * a * (1.0 - fogAmount()), 1.0);
  ${GLSL_OUT}
}`;

const LABEL_VERT = /* glsl */ `
attribute vec3 aCol;
attribute vec4 aRect;
varying vec3 vCol;
varying vec2 vUv;
${GLSL_FOG_VERT}
void main() {
  vec4 mv = viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0);
  vCol = aCol;
  vUv = mix(aRect.xy, aRect.zw, uv);
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const LABEL_FRAG = /* glsl */ `
uniform sampler2D uMap;
varying vec3 vCol;
varying vec2 vUv;
${GLSL_FOG_FRAG}
void main() {
  vec4 t = texture2D(uMap, vUv);
  float f = 1.0 - smoothstep(uFogNear * 0.6, uFogFar * 0.62, vFogDepth);
  vec3 col = mix(vCol, vec3(1.0), 0.35 * t.r) * t.rgb;
  gl_FragColor = vec4(col, t.a * f);
  if (gl_FragColor.a < 0.01) discard;
  ${GLSL_OUT}
}`;

const KNOT_VERT = /* glsl */ `
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${GLSL_FOG_VERT}
void main() {
  mat4 m = modelMatrix * instanceMatrix;
  vec4 mv = viewMatrix * m * vec4(position, 1.0);
  vN = normalize(mat3(viewMatrix) * mat3(m) * normal);
  vV = normalize(-mv.xyz);
  vUv = uv;
  vFogDepth = -mv.z;
  gl_Position = projectionMatrix * mv;
}`;

const KNOT_FRAG = /* glsl */ `
uniform float uTime;
uniform vec3 uHeat;
varying vec2 vUv;
varying vec3 vN;
varying vec3 vV;
${GLSL_FOG_FRAG}
void main() {
  float ndv = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
  float stripe = smoothstep(0.4, 0.6, fract(vUv.x * 18.0 - uTime * 1.6));
  vec3 hot = mix(uHeat, vec3(1.0, 0.86, 0.4), 0.55);
  vec3 col = mix(uHeat * 0.45, hot * 1.5, stripe) * (0.45 + 0.75 * ndv);
  col += uHeat * (1.0 - ndv) * (1.0 - ndv) * 1.2;
  col = mix(col, uFogColor, fogAmount());
  gl_FragColor = vec4(col, 1.0);
  ${GLSL_OUT}
}`;

// ---------------------------------------------------------------- state

interface Spawn {
  t: number;
  kind: number[]; // 0 token, 1 hazard
  x: number[];
  y: number[];
  dz: number[];
}

let ctx: StageContext | null = null;
const bin = new Bin();
let U: ({ [k: string]: { value: unknown } } & FogUniforms) | null = null;
let travel = 0;
let schedule: Spawn[] = [];
let nextSpawn = 0;
let labels: string[] = [];
let stackCount = 0;
let labelCursor = 0;
let atlas: LabelAtlas | null = null;
let facts: string[] = [];
let factsDone = 0;

let orbs: InstancedMesh | null = null;
let rings: InstancedMesh | null = null;
let halos: InstancedMesh | null = null;
let tags: InstancedMesh | null = null;
let knots: InstancedMesh | null = null;
let shocks: InstancedMesh | null = null;
let sparks: Sparks | null = null;

// Tokens and hazards live in flat typed arrays.
const tokX = new Float32Array(MAX_TOK);
const tokY = new Float32Array(MAX_TOK);
const tokZ = new Float32Array(MAX_TOK);
const tokPh = new Float32Array(MAX_TOK);
const tokLabel = new Int16Array(MAX_TOK);
const tokLive = new Uint8Array(MAX_TOK);
const hazX = new Float32Array(MAX_HAZ);
const hazY = new Float32Array(MAX_HAZ);
const hazZ = new Float32Array(MAX_HAZ);
const hazLive = new Uint8Array(MAX_HAZ);

const SHOCKS = 6;
const shockZ = new Float32Array(SHOCKS);
const shockX = new Float32Array(SHOCKS);
const shockY = new Float32Array(SHOCKS);
const shockAge = new Float32Array(SHOCKS).fill(9);
let shockCursor = 0;
const pilot = new Pilot();

const _m = new Matrix4();
const _p = new Vector3();
const _s = new Vector3();
const _q = new Quaternion();
const _e = new Euler();
const _c = new Color();

// ---------------------------------------------------------------- build helpers

function u<T>(value: T): { value: T } {
  return { value };
}

function material(params: ConstructorParameters<typeof ShaderMaterial>[0]): ShaderMaterial {
  return bin.add(new ShaderMaterial(params));
}

function buildSchedule(r: () => number): Spawn[] {
  const out: Spawn[] = [];
  const add = (t: number): Spawn => {
    const s: Spawn = { t, kind: [], x: [], y: [], dz: [] };
    out.push(s);
    return s;
  };
  const tok = (s: Spawn, x: number, y: number, dz: number) => {
    s.kind.push(0);
    s.x.push(Math.max(-BOUNDS.x + 0.4, Math.min(BOUNDS.x - 0.4, x)));
    s.y.push(Math.max(-BOUNDS.y + 0.3, Math.min(BOUNDS.y - 0.3, y)));
    s.dz.push(dz);
  };
  const haz = (s: Spawn, x: number, y: number, dz: number) => {
    s.kind.push(1);
    s.x.push(x);
    s.y.push(y);
    s.dz.push(dz);
  };
  const ph = r() * 6.28;
  // 1. A gentle sine weave to warm up.
  let s = add(0.6);
  for (let i = 0; i < 7; i++) tok(s, 2.6 * Math.sin(i * 0.75 + ph), -0.4 + 0.5 * Math.sin(i * 0.5), i * SPACING);
  // 2. A rainbow arc from left to right.
  s = add(2.15);
  for (let i = 0; i < 8; i++) {
    const k = i / 7;
    tok(s, -3.2 + 6.4 * k, -1.7 + 3.6 * Math.sin(Math.PI * k), i * SPACING);
  }
  // 3. A corkscrew: roll with it.
  s = add(3.75);
  for (let i = 0; i < 10; i++) {
    const a = i * 0.72 + 1.2;
    tok(s, 2.7 * Math.cos(a), 1.7 * Math.sin(a), i * 3.4);
  }
  // 4. A tight S curve low.
  s = add(5.55);
  for (let i = 0; i < 8; i++) tok(s, 3 * Math.sin(i * 0.55 - 1.4), -1.6 + 0.35 * Math.cos(i * 0.9), i * SPACING);
  // 5. A climbing diagonal sweep.
  s = add(7.0);
  for (let i = 0; i < 7; i++) {
    const k = i / 6;
    tok(s, 3.2 - 6.4 * k, -1.8 + 3.8 * k * k, i * SPACING);
  }
  // 6. Hazards arrive: the trail curves around a tangle.
  s = add(8.2);
  haz(s, -1.4, 0.2, 14);
  for (let i = 0; i < 8; i++) tok(s, 1.6 + 1.2 * Math.sin((i / 7) * Math.PI), 0.4 * Math.sin(i * 0.8), i * 3.6);
  // 7. Two tangles, thread the middle.
  s = add(9.45);
  haz(s, -2.5, 0.6, 10);
  haz(s, 2.5, -0.5, 10);
  haz(s, 0.0, 1.8, 24);
  for (let i = 0; i < 8; i++) tok(s, 0.5 * Math.sin(i * 0.9), -0.6 - 0.6 * Math.sin((i / 7) * Math.PI), i * 3.6);
  // 8. A last swerve: left, then right.
  s = add(10.55);
  haz(s, 1.5, 0.0, 6);
  haz(s, -1.5, -0.6, 22);
  for (let i = 0; i < 9; i++) {
    const k = i / 8;
    tok(s, -2.2 + 4.6 * k, 1.4 - 1.2 * k + 0.3 * Math.sin(i), i * 3.4);
  }
  return out;
}

function spawnToken(x: number, y: number, z: number): void {
  if (!ctx || !orbs || !tags) return;
  for (let i = 0; i < MAX_TOK; i++) {
    if (tokLive[i]) continue;
    tokLive[i] = 1;
    tokX[i] = x;
    tokY[i] = y;
    tokZ[i] = z;
    tokPh[i] = (i * 1.37) % 6.28;
    const li = labelCursor++ % stackCount;
    tokLabel[i] = li;
    // Alternate volt and flow accents.
    const col = li % 2 === 0 ? ctx.palette.volt : ctx.palette.flow;
    _c.setHex(col);
    const orbCol = orbs.geometry.getAttribute('aCol') as InstancedBufferAttribute;
    orbCol.setXYZ(i, _c.r, _c.g, _c.b);
    orbCol.needsUpdate = true;
    const tagCol = tags.geometry.getAttribute('aCol') as InstancedBufferAttribute;
    tagCol.setXYZ(i, _c.r, _c.g, _c.b);
    tagCol.needsUpdate = true;
    const haloCol = (halos as InstancedMesh).geometry.getAttribute('aCol') as InstancedBufferAttribute;
    haloCol.setXYZ(i, _c.r * 0.8, _c.g * 0.8, _c.b * 0.8);
    haloCol.needsUpdate = true;
    const rect = tags.geometry.getAttribute('aRect') as InstancedBufferAttribute;
    const a = atlas as LabelAtlas;
    rect.setXYZW(i, a.rects[li * 4], a.rects[li * 4 + 1], a.rects[li * 4 + 2], a.rects[li * 4 + 3]);
    rect.needsUpdate = true;
    return;
  }
}

function spawnHazard(x: number, y: number, z: number): void {
  for (let i = 0; i < MAX_HAZ; i++) {
    if (hazLive[i]) continue;
    hazLive[i] = 1;
    hazX[i] = x;
    hazY[i] = y;
    hazZ[i] = z;
    return;
  }
}

function shock(x: number, y: number, z: number): void {
  const i = shockCursor;
  shockCursor = (shockCursor + 1) % SHOCKS;
  shockX[i] = x;
  shockY[i] = y;
  shockZ[i] = z;
  shockAge[i] = 0;
}

// ---------------------------------------------------------------- stage

const stage: Stage = {
  meta,

  enter(c) {
    ctx = c;
    const q = c.quality === 'low' ? 0.4 : c.quality === 'medium' ? 0.7 : 1;
    const low = c.quality === 'low';
    const r = rng(2015);
    travel = 0;
    labelCursor = 0;
    factsDone = 0;
    nextSpawn = 0;
    tokLive.fill(0);
    hazLive.fill(0);
    shockAge.fill(9);
    pilot.reset();

    const stack = c.role.stack.length ? c.role.stack : FALLBACK_STACK;
    stackCount = stack.length;
    labels = [...stack, HAZARD_LABEL];
    atlas = makeLabelAtlas(labels, { pill: true, px: 44 });
    bin.add(atlas.texture);
    const hl = c.role.highlights;
    facts = [hl[0], hl[2] ?? hl[1]].filter((x): x is string => !!x);

    const fog = makeFogUniforms(meta.fog);
    U = {
      ...fog,
      uTime: u(0),
      uTravel: u(0),
      uBoot: u(c.reduced ? 0.3 : 0),
      uFlicker: u(c.reduced ? 0 : 1),
      uFloorY: u(FLOOR_Y),
      uHorizon: u(FLOOR_Y),
      uCyan: u(new Color(c.palette.flow)),
      uVolt: u(new Color(c.palette.volt)),
      uInk: u(new Color(c.palette.ink)),
      uHeat: u(new Color(c.palette.heat)),
    };
    const defines = low ? { LOW: '' } : {};

    // Sky with the horizon glyph (additive, so it sits on whatever background the engine fades).
    const skyGeo = bin.add(new PlaneGeometry(520, 220));
    const sky = new Mesh(
      skyGeo,
      material({
        uniforms: U,
        vertexShader: FLOOR_VERT,
        fragmentShader: SKY_FRAG,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
    );
    sky.position.set(0, FLOOR_Y + 110 - 30, -162);
    sky.renderOrder = -2;
    sky.frustumCulled = false;

    // Grid floor.
    const floorGeo = bin.add(new PlaneGeometry(220, 180));
    floorGeo.rotateX(-Math.PI / 2);
    const floor = new Mesh(
      floorGeo,
      material({ uniforms: U, vertexShader: FLOOR_VERT, fragmentShader: FLOOR_FRAG, defines }),
    );
    floor.position.set(0, FLOOR_Y, -70);
    floor.frustumCulled = false;

    // City blocks: three rows per side plus a few sky bridges.
    const rows = [
      { x0: 5.8, x1: 8.6, h0: 3, h1: 11, w0: 1.4, w1: 2.8, n: 26 },
      { x0: 9.6, x1: 15, h0: 7, h1: 22, w0: 2.4, w1: 4.6, n: 22 },
      { x0: 17, x1: 34, h0: 14, h1: 42, w0: 4, w1: 8, n: 18 },
    ];
    const boxes: number[] = [];
    const metas: number[] = [];
    for (const side of [-1, 1]) {
      for (const row of rows) {
        const n = Math.max(6, Math.round(row.n * q));
        for (let i = 0; i < n; i++) {
          const w = row.w0 + r() * (row.w1 - row.w0);
          const x = side * (row.x0 + r() * (row.x1 - row.x0) + w * 0.5);
          const z0 = Z_MIN + ((i + r() * 0.7) / n) * SPAN;
          const d = row.w0 + r() * (row.w1 - row.w0);
          const h = row.h0 + Math.pow(r(), 1.6) * (row.h1 - row.h0);
          const tr = r();
          boxes.push(x, z0, w, d);
          metas.push(h, r(), tr < 0.68 ? 0 : tr < 0.9 ? 1 : 2, -99);
        }
      }
    }
    const bridges = low ? 2 : 4;
    for (let i = 0; i < bridges; i++) {
      boxes.push(0, Z_MIN + ((i + 0.5) / bridges) * SPAN, 30, 1.1);
      metas.push(0.45, r(), i % 2 ? 1 : 0, 5.2 + r() * 2.2);
    }
    const bCount = boxes.length / 4;
    const bGeo = bin.add(new BoxGeometry(1, 1, 1));
    bGeo.setAttribute('aBox', new InstancedBufferAttribute(new Float32Array(boxes), 4));
    bGeo.setAttribute('aMeta', new InstancedBufferAttribute(new Float32Array(metas), 4));
    const city = new InstancedMesh(
      bGeo,
      material({ uniforms: U, vertexShader: BUILDING_VERT, fragmentShader: BUILDING_FRAG, defines }),
      bCount,
    );
    city.frustumCulled = false;

    // Speed streaks: crossed quads racing past outside the corridor.
    const sGeo = bin.add(new BufferGeometry());
    sGeo.setAttribute(
      'position',
      new BufferAttribute(
        new Float32Array([
          -0.5, 0, 0, 0.5, 0, 0, -0.5, 0, -1, 0.5, 0, -1, 0, -0.5, 0, 0, 0.5, 0, 0, -0.5, -1, 0, 0.5, -1,
        ]),
        3,
      ),
    );
    sGeo.setAttribute('uv', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 1, 1, 0, 0, 1, 0, 0, 1, 1, 1]), 2));
    sGeo.setIndex([0, 2, 1, 1, 2, 3, 4, 6, 5, 5, 6, 7]);
    const sCount = Math.round(90 * q);
    const sA = new Float32Array(sCount * 4);
    const sB = new Float32Array(sCount * 2);
    for (let i = 0; i < sCount; i++) {
      const side = r() < 0.5 ? -1 : 1;
      const high = r() < 0.3;
      sA[i * 4] = high ? (r() * 2 - 1) * 9 : side * (4.9 + r() * 4.5);
      sA[i * 4 + 1] = high ? 3.4 + r() * 4 : FLOOR_Y + 0.15 + r() * 6;
      sA[i * 4 + 2] = Z_MIN + r() * SPAN;
      sA[i * 4 + 3] = 3 + r() * 9;
      sB[i * 2] = 0.03 + r() * 0.05;
      sB[i * 2 + 1] = 1.4 + r() * 1.2;
    }
    sGeo.setAttribute('aS', new InstancedBufferAttribute(sA, 4));
    sGeo.setAttribute('aS2', new InstancedBufferAttribute(sB, 2));
    const streaks = new InstancedMesh(
      sGeo,
      material({
        uniforms: U,
        vertexShader: STREAK_VERT,
        fragmentShader: STREAK_FRAG,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      sCount,
    );
    streaks.frustumCulled = false;

    // Component tokens: orb + orbit ring + halo + label chip.
    const oGeo = bin.add(new IcosahedronGeometry(TOKEN_R, low ? 2 : 3));
    oGeo.setAttribute('aCol', new InstancedBufferAttribute(new Float32Array(MAX_TOK * 3), 3));
    orbs = new InstancedMesh(oGeo, material({ uniforms: U, vertexShader: ORB_VERT, fragmentShader: ORB_FRAG }), MAX_TOK);

    const rGeo = bin.add(new TorusGeometry(0.62, 0.026, 6, 48));
    const rCol = new Float32Array(MAX_TOK * 3);
    _c.setHex(c.palette.volt);
    for (let i = 0; i < MAX_TOK; i++) rCol.set([_c.r, _c.g, _c.b], i * 3);
    rGeo.setAttribute('aCol', new InstancedBufferAttribute(rCol, 3));
    rings = new InstancedMesh(
      rGeo,
      material({
        uniforms: { ...U, uAlpha: u(0.9) },
        vertexShader: ADD_VERT,
        fragmentShader: RING_FRAG,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      MAX_TOK,
    );

    const hGeo = bin.add(new PlaneGeometry(1, 1));
    const hCol = new Float32Array((MAX_TOK + MAX_HAZ) * 3);
    _c.setHex(c.palette.heat);
    for (let i = 0; i < MAX_HAZ; i++) hCol.set([_c.r, _c.g, _c.b], (MAX_TOK + i) * 3);
    hGeo.setAttribute('aCol', new InstancedBufferAttribute(hCol, 3));
    halos = new InstancedMesh(
      hGeo,
      material({
        uniforms: U,
        vertexShader: ADD_VERT,
        fragmentShader: HALO_FRAG,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      MAX_TOK + MAX_HAZ,
    );

    const tGeo = bin.add(new PlaneGeometry(1, 1));
    const tCol = new Float32Array((MAX_TOK + MAX_HAZ) * 3);
    const tRect = new Float32Array((MAX_TOK + MAX_HAZ) * 4);
    const hi = labels.length - 1;
    for (let i = 0; i < MAX_HAZ; i++) {
      tCol.set([_c.r, _c.g, _c.b], (MAX_TOK + i) * 3);
      tRect.set(atlas.rects.subarray(hi * 4, hi * 4 + 4), (MAX_TOK + i) * 4);
    }
    tGeo.setAttribute('aCol', new InstancedBufferAttribute(tCol, 3));
    tGeo.setAttribute('aRect', new InstancedBufferAttribute(tRect, 4));
    tags = new InstancedMesh(
      tGeo,
      material({
        uniforms: { ...U, uMap: u<Texture>(atlas.texture) },
        vertexShader: LABEL_VERT,
        fragmentShader: LABEL_FRAG,
        transparent: true,
        depthWrite: false,
      }),
      MAX_TOK + MAX_HAZ,
    );
    tags.renderOrder = 2;

    const kGeo = bin.add(new TorusKnotGeometry(0.5, 0.1, low ? 64 : 120, low ? 6 : 10, 3, 5));
    knots = new InstancedMesh(
      kGeo,
      material({ uniforms: U, vertexShader: KNOT_VERT, fragmentShader: KNOT_FRAG }),
      MAX_HAZ,
    );

    const shGeo = bin.add(new RingGeometry(0.86, 1, 48));
    const shCol = new Float32Array(SHOCKS * 3);
    _c.setHex(c.palette.volt);
    for (let i = 0; i < SHOCKS; i++) shCol.set([_c.r, _c.g, _c.b], i * 3);
    shGeo.setAttribute('aCol', new InstancedBufferAttribute(shCol, 3));
    shocks = new InstancedMesh(
      shGeo,
      material({
        uniforms: U,
        vertexShader: ADD_VERT,
        fragmentShader: SHOCK_FRAG,
        blending: AdditiveBlending,
        transparent: true,
        depthWrite: false,
      }),
      SHOCKS,
    );

    // Pop particles.
    sparks = bin.add(new Sparks(low ? 140 : 320, c.renderer.getPixelRatio()));

    for (const m of [orbs, rings, halos, tags, knots, shocks]) {
      for (let i = 0; i < m.count; i++) m.setMatrixAt(i, HIDDEN);
      m.instanceMatrix.setUsage(DynamicDrawUsage);
      m.frustumCulled = false;
    }
    c.root.add(sky, floor, city, streaks, orbs, rings, halos, knots, tags, shocks, sparks.points);
    schedule = buildSchedule(r);
  },

  update(t, dt, p) {
    if (!ctx || !U || !orbs || !rings || !halos || !tags || !knots || !shocks || !sparks) return;
    const c = ctx;
    const move = c.speed * dt;
    travel += move;
    syncFog(U, c.scene, meta.fog);
    (U.uTime as { value: number }).value = t;
    (U.uTravel as { value: number }).value = travel;
    const bt = Math.min(1, Math.max(0, (t - 0.1) / 1.6));
    (U.uBoot as { value: number }).value = c.reduced ? Math.min(1, 0.3 + bt) : 1 - Math.pow(1 - bt, 3);

    // Facts at ~25% and ~65%.
    if (factsDone < facts.length && p >= (factsDone === 0 ? 0.25 : 0.65)) {
      c.emit({ type: 'fact', text: facts[factsDone] });
      factsDone++;
    }

    // Spawns.
    while (nextSpawn < schedule.length && t >= schedule[nextSpawn].t) {
      const s = schedule[nextSpawn++];
      for (let i = 0; i < s.kind.length; i++) {
        if (s.kind[i] === 0) spawnToken(s.x[i], s.y[i], SPAWN_Z - s.dz[i]);
        else spawnHazard(s.x[i], s.y[i], SPAWN_Z - s.dz[i]);
      }
    }

    const pp = c.player.pos;
    const pr = c.player.radius;
    const bob = c.reduced ? 0 : 1;

    // Tokens.
    for (let i = 0; i < MAX_TOK; i++) {
      if (!tokLive[i]) continue;
      tokZ[i] += move;
      let x = tokX[i];
      let y = tokY[i] + Math.sin(t * 2.4 + tokPh[i]) * 0.12 * bob;
      const z = tokZ[i];
      if (z > DESPAWN_Z) {
        tokLive[i] = 0;
        orbs.setMatrixAt(i, HIDDEN);
        rings.setMatrixAt(i, HIDDEN);
        halos.setMatrixAt(i, HIDDEN);
        tags.setMatrixAt(i, HIDDEN);
        continue;
      }
      if (z > -3 && z < 3) {
        // A gentle magnet makes sweeping feel generous.
        const dx = pp.x - x;
        const dy = pp.y - y;
        const dz = pp.z - z;
        const d2 = dx * dx + dy * dy + dz * dz;
        if (d2 < 3.2) {
          const k = Math.min(1, dt * 9);
          tokX[i] += dx * k;
          tokY[i] += dy * k;
          x = tokX[i];
          y = tokY[i];
        }
        const rr = pr + TOKEN_R + 0.35;
        if (d2 < rr * rr) {
          tokLive[i] = 0;
          c.emit({ type: 'collect', label: labels[tokLabel[i]], points: 10 });
          const hex = tokLabel[i] % 2 === 0 ? c.palette.volt : c.palette.flow;
          sparks.burst(x, y, z, hex, 26, 6);
          shock(x, y, z);
          orbs.setMatrixAt(i, HIDDEN);
          rings.setMatrixAt(i, HIDDEN);
          halos.setMatrixAt(i, HIDDEN);
          tags.setMatrixAt(i, HIDDEN);
          continue;
        }
      }
      // Grow in from the fog; shrink away once missed so nothing clips the camera.
      const grow = Math.min(1, (z - SPAWN_Z + 40) / 30) * Math.max(0, Math.min(1, (3.5 - z) / 2.5));
      _p.set(x, y, z);
      _q.identity();
      _s.setScalar(grow);
      _m.compose(_p, _q, _s);
      orbs.setMatrixAt(i, _m);
      _s.setScalar(grow * 2.6);
      _m.compose(_p, _q, _s);
      halos.setMatrixAt(i, _m);
      _e.set(1.1 + Math.sin(t + tokPh[i]) * 0.4, t * 1.8 + tokPh[i], 0.3);
      _q.setFromEuler(_e);
      _s.setScalar(grow);
      _m.compose(_p, _q, _s);
      rings.setMatrixAt(i, _m);
      const li = tokLabel[i];
      const a = (atlas as LabelAtlas).aspects[li];
      _q.identity();
      _p.set(x, y + 0.82, z);
      _s.set(0.4 * a * grow, 0.4 * grow, 1);
      _m.compose(_p, _q, _s);
      tags.setMatrixAt(i, _m);
    }

    // Hazards.
    const ha = (atlas as LabelAtlas).aspects[labels.length - 1];
    for (let i = 0; i < MAX_HAZ; i++) {
      if (!hazLive[i]) continue;
      hazZ[i] += move;
      const x = hazX[i] + Math.sin(t * 1.3 + i) * 0.25 * bob;
      const y = hazY[i] + Math.cos(t * 1.1 + i * 2) * 0.2 * bob;
      const z = hazZ[i];
      const hIdx = MAX_TOK + i;
      if (z > DESPAWN_Z) {
        hazLive[i] = 0;
        knots.setMatrixAt(i, HIDDEN);
        halos.setMatrixAt(hIdx, HIDDEN);
        tags.setMatrixAt(hIdx, HIDDEN);
        continue;
      }
      if (z > -3 && z < 3) {
        const dx = pp.x - x;
        const dy = pp.y - y;
        const dz = pp.z - z;
        const rr = pr + HAZ_R;
        if (dx * dx + dy * dy + dz * dz < rr * rr) {
          hazLive[i] = 0;
          c.emit({ type: 'hit', label: HAZARD_LABEL });
          sparks.burst(x, y, z, c.palette.heat, 40, 7);
          knots.setMatrixAt(i, HIDDEN);
          halos.setMatrixAt(hIdx, HIDDEN);
          tags.setMatrixAt(hIdx, HIDDEN);
          continue;
        }
      }
      _p.set(x, y, z);
      _e.set(t * 0.9 + i, t * 1.3, t * 0.5);
      _q.setFromEuler(_e);
      _s.setScalar(1 + Math.sin(t * 6 + i) * 0.05 * bob);
      _m.compose(_p, _q, _s);
      knots.setMatrixAt(i, _m);
      _q.identity();
      _s.setScalar(4.2);
      _m.compose(_p, _q, _s);
      halos.setMatrixAt(hIdx, _m);
      _p.set(x, y + 1.15, z);
      _s.set(0.42 * ha, 0.42, 1);
      _m.compose(_p, _q, _s);
      tags.setMatrixAt(hIdx, _m);
    }

    // Shock rings.
    for (let i = 0; i < SHOCKS; i++) {
      if (shockAge[i] > 0.5) {
        shocks.setMatrixAt(i, HIDDEN);
        continue;
      }
      shockAge[i] += dt;
      shockZ[i] += move * 0.3;
      const k = shockAge[i] / 0.5;
      _p.set(shockX[i], shockY[i], shockZ[i]);
      _q.identity();
      _s.setScalar(0.4 + k * 1.4);
      _m.compose(_p, _q, _s);
      shocks.setMatrixAt(i, k >= 1 ? HIDDEN : _m);
    }

    sparks.update(dt, move);

    orbs.instanceMatrix.needsUpdate = true;
    rings.instanceMatrix.needsUpdate = true;
    halos.instanceMatrix.needsUpdate = true;
    tags.instanceMatrix.needsUpdate = true;
    knots.instanceMatrix.needsUpdate = true;
    shocks.instanceMatrix.needsUpdate = true;
  },

  autopilot(out) {
    if (!ctx) return false;
    pilot.begin(ctx.player, ctx.speed);
    for (let i = 0; i < MAX_TOK; i++) if (tokLive[i]) pilot.goal(tokX[i], tokY[i], tokZ[i]);
    // Tangles bob by up to 0.25, so pad their radius.
    for (let i = 0; i < MAX_HAZ; i++) if (hazLive[i]) pilot.sphere(hazX[i], hazY[i], hazZ[i], HAZ_R + 0.3);
    return pilot.resolve(out);
  },

  exit() {
    if (ctx) {
      for (const o of [...ctx.root.children]) o.removeFromParent();
    }
    bin.dispose();
    orbs = rings = halos = tags = knots = shocks = null;
    sparks = null;
    atlas = null;
    U = null;
    ctx = null;
  },
};

export default stage;
