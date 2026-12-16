// Stage 4 · Centr · 2021 · "Heartbeat tunnel".
// A warm, pulsing tunnel whose walls carry scrolling ECG traces and whose
// radius beats at 100 bpm. Swarms of red crash bugs swirl into the corridor
// (always leaving a gap, and telegraphed by red glows on the wall), test
// shields are there to collect, and SSR gates give a short boost that
// stretches the speed lines. All motion is analytic in the shaders; the CPU
// mirrors the same formulas only for objects near z = 0. In comfort mode the
// walls never breathe and no light waves run down the tunnel: the heartbeat is
// a calm ECG glow and the distant heart's pulse, and the speed lines are few.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CylinderGeometry,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  NormalBlending,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  BackSide,
  Vector4,
} from 'three';
import type { GameEvent, Stage, StageContext } from '../contract';
import meta from './centr.meta';
import { profile } from '../../data/profile';
import { RingLayer, RingSpec } from './_shared-b/rings';
import { FOG_GLSL, OUT_GLSL, fogUniforms, pointScale, rng } from './_shared-b/util';
import { CRASH_FREE_METRIC, HIGHLIGHTS } from './_lookups';
import { Pilot } from './_pilot';
import { GLSL_DECOR, GOOD, LabelPills, Markers, decor } from './_shared/interactive';


const BEAT = 0.6; // seconds per beat, 100 bpm
const TUNNEL_A = 7.6; // horizontal semi-axis
const TUNNEL_B = 5.6; // vertical semi-axis
const BUG_R = 0.34; // collision radius of one bug
const SHIELD_R = 0.75;
const WARN = 6; // wall warning slots
const SHIELD_BOB = 0.15;

interface Cluster {
  x: number;
  y: number;
  drift: number;
  /** Multiplier on bugs per cluster. */
  n?: number;
  /** Ambient swarms sit outside the corridor and never collide. */
  ambient?: boolean;
}
interface Wave {
  s: number;
  clusters: Cluster[];
}

// Every wave leaves at least one clear gap of ≥ 1.5 units for the player.
const WAVES: Wave[] = [
  { s: 105, clusters: [{ x: 0, y: 0, drift: 0 }, { x: -6.3, y: 2.6, drift: 0, ambient: true }] },
  { s: 135, clusters: [{ x: -2.6, y: 0.2, drift: 0 }, { x: 2.6, y: -0.2, drift: 0 }] },
  { s: 165, clusters: [{ x: -1.6, y: 1.1, drift: 0 }, { x: 1.6, y: -1.1, drift: 0 }, { x: 6.4, y: -2.4, drift: 0, ambient: true }] },
  { s: 220, clusters: [{ x: -2.9, y: 0.9, drift: 0 }, { x: 0, y: -1.3, drift: 0 }, { x: 2.9, y: 0.9, drift: 0 }] },
  { s: 250, clusters: [{ x: 0, y: -0.2, drift: 1.7 }, { x: -6.4, y: -2.2, drift: 0, ambient: true }] },
  { s: 290, clusters: [{ x: -2.4, y: 1.2, drift: 0 }, { x: 2.4, y: -1.2, drift: 0 }, { x: 0, y: 0, drift: 0, n: 0.7 }] },
  { s: 315, clusters: [{ x: -0.9, y: 0, drift: 0 }, { x: 0.9, y: 0, drift: 0 }, { x: 6.3, y: 2.5, drift: 0, ambient: true }] },
  { s: 342, clusters: [{ x: 0, y: -0.1, drift: 1.1, n: 1.5 }] },
];
const SSR_GATES: RingSpec[] = [
  { x: 0, y: 0.2, s: 192, r: 1.75 },
  { x: 0.4, y: 0.6, s: 268, r: 1.75 },
];
const SHIELDS = [
  { s: 120, x: 0, y: 1.4 },
  { s: 135, x: 0, y: 0 },
  { s: 165, x: 2.4, y: 1.5 },
  { s: 220, x: 0, y: 1.6 },
  { s: 250, x: 0, y: 1.95 },
  { s: 290, x: 2.8, y: 1.5 },
  { s: 315, x: 3.25, y: 0 },
  { s: 334, x: 0, y: 2.0 },
];

const BUG_GLSL = /* glsl */ `
vec3 bugPos(vec4 a, vec4 b, float t, float dist) {
  float ang = a.w + t * b.y;
  float cx = a.x + b.z * sin(t * 0.8 + a.z * 0.1);
  return vec3(
    cx + b.x * cos(ang) + 0.22 * sin(t * 2.3 + a.w * 3.0),
    a.y + b.x * 0.7 * sin(ang) + 0.18 * cos(t * 1.9 + a.w * 2.0),
    dist - a.z + 0.8 * sin(t * 1.1 + a.w * 1.7)
  );
}
`;

// ---- Runtime state (module scope; update() never allocates) ----
let ctx: StageContext | null = null;
let dist = 0;
let boost = 0;
let hurtUntil = 0;
let nextGate = 0;
let ssrFactSent = false;
let endFactSent = false;
let bugA: Float32Array = new Float32Array(0);
let bugB: Float32Array = new Float32Array(0);
let bugAmbient: Uint8Array = new Uint8Array(0);
let bugDead: InstancedBufferAttribute | null = null;
let bugCount = 0;
let shieldState: InstancedBufferAttribute | null = null;
let rings: RingLayer | null = null;
let markers: Markers | null = null;
let pills: LabelPills | null = null;
let clock = 0;
let calm = true;
/** How much an SSR gate speeds up the world (lower in comfort mode). */
let boostGain = 0.6;
const pilot = new Pilot();
const shieldEvents: GameEvent[] = [];
const gateEvent: GameEvent = { type: 'gate', label: 'SSR boost', points: 150 };
const hitEvent: GameEvent = { type: 'hit', label: 'Crash' };
const ssrFact: GameEvent = { type: 'fact', text: '' };
const endFact: GameEvent = { type: 'fact', text: '' };
const warn: Vector4[] = [];
const disposables: { dispose(): void }[] = [];
const meshes: (Mesh | Points)[] = [];
const u = {
  uDist: { value: 0 },
  uTime: { value: 0 },
  uBeat: { value: 0 },
  uPulse: { value: 0 },
  uBoost: { value: 0 },
  uHealthy: { value: 0 },
  uPlayerX: { value: 0 },
  uScale: { value: 600 },
  uFlicker: { value: 1 },
  /** 1 in comfort mode: no breathing walls, no beat waves, calm swarms. */
  uCalm: { value: 1 },
};

function beatAt(t: number, reduced: boolean) {
  if (reduced) return 0.25 + 0.25 * Math.sin((t / BEAT) * Math.PI * 2);
  const ph = (t % BEAT) / BEAT;
  const lub = Math.exp(-ph * 14);
  const dub = ph > 0.2 ? 0.55 * Math.exp(-(ph - 0.2) * 16) : 0;
  return lub + dub;
}

function shieldLabels(role: StageContext['role']): string[] {
  const all = role.highlights.join(' ');
  const out: string[] = [];
  const cov = HIGHLIGHTS.centr.coverage.exec(all);
  out.push(cov ? `${cov[1]} coverage` : '90%+ coverage');
  if (HIGHLIGHTS.centr.typescript.test(all) || role.stack.includes('TypeScript')) out.push('TypeScript');
  if (HIGHLIGHTS.centr.delivery.test(all)) out.push('CI/CD');
  for (const s of role.stack) if (!out.includes(s)) out.push(s);
  while (out.length < SHIELDS.length) out.push('Test shield');
  return out.slice(0, SHIELDS.length);
}

function crashFact(role: StageContext['role']): string {
  const m = profile.metrics.find((x) => CRASH_FREE_METRIC.test(x.label));
  if (m) return m.context;
  return role.highlights.find((h) => HIGHLIGHTS.centr.crashFree.test(h)) ?? 'Kept a 99%+ crash-free rate through a major front-end modernisation.';
}

// ---------------------------------------------------------------- tunnel
function buildTunnel(c: StageContext) {
  const low = c.quality === 'low';
  const geo = new CylinderGeometry(1, 1, 124, low ? 48 : 96, low ? 40 : 80, true);
  geo.rotateX(Math.PI / 2);
  geo.translate(0, 0, -50);
  const mat = new ShaderMaterial({
    uniforms: {
      ...u,
      uWarn: { value: warn },
      uHeat: { value: new Color(c.palette.heat) },
      uVolt: { value: new Color(c.palette.volt) },
      uTraceA: { value: new Color(decor(c.palette.heat, 0.5, 0.75)) },
      uTraceB: { value: new Color(decor(c.palette.volt, 0.55, 0.7)) },
      uAmp: { value: calm ? 0 : c.reduced ? 0.012 : 0.035 },
      ...fogUniforms(meta.fog),
    },
    side: BackSide,
    defines: { ...(low ? { LOW: 1 } : {}), ...(c.reduced ? { REDUCED: 1 } : {}) },
    vertexShader: /* glsl */ `
      uniform float uDist;
      uniform float uBeat;
      uniform float uPulse;
      uniform float uAmp;
      uniform float uCalm;
      varying vec2 vRing;
      varying float vW;
      varying float vZ;
      varying float vDepth;
      void main() {
        float ang = atan(position.y, position.x);
        float z = position.z;
        float w = z - uDist;
        float wz = (z - uPulse) / 9.0;
        float wave = exp(-wz * wz);
        float r = 1.0 + uAmp * uBeat * (0.5 + 0.5 * wave) + 0.03 * sin(ang * 3.0 + w * 0.05) + uAmp * wave * 0.6;
        // Comfort: the radius never pulses (uAmp is 0) and the wall shape is gentler.
        r -= uCalm * 0.015 * sin(ang * 3.0 + w * 0.05);
        vec3 p = vec3(cos(ang) * ${TUNNEL_A.toFixed(2)} * r, sin(ang) * ${TUNNEL_B.toFixed(2)} * r + 0.4, z);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vRing = position.xy;
        vW = w;
        vZ = z;
        vDepth = -mv.z;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uBeat;
      uniform float uPulse;
      uniform float uBoost;
      uniform float uHealthy;
      uniform vec4 uWarn[${WARN}];
      uniform vec3 uHeat;
      uniform vec3 uVolt;
      uniform vec3 uTraceA;
      uniform vec3 uTraceB;
      uniform float uCalm;
      varying vec2 vRing;
      varying float vW;
      varying float vZ;
      varying float vDepth;
      ${FOG_GLSL}
      const float CIRC = 41.5;
      const float NT = 6.0;
      float g(float x, float c, float w) { float d = (x - c) / w; return exp(-d * d); }
      float ecg(float x) {
        return 0.12 * g(x, 0.18, 0.03) - 0.12 * g(x, 0.355, 0.012) + 1.0 * g(x, 0.38, 0.014)
             - 0.32 * g(x, 0.405, 0.014) + 0.24 * g(x, 0.6, 0.045);
      }
      void main() {
        // Angle from the interpolated ring position avoids a seam where atan wraps.
        float vU = atan(vRing.y, vRing.x) / 6.28318 + 0.5;
        float lat = vU * CIRC;
        vec3 base = vec3(0.012, 0.003, 0.005) * (1.0 + 0.6 * uBeat);
        // Fibres along the tunnel, like muscle tissue.
        float fib = pow(max(0.0, 0.5 + 0.5 * sin(lat * 7.5 + sin(vW * 0.15 + vU * 30.0) * 0.8)), 10.0);
        // Ribs every 7.5 units.
        float rd = abs(fract(vW / 7.5) - 0.5) * 7.5;
        float rib = exp(-rd * 5.0);
        // ECG traces: NT lanes around the wall, each a scrolling heartbeat.
        float k = floor(vU * NT);
        float off = (fract(vU * NT) - 0.5) * CIRC / NT;
        float period = 16.0;
        float x = fract((vW + k * 5.3) / period);
        float A = 1.7;
        float f = A * ecg(x);
        float slope = A * (ecg(x + 0.004) - ecg(x - 0.004)) / (0.008 * period);
        float d = abs(off - f) / sqrt(1.0 + slope * slope);
        float core = 1.0 - smoothstep(0.03, 0.075, d);
        float halo = exp(-d * 2.6);
        // The beat sends a wave of light down the tunnel.
        float wave = exp(-abs(vZ - uPulse) * 0.35);
        #ifdef REDUCED
          wave *= 0.25;
        #endif
        // Comfort: no light waves rushing down the tunnel.
        wave *= 1.0 - uCalm;
        float near = exp(-abs(vZ) * 0.06);
        // Decoration tones: the wall is muted so red stays the colour of bugs.
        vec3 trace = mix(uTraceA, uTraceB, uHealthy);
        vec3 hot = trace * 1.35;
        float beatK = mix(0.5, 0.12, uCalm);
        float energy = min(1.6, 0.7 + beatK * uBeat * near + 0.8 * wave + uBoost * 0.5 * (1.0 - uCalm * 0.7));
        vec3 col = base;
        #ifndef LOW
          col += uTraceA * fib * 0.012;
        #endif
        col += uTraceA * rib * (0.05 + 0.35 * wave + 0.12 * uBeat * near * (1.0 - uCalm * 0.7));
        col += trace * halo * 0.12 * energy + hot * core * 0.6 * energy;
        // Pulse wave tint across the whole wall.
        col += vec3(0.9, 0.18, 0.08) * wave * 0.035;
        // Crash-bug telegraph: red glow on the wall beside each incoming swarm.
        for (int i = 0; i < ${WARN}; i++) {
          vec4 wv = uWarn[i];
          if (wv.w <= 0.0) continue;
          float wu = atan(wv.y, wv.x) / 6.28318 + 0.5;
          float du = abs(fract(vU - wu + 0.5) - 0.5) * CIRC;
          float dz = abs(vZ - wv.z);
          // A slow hazard pulse, never a fast blink.
          float blink = 0.85 + 0.15 * sin(uTime * 3.0);
          float glow = exp(-du * 0.55) * exp(-dz * 0.16) * wv.w * blink;
          vec2 cell = abs(fract(vec2(lat, vW) * 0.8) - 0.5);
          float hexLine = 1.0 - smoothstep(0.38, 0.46, max(cell.x, cell.y));
          col += vec3(1.0, 0.04, 0.06) * glow * (0.08 + 0.3 * (1.0 - hexLine));
        }
        // SSR boost: streaks along the walls.
        float streak = pow(max(0.0, 0.5 + 0.5 * sin(lat * 3.0 + 1.7)), 60.0) * uBoost * exp(-vDepth * 0.03) * (1.0 - uCalm * 0.8);
        col += vec3(1.0, 0.5, 0.2) * streak * 0.18;
        col = mix(col, uFogColor, fogF(vDepth));
        gl_FragColor = vec4(col, 1.0);
        ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = -5;
  disposables.push(geo, mat);
  return m;
}

// ---------------------------------------------------------------- heart
function buildHeart(c: StageContext) {
  const geo = new PlaneGeometry(60, 60);
  const mat = new ShaderMaterial({
    uniforms: {
      uBeat: u.uBeat,
      uTime: u.uTime,
      uHealthy: u.uHealthy,
      uHeat: { value: new Color(decor(c.palette.heat, 0.35, 0.85)) },
      uVolt: { value: new Color(decor(c.palette.volt, 0.4, 0.8)) },
    },
    transparent: true,
    depthWrite: false,
    depthTest: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vP = position.xy / 30.0;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uBeat;
      uniform float uTime;
      uniform float uHealthy;
      uniform vec3 uHeat;
      uniform vec3 uVolt;
      varying vec2 vP;
      void main() {
        float r = length(vP * vec2(0.8, 1.0));
        float k = 1.0 + 0.25 * uBeat;
        float core = exp(-r * 9.0 / k);
        float glow = exp(-r * 3.2 / k) * 0.35;
        float rays = pow(max(0.0, 0.5 + 0.5 * sin(atan(vP.y, vP.x) * 9.0 + uTime * 0.4)), 6.0) * exp(-r * 4.0) * 0.12;
        vec3 tint = mix(uHeat, uVolt, uHealthy);
        vec3 col = tint * (glow + rays) * (0.7 + 0.5 * uBeat) + mix(vec3(0.85, 0.55, 0.42), vec3(0.75, 0.85, 0.6), uHealthy) * core * (0.5 + 0.45 * uBeat);
        gl_FragColor = vec4(col * (1.0 - smoothstep(0.7, 1.0, r)), 1.0);
        ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.position.set(0, 0.4, -104);
  m.renderOrder = -6;
  disposables.push(geo, mat);
  return m;
}

// ---------------------------------------------------------------- speed lines
function buildSpeedLines(c: StageContext) {
  // Few, dim and wall-bound in comfort mode: dense streaks drive vection.
  const n = Math.round((c.quality === 'high' ? 260 : c.quality === 'medium' ? 180 : 90) * (calm ? 0.3 : 1));
  const r = rng(2021);
  const data = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) data.set([r() * Math.PI * 2, 0.72 + r() * 0.22, r(), 3 + r() * 6], i * 4);
  const base = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aLine', new InstancedBufferAttribute(data, 4));
  geo.instanceCount = n;
  base.dispose();
  const mat = new ShaderMaterial({
    uniforms: { ...u, ...fogUniforms(meta.fog) },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aLine;
      uniform float uDist;
      uniform float uTime;
      uniform float uBoost;
      uniform float uPlayerX;
      uniform float uCalm;
      varying float vT;
      varying float vA;
      varying float vDepth;
      void main() {
        float a = aLine.x;
        float z0 = -100.0 + mod(aLine.z * 112.0 + uDist * mix(1.6, 1.0, uCalm) + uTime * 8.0 * (1.0 - uCalm), 112.0);
        float mine = smoothstep(-0.2, 0.7, cos(a) * sign(uPlayerX + 0.001));
        float stretch = 1.0 + uBoost * (1.5 + 4.0 * mine) * (1.0 - uCalm * 0.8);
        float len = aLine.w * stretch;
        vec2 rad = vec2(cos(a) * ${TUNNEL_A.toFixed(2)}, sin(a) * ${TUNNEL_B.toFixed(2)} + 0.4 / aLine.y) * aLine.y;
        vec2 tang = normalize(vec2(-sin(a) * ${TUNNEL_A.toFixed(2)}, cos(a) * ${TUNNEL_B.toFixed(2)}));
        float t = position.y + 0.5;
        vec3 p = vec3(rad + tang * position.x * (0.02 + 0.006 * uBoost), z0 - (1.0 - t) * len);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vT = t;
        vA = (0.2 + 0.25 * uBoost) * (1.0 - smoothstep(4.0, 10.0, z0)) * (1.0 - uCalm * 0.6) * (1.0 - uCalm * smoothstep(-20.0, -6.0, z0));
        vDepth = -mv.z;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vT;
      varying float vA;
      varying float vDepth;
      ${FOG_GLSL}
      void main() {
        vec3 col = mix(vec3(0.9, 0.12, 0.03), vec3(1.0, 0.45, 0.15), vT);
        float nearFade = smoothstep(2.0, 9.0, vDepth);
        gl_FragColor = vec4(col * vT * vT * vA * nearFade * (1.0 - fogF(vDepth)), 1.0);
        ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = 1;
  disposables.push(geo, mat);
  return m;
}

// ---------------------------------------------------------------- embers
function buildEmbers(c: StageContext) {
  const n = c.quality === 'high' ? 3200 : c.quality === 'medium' ? 2200 : 1100;
  const r = rng(99);
  const seeds = new Float32Array(n * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = r();
  const geo = new BufferGeometry();
  geo.setAttribute('aSeed', new BufferAttribute(seeds, 4));
  geo.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  const mat = new ShaderMaterial({
    uniforms: { ...u, ...fogUniforms(meta.fog) },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uDist;
      uniform float uTime;
      uniform float uScale;
      uniform float uBeat;
      varying float vA;
      varying vec3 vCol;
      ${FOG_GLSL}
      void main() {
        float a = aSeed.x * 6.28318 + uTime * 0.15 * (aSeed.w - 0.5);
        float rr = 0.55 + 0.4 * aSeed.y;
        float z = -100.0 + mod(aSeed.z * 112.0 + uDist * 1.1, 112.0);
        vec3 p = vec3(cos(a) * ${TUNNEL_A.toFixed(2)} * rr, sin(a) * ${TUNNEL_B.toFixed(2)} * rr + 0.4, z);
        p.y += 0.4 * sin(uTime * 0.8 + aSeed.w * 20.0);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float px = (0.04 + 0.06 * aSeed.w) * (1.0 + 0.35 * uBeat) * uScale / max(0.1, -mv.z);
        gl_PointSize = clamp(px, 1.5, 16.0);
        vA = clamp(px / 1.5, 0.0, 1.0) * (1.0 - fogF(-mv.z)) * (1.0 - smoothstep(3.0, 10.0, z)) * (0.5 + 0.5 * aSeed.y);
        vCol = mix(vec3(0.7, 0.32, 0.2), vec3(0.75, 0.6, 0.48), aSeed.w) * 0.7;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA;
      varying vec3 vCol;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = dot(q, q) * 4.0;
        if (d > 1.0) discard;
        gl_FragColor = vec4(vCol * exp(-d * 3.0) * vA, 1.0);
        ${OUT_GLSL}
      }
    `,
  });
  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  disposables.push(geo, mat);
  return pts;
}

// ---------------------------------------------------------------- bugs
function buildBugs(c: StageContext) {
  const per = c.quality === 'high' ? 7 : c.quality === 'medium' ? 6 : 4;
  const r = rng(404);
  const a: number[] = [];
  const b: number[] = [];
  const amb: number[] = [];
  for (const w of WAVES) {
    for (const cl of w.clusters) {
      const count = Math.round(per * (cl.n ?? 1) * (cl.ambient ? 0.8 : 1));
      for (let i = 0; i < count; i++) {
        const orbit = 0.35 + r() * 0.6;
        const omega = (r() < 0.5 ? -1 : 1) * (1.2 + r() * 1.0);
        a.push(cl.x, cl.y, w.s + (r() - 0.5) * 1.5, r() * Math.PI * 2);
        b.push(orbit, omega, cl.drift, 0.32 + r() * 0.08);
        amb.push(cl.ambient ? 1 : 0);
      }
    }
  }
  bugCount = amb.length;
  bugA = new Float32Array(a);
  bugB = new Float32Array(b);
  bugAmbient = new Uint8Array(amb);
  const dead = new Float32Array(bugCount).fill(-1);

  const base = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aA', new InstancedBufferAttribute(bugA, 4));
  geo.setAttribute('aB', new InstancedBufferAttribute(bugB, 4));
  bugDead = new InstancedBufferAttribute(dead, 1);
  geo.setAttribute('aDead', bugDead);
  geo.setAttribute('aAmb', new InstancedBufferAttribute(Float32Array.from(bugAmbient), 1));
  geo.instanceCount = bugCount;
  base.dispose();
  const mat = new ShaderMaterial({
    uniforms: { ...u, ...fogUniforms(meta.fog) },
    transparent: true,
    depthWrite: false,
    blending: NormalBlending,
    premultipliedAlpha: true,
    defines: c.quality === 'low' ? { LOW: 1 } : {},
    vertexShader: /* glsl */ `
      attribute vec4 aA;
      attribute vec4 aB;
      attribute float aDead;
      attribute float aAmb;
      uniform float uDist;
      uniform float uTime;
      uniform float uCalm;
      varying vec2 vQ;
      varying float vAge;
      varying float vDepth;
      varying float vSeed;
      varying float vLeg;
      varying float vAmb;
      ${BUG_GLSL}
      void main() {
        float t = uTime;
        vec3 c = bugPos(aA, aB, t, uDist);
        float ang = aA.w + t * aB.y;
        vec2 vel = vec2(-aB.x * aB.y * sin(ang) + aB.z * 0.8 * cos(t * 0.8 + aA.z * 0.1), aB.x * 0.7 * aB.y * cos(ang));
        float rot = atan(vel.y, vel.x) - 1.5708;
        float age = aDead < 0.0 ? -1.0 : t - aDead;
        float sc = aB.w * (age < 0.0 ? 1.0 : 1.0 + age * 3.0);
        vQ = position.xy * 3.6;
        float cs = cos(rot), sn = sin(rot);
        vec2 o = vec2(cs * vQ.x - sn * vQ.y, sn * vQ.x + cs * vQ.y) * sc;
        vec4 mv = modelViewMatrix * vec4(c + vec3(o, 0.0), 1.0);
        gl_Position = projectionMatrix * mv;
        vAge = age;
        vDepth = -mv.z;
        vSeed = aA.w;
        vLeg = sin(t * mix(18.0, 6.0, uCalm) + aA.w * 5.0);
        vAmb = aAmb;
        if (c.z < -96.0 || c.z > 9.0 || age > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uFlicker;
      varying vec2 vQ;
      varying float vAge;
      varying float vDepth;
      varying float vSeed;
      varying float vLeg;
      varying float vAmb;
      ${FOG_GLSL}
      ${GLSL_DECOR}
      float seg(vec2 p, vec2 a, vec2 b) {
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        return length(pa - ba * h);
      }
      void main() {
        vec2 q = vQ;
        vec2 ax = vec2(abs(q.x), q.y);
        float body = (length((q - vec2(0.0, -0.15)) / vec2(0.62, 0.82)) - 1.0) * 0.62;
        float head = length(q - vec2(0.0, 0.8)) - 0.3;
        float shape = min(body, head);
        float legs = 9.0;
        #ifndef LOW
          float wig = vLeg * 0.12;
          legs = min(legs, seg(ax, vec2(0.5, 0.35), vec2(1.05, 0.7 + wig)));
          legs = min(legs, seg(ax, vec2(0.58, -0.1), vec2(1.15, -0.1 - wig)));
          legs = min(legs, seg(ax, vec2(0.5, -0.55), vec2(1.0, -1.0 + wig)));
          legs = min(legs, seg(ax, vec2(0.12, 1.0), vec2(0.42, 1.45)));
        #endif
        float line = min(abs(shape), legs);
        float rim = 1.0 - smoothstep(0.05, 0.11, line);
        float fill = 1.0 - smoothstep(-0.02, 0.03, shape);
        float split = (1.0 - smoothstep(0.02, 0.06, abs(q.x))) * step(q.y, 0.45) * fill;
        float spots = (1.0 - smoothstep(0.1, 0.14, length(ax - vec2(0.3, -0.05)))) + (1.0 - smoothstep(0.08, 0.12, length(ax - vec2(0.26, -0.55))));
        float halo = exp(-max(min(shape, legs - 0.05), 0.0) * 4.5) * (1.0 - smoothstep(1.2, 1.75, length(q)));
        float flick = mix(1.0, 0.7 + 0.3 * sin(uTime * 23.0 + vSeed * 9.0) * sin(uTime * 7.0 + vSeed), uFlicker);
        // Ambient swarms outside the corridor never collide, so they are decoration: muted.
        vec3 red = vAmb > 0.5 ? decor(vec3(1.0, 0.05, 0.07), 0.7, 0.35) : vec3(1.0, 0.05, 0.07);
        float cov = max(fill, rim);
        vec3 col = vec3(0.025, 0.0, 0.004) * fill + red * 0.55 * spots * fill + red * 1.25 * rim * flick + red * split * 0.4;
        float ha = halo * 0.3 * flick * (1.0 - cov);
        col = col * cov + red * ha;
        float a = cov + ha;
        if (vAge >= 0.0) {
          float k = clamp(vAge / 0.5, 0.0, 1.0);
          col = mix(vec3(1.0, 0.9, 0.8), red, k) * a;
          a *= 1.0 - k;
          col *= 1.0 - k;
        }
        float fog = 1.0 - fogF(vDepth) * 0.8;
        a *= fog;
        col *= fog;
        if (a < 0.003) discard;
        gl_FragColor = vec4(col, a);
        ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = 3;
  disposables.push(geo, mat);
  return m;
}

/** CPU twin of bugPos() in BUG_GLSL. */
function bugX(i: number, t: number) {
  const o = i * 4;
  const ang = bugA[o + 3] + t * bugB[o + 1];
  const cx = bugA[o] + bugB[o + 2] * Math.sin(t * 0.8 + bugA[o + 2] * 0.1);
  return cx + bugB[o] * Math.cos(ang) + 0.22 * Math.sin(t * 2.3 + bugA[o + 3] * 3);
}
function bugY(i: number, t: number) {
  const o = i * 4;
  const ang = bugA[o + 3] + t * bugB[o + 1];
  return bugA[o + 1] + bugB[o] * 0.7 * Math.sin(ang) + 0.18 * Math.cos(t * 1.9 + bugA[o + 3] * 2);
}
function bugZ(i: number, t: number, d: number) {
  const o = i * 4;
  return d - bugA[o + 2] + 0.8 * Math.sin(t * 1.1 + bugA[o + 3] * 1.7);
}

// ---------------------------------------------------------------- shields
function buildShields(c: StageContext) {
  const n = SHIELDS.length;
  const data = new Float32Array(n * 4);
  SHIELDS.forEach((s, i) => data.set([s.x, s.y, s.s, i], i * 4));
  const state = new Float32Array(n).fill(-1);
  const base = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('aS', new InstancedBufferAttribute(data, 4));
  shieldState = new InstancedBufferAttribute(state, 1);
  geo.setAttribute('aGot', shieldState);
  geo.instanceCount = n;
  base.dispose();
  const mat = new ShaderMaterial({
    uniforms: { ...u, uVolt: { value: new Color(c.palette.volt) }, ...fogUniforms(meta.fog) },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aS;
      attribute float aGot;
      uniform float uDist;
      uniform float uTime;
      varying vec2 vQ;
      varying float vAge;
      varying float vDepth;
      varying float vZ;
      void main() {
        float z = uDist - aS.z;
        float bob = ${SHIELD_BOB.toFixed(2)} * sin(uTime * 2.2 + aS.z * 0.37);
        float age = aGot < 0.0 ? -1.0 : uTime - aGot;
        float sc = ${SHIELD_R.toFixed(2)} * (age < 0.0 ? 1.0 : 1.0 + age * 5.0);
        vQ = position.xy * 3.4;
        vec4 mv = modelViewMatrix * vec4(aS.x + vQ.x * sc, aS.y + bob + vQ.y * sc, z, 1.0);
        gl_Position = projectionMatrix * mv;
        vAge = age;
        vDepth = -mv.z;
        vZ = z;
        if (z < -96.0 || z > 9.0 || age > 0.6) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uVolt;
      varying vec2 vQ;
      varying float vAge;
      varying float vDepth;
      varying float vZ;
      ${FOG_GLSL}
      float hex(vec2 p, float r) {
        p = abs(p);
        return max(dot(p, vec2(0.8660254, 0.5)), p.y) - r;
      }
      float seg(vec2 p, vec2 a, vec2 b) {
        vec2 pa = p - a, ba = b - a;
        float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
        return length(pa - ba * h);
      }
      void main() {
        float sp = uTime * 0.8;
        vec2 q = vQ;
        vec2 rq = vec2(cos(sp) * q.x - sin(sp) * q.y, sin(sp) * q.x + cos(sp) * q.y);
        float h = hex(q.yx, 0.9);
        float outer = abs(hex(rq.yx, 1.18));
        float ring = 1.0 - smoothstep(0.04, 0.09, abs(h));
        float dash = step(0.5, fract(atan(rq.y, rq.x) / 6.2831 * 12.0)) * (1.0 - smoothstep(0.02, 0.05, outer));
        float fill = (1.0 - smoothstep(-0.02, 0.02, h)) * 0.16;
        float chk = min(seg(q, vec2(-0.4, 0.0), vec2(-0.1, -0.32)), seg(q, vec2(-0.1, -0.32), vec2(0.45, 0.35)));
        float check = 1.0 - smoothstep(0.06, 0.12, chk);
        float halo = exp(-max(h, 0.0) * 3.2) * 0.45 * (1.0 - smoothstep(1.2, 1.65, length(q)));
        float pulse = 0.9 + 0.1 * sin(uTime * 2.2 + vZ);
        vec3 col = uVolt * (ring * 1.1 + fill + halo * 0.8 + dash * 0.0) * pulse + mix(uVolt, vec3(1.0), 0.6) * check * 0.85;
        float a = 1.0 - fogF(vDepth);
        if (vAge >= 0.0) {
          float k = clamp(vAge / 0.6, 0.0, 1.0);
          col = uVolt * ring * 1.1 * (1.0 - k);
        }
        a *= 1.0 - smoothstep(3.0, 8.0, vZ);
        gl_FragColor = vec4(col * a, 1.0);
        ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = 4;
  disposables.push(geo, mat);
  return m;
}

function updateWarnings(t: number) {
  // The nearest live swarm clusters ahead light up the wall beside them.
  let slot = 0;
  for (let w = 0; w < WAVES.length && slot < WARN; w++) {
    const wave = WAVES[w];
    const z = dist - wave.s;
    if (z < -80 || z > 6) continue;
    const k = Math.min(1, (z + 80) / 25) * (z > 0 ? Math.max(0, 1 - z / 6) : 1);
    for (let c = 0; c < wave.clusters.length && slot < WARN; c++) {
      const cl = wave.clusters[c];
      if (cl.ambient) continue;
      const cx = cl.x + cl.drift * Math.sin(t * 0.8 + wave.s * 0.1);
      // Point at the nearest wall: a centred swarm warns on the floor and ceiling.
      const wx = Math.abs(cx) < 0.5 && Math.abs(cl.y) < 0.5 ? 0.001 : cx;
      const wy = Math.abs(cx) < 0.5 && Math.abs(cl.y) < 0.5 ? -1 : cl.y;
      warn[slot].set(wx, wy, z, k);
      slot++;
      if (wx === 0.001 && slot < WARN) {
        warn[slot].set(0.001, 1, z, k);
        slot++;
      }
    }
  }
  for (; slot < WARN; slot++) warn[slot].w = 0;
}

const stage: Stage = {
  meta,

  enter(c) {
    ctx = c;
    dist = 0;
    boost = 0;
    hurtUntil = 0;
    nextGate = 0;
    clock = 0;
    pilot.reset();
    ssrFactSent = false;
    endFactSent = false;
    disposables.length = 0;
    meshes.length = 0;
    shieldEvents.length = 0;
    warn.length = 0;
    for (let i = 0; i < WARN; i++) warn.push(new Vector4(0, 0, 0, 0));
    u.uDist.value = 0;
    u.uTime.value = 0;
    u.uBoost.value = 0;
    u.uHealthy.value = 0;
    calm = c.comfort !== false || c.reduced;
    boostGain = calm ? 0.2 : 0.6;
    u.uCalm.value = calm ? 1 : 0;
    u.uFlicker.value = calm ? 0 : 1;
    u.uScale.value = pointScale(c.renderer, c.camera);

    const names = shieldLabels(c.role);
    for (const n of names) shieldEvents.push({ type: 'collect', label: n, points: 100 });
    ssrFact.text =
      c.role.highlights.find((h) => HIGHLIGHTS.centr.ssr.test(h)) ??
      'Improved SEO with server-side rendering using Next.js.';
    endFact.text = crashFact(c.role);

    const low = c.quality === 'low';
    // SSR gates are gates: volt, with the shared ring and reticle.
    rings = new RingLayer(SSR_GATES, { color: c.palette.volt, hit: c.palette.flow, low, reduced: c.reduced }, meta.fog);
    markers = new Markers(SHIELDS.length + SSR_GATES.length + WARN + 4, c.palette, { near: meta.fog.near, far: meta.fog.far * 0.9 }, calm);
    pills = new LabelPills([...names.map((text) => ({ text })), { text: 'SSR boost' }], c.renderer, c.palette, 3);

    meshes.push(buildHeart(c), buildTunnel(c), buildEmbers(c), buildSpeedLines(c), rings.mesh, buildBugs(c), buildShields(c), markers.mesh, pills.mesh);
    for (const m of meshes) c.root.add(m);
  },

  update(t, dt, p) {
    const c = ctx;
    if (!c || !rings || !markers || !pills || !bugDead || !shieldState) return;
    clock = t;
    boost = Math.max(0, boost - dt / 1.4);
    const k = boost * boost * (3 - 2 * boost);
    dist += c.speed * dt * (1 + boostGain * k);
    const ph = (t % BEAT) / BEAT;
    u.uDist.value = dist;
    u.uTime.value = t;
    u.uBeat.value = beatAt(t, c.reduced);
    u.uPulse.value = 2 - ph * 95;
    u.uBoost.value = k;
    u.uPlayerX.value = c.player.pos.x;
    u.uHealthy.value = Math.min(1, Math.max(0, (p - 0.86) / 0.08));
    u.uScale.value = pointScale(c.renderer, c.camera);
    rings.set(dist, t);
    updateWarnings(t);

    const px = c.player.pos.x;
    const py = c.player.pos.y;
    const pz = c.player.pos.z;

    // SSR gates.
    while (nextGate < SSR_GATES.length && dist >= SSR_GATES[nextGate].s) {
      const g = SSR_GATES[nextGate];
      const dx = px - g.x;
      const dy = py - g.y;
      if (dx * dx + dy * dy < g.r * g.r * 0.9) {
        rings.mark(nextGate, t, 1);
        boost = 1;
        c.emit(gateEvent);
        if (!ssrFactSent) {
          ssrFactSent = true;
          c.emit(ssrFact);
        }
      } else {
        rings.mark(nextGate, t, -1);
      }
      nextGate++;
    }
    if (!ssrFactSent && p > 0.45) {
      ssrFactSent = true;
      c.emit(ssrFact);
    }

    // Bugs: only those within reach of z = 0 are tested.
    if (t >= hurtUntil) {
      const dead = bugDead.array as Float32Array;
      const reach = c.player.radius + BUG_R;
      for (let i = 0; i < bugCount; i++) {
        if (bugAmbient[i] || dead[i] >= 0) continue;
        const zc = dist - bugA[i * 4 + 2];
        if (zc < -2.2 || zc > 2.2) continue;
        const dz = bugZ(i, t, dist) - pz;
        if (dz < -1 || dz > 1) continue;
        const dx = bugX(i, t) - px;
        const dy = bugY(i, t) - py;
        if (dx * dx + dy * dy + dz * dz < reach * reach) {
          dead[i] = t;
          bugDead.needsUpdate = true;
          hurtUntil = t + 0.7;
          c.emit(hitEvent);
          break;
        }
      }
    }

    // Shields.
    const got = shieldState.array as Float32Array;
    const grab = c.player.radius + SHIELD_R;
    for (let i = 0; i < SHIELDS.length; i++) {
      if (got[i] >= 0) continue;
      const s = SHIELDS[i];
      const dz = dist - s.s - pz;
      if (dz < -1 || dz > 1) continue;
      const dx = s.x - px;
      const dy = s.y + SHIELD_BOB * Math.sin(t * 2.2 + s.s * 0.37) - py;
      if (dx * dx + dy * dy + dz * dz < grab * grab) {
        got[i] = t;
        shieldState.needsUpdate = true;
        c.emit(shieldEvents[i]);
      }
    }

    // Shared signatures: shields and gates (good), live swarms (bad), and labels.
    markers.begin(c.player.pos);
    pills.begin();
    for (let i = 0; i < SHIELDS.length; i++) {
      if (got[i] >= 0) continue;
      const s = SHIELDS[i];
      const z = dist - s.s;
      if (z < -96 || z > 2) continue;
      const y = s.y + SHIELD_BOB * Math.sin(t * 2.2 + s.s * 0.37);
      markers.good(s.x, y, z, SHIELD_R * 0.9, GOOD, 1, i);
      pills.add(i, s.x, y + SHIELD_R * 1.4, z, 0.36);
    }
    for (let i = nextGate; i < SSR_GATES.length; i++) {
      const g = SSR_GATES[i];
      const z = dist - g.s;
      if (z < -96) break;
      markers.gate(g.x, g.y, z, g.r, GOOD, 1, i);
      pills.add(SHIELDS.length, g.x, g.y + g.r * 1.35, z, 0.42);
    }
    for (let w = 0; w < WAVES.length; w++) {
      const wave = WAVES[w];
      const z = dist - wave.s;
      if (z < -80 || z > 2) continue;
      for (let ci = 0; ci < wave.clusters.length; ci++) {
        const cl = wave.clusters[ci];
        if (cl.ambient) continue;
        const cx = cl.x + cl.drift * Math.sin(t * 0.8 + wave.s * 0.1);
        markers.hazard(cx, cl.y, z, 0.9 * Math.sqrt(cl.n ?? 1), 0.8, w + ci);
      }
    }
    markers.end(t);
    pills.end(c.camera);

    if (!endFactSent && p >= 0.84) {
      endFactSent = true;
      c.emit(endFact);
    }
  },


  autopilot(out) {
    const c = ctx;
    if (!c || !bugDead || !shieldState) return false;
    const k = boost * boost * (3 - 2 * boost);
    const v = c.speed * (1 + boostGain * k);
    pilot.begin(c.player, v);
    const got = shieldState.array as Float32Array;
    for (let i = 0; i < SHIELDS.length; i++) {
      if (got[i] < 0) pilot.goal(SHIELDS[i].x, SHIELDS[i].y, dist - SHIELDS[i].s, true);
    }
    for (let i = nextGate; i < SSR_GATES.length; i++) pilot.goal(SSR_GATES[i].x, SSR_GATES[i].y, dist - SSR_GATES[i].s, true);
    // Bugs orbit, so test each one where it will be when it arrives.
    const dead = bugDead.array as Float32Array;
    for (let i = 0; i < bugCount; i++) {
      if (bugAmbient[i] || dead[i] >= 0) continue;
      const z = dist - bugA[i * 4 + 2];
      if (z > 1.6 || z < -v * 1.5) continue;
      const ta = clock + Math.max(0, -z / v);
      pilot.sphere(bugX(i, ta), bugY(i, ta), z, BUG_R + 0.12);
    }
    return pilot.resolve(out);
  },

  exit() {
    for (const m of meshes) m.removeFromParent();
    for (const d of disposables) d.dispose();
    rings?.dispose();
    markers?.dispose();
    pills?.dispose();
    rings = null;
    markers = null;
    pills = null;
    bugDead = null;
    shieldState = null;
    ctx = null;
    meshes.length = 0;
    disposables.length = 0;
  },
};

export default stage;
