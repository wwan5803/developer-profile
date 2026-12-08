// Private helpers shared by the Covaler and Centr stages.
import { Color, PerspectiveCamera, Vector2, WebGLRenderer } from 'three';

export interface FogSpec {
  color: number;
  near: number;
  far: number;
}

/** Manual fog uniforms so additive materials can fade to black instead of to fog colour. */
export function fogUniforms(fog: FogSpec) {
  return {
    uFogColor: { value: new Color(fog.color) },
    uFogNear: { value: fog.near },
    uFogFar: { value: fog.far },
  };
}

/** GLSL: fog factor from view depth (0 = clear, 1 = fully fogged). */
export const FOG_GLSL = /* glsl */ `
uniform vec3 uFogColor;
uniform float uFogNear;
uniform float uFogFar;
float fogF(float depth) { return smoothstep(uFogNear, uFogFar, depth); }
`;

/** Deterministic PRNG so layouts are identical on every run. */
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

const tmpSize = new Vector2();

/** Pixels per world unit at depth 1, for gl_PointSize = size * scale / depth. */
export function pointScale(renderer: WebGLRenderer, camera: PerspectiveCamera): number {
  renderer.getDrawingBufferSize(tmpSize);
  return tmpSize.y / (2 * Math.tan((camera.fov * Math.PI) / 360));
}

export const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/** GLSL: tone mapping and output colour space, matching the engine's materials. */
export const OUT_GLSL = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;
