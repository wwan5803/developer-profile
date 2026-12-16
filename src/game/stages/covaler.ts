// Stage 3 · Covaler · 2019 · "Data river".
// The player rides a river of data particles past holographic dashboards and
// threads glowing filter rings. Every threaded ring fires a data packet to a
// giant bar chart on the horizon, so the dashboard builds itself from the
// player's run. All motion runs in shaders driven by distance and time. In
// comfort mode the ribbons run straight (no twist around the corridor), the
// side dashboards fade before they sweep past, and nothing scans or flickers.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  LinearFilter,
  Mesh,
  PlaneGeometry,
  Points,
  ShaderMaterial,
  SRGBColorSpace,
  Vector3,
} from 'three';
import type { GameEvent, Stage, StageContext } from '../contract';
import meta from './covaler.meta';
import { RingLayer, RingSpec } from './_shared-b/rings';
import { FOG_GLSL, OUT_GLSL, fogUniforms, pointScale, rng } from './_shared-b/util';
import { HIGHLIGHTS } from './_lookups';
import { Pilot } from './_pilot';
import { GOOD, LabelPills, Markers } from './_shared/interactive';


// Track layout (distance units; the world moves ~28 units per second).
const REG_START = 100;
const REG_STEP = 13.5;
const REG_N = 14;
const SL_START = 292;
const SL_STEP = 12;
const SL_N = 7;
const RING_N = REG_N + SL_N;
const PACKETS = 6;
const TRAIL = 18;
const PACKET_TIME = 0.85;
const MAGNET_RANGE = 3.4;
const MAGNET_MAX = 1.3;

// Horizon chart placement.
const CHART = { x: 0, y: 13.5, z: -66, w: 60, h: 22 } as const;
// Plot area inside the chart quad, in uv units.
const PLOT = { x0: 0.05, x1: 0.95, y0: 0.1, y1: 0.76 } as const;

const PATH_GLSL = /* glsl */ `
const float SL_START = ${SL_START.toFixed(1)};
const float SL_STEP = ${SL_STEP.toFixed(1)};
vec2 trackPath(float s) {
  float w = smoothstep(SL_START - 24.0, SL_START - 4.0, s);
  float k = 3.14159265 * (s - SL_START) / SL_STEP;
  float bx = 2.4 * sin(s * 0.023 + 0.4) + 0.55 * sin(s * 0.071 + 1.3);
  float by = 1.2 * sin(s * 0.031 + 1.1) + 0.3 * sin(s * 0.09);
  return vec2(mix(bx, 1.9 * cos(k), w), mix(by, 0.5 * sin(k * 0.5), w));
}
`;

function smooth(a: number, b: number, x: number) {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** CPU twin of trackPath() in PATH_GLSL. */
function trackPath(s: number, out: { x: number; y: number }) {
  const w = smooth(SL_START - 24, SL_START - 4, s);
  const k = (Math.PI * (s - SL_START)) / SL_STEP;
  const bx = 2.4 * Math.sin(s * 0.023 + 0.4) + 0.55 * Math.sin(s * 0.071 + 1.3);
  const by = 1.2 * Math.sin(s * 0.031 + 1.1) + 0.3 * Math.sin(s * 0.09);
  out.x = bx + (1.9 * Math.cos(k) - bx) * w;
  out.y = by + (0.5 * Math.sin(k * 0.5) - by) * w;
}

// ---- Runtime state (module scope so update() never allocates) ----
let ctx: StageContext | null = null;
let dist = 0;
let nextRing = 0;
let factsSent = 0;
let rings: RingLayer | null = null;
let markers: Markers | null = null;
let pills: LabelPills | null = null;
let calm = true;
/** Magnet pull of the next ring this frame (0..1), for the tether. */
let pullK = 0;
const pilot = new Pilot();
const ringSpecs: RingSpec[] = [];
// Path positions before the magnet pulls a ring towards the player.
const ringHome = new Float32Array(48);
const LABEL_LIFT = 1.4;
const gateEvents: GameEvent[] = [];
const facts: GameEvent[] = [];
const barState = new Float32Array(24);
const barHeight = new Float32Array(24);
const packetFrom: Vector3[] = [];
const packetTo: Vector3[] = [];
const packetTime = new Float32Array(PACKETS);
let packetNext = 0;
const disposables: { dispose(): void }[] = [];
const meshes: (Mesh | Points)[] = [];
const uShared = {
  uDist: { value: 0 },
  uTime: { value: 0 },
  uScale: { value: 600 },
  /** 1 in comfort mode: straight ribbons, no scanlines, calmer panels. */
  uCalm: { value: 1 },
};

function pickHighlight(role: StageContext['role'], re: RegExp, fallback: string) {
  return role.highlights.find((h) => re.test(h)) ?? fallback;
}

function buildRingLabels(role: StageContext['role']): string[] {
  const filters = ['Filter: publisher', 'Filter: date range', 'Filter: audience', 'Filter: region', 'Filter: device'];
  const stack = role.stack.length ? role.stack : ['React', 'Node.js', 'Python', 'Flask', 'AWS', 'Docker'];
  const out: string[] = [];
  let f = 0;
  let k = 0;
  for (let i = 0; i < RING_N; i++) {
    if (i % 3 === 0) out.push(filters[f++ % filters.length]);
    else out.push(stack[k++ % stack.length]);
  }
  return out;
}

// ---------------------------------------------------------------- river
function buildRiver(c: StageContext) {
  const count = c.quality === 'high' ? 42000 : c.quality === 'medium' ? 28000 : 14700;
  const r = rng(1902);
  const seeds = new Float32Array(count * 4);
  for (let i = 0; i < seeds.length; i++) seeds[i] = r();
  const geo = new BufferGeometry();
  geo.setAttribute('aSeed', new BufferAttribute(seeds, 4));
  // Positions are computed in the shader; three still needs a position attribute.
  geo.setAttribute('position', new BufferAttribute(new Float32Array(count * 3), 3));
  const mat = new ShaderMaterial({
    uniforms: { ...uShared, uSize: { value: c.quality === 'low' ? 1.25 : 1 }, ...fogUniforms(meta.fog) },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec4 aSeed;
      uniform float uDist;
      uniform float uTime;
      uniform float uScale;
      uniform float uSize;
      uniform float uCalm;
      varying vec3 vCol;
      varying float vA;
      ${FOG_GLSL}
      const float L = 140.0;
      const vec3 DEEP = vec3(0.05, 0.42, 0.62);
      const vec3 CYAN = vec3(0.24, 0.88, 1.0);
      const vec3 WHITE = vec3(0.92, 0.98, 1.0);
      const vec3 VOLT = vec3(0.78, 1.0, 0.24);
      float zFlow(float r, float spd, float extra) {
        return -L + 12.0 + mod(r * L + uDist * spd + uTime * extra, L);
      }
      void main() {
        float r0 = aSeed.x, r1 = aSeed.y, r2 = aSeed.z, r3 = aSeed.w;
        vec3 p;
        float size;
        if (r3 < 0.56) {
          // River surface: meandering streamlines of points below the corridor.
          float lanes = 56.0;
          float li = floor(r1 * lanes);
          bool inLane = fract(r2 * 7.0) < 0.72;
          float lu = inLane ? (li + 0.5) / lanes * 2.0 - 1.0 : r1 * 2.0 - 1.0;
          float z = zFlow(r0, 1.15 + 0.35 * fract(li * 0.618), 4.0);
          float x = sign(lu) * pow(abs(lu), 1.3) * 42.0;
          x += (fract(r2 * 13.0) - 0.5) * (inLane ? 0.18 : 1.5);
          x += 3.6 * sin(z * 0.032 + li * 1.3 + uTime * 0.35) + 1.2 * sin(z * 0.09 + li * 0.7 - uTime * 0.5);
          float wave = 0.5 * sin(x * 0.17 + z * 0.06 + uTime * 0.9) + 0.32 * sin(x * 0.07 - z * 0.12 + uTime * 0.6);
          p = vec3(x, -4.7 + wave + (fract(r2 * 29.0) - 0.5) * 0.12, z);
          float crest = smoothstep(0.15, 0.75, wave);
          float hot = inLane ? 0.5 + 0.5 * sin(li * 2.7) : 0.0;
          vCol = mix(DEEP, CYAN, 0.3 + 0.7 * hot) + WHITE * crest * 0.45;
          vA = inLane ? 0.55 + 0.45 * hot : 0.35;
          size = 0.055 + 0.045 * crest;
        } else if (r3 < 0.9) {
          // Ribbons: twisting filament streams arcing around the corridor.
          float k = floor(fract(r3 * 37.0) * 14.0);
          float z = zFlow(r0, 1.45 + 0.06 * mod(k, 4.0), 6.0);
          float a0 = -0.55 + (k / 13.0) * 4.24;
          float R = 7.0 + mod(k * 3.7, 5.0);
          // In comfort mode the ribbons do not twist around the corridor as they approach.
          float a = a0 + (z * 0.01 + 0.32 * sin(z * 0.028 + k * 1.7 + uTime * 0.45)) * (1.0 - uCalm * 0.85);
          vec2 c = vec2(cos(a) * R * 1.35, sin(a) * R * 0.75 + 0.8);
          float t = (r1 - 0.5);
          vec2 tang = vec2(-sin(a), cos(a));
          c += tang * t * 1.6 + vec2(cos(a), sin(a)) * (r2 - 0.5) * 0.35;
          p = vec3(c, z);
          float edge = 1.0 - abs(t) * 2.0;
          vCol = mix(CYAN, WHITE, smoothstep(0.6, 1.0, edge) * 0.8);
          vA = (0.35 + 0.65 * edge) * (1.0 - uCalm * 0.35);
          size = 0.07 + 0.05 * edge;
        } else {
          // Data motes: slow sparks drifting near the corridor walls.
          float z = zFlow(r0, 1.05, 1.5);
          float x = (r1 * 2.0 - 1.0) * 15.0;
          float y = -3.6 + r2 * 10.0;
          if (abs(x) < 5.2 && y < 3.6) x = sign(x) * (5.2 + abs(x) * 0.6);
          x += 0.6 * (1.0 - uCalm * 0.6) * sin(uTime * 0.7 + r0 * 40.0);
          y += 0.5 * (1.0 - uCalm * 0.6) * sin(uTime * 0.9 + r1 * 30.0 + z * 0.05);
          p = vec3(x, y, z);
          // Decoration: cyan and white only, volt is kept for the filter rings.
          vCol = mix(CYAN, WHITE, fract(r1 * 23.0)) * 0.8;
          vA = 0.6 + 0.4 * sin(uTime * mix(2.5, 0.8, uCalm) + r0 * 60.0);
          size = 0.05 + 0.1 * fract(r1 * 17.0);
        }
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float px = size * uSize * uScale / max(0.1, -mv.z);
        // Keep sub-pixel points at 1.5 px and fade them instead of shimmering.
        vA *= clamp(px / 1.5, 0.0, 1.0);
        gl_PointSize = clamp(px, 1.5, 28.0);
        vA *= (1.0 - fogF(-mv.z)) * (1.0 - smoothstep(4.0, 11.0, p.z));
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vCol;
      varying float vA;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = dot(q, q) * 4.0;
        if (d > 1.0) discard;
        float a = exp(-d * 3.5) + (1.0 - smoothstep(0.0, 0.18, d)) * 0.6;
        gl_FragColor = vec4(vCol * a * vA * 0.8, 1.0);
          ${OUT_GLSL}
      }
    `,
  });
  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 1;
  disposables.push(geo, mat);
  return pts;
}

// ---------------------------------------------------------------- sky
function buildSky() {
  const geo = new PlaneGeometry(420, 180);
  const mat = new ShaderMaterial({
    uniforms: { uTime: uShared.uTime, uBase: { value: new Color(meta.fog.color) } },
    depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() {
        vP = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uBase;
      uniform float uTime;
      varying vec2 vP;
      void main() {
        float y = vP.y + 3.0;
        float band = exp(-abs(y) * 0.11);
        float core = exp(-abs(y + 1.0) * 0.25);
        float aur = 0.5 + 0.5 * sin(vP.x * 0.03 + uTime * 0.2 + sin(vP.x * 0.011) * 3.0);
        vec3 col = uBase + vec3(0.0, 0.05, 0.08) * band + vec3(0.02, 0.18, 0.26) * core * 0.3;
        col += vec3(0.0, 0.08, 0.1) * aur * smoothstep(0.0, 40.0, y) * exp(-y * 0.03);
        gl_FragColor = vec4(col, 1.0);
          ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.position.set(0, 10, -97);
  m.renderOrder = -10;
  disposables.push(geo, mat);
  return m;
}

// ---------------------------------------------------------------- side dashboards
function buildPanels(c: StageContext) {
  const r = rng(77);
  const data: number[] = [];
  const meta2: number[] = [];
  // Near layer: x = ±9.5, every 20 units. Far layer: x = ±17, higher and larger.
  for (let side = -1; side <= 1; side += 2) {
    for (let i = 0; i < 6; i++) {
      data.push(side * (10.2 + r() * 0.8), -1.0 + r() * 2.6, i * 20 + (side > 0 ? 10 : 0), Math.floor(r() * 4));
      meta2.push(7.2, 4.2, 1.0, r());
    }
    for (let i = 0; i < 3; i++) {
      data.push(side * (19 + r() * 2), 0.5 + r() * 2.0, i * 40 + (side > 0 ? 25 : 5), Math.floor(r() * 4));
      meta2.push(11, 6.2, 0.72, r());
    }
  }
  const base = new PlaneGeometry(1, 1);
  const geo = new InstancedBufferGeometry();
  geo.index = base.index;
  geo.setAttribute('position', base.getAttribute('position'));
  geo.setAttribute('uv', base.getAttribute('uv'));
  geo.setAttribute('aPanel', new InstancedBufferAttribute(new Float32Array(data), 4));
  geo.setAttribute('aMeta', new InstancedBufferAttribute(new Float32Array(meta2), 4));
  geo.instanceCount = data.length / 4;
  base.dispose();
  const mat = new ShaderMaterial({
    uniforms: { ...uShared, ...fogUniforms(meta.fog) },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    defines: c.quality === 'low' ? { LOW: 1 } : {},
    vertexShader: /* glsl */ `
      attribute vec4 aPanel; // x, y, s, type
      attribute vec4 aMeta;  // w, h, facing (cos), seed
      uniform float uDist;
      uniform float uCalm;
      varying vec2 vUv;
      varying vec4 vMeta;
      varying float vType;
      varying float vDepth;
      varying float vNear;
      void main() {
        float side = sign(aPanel.x);
        float z = -108.0 + mod(uDist + aPanel.z, 120.0);
        float ang = 0.95 * aMeta.z;
        vec3 tang = vec3(cos(ang), 0.0, side * sin(ang));
        vec3 p = vec3(aPanel.x, aPanel.y, z) + tang * position.x * aMeta.x + vec3(0.0, 1.0, 0.0) * position.y * aMeta.y;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        vUv = uv;
        vMeta = aMeta;
        vType = aPanel.w;
        vDepth = -mv.z;
        // Comfort: big panels fade out before they sweep across the edge of view.
        vNear = 1.0 - uCalm * smoothstep(-38.0, -16.0, z);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCalm;
      varying vec2 vUv;
      varying vec4 vMeta;
      varying float vType;
      varying float vDepth;
      varying float vNear;
      ${FOG_GLSL}
      const vec3 CYAN = vec3(0.24, 0.88, 1.0);
      const vec3 VOLT = vec3(0.78, 1.0, 0.24);
      float h1(float n) { return fract(sin(n) * 43758.5453); }
      void main() {
        vec2 sz = vMeta.xy;
        vec2 w = vUv * sz;
        float seed = vMeta.w * 100.0;
        float edge = min(min(w.x, sz.x - w.x), min(w.y, sz.y - w.y));
        float frame = 1.0 - smoothstep(0.03, 0.07, edge);
        float glowEdge = exp(-edge * 5.0) * 0.25;
        vec2 cd = min(w, sz - w);
        float corner = step(cd.x, 0.55) * step(cd.y, 0.55) * (1.0 - smoothstep(0.06, 0.11, edge));
        float bg = 0.04;
        vec2 g = fract(w * 2.0);
        float grid = (1.0 - smoothstep(0.0, 0.04, min(g.x, g.y))) * 0.12;
        float content = 0.0;
        float volt = 0.0;
        // Header: title bar and skeleton text.
        float hy = 1.0 - vUv.y;
        if (hy < 0.13) {
          float hx = vUv.x * 14.0;
          float word = step(0.25, fract(hx)) * step(h1(floor(hx) + seed), 0.75) * step(vUv.x, 0.55);
          content += word * step(0.035, hy) * step(hy, 0.085) * 0.55;
          float dot1 = 1.0 - smoothstep(0.012, 0.02, length((vUv - vec2(0.93, 0.94)) * vec2(sz.x / sz.y, 1.0)));
          volt += dot1 * (0.6 + 0.4 * sin(uTime * mix(4.0, 1.0, uCalm) + seed));
        } else {
          vec2 c = vec2((vUv.x - 0.06) / 0.88, (vUv.y - 0.08) / 0.75);
          if (c.x > 0.0 && c.x < 1.0 && c.y > 0.0 && c.y < 1.0) {
            int t = int(vType + 0.5);
            if (t == 0) {
              float n = 12.0;
              float i = floor(c.x * n);
              float hgt = 0.18 + 0.7 * h1(i + seed) + 0.08 * sin(uTime * 1.3 + i * 0.9 + seed);
              float bar = step(fract(c.x * n), 0.68) * step(c.y, hgt);
              float top = bar * step(hgt - 0.03, c.y);
              content += bar * (0.35 + 0.4 * c.y) + top * 0.8;
              volt += bar * step(h1(i + seed * 2.0), 0.12) * 0.7;
            } else if (t == 1) {
              float x = c.x * 6.2831;
              float y = 0.5 + 0.22 * sin(x * 1.3 + uTime * 0.9 + seed) + 0.1 * sin(x * 3.7 - uTime * 1.6) + 0.05 * sin(x * 9.0 + seed);
              float y2 = 0.35 + 0.15 * sin(x * 0.9 - uTime * 0.6 + seed * 2.0);
              float d1 = abs(c.y - y);
              content += exp(-d1 * 70.0) * 1.2 + step(c.y, y) * 0.12 * c.y;
              content += exp(-abs(c.y - y2) * 90.0) * 0.5;
              float head = fract(uTime * 0.15 + h1(seed));
              volt += (1.0 - smoothstep(0.0, 0.02, length(vec2((c.x - head) * sz.x / sz.y, c.y - (0.5 + 0.22 * sin(head * 6.2831 * 1.3 + uTime * 0.9 + seed) + 0.1 * sin(head * 6.2831 * 3.7 - uTime * 1.6) + 0.05 * sin(head * 6.2831 * 9.0 + seed)))))) * 1.5;
            } else if (t == 2) {
              vec2 cells = vec2(14.0, 7.0);
              vec2 id = floor(c * cells);
              vec2 f = fract(c * cells);
              float v = h1(id.x * 7.0 + id.y * 31.0 + seed);
              v = 0.5 + 0.5 * sin(uTime * (0.6 + v) + v * 20.0);
              float cell = step(0.1, f.x) * step(0.1, f.y);
              content += cell * v * v * 0.75;
              volt += cell * step(0.93, v) * 0.5;
            } else {
              vec2 dc = (c - vec2(0.24, 0.5)) * vec2(sz.x / sz.y * 0.88 / 0.75, 1.0);
              float rr = length(dc);
              float a = atan(dc.y, dc.x) / 6.2831 + 0.5;
              float frac1 = 0.62 + 0.1 * sin(uTime * 0.7 + seed);
              float ring = (1.0 - smoothstep(0.01, 0.03, abs(rr - 0.32)));
              content += ring * (a < frac1 ? 0.9 : 0.18);
              volt += ring * step(frac1, a) * step(a, frac1 + 0.12) * 0.8;
              float row = floor(c.y * 6.0);
              float rw = 0.25 + 0.4 * h1(row + seed);
              content += step(0.55, c.x) * step(c.x, 0.55 + rw) * step(0.3, fract(c.y * 6.0)) * step(fract(c.y * 6.0), 0.7) * 0.45;
            }
          }
        }
        float scan = mix(0.82 + 0.18 * sin(w.y * 40.0 - uTime * 3.0), 1.0, uCalm);
        #ifdef LOW
          scan = 1.0;
        #endif
        float sweep = exp(-abs(fract(vUv.y - uTime * 0.12 + vMeta.w) - 0.5) * 30.0) * 0.25;
        // Decoration: volt accents are muted so they never read as a pickup.
        vec3 col = CYAN * (bg + grid + content * scan + frame * 0.9 + glowEdge + corner * 0.9 + sweep) + mix(CYAN, VOLT, 0.4) * volt * 0.5;
        float a = (1.0 - fogF(vDepth)) * vNear;
        gl_FragColor = vec4(col * a * 0.3, 1.0);
          ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.frustumCulled = false;
  m.renderOrder = 2;
  disposables.push(geo, mat);
  return m;
}

// ---------------------------------------------------------------- thread
function buildThread() {
  const step = 0.7;
  const from = REG_START - 70;
  const to = SL_START + SL_STEP * (SL_N - 1) + 8;
  const n = Math.floor((to - from) / step);
  const s = new Float32Array(n);
  for (let i = 0; i < n; i++) s[i] = from + i * step;
  const geo = new BufferGeometry();
  geo.setAttribute('aS', new BufferAttribute(s, 1));
  geo.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  const mat = new ShaderMaterial({
    uniforms: { ...uShared, ...fogUniforms(meta.fog) },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aS;
      uniform float uDist;
      uniform float uTime;
      uniform float uScale;
      uniform float uCalm;
      varying float vA;
      varying float vV;
      ${FOG_GLSL}
      ${PATH_GLSL}
      void main() {
        float z = uDist - aS;
        vec3 p = vec3(trackPath(aS), z);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float pulse = 0.5 + 0.5 * sin(aS * 0.9 - uTime * mix(9.0, 2.5, uCalm));
        float px = (0.07 + 0.05 * pulse) * uScale / max(0.1, -mv.z);
        gl_PointSize = clamp(px, 1.5, 14.0);
        vA = (1.0 - fogF(-mv.z)) * smoothstep(-70.0, -12.0, z) * (1.0 - smoothstep(-6.0, -1.0, z)) * (0.35 + 0.65 * pulse);
        vV = pulse;
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA;
      varying float vV;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = dot(q, q) * 4.0;
        if (d > 1.0) discard;
        vec3 col = mix(vec3(0.24, 0.88, 1.0), vec3(0.5, 0.95, 0.65), vV);
        gl_FragColor = vec4(col * exp(-d * 3.0) * vA * 0.8, 1.0);
          ${OUT_GLSL}
      }
    `,
  });
  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 3;
  disposables.push(geo, mat);
  return pts;
}

// ---------------------------------------------------------------- horizon chart
function buildChart(role: StageContext['role']) {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 128;
  const g = canvas.getContext('2d')!;
  const product = HIGHLIGHTS.covaler.product.test(role.highlights.join(' ')) ? 'NARRATIIVE' : role.company.toUpperCase();
  g.font = '700 54px "JetBrains Mono", ui-monospace, Menlo, monospace';
  g.textBaseline = 'middle';
  g.shadowColor = '#3de0ff';
  g.shadowBlur = 18;
  g.fillStyle = '#e8fbff';
  g.fillText(`${product} · DASHBOARD`, 8, 64, 760);
  g.font = '500 30px "JetBrains Mono", ui-monospace, Menlo, monospace';
  g.shadowColor = '#c6ff3d';
  g.fillStyle = '#c6ff3d';
  g.textAlign = 'right';
  g.fillText('● LIVE', 1016, 64);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  tex.minFilter = LinearFilter;
  tex.generateMipmaps = false;

  const geo = new PlaneGeometry(CHART.w, CHART.h);
  const mat = new ShaderMaterial({
    uniforms: {
      uTime: uShared.uTime,
      uCalm: uShared.uCalm,
      uBar: { value: barState },
      uH: { value: barHeight },
      uN: { value: RING_N },
      uTitle: { value: tex },
      uFade: { value: 0 },
      uAspect: { value: CHART.w / CHART.h },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uCalm;
      uniform float uBar[24];
      uniform float uH[24];
      uniform float uN;
      uniform sampler2D uTitle;
      uniform float uFade;
      uniform float uAspect;
      varying vec2 vUv;
      const vec3 CYAN = vec3(0.24, 0.88, 1.0);
      const vec3 VOLT = vec3(0.78, 1.0, 0.24);
      const vec3 WHITE = vec3(0.92, 0.98, 1.0);
      const vec4 PLOT = vec4(${PLOT.x0}, ${PLOT.y0}, ${PLOT.x1}, ${PLOT.y1});
      float grown(int i) {
        float s = uBar[i];
        if (s < 0.0) return 0.0;
        float k = clamp((uTime - s) / 0.7, 0.0, 1.0);
        float m = k - 1.0; // pow() of a negative base is NaN in GLSL
        float e = 1.0 + 2.2 * m * m * m + 1.2 * m * m;
        return uH[i] * e;
      }
      void main() {
        vec2 uv = vUv;
        vec2 w = uv * vec2(uAspect, 1.0);
        float edge = min(min(w.x, uAspect - w.x), min(w.y, 1.0 - w.y));
        float frame = (1.0 - smoothstep(0.003, 0.006, edge)) * 0.5;
        vec2 cd = min(w, vec2(uAspect, 1.0) - w);
        float corner = step(cd.x, 0.06) * step(cd.y, 0.06) * (1.0 - smoothstep(0.006, 0.012, edge));
        vec3 col = CYAN * (0.025 + frame + corner * 1.4);
        // Title strip.
        if (uv.y > 0.82 && uv.y < 0.97 && uv.x > 0.04 && uv.x < 0.96) {
          vec4 t = texture2D(uTitle, vec2((uv.x - 0.04) / 0.92, (uv.y - 0.82) / 0.15));
          col += t.rgb * t.a * 0.95;
        }
        vec2 c = (uv - PLOT.xy) / (PLOT.zw - PLOT.xy);
        if (c.x > 0.0 && c.x < 1.0 && c.y > -0.02 && c.y < 1.05) {
          // Grid and axis.
          float gy = abs(fract(c.y * 4.0 + 0.5) - 0.5) / 4.0;
          col += CYAN * (1.0 - smoothstep(0.0, 0.004, gy)) * 0.09;
          col += CYAN * (1.0 - smoothstep(0.0, 0.006, abs(c.y))) * 0.6;
          float fx = c.x * uN;
          int i = int(floor(fx));
          float lx = fract(fx);
          float s = uBar[i];
          float inBar = step(0.16, lx) * step(lx, 0.84);
          if (s >= 0.0) {
            float h = grown(i);
            float body = inBar * step(0.0, c.y) * step(c.y, h);
            float age = uTime - s;
            float stripe = 0.75 + 0.25 * step(0.5, fract(c.y * 40.0));
            vec3 bc = mix(CYAN * 0.55, WHITE, smoothstep(0.0, max(h, 0.01), c.y) * 0.55) * stripe;
            float flash = exp(-max(age, 0.0) * 2.0);
            bc = mix(bc, VOLT * 1.3, flash * 0.8);
            col += bc * body * 0.9;
            float cap = inBar * (1.0 - smoothstep(0.0, 0.012, abs(c.y - h)));
            col += VOLT * cap * 1.4;
            // Glow halo around fresh bars.
            float halo = exp(-abs(lx - 0.5) * 6.0) * step(0.0, c.y) * step(c.y, h + 0.05) * flash;
            col += VOLT * halo * 0.25;
          } else if (s < -1.5) {
            // Missed filter: a dim dashed ghost bar.
            float ghost = inBar * step(0.0, c.y) * step(c.y, uH[i]);
            float outline = ghost * (1.0 - step(0.2, lx) * step(lx, 0.8) * step(c.y, uH[i] - 0.015));
            col += CYAN * outline * step(0.5, fract(c.y * 30.0)) * 0.35;
          } else {
            col += CYAN * inBar * (1.0 - smoothstep(0.0, 0.012, c.y)) * step(0.0, c.y) * 0.35;
          }
          // Trend line between consecutive built bars.
          float t = fx - 0.5;
          int a = int(floor(t));
          if (a >= 0 && a + 1 < int(uN) && uBar[a] >= 0.0 && uBar[a + 1] >= 0.0) {
            float y = mix(grown(a), grown(a + 1), smoothstep(0.0, 1.0, fract(t))) + 0.06;
            float ld = abs(c.y - y);
            col += WHITE * (1.0 - smoothstep(0.003, 0.009, ld)) * 0.9 + CYAN * exp(-ld * 60.0) * 0.3;
          }
        }
        float scan = mix(0.9 + 0.1 * sin(uv.y * 400.0 - uTime * 6.0), 1.0, uCalm);
        gl_FragColor = vec4(col * scan * uFade, 1.0);
          ${OUT_GLSL}
      }
    `,
  });
  const m = new Mesh(geo, mat);
  m.position.set(CHART.x, CHART.y, CHART.z);
  m.renderOrder = 0;
  disposables.push(geo, mat, tex);
  return { mesh: m, fade: mat.uniforms.uFade };
}

// ---------------------------------------------------------------- packets
function buildPackets() {
  const n = PACKETS * TRAIL;
  const slot = new Float32Array(n * 2);
  for (let i = 0; i < PACKETS; i++)
    for (let j = 0; j < TRAIL; j++) slot.set([i, j / (TRAIL - 1)], (i * TRAIL + j) * 2);
  const geo = new BufferGeometry();
  geo.setAttribute('aSlot', new BufferAttribute(slot, 2));
  geo.setAttribute('position', new BufferAttribute(new Float32Array(n * 3), 3));
  for (let i = 0; i < PACKETS; i++) {
    packetFrom.push(new Vector3());
    packetTo.push(new Vector3());
    packetTime[i] = -10;
  }
  const mat = new ShaderMaterial({
    uniforms: {
      uTime: uShared.uTime,
      uScale: uShared.uScale,
      uFrom: { value: packetFrom },
      uTo: { value: packetTo },
      uStart: { value: packetTime },
    },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute vec2 aSlot;
      uniform float uTime;
      uniform float uScale;
      uniform vec3 uFrom[${PACKETS}];
      uniform vec3 uTo[${PACKETS}];
      uniform float uStart[${PACKETS}];
      varying float vA;
      void main() {
        int i = int(aSlot.x + 0.5);
        float k = (uTime - uStart[i]) / ${PACKET_TIME.toFixed(2)} - aSlot.y * 0.22;
        float live = step(0.0, k) * step(k, 1.0);
        k = clamp(k, 0.0, 1.0);
        float e = 1.0 - pow(1.0 - k, 2.2);
        vec3 a = uFrom[i];
        vec3 b = uTo[i];
        vec3 ctrl = vec3(mix(a.x, b.x, 0.3), max(a.y, b.y) + 4.0, mix(a.z, b.z, 0.35));
        vec3 p = mix(mix(a, ctrl, e), mix(ctrl, b, e), e);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float head = 1.0 - aSlot.y;
        gl_PointSize = clamp((0.08 + 0.22 * head) * uScale / max(0.1, -mv.z), 1.5, 40.0);
        vA = live * head * (1.0 - smoothstep(0.85, 1.0, k) * 0.5);
      }
    `,
    fragmentShader: /* glsl */ `
      varying float vA;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float d = dot(q, q) * 4.0;
        if (d > 1.0) discard;
        vec3 col = mix(vec3(0.78, 1.0, 0.24), vec3(1.0), exp(-d * 10.0));
        gl_FragColor = vec4(col * exp(-d * 2.5) * vA, 1.0);
          ${OUT_GLSL}
      }
    `,
  });
  const pts = new Points(geo, mat);
  pts.frustumCulled = false;
  pts.renderOrder = 6;
  disposables.push(geo, mat);
  return pts;
}

const FACT_DUE = [0.3, 0.72];
const apPt = { x: 0, y: 0 };
let chartFade: { value: number } | null = null;

const stage: Stage = {
  meta,

  enter(c) {
    ctx = c;
    dist = 0;
    nextRing = 0;
    factsSent = 0;
    pilot.reset();
    packetNext = 0;
    disposables.length = 0;
    meshes.length = 0;
    ringSpecs.length = 0;
    gateEvents.length = 0;
    facts.length = 0;
    packetFrom.length = 0;
    packetTo.length = 0;
    uShared.uDist.value = 0;
    uShared.uTime.value = 0;
    uShared.uScale.value = pointScale(c.renderer, c.camera);
    calm = c.comfort !== false || c.reduced;
    uShared.uCalm.value = calm ? 1 : 0;
    pullK = 0;

    const names = buildRingLabels(c.role);
    const pt = { x: 0, y: 0 };
    for (let i = 0; i < RING_N; i++) {
      const slalom = i >= REG_N;
      const s = slalom ? SL_START + (i - REG_N) * SL_STEP : REG_START + i * REG_STEP;
      trackPath(s, pt);
      ringSpecs.push({ x: pt.x, y: pt.y, s, r: slalom ? 1.15 : 1.35 });
      ringHome[i * 2] = pt.x;
      ringHome[i * 2 + 1] = pt.y;
      gateEvents.push({ type: 'gate', label: names[i], points: slalom ? 150 : 100 });
    }
    barState.fill(-1);
    barHeight.fill(0);
    for (let i = 0; i < RING_N; i++) {
      const k = i / (RING_N - 1);
      barHeight[i] = Math.min(0.95, Math.max(0.12, 0.22 + 0.6 * k + 0.13 * Math.sin(i * 1.9) + 0.06 * Math.sin(i * 4.3)));
    }
    facts.push(
      {
        type: 'fact',
        text: pickHighlight(c.role, HIGHLIGHTS.covaler.dashboard, 'Built the Narratiive Dashboard for filtering and visualising publisher data.'),
      },
      {
        type: 'fact',
        text: pickHighlight(c.role, HIGHLIGHTS.covaler.delivery, 'Implemented CI/CD with Buildkite and Docker, and integrated AWS services.'),
      },
    );

    const low = c.quality === 'low';
    // Filter rings are gates: volt, with the shared dashed ring and reticle.
    rings = new RingLayer(ringSpecs, { color: c.palette.volt, hit: c.palette.flow, low, reduced: c.reduced }, meta.fog);
    markers = new Markers(8, c.palette, { near: meta.fog.near, far: meta.fog.far * 0.9 }, calm);
    pills = new LabelPills(names.map((text) => ({ text })), c.renderer, c.palette, 3);
    const chart = buildChart(c.role);
    chartFade = chart.fade;
    meshes.push(buildSky(), buildRiver(c), buildPanels(c), buildThread(), rings.mesh, chart.mesh, buildPackets(), markers.mesh, pills.mesh);
    for (const m of meshes) c.root.add(m);
  },

  update(t, dt, p) {
    const c = ctx;
    if (!c || !rings || !markers || !pills) return;
    dist += c.speed * dt;
    uShared.uDist.value = dist;
    uShared.uTime.value = t;
    uShared.uScale.value = pointScale(c.renderer, c.camera);
    rings.set(dist, t);
    if (chartFade) chartFade.value = Math.min(1, t / 1.5);

    // Filter magnet: the next ring leans towards a player who is close, so a
    // near miss still threads. It never moves more than MAGNET_MAX.
    if (nextRing < RING_N) {
      const r = ringSpecs[nextRing];
      const z = dist - r.s;
      if (z > -16) {
        const hx = ringHome[nextRing * 2];
        const hy = ringHome[nextRing * 2 + 1];
        const dx = c.player.pos.x - hx;
        const dy = c.player.pos.y - hy;
        const d = Math.sqrt(dx * dx + dy * dy);
        const reach = Math.max(0, Math.min(1, (MAGNET_RANGE - d) / 1.2));
        const pull = Math.min(MAGNET_MAX, d * 0.6) * reach * Math.min(1, (z + 16) / 12);
        const inv = d > 1e-4 ? pull / d : 0;
        r.x = hx + dx * inv;
        r.y = hy + dy * inv;
        rings.move(nextRing, r.x, r.y);
        pullK = reach * Math.min(1, (z + 16) / 12);
      } else pullK = 0;
    }

    while (nextRing < RING_N && dist >= ringSpecs[nextRing].s) {
      const r = ringSpecs[nextRing];
      const dx = c.player.pos.x - r.x;
      const dy = c.player.pos.y - r.y;
      const ok = dx * dx + dy * dy < r.r * r.r * 0.9;
      if (ok) {
        rings.mark(nextRing, t, 1);
        c.emit(gateEvents[nextRing]);
        const slot = packetNext++ % PACKETS;
        packetFrom[slot].set(c.player.pos.x, c.player.pos.y, 0);
        packetTo[slot].set(
          CHART.x + CHART.w * (PLOT.x0 - 0.5 + (PLOT.x1 - PLOT.x0) * ((nextRing + 0.5) / RING_N)),
          CHART.y + CHART.h * (PLOT.y0 - 0.5 + (PLOT.y1 - PLOT.y0) * barHeight[nextRing]),
          CHART.z,
        );
        packetTime[slot] = t;
        barState[nextRing] = t + PACKET_TIME * 0.92;
      } else {
        rings.mark(nextRing, t, -1);
        barState[nextRing] = -2;
      }
      nextRing++;
      pullK = 0;
    }

    // Shared good signature on the upcoming rings, the magnet tether and labels.
    markers.begin(c.player.pos);
    pills.begin();
    for (let i = nextRing; i < Math.min(RING_N, nextRing + 6); i++) {
      const r = ringSpecs[i];
      const z = dist - r.s;
      if (z < -96) break;
      markers.gate(r.x, r.y, z, r.r, GOOD, 1, i);
      if (i === nextRing && pullK > 0.05) markers.tether(r.x, r.y, z, GOOD, pullK);
      pills.add(i, r.x, r.y + r.r * LABEL_LIFT, z, 0.36);
    }
    markers.end(t);
    pills.end(c.camera);

    if (factsSent < facts.length && p >= FACT_DUE[factsSent]) c.emit(facts[factsSent++]);
  },


  autopilot(out) {
    if (!ctx) return false;
    pilot.begin(ctx.player, ctx.speed);
    // Thread the next two filters; past the last one, follow the river's line.
    for (let i = nextRing; i < Math.min(RING_N, nextRing + 2); i++) {
      pilot.goal(ringHome[i * 2], ringHome[i * 2 + 1], dist - ringSpecs[i].s, true);
    }
    if (nextRing >= RING_N) {
      trackPath(dist + 12, apPt);
      pilot.goal(apPt.x, apPt.y, -12);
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
    chartFade = null;
    ctx = null;
    meshes.length = 0;
    disposables.length = 0;
  },
};

export default stage;
