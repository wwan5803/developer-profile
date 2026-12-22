// A pooled additive particle system for pops and impacts (sk8tech, acy).
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DynamicDrawUsage,
  Points,
  ShaderMaterial,
} from 'three';
import { GLSL_OUT } from './core';

const SPARK_VERT = /* glsl */ `
attribute float aLife;
attribute vec3 aCol;
uniform float uScale;
varying float vLife;
varying vec3 vCol;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vLife = aLife;
  vCol = aCol;
  gl_PointSize = aLife > 0.0 ? uScale * (0.4 + aLife) / max(-mv.z, 0.5) : 0.0;
  gl_Position = projectionMatrix * mv;
}`;

const SPARK_FRAG = /* glsl */ `
varying float vLife;
varying vec3 vCol;
void main() {
  if (vLife <= 0.0) discard;
  float r = length(gl_PointCoord - 0.5) * 2.0;
  float a = exp(-r * r * 4.0) * vLife;
  gl_FragColor = vec4(mix(vCol, vec3(1.0), 0.35 * vLife) * a * 1.6, 1.0);
  ${GLSL_OUT}
}`;

const _spark = new Color();

/** A pooled additive particle system for pops and impacts. One draw call. */
export class Sparks {
  readonly points: Points;
  private pos: Float32Array;
  private vel: Float32Array;
  private life: Float32Array;
  private col: Float32Array;
  private cursor = 0;
  private alive = 0;

  constructor(
    private readonly max: number,
    pixelRatio: number,
    private readonly lifetime = 0.7,
  ) {
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.col = new Float32Array(max * 3);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(this.pos, 3).setUsage(DynamicDrawUsage));
    g.setAttribute('aLife', new BufferAttribute(this.life, 1).setUsage(DynamicDrawUsage));
    g.setAttribute('aCol', new BufferAttribute(this.col, 3).setUsage(DynamicDrawUsage));
    const m = new ShaderMaterial({
      uniforms: { uScale: { value: pixelRatio * 90 } },
      vertexShader: SPARK_VERT,
      fragmentShader: SPARK_FRAG,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.points = new Points(g, m);
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  burst(x: number, y: number, z: number, hex: number, n: number, power: number): void {
    _spark.setHex(hex);
    for (let k = 0; k < n; k++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const a = Math.random() * Math.PI * 2;
      const c = Math.random() * 2 - 1;
      const s = Math.sqrt(1 - c * c);
      const sp = power * (0.5 + Math.random() * 0.7);
      this.pos[i * 3] = x;
      this.pos[i * 3 + 1] = y;
      this.pos[i * 3 + 2] = z;
      this.vel[i * 3] = s * Math.cos(a) * sp;
      this.vel[i * 3 + 1] = s * Math.sin(a) * sp;
      this.vel[i * 3 + 2] = c * sp;
      this.life[i] = 1;
      const w = Math.random() * 0.4;
      this.col[i * 3] = _spark.r + (1 - _spark.r) * w;
      this.col[i * 3 + 1] = _spark.g + (1 - _spark.g) * w;
      this.col[i * 3 + 2] = _spark.b + (1 - _spark.b) * w;
    }
    this.alive = this.max;
    (this.points.geometry.getAttribute('aCol') as BufferAttribute).needsUpdate = true;
  }

  /** `drift` is how far the world moved this frame; sparks keep part of it so they trail behind. */
  update(dt: number, drift: number): void {
    if (this.alive <= 0) return;
    let alive = 0;
    const drag = Math.exp(-dt * 3);
    const { pos, vel, life } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      life[i] -= dt / this.lifetime;
      if (life[i] <= 0) {
        life[i] = 0;
        continue;
      }
      alive++;
      vel[i * 3] *= drag;
      vel[i * 3 + 1] *= drag;
      vel[i * 3 + 2] *= drag;
      pos[i * 3] += vel[i * 3] * dt;
      pos[i * 3 + 1] += vel[i * 3 + 1] * dt;
      pos[i * 3 + 2] += vel[i * 3 + 2] * dt + drift * 0.35;
    }
    this.alive = alive + 1; // one extra frame so dead particles upload as hidden
    if (alive === 0) this.alive = 0;
    const g = this.points.geometry;
    (g.getAttribute('position') as BufferAttribute).needsUpdate = true;
    (g.getAttribute('aLife') as BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.points.geometry.dispose();
    (this.points.material as ShaderMaterial).dispose();
  }
}
