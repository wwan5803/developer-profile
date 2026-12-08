// Engine-owned scenery: warp streaks, a far starfield, and the energy grid with
// its horizon glow (title, finale and results only). Allocation free per frame.
// In comfort mode the streaks are fewer, shorter and dimmer, stay out of the
// near field and the middle of the screen, and the starfield does not turn.
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Vector3,
  Group,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  PlaneGeometry,
  Points,
  PointsMaterial,
  ShaderMaterial,
} from 'three';
import type { Quality } from '../contract';
import { PALETTE } from './palette';

const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const STREAKS: Record<Quality, number> = { high: 280, medium: 190, low: 110 };
const STARS: Record<Quality, number> = { high: 900, medium: 650, low: 380 };
const FAR = -190;
const NEAR = 16;

export class Backdrop {
  readonly group = new Group();
  private streaks: InstancedMesh;
  private sx: Float32Array;
  private sy: Float32Array;
  private sz: Float32Array;
  private sw: Float32Array;
  private streakMat: ShaderMaterial;
  private grid: Mesh;
  private gridMat: ShaderMaterial;
  private glow: Mesh;
  private glowMat: ShaderMaterial;
  private stars: Points;
  private starMat: PointsMaterial;
  private scroll = 0;
  private n: number;
  /** 0 = full effects, 1 = comfort, 2 = Story mode (reduced motion). */
  private calm = 0;

  /** 0..1, how visible the grid floor and horizon glow are. */
  gridLevel = 1;
  /** Streak opacity 0..1. */
  streakLevel = 0.5;
  starLevel = 1;

  constructor(quality: Quality) {
    // Warp streaks: thin boxes stretched along z, recycled when they pass the camera.
    const n = (this.n = STREAKS[quality]);
    const geo = new BoxGeometry(1, 1, 1);
    const color = new Float32Array(n * 3);
    const c = new Color();
    this.sx = new Float32Array(n);
    this.sy = new Float32Array(n);
    this.sz = new Float32Array(n);
    this.sw = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      this.place(i, FAR + Math.random() * (NEAR - FAR));
      const r = Math.random();
      c.setHex(r < 0.55 ? PALETTE.ink : r < 0.8 ? PALETTE.flow : PALETTE.volt).multiplyScalar(0.35 + Math.random() * 0.65);
      c.toArray(color, i * 3);
    }
    geo.setAttribute('aColor', new InstancedBufferAttribute(color, 3));
    this.streakMat = new ShaderMaterial({
      uniforms: {
        uOpacity: { value: 0.5 },
        // Near fade start and end, then the far distance where streaks reach full strength.
        uFade: { value: new Vector3(0.5, 6, 60) },
        // Radius (in NDC) of the screen centre kept clear of streaks.
        uClear: { value: 0.1 },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        uniform vec3 uFade;
        uniform float uClear;
        varying vec3 vC;
        varying float vA;
        void main() {
          vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
          float d = -mv.z;
          vA = smoothstep(185.0, uFade.z, d) * smoothstep(uFade.x, uFade.y, d);
          vC = aColor;
          gl_Position = projectionMatrix * mv;
          vec2 ndc = gl_Position.xy / max(gl_Position.w, 0.001);
          vA *= smoothstep(uClear, uClear + 0.3, length(ndc));
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity;
        varying vec3 vC;
        varying float vA;
        void main() {
          gl_FragColor = vec4(vC * vA * uOpacity, 1.0);
          ${OUT}
        }`,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.streaks = new InstancedMesh(geo, this.streakMat, n);
    this.streaks.frustumCulled = false;
    const m = this.streaks.instanceMatrix.array as Float32Array;
    for (let i = 0; i < n; i++) {
      const o = i * 16;
      m.fill(0, o, o + 16);
      m[o + 15] = 1;
    }
    this.streaks.renderOrder = 2;

    // Energy grid floor with rolling pulses.
    this.gridMat = new ShaderMaterial({
      uniforms: {
        uScroll: { value: 0 },
        uTime: { value: 0 },
        uOpacity: { value: 1 },
        uA: { value: new Color(PALETTE.volt) },
        uB: { value: new Color(PALETTE.flow) },
      },
      vertexShader: /* glsl */ `
        varying vec3 vW;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          vW = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uScroll, uTime, uOpacity;
        uniform vec3 uA, uB;
        varying vec3 vW;
        void main() {
          vec2 p = vec2(vW.x, vW.z + uScroll) / 3.2;
          vec2 g = abs(fract(p - 0.5) - 0.5) / fwidth(p);
          float line = 1.0 - min(min(g.x, g.y), 1.0);
          float d = length(vW.xz - cameraPosition.xz);
          float fade = smoothstep(250.0, 24.0, d) * smoothstep(2.0, 10.0, d);
          float far = smoothstep(30.0, 200.0, d);
          float wave = pow(max(0.0, 0.5 + 0.5 * sin((vW.z + uScroll) * 0.06 - uTime * 1.6)), 16.0);
          float spine = exp(-abs(vW.x) * 0.3) * 0.12;
          vec3 col = mix(uB * 0.8, uA, clamp(wave * 1.4 + spine, 0.0, 1.0));
          float a = line * fade * (0.1 + wave * 0.75 + spine) + far * fade * 0.015;
          gl_FragColor = vec4(col * a * uOpacity, 1.0);
          ${OUT}
        }`,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.grid = new Mesh(new PlaneGeometry(520, 300, 1, 1), this.gridMat);
    this.grid.rotation.x = -Math.PI / 2;
    this.grid.position.set(0, -4.6, -120);
    this.grid.frustumCulled = false;

    // Horizon glow band.
    this.glowMat = new ShaderMaterial({
      uniforms: {
        uOpacity: { value: 1 },
        uTime: { value: 0 },
        uA: { value: new Color(PALETTE.volt) },
        uB: { value: new Color(PALETTE.flow) },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uOpacity, uTime;
        uniform vec3 uA, uB;
        varying vec2 vUv;
        void main() {
          float y = vUv.y - 0.34;
          float x = vUv.x - 0.5;
          float band = exp(-abs(y) * 26.0) * 0.2 + exp(-abs(y) * 6.0) * 0.05;
          float core = exp(-(x * x) * 12.0);
          float line = exp(-abs(y) * 300.0) * 0.7;
          vec3 col = mix(uB, uA, core) * (band * (0.4 + core * 0.9) + line * core);
          col *= 0.92 + 0.08 * sin(uTime * 1.3);
          gl_FragColor = vec4(col * uOpacity, 1.0);
          ${OUT}
        }`,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.glow = new Mesh(new PlaneGeometry(900, 260), this.glowMat);
    this.glow.position.set(0, 38, -330);
    this.glow.frustumCulled = false;

    // Far starfield.
    const sn = STARS[quality];
    const sp = new Float32Array(sn * 3);
    for (let i = 0; i < sn; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 1.6 - 0.6);
      const r = 380 + Math.random() * 120;
      sp[i * 3] = Math.cos(th) * Math.sin(ph) * r;
      sp[i * 3 + 1] = Math.cos(ph) * r * 0.6 + 40;
      sp[i * 3 + 2] = -Math.abs(Math.sin(th) * Math.sin(ph) * r) - 60;
    }
    const sg = new BufferGeometry();
    sg.setAttribute('position', new BufferAttribute(sp, 3));
    this.starMat = new PointsMaterial({
      color: PALETTE.ink,
      size: quality === 'low' ? 1.4 : 1.8,
      sizeAttenuation: false,
      transparent: true,
      opacity: 0.7,
      depthWrite: false,
      fog: false,
    });
    this.stars = new Points(sg, this.starMat);
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -2;

    this.group.add(this.stars, this.glow, this.grid, this.streaks);
  }

  /** 0 = full effects, 1 = comfort, 2 = Story mode. */
  setComfort(level: number) {
    this.calm = level;
    this.streaks.count = level === 0 ? this.n : Math.round(this.n * (level === 1 ? 0.4 : 0.25));
    const u = this.streakMat.uniforms;
    if (level === 0) {
      (u.uFade.value as Vector3).set(0.5, 6, 60);
      u.uClear.value = 0.1;
    } else {
      (u.uFade.value as Vector3).set(16, 34, 75);
      u.uClear.value = 0.4;
    }
    for (let i = 0; i < this.n; i++) this.place(i, FAR + Math.random() * (NEAR - FAR));
  }

  private place(i: number, z: number) {
    const a = Math.random() * Math.PI * 2;
    const r = (this.calm ? 9 : 6) + Math.pow(Math.random(), 0.7) * 26;
    this.sx[i] = Math.cos(a) * r;
    this.sy[i] = Math.sin(a) * r * 0.75;
    this.sz[i] = z;
    this.sw[i] = 0.018 + Math.random() * 0.03;
  }

  /** `warp` 0..1 stretches streaks for the between-world jump. */
  update(dt: number, time: number, speed: number, warp: number) {
    this.scroll += speed * dt;
    const m = this.streaks.instanceMatrix.array as Float32Array;
    const calm = this.calm > 0;
    const len = calm ? 0.4 + speed * 0.018 : 0.5 + speed * 0.03 + warp * 10;
    const thin = calm ? 0.7 : 1;
    const move = speed * dt * (1 + warp * 0.4);
    const count = this.streaks.count;
    for (let i = 0; i < count; i++) {
      let z = this.sz[i] + move;
      if (z > NEAR) {
        this.place(i, FAR - Math.random() * 20);
        z = this.sz[i];
      }
      this.sz[i] = z;
      const o = i * 16;
      const w = this.sw[i] * (1 + warp) * thin;
      m[o] = w;
      m[o + 5] = w;
      m[o + 10] = len;
      m[o + 12] = this.sx[i];
      m[o + 13] = this.sy[i];
      m[o + 14] = z;
    }
    this.streaks.instanceMatrix.needsUpdate = true;
    this.streakMat.uniforms.uOpacity.value = this.streakLevel * (calm ? 0.6 : 0.85);

    const g = this.gridLevel;
    this.gridMat.uniforms.uScroll.value = this.scroll % 3200;
    this.gridMat.uniforms.uTime.value = time;
    this.gridMat.uniforms.uOpacity.value = g;
    this.glowMat.uniforms.uOpacity.value = g;
    this.glowMat.uniforms.uTime.value = time;
    this.grid.visible = this.glow.visible = g > 0.003;
    this.starMat.opacity = (calm ? 0.5 : 0.7) * this.starLevel;
    this.stars.visible = this.starLevel > 0.01;
    // The far starfield never turns in comfort mode: it is the stable backdrop.
    this.stars.rotation.z = calm ? 0 : time * 0.004;
  }

  dispose() {
    for (const o of [this.streaks, this.grid, this.glow, this.stars]) {
      o.geometry.dispose();
      (o.material as ShaderMaterial).dispose();
    }
    this.group.removeFromParent();
  }
}
