// The player: a volt energy core with a fresnel glow, an orbit ring, a halo,
// a ribbon trail (fixed ring buffer) and pooled exhaust particles.
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  PointLight,
  Points,
  ShaderMaterial,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  type Camera,
} from 'three';
import type { Quality } from '../contract';
import { PALETTE } from './palette';

const OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
`;

const TRAIL = 44;
const SPARKS: Record<Quality, number> = { high: 140, medium: 100, low: 60 };

export const PLAYER_RADIUS = 0.38;

export class Player {
  readonly group = new Group();
  /** World position; shared with stages as ctx.player.pos. */
  readonly pos = new Vector3();
  /** Lateral velocity in units per second. */
  readonly vel = new Vector3();
  readonly light: PointLight;

  private body = new Group();
  private core: Mesh;
  private coreMat: ShaderMaterial;
  private ring: Mesh;
  private ring2: Mesh;
  private halo: Sprite;
  private haloMat: SpriteMaterial;
  private haloTex: CanvasTexture;

  private trail: Mesh;
  private trailGeo: BufferGeometry;
  private trailPos: Float32Array;
  private trailCol: Float32Array;
  private hx = new Float32Array(TRAIL);
  private hy = new Float32Array(TRAIL);

  private sparks: Points;
  private sparkGeo: BufferGeometry;
  private sparkMat: ShaderMaterial;
  private sp: Float32Array;
  private sv: Float32Array;
  private sl: Float32Array;
  private sLife: Float32Array;
  private sparkHead = 0;
  private sparkAcc = 0;
  private nSparks: number;

  private pulse = 0;
  /** Largest bank angle (radians) and how bright a flash may get, set by comfort mode. */
  private bankMax = 0.6;
  private flashGain = 0.8;
  private tmpA = new Vector3();
  private tmpB = new Vector3();
  private tmpT = new Vector3();
  private tmpS = new Vector3();
  private cA = new Color(PALETTE.volt);
  private cB = new Color(PALETTE.flow);

  constructor(quality: Quality) {
    // Core: fresnel shell that is white-hot in the middle and volt at the rim.
    this.coreMat = new ShaderMaterial({
      uniforms: {
        uColor: { value: new Color(PALETTE.volt) },
        uHot: { value: new Color(0xf6ffe0) },
        uPulse: { value: 0 },
        uTime: { value: 0 },
      },
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vN;
        varying vec3 vV;
        varying float vWob;
        void main() {
          float wob = sin(position.x * 9.0 + uTime * 5.0) * sin(position.y * 7.0 - uTime * 4.0) * 0.035;
          vec3 p = position * (1.0 + wob);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vN = normalize(normalMatrix * normal);
          vV = normalize(-mv.xyz);
          vWob = wob;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor, uHot;
        uniform float uPulse;
        varying vec3 vN;
        varying vec3 vV;
        varying float vWob;
        void main() {
          float f = 1.0 - max(dot(normalize(vN), normalize(vV)), 0.0);
          float rim = pow(max(f, 0.0), 1.8);
          float center = pow(max(0.0, 1.0 - f), 2.5);
          vec3 c = uHot * center * (0.9 + uPulse) + uColor * (rim * 1.6 + 0.35 + vWob * 5.0);
          gl_FragColor = vec4(c, 1.0);
          ${OUT}
        }`,
    });
    this.core = new Mesh(new IcosahedronGeometry(PLAYER_RADIUS * 0.82, quality === 'low' ? 2 : 3), this.coreMat);

    const ringMat = new MeshBasicMaterial({
      color: PALETTE.volt,
      transparent: true,
      opacity: 0.75,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    this.ring = new Mesh(new TorusGeometry(PLAYER_RADIUS * 1.45, 0.016, 6, 64), ringMat);
    this.ring.rotation.x = Math.PI / 2.4;
    const ring2Mat = ringMat.clone();
    ring2Mat.color.setHex(PALETTE.flow);
    ring2Mat.opacity = 0.45;
    this.ring2 = new Mesh(new TorusGeometry(PLAYER_RADIUS * 1.9, 0.01, 6, 64), ring2Mat);
    this.ring2.rotation.set(Math.PI / 2, 0.5, 0);

    // Halo: a soft radial sprite so the core glows even without bloom.
    const cv = document.createElement('canvas');
    cv.width = cv.height = 128;
    const g = cv.getContext('2d')!;
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,1)');
    grad.addColorStop(0.18, 'rgba(255,255,255,0.55)');
    grad.addColorStop(0.45, 'rgba(255,255,255,0.14)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    this.haloTex = new CanvasTexture(cv);
    this.haloMat = new SpriteMaterial({
      map: this.haloTex,
      color: PALETTE.volt,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
      opacity: 0.45,
      fog: false,
    });
    this.halo = new Sprite(this.haloMat);
    this.halo.scale.setScalar(2);

    this.body.add(this.halo, this.core, this.ring, this.ring2);

    // Trail ribbon.
    this.trailGeo = new BufferGeometry();
    this.trailPos = new Float32Array(TRAIL * 2 * 3);
    this.trailCol = new Float32Array(TRAIL * 2 * 4);
    const idx: number[] = [];
    for (let i = 0; i < TRAIL - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
    this.trailGeo.setIndex(idx);
    this.trailGeo.setAttribute('position', new BufferAttribute(this.trailPos, 3));
    this.trailGeo.setAttribute('color', new BufferAttribute(this.trailCol, 4));
    this.trail = new Mesh(
      this.trailGeo,
      new MeshBasicMaterial({
        vertexColors: true,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        side: DoubleSide,
        fog: false,
      }),
    );
    this.trail.frustumCulled = false;

    // Exhaust sparks.
    const n = (this.nSparks = SPARKS[quality]);
    this.sp = new Float32Array(n * 3);
    this.sv = new Float32Array(n * 3);
    this.sl = new Float32Array(n);
    this.sLife = new Float32Array(n);
    this.sparkGeo = new BufferGeometry();
    this.sparkGeo.setAttribute('position', new BufferAttribute(this.sp, 3));
    this.sparkGeo.setAttribute('aLife', new BufferAttribute(this.sl, 1));
    this.sparkMat = new ShaderMaterial({
      uniforms: {
        uA: { value: new Color(PALETTE.volt) },
        uB: { value: new Color(PALETTE.flow) },
        uScale: { value: 300 },
      },
      vertexShader: /* glsl */ `
        attribute float aLife;
        uniform float uScale;
        varying float vL;
        void main() {
          vL = aLife;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aLife <= 0.0 ? 0.0 : uScale * (0.05 + 0.09 * aLife) / -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uA, uB;
        varying float vL;
        void main() {
          vec2 c = gl_PointCoord - 0.5;
          float d = 1.0 - smoothstep(0.0, 0.5, length(c));
          gl_FragColor = vec4(mix(uB, uA, vL) * d * vL * 1.6, 1.0);
          ${OUT}
        }`,
      blending: AdditiveBlending,
      depthWrite: false,
      transparent: true,
    });
    this.sparks = new Points(this.sparkGeo, this.sparkMat);
    this.sparks.frustumCulled = false;

    this.light = new PointLight(PALETTE.volt, 18, 14, 1.6);

    this.group.add(this.body, this.trail, this.sparks, this.light);
  }

  /** Viewport height in pixels, to size the sparks. */
  setViewport(h: number, fovDeg: number) {
    this.sparkMat.uniforms.uScale.value = h / (2 * Math.tan((fovDeg * Math.PI) / 360));
  }

  flash(k = 1) {
    this.pulse = Math.max(this.pulse, k * this.flashGain);
  }

  /** 0 = full effects, 1 = comfort, 2 = Story mode. The mesh may bank a little; the camera never does. */
  setComfort(level: number) {
    this.bankMax = level === 0 ? 0.6 : level === 1 ? 0.4 : 0.25;
    this.flashGain = level === 0 ? 0.8 : level === 1 ? 0.5 : 0.35;
  }

  /** Snap position and clear history, e.g. when a run restarts. */
  reset(x: number, y: number) {
    this.pos.set(x, y, 0);
    this.vel.set(0, 0, 0);
    this.hx.fill(x);
    this.hy.fill(y);
    this.sl.fill(0);
    this.sLife.fill(0);
  }

  update(dt: number, time: number, tx: number, ty: number, speed: number, ease: number, camera: Camera) {
    // Exponential ease towards the target. Velocity drives bank and roll.
    const k = 1 - Math.exp(-dt * ease);
    const px = this.pos.x;
    const py = this.pos.y;
    this.pos.x += (tx - px) * k;
    this.pos.y += (ty - py) * k;
    const ivt = dt > 0 ? 1 / dt : 0;
    this.vel.x += ((this.pos.x - px) * ivt - this.vel.x) * Math.min(1, dt * 12);
    this.vel.y += ((this.pos.y - py) * ivt - this.vel.y) * Math.min(1, dt * 12);
    this.body.position.copy(this.pos);
    this.light.position.copy(this.pos);

    const bm = this.bankMax;
    const bank = Math.max(-bm, Math.min(bm, -this.vel.x * 0.07));
    const pitch = Math.max(-bm * 0.6, Math.min(bm * 0.6, this.vel.y * 0.05));
    this.body.rotation.z += (bank - this.body.rotation.z) * Math.min(1, dt * 6);
    this.body.rotation.x += (pitch - this.body.rotation.x) * Math.min(1, dt * 6);
    this.core.rotation.y = time * 1.7;
    this.core.rotation.x = time * 0.9;
    this.ring.rotation.z = time * 2.2;
    this.ring2.rotation.z = -time * 1.3;

    // Flashes fade over ~0.4 s or more, never a hard blink.
    this.pulse = Math.max(0, this.pulse - dt * 2);
    const breathe = 1 + Math.sin(time * 4) * 0.04;
    this.coreMat.uniforms.uTime.value = time;
    this.coreMat.uniforms.uPulse.value = this.pulse;
    this.core.scale.setScalar(breathe + this.pulse * 0.35);
    this.halo.scale.setScalar(2 + this.pulse * 1.6 + Math.sin(time * 4) * 0.08);
    this.haloMat.opacity = 0.42 + this.pulse * 0.3;
    this.light.intensity = 18 + this.pulse * 30;

    this.updateTrail(speed, camera);
    this.updateSparks(dt, speed);
  }

  private updateTrail(speed: number, camera: Camera) {
    // Shift the history one slot (TRAIL is small, so a copy is cheap and allocation free).
    this.hx.copyWithin(1, 0, TRAIL - 1);
    this.hy.copyWithin(1, 0, TRAIL - 1);
    this.hx[0] = this.pos.x;
    this.hy[0] = this.pos.y;
    const seg = 0.022 + Math.min(speed, 50) * 0.0007;
    const p = this.trailPos;
    const c = this.trailCol;
    const cam = camera.position;
    for (let i = 0; i < TRAIL; i++) {
      const a = this.tmpA.set(this.hx[i], this.hy[i], i * seg);
      const j = i < TRAIL - 1 ? i + 1 : i - 1;
      const b = this.tmpB.set(this.hx[j], this.hy[j], j * seg);
      const t = this.tmpT.subVectors(b, a);
      if (i === TRAIL - 1) t.negate();
      const side = this.tmpS.subVectors(cam, a).cross(t);
      const len = side.length();
      if (len < 1e-5) side.set(0, 1, 0);
      else side.multiplyScalar(1 / len);
      const u = i / (TRAIL - 1);
      const w = 0.15 * Math.pow(1 - u, 1.1) + 0.006;
      const o = i * 6;
      p[o] = a.x + side.x * w;
      p[o + 1] = a.y + side.y * w;
      p[o + 2] = a.z + side.z * w;
      p[o + 3] = a.x - side.x * w;
      p[o + 4] = a.y - side.y * w;
      p[o + 5] = a.z - side.z * w;
      const alpha = Math.pow(1 - u, 1.8) * 0.6;
      const r = this.cA.r + (this.cB.r - this.cA.r) * u;
      const g = this.cA.g + (this.cB.g - this.cA.g) * u;
      const bl = this.cA.b + (this.cB.b - this.cA.b) * u;
      const q = i * 8;
      c[q] = c[q + 4] = r;
      c[q + 1] = c[q + 5] = g;
      c[q + 2] = c[q + 6] = bl;
      c[q + 3] = c[q + 7] = alpha;
    }
    (this.trailGeo.attributes.position as BufferAttribute).needsUpdate = true;
    (this.trailGeo.attributes.color as BufferAttribute).needsUpdate = true;
  }

  private updateSparks(dt: number, speed: number) {
    const n = this.nSparks;
    this.sparkAcc += dt * (40 + speed * 1.2);
    while (this.sparkAcc >= 1) {
      this.sparkAcc -= 1;
      const i = this.sparkHead;
      this.sparkHead = (this.sparkHead + 1) % n;
      const o = i * 3;
      this.sp[o] = this.pos.x + (Math.random() - 0.5) * 0.2;
      this.sp[o + 1] = this.pos.y + (Math.random() - 0.5) * 0.2;
      this.sp[o + 2] = this.pos.z + 0.15;
      this.sv[o] = (Math.random() - 0.5) * 1.6 - this.vel.x * 0.15;
      this.sv[o + 1] = (Math.random() - 0.5) * 1.6 - this.vel.y * 0.15;
      this.sv[o + 2] = speed * (0.12 + Math.random() * 0.12) + 1.5;
      this.sLife[i] = 0.35 + Math.random() * 0.35;
      this.sl[i] = 1;
    }
    for (let i = 0; i < n; i++) {
      if (this.sl[i] <= 0) continue;
      const o = i * 3;
      this.sp[o] += this.sv[o] * dt;
      this.sp[o + 1] += this.sv[o + 1] * dt;
      this.sp[o + 2] += this.sv[o + 2] * dt;
      this.sl[i] -= dt / this.sLife[i];
    }
    (this.sparkGeo.attributes.position as BufferAttribute).needsUpdate = true;
    (this.sparkGeo.attributes.aLife as BufferAttribute).needsUpdate = true;
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as Mesh;
      m.geometry?.dispose();
      const mat = m.material as MeshBasicMaterial | undefined;
      mat?.dispose();
    });
    this.haloTex.dispose();
    this.light.dispose();
    this.group.removeFromParent();
  }
}
