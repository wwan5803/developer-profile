/**
 * GLSL for the Live Grid. All motion happens here, driven by a handful of
 * uniforms; the CPU only updates those uniforms each frame.
 *
 * Colours are written in sRGB directly (ShaderMaterial skips colour management).
 */

/** Shared field: terrain, pointer charge, ripple shockwaves, fog and intro. */
const FIELD = /* glsl */ `
uniform float uTime;
uniform float uIntro;
uniform vec3 uPointer;     // x, z on the plane, strength 0..1
uniform float uPointerR;
uniform vec3 uRipples[3];  // x, z, start time
uniform float uDim;
uniform vec2 uFog;         // near, far (view depth)
uniform float uScale;      // drawing-buffer pixels per world unit at distance 1

const vec3 VOLT = vec3(0.776, 1.0, 0.239);
const vec3 FLOW = vec3(0.239, 0.878, 1.0);
const vec3 HEAT = vec3(1.0, 0.478, 0.271);
const vec3 WIRE = vec3(0.55, 0.66, 1.0);

float terrain(vec2 p) {
  float t = uTime;
  return sin(p.x * 0.17 + t * 0.13) * 0.6
       + sin(p.y * 0.21 - t * 0.09 + p.x * 0.06) * 0.5
       + sin((p.x + p.y) * 0.47 + t * 0.27) * 0.12;
}

float pointerAt(vec2 p) {
  vec2 d = p - uPointer.xy;
  return exp(-dot(d, d) / (uPointerR * uPointerR)) * uPointer.z;
}

float rippleAt(vec2 p) {
  float s = 0.0;
  for (int i = 0; i < 3; i++) {
    float age = uTime - uRipples[i].z;
    if (age > 0.0 && age < 4.5) {
      float w = distance(p, uRipples[i].xy) - age * 7.5;
      s += exp(-w * w * 0.7) * exp(-age * 0.85);
    }
  }
  return s;
}

// Returns the displaced position; glow carries pointer and ripple energy.
vec3 field(vec3 pos, out float glow) {
  float pr = pointerAt(pos.xz);
  float rp = rippleAt(pos.xz);
  glow = pr * 1.1 + rp * 1.5;
  pos.y = terrain(pos.xz) + pr * 0.55 + rp * 0.45;
  return pos;
}

float fogAt(float depth) {
  return 1.0 - smoothstep(uFog.x, uFog.y, depth);
}
`;

export const nodeVert = /* glsl */ `
${FIELD}
uniform float uSize;
attribute vec4 aData; // phase, size, type, dist
varying vec3 vColor;
varying float vAlpha;
varying float vHot;

void main() {
  float g;
  vec3 p = field(position, g);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;

  // Power up from the centre outwards, with a flash at the wavefront.
  float front = uIntro * 1.08;
  float on = smoothstep(aData.w - 0.05, aData.w, front);
  float w = (front - aData.w) * 12.0;
  float flash = exp(-w * w) * (1.0 - step(1.0, uIntro));

  float rate = 0.6 + fract(aData.x * 13.7) * 2.2;
  float tw = 0.62 + 0.38 * sin(uTime * rate + aData.x * 6.2831);

  vColor = aData.z > 1.5 ? FLOW : aData.z > 0.5 ? VOLT : vec3(0.68, 0.76, 1.0);
  vColor = mix(vColor, VOLT, clamp(g * 0.6, 0.0, 1.0));
  vHot = clamp(g + flash, 0.0, 1.5);

  float fog = fogAt(-mv.z);
  vAlpha = on * (tw * 0.75 + g + flash * 1.6) * fog * uDim;

  float size = uSize * aData.y * (1.0 + g * 0.7 + flash * 0.8);
#ifdef GLOW
  size *= 4.2;
  vAlpha *= 0.075;
#endif
  gl_PointSize = clamp(size * uScale / -mv.z, 1.0, 160.0);
}
`;

export const nodeFrag = /* glsl */ `
varying vec3 vColor;
varying float vAlpha;
varying float vHot;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
#ifdef GLOW
  float a = exp(-d * d * 4.5);
  gl_FragColor = vec4(vColor, a * vAlpha);
#else
  float halo = smoothstep(1.0, 0.0, d);
  float core = exp(-d * d * 18.0);
  float a = halo * halo * 0.45 + core;
  vec3 col = mix(vColor, vec3(1.0), core * (0.35 + vHot * 0.4));
  gl_FragColor = vec4(col, a * vAlpha);
#endif
}
`;

export const lineVert = /* glsl */ `
${FIELD}
attribute float aProg;
attribute vec4 aEdge; // phase, speed, colour, dist
varying float vProg;
varying vec4 vEdge;
varying float vGlow;
varying float vFog;

void main() {
  float g;
  vec3 p = field(position, g);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  vProg = aProg;
  vEdge = aEdge;
  vGlow = g;
  vFog = fogAt(-mv.z) * uDim;
}
`;

export const lineFrag = /* glsl */ `
uniform float uTime;
uniform float uLines;
varying float vProg;
varying vec4 vEdge;
varying float vGlow;
varying float vFog;

const vec3 VOLT = vec3(0.776, 1.0, 0.239);
const vec3 FLOW = vec3(0.239, 0.878, 1.0);
const vec3 HEAT = vec3(1.0, 0.478, 0.271);
const vec3 WIRE = vec3(0.55, 0.66, 1.0);

void main() {
  // Lines draw in from the centre outwards, each from its start towards its end.
  float drawn = clamp((uLines * 1.25 - vEdge.w) * 5.0, 0.0, 1.0);
  if (vProg > drawn) discard;

  vec3 pc = vEdge.z > 1.5 ? HEAT : vEdge.z > 0.5 ? FLOW : VOLT;

  // A packet travels 0 -> 1 for part of each cycle, with a short tail behind it.
  float head = fract(uTime * vEdge.y + vEdge.x) * 2.6 - 0.8;
  float d = vProg - head;
  float packet = exp(-d * d * 160.0) * 2.4;
  float tail = d < 0.0 ? exp(d * 9.0) * 0.35 : 0.0;
  float energy = (packet + tail) * uLines;

  vec3 col = WIRE * (0.2 + vGlow * 0.4) + pc * energy + VOLT * vGlow * 0.12;
  gl_FragColor = vec4(col * vFog, 1.0);
}
`;

export const hubVert = /* glsl */ `
${FIELD}
uniform float uSize;
attribute vec4 aData; // phase, size, type, dist
varying vec3 vColor;
varying float vAlpha;
varying float vPhase;

void main() {
  float g;
  vec3 p = field(position, g);
  p.y += 0.15;
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  float on = smoothstep(aData.w - 0.05, aData.w + 0.05, uIntro * 1.08);
  vColor = aData.z > 0.5 ? FLOW : VOLT;
  vPhase = aData.x;
  vAlpha = on * fogAt(-mv.z) * uDim * (1.0 + g * 0.5);
  gl_PointSize = clamp(uSize * aData.y * uScale / -mv.z, 2.0, 220.0);
}
`;

export const hubFrag = /* glsl */ `
uniform float uTime;
varying vec3 vColor;
varying float vAlpha;
varying float vPhase;

void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = exp(-d * d * 90.0) * 1.6;
  float glow = exp(-d * d * 9.0) * 0.4;
  float rw = (d - 0.42) * 26.0;
  float ring = exp(-rw * rw) * 0.55;
  // An expanding halo ring, like a beacon taking in energy.
  float r = fract(uTime * 0.32 + vPhase);
  float ew = (d - r) * 16.0;
  float beacon = exp(-ew * ew) * (1.0 - r) * 0.7;
  float edge = 1.0 - smoothstep(0.85, 1.0, d);
  vec3 col = vColor * (glow + ring + beacon) * edge + vec3(1.0) * core;
  gl_FragColor = vec4(col * vAlpha, 1.0);
}
`;
