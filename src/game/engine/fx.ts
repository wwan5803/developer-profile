// Pooled ring bursts (gates, finale shockwave).
import { AdditiveBlending, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { PALETTE } from './palette';

const POOL = 8;

interface Burst { mesh: Mesh; mat: MeshBasicMaterial; age: number; life: number; size: number; drift: boolean }

export class Fx {
  readonly group = new Group();
  private geo = new RingGeometry(0.92, 1, 72, 1);
  private pool: Burst[] = [];
  private head = 0;
  /** Peak opacity of every burst; comfort mode lowers it. */
  gain = 0.8;

  constructor() {
    for (let i = 0; i < POOL; i++) {
      const mat = new MeshBasicMaterial({
        color: PALETTE.volt,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
        fog: false,
      });
      const mesh = new Mesh(this.geo, mat);
      mesh.visible = false;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      this.pool.push({ mesh, mat, age: 0, life: 1, size: 1, drift: true });
    }
  }

  /** A ring that expands from (x, y, z). `drift` makes it travel with the world. */
  burst(x: number, y: number, z: number, color: number = PALETTE.volt, size = 4, life = 0.7, drift = true) {
    const b = this.pool[this.head];
    this.head = (this.head + 1) % POOL;
    b.mesh.position.set(x, y, z);
    b.mesh.scale.setScalar(0.4);
    b.mat.color.setHex(color);
    b.mat.opacity = 0;
    b.age = 0;
    b.life = life;
    b.size = size;
    b.drift = drift;
    b.mesh.visible = true;
  }

  update(dt: number, speed: number) {
    for (const b of this.pool) {
      if (!b.mesh.visible) continue;
      b.age += dt;
      const u = b.age / b.life;
      if (u >= 1) {
        b.mesh.visible = false;
        continue;
      }
      const e = 1 - Math.pow(1 - u, 3);
      b.mesh.scale.setScalar(0.4 + e * b.size);
      // Ease in over the first fifth of its life, then fade out: no hard flash.
      b.mat.opacity = this.gain * Math.min(1, u / 0.2) * (1 - u) * (1 - u);
      if (b.drift) b.mesh.position.z += speed * dt * 0.5;
    }
  }

  clear() {
    for (const b of this.pool) b.mesh.visible = false;
  }

  dispose() {
    this.geo.dispose();
    for (const b of this.pool) b.mat.dispose();
    this.group.removeFromParent();
  }
}
