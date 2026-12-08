// Instanced glowing gate rings drawn as a ring SDF on camera-facing quads.
// One draw call for every ring in a stage. Each ring keeps a state slot
// (time of pass and result) so the shader can brighten or dim it. The thin
// rotating ring and the approach reticle come from the shared Markers
// (_shared/interactive.ts), so every gate in the game reads the same way.
import {
  AdditiveBlending,
  Color,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  PlaneGeometry,
  ShaderMaterial,
} from 'three';
import { FOG_GLSL, FogSpec, OUT_GLSL, fogUniforms } from './util';

export interface RingSpec {
  x: number;
  y: number;
  s: number;
  r: number;
}

export interface RingStyle {
  color: number;
  hit: number;
  low: boolean;
  reduced: boolean;
}

export class RingLayer {
  readonly mesh: Mesh;
  readonly uniforms: Record<string, { value: unknown }>;
  private readonly stateAttr: InstancedBufferAttribute;
  private readonly dataAttr: InstancedBufferAttribute;
  private readonly geometry: InstancedBufferGeometry;
  private readonly material: ShaderMaterial;

  constructor(rings: RingSpec[], style: RingStyle, fog: FogSpec) {
    const n = rings.length;
    const data = new Float32Array(n * 4);
    const state = new Float32Array(n * 2);
    rings.forEach((r, i) => {
      data.set([r.x, r.y, r.s, r.r], i * 4);
      state.set([-1, 0], i * 2);
    });
    const base = new PlaneGeometry(1, 1);
    this.geometry = new InstancedBufferGeometry();
    this.geometry.index = base.index;
    this.geometry.setAttribute('position', base.getAttribute('position'));
    this.dataAttr = new InstancedBufferAttribute(data, 4);
    this.geometry.setAttribute('aRing', this.dataAttr);
    this.stateAttr = new InstancedBufferAttribute(state, 2);
    this.geometry.setAttribute('aState', this.stateAttr);
    this.geometry.instanceCount = n;
    base.dispose();

    this.uniforms = {
      uDist: { value: 0 },
      uTime: { value: 0 },
      uColor: { value: new Color(style.color) },
      uHit: { value: new Color(style.hit) },
      ...fogUniforms(fog),
    };
    this.material = new ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      defines: { ...(style.low ? { LOW: 1 } : {}), ...(style.reduced ? { REDUCED: 1 } : {}) },
      vertexShader: /* glsl */ `
        attribute vec4 aRing;
        attribute vec2 aState;
        uniform float uDist;
        uniform float uTime;
        varying vec2 vL;
        varying float vDepth;
        varying float vZ;
        varying vec2 vState;
        varying float vSeed;
        void main() {
          float z = uDist - aRing.z;
          float age = aState.x < 0.0 ? 0.0 : uTime - aState.x;
          float grow = aState.y > 0.5 ? 1.0 + 0.2 * (1.0 - exp(-age * 6.0)) : 1.0;
          vL = position.xy * 2.6;
          vec3 p = vec3(aRing.xy + vL * aRing.w * grow, z);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_Position = projectionMatrix * mv;
          vDepth = -mv.z;
          vZ = z;
          vState = vec2(age, aState.y);
          vSeed = aRing.z;
          if (z < -98.0 || z > 9.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uColor;
        uniform vec3 uHit;
        varying vec2 vL;
        varying float vDepth;
        varying float vZ;
        varying vec2 vState;
        varying float vSeed;
        ${FOG_GLSL}
        void main() {
          float d = length(vL);
          if (d > 1.5) discard;
          float band = abs(d - 1.0);
          float px = fwidth(d) * 1.2;
          float core = 1.0 - smoothstep(0.035, 0.035 + px, band);
          float glow = exp(-band * 16.0) * 0.42 + exp(-band * 5.0) * 0.1;
          float approach = smoothstep(-30.0, -4.0, vZ);
          float fill = (1.0 - smoothstep(0.0, 1.0, d)) * 0.04 * (1.0 + approach);
          #ifdef LOW
            float shape = core + glow;
          #else
            float shape = core + glow + fill;
          #endif
          vec3 col = uColor * (0.75 + 0.35 * approach);
          float a = 1.0;
          if (vState.y > 0.5) {
            // Threaded: tint to the hit colour and fade as it widens (no white flash).
            col = mix(uHit, uColor, 0.35) * 1.1;
            a = clamp(1.0 - vState.x / 0.25, 0.0, 1.0);
          } else if (vState.y < -0.5) {
            col = uColor * 0.35;
            a = clamp(1.0 - vState.x / 0.6, 0.0, 1.0) * 0.6;
          }
          float nearFade = 1.0 - smoothstep(0.5, 4.0, vZ);
          a *= nearFade * (1.0 - fogF(vDepth));
          gl_FragColor = vec4(col * shape * a, 1.0);
          ${OUT_GLSL}
        }
      `,
    });
    this.mesh = new Mesh(this.geometry, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
  }

  set(dist: number, time: number) {
    this.uniforms.uDist.value = dist;
    this.uniforms.uTime.value = time;
  }

  /** Move ring i in the corridor plane (used by the filter magnet). */
  move(i: number, x: number, y: number) {
    const a = this.dataAttr.array as Float32Array;
    a[i * 4] = x;
    a[i * 4 + 1] = y;
    this.dataAttr.needsUpdate = true;
  }

  /** result: 1 = threaded, -1 = missed. */
  mark(i: number, time: number, result: number) {
    const a = this.stateAttr.array as Float32Array;
    a[i * 2] = time;
    a[i * 2 + 1] = result;
    this.stateAttr.needsUpdate = true;
  }

  dispose() {
    this.geometry.dispose();
    this.material.dispose();
  }
}
