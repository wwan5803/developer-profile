// Placeholder stage used by the engine whenever a real stage module is missing.
// Spawns volt orbs to collect (labelled with the role's stack), heat cubes to
// dodge and the occasional flow ring to pass through. Pooled, allocation free.
import {
  AdditiveBlending,
  BoxGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  Object3D,
  TorusGeometry,
  Mesh,
  Vector3,
} from 'three';
import { BOUNDS, DESPAWN_Z, SPAWN_Z, type Stage, type StageContext, type StageMeta } from '../contract';

const ORBS = 24;
const CUBES = 18;

interface Item { x: number; y: number; z: number; live: boolean; spin: number }

export function makeStub(meta: StageMeta): Stage {
  let ctx: StageContext | null = null;
  let orbMesh: InstancedMesh | null = null;
  let cubeMesh: InstancedMesh | null = null;
  let ring: Mesh | null = null;
  let ringZ = 999;
  let ringX = 0;
  let ringY = 0;
  let ringArmed = false;
  const orbs: Item[] = Array.from({ length: ORBS }, () => ({ x: 0, y: 0, z: 0, live: false, spin: 0 }));
  const cubes: Item[] = Array.from({ length: CUBES }, () => ({ x: 0, y: 0, z: 0, live: false, spin: 0 }));
  const dummy = new Object3D();
  const hidden = new Matrix4().makeScale(0, 0, 0);
  const tmp = new Vector3();
  let orbClock = 0;
  let cubeClock = 0;
  let ringClock = 0;
  let stackIdx = 0;
  let factDone = false;

  const spawn = (pool: Item[]) => {
    for (const it of pool) {
      if (it.live) continue;
      it.live = true;
      it.x = (Math.random() * 2 - 1) * BOUNDS.x * 0.9;
      it.y = (Math.random() * 2 - 1) * BOUNDS.y * 0.9;
      it.z = SPAWN_Z;
      it.spin = Math.random() * 6;
      return;
    }
  };

  return {
    meta,
    enter(c) {
      ctx = c;
      const orbMat = new MeshBasicMaterial({ color: c.palette.volt });
      const cubeMat = new MeshBasicMaterial({ color: c.palette.heat, wireframe: true });
      orbMesh = new InstancedMesh(new IcosahedronGeometry(0.32, 1), orbMat, ORBS);
      cubeMesh = new InstancedMesh(new BoxGeometry(0.9, 0.9, 0.9), cubeMat, CUBES);
      for (let i = 0; i < ORBS; i++) orbMesh.setMatrixAt(i, hidden);
      for (let i = 0; i < CUBES; i++) cubeMesh.setMatrixAt(i, hidden);
      orbMesh.frustumCulled = cubeMesh.frustumCulled = false;
      ring = new Mesh(
        new TorusGeometry(1.3, 0.06, 8, 48),
        new MeshBasicMaterial({ color: c.palette.flow, blending: AdditiveBlending, transparent: true }),
      );
      ring.visible = false;
      c.root.add(orbMesh, cubeMesh, ring);
      for (const it of orbs) it.live = false;
      for (const it of cubes) it.live = false;
      orbClock = cubeClock = 0;
      ringClock = 2;
      ringZ = 999;
      stackIdx = 0;
      factDone = false;
    },
    update(t, dt, p) {
      if (!ctx || !orbMesh || !cubeMesh || !ring) return;
      const move = ctx.speed * dt;
      const { pos, radius } = ctx.player;
      if (p < 0.92) {
        orbClock -= dt;
        cubeClock -= dt;
        ringClock -= dt;
        if (orbClock <= 0) { spawn(orbs); orbClock = 0.45; }
        if (cubeClock <= 0) { spawn(cubes); cubeClock = 0.7; }
        if (ringClock <= 0 && ringZ > DESPAWN_Z) {
          ringZ = SPAWN_Z; ringArmed = true;
          ringX = (Math.random() * 2 - 1) * BOUNDS.x * 0.6;
          ringY = (Math.random() * 2 - 1) * BOUNDS.y * 0.6;
          ringClock = 4;
        }
      }
      if (!factDone && t > 3) {
        factDone = true;
        ctx.emit({ type: 'fact', text: ctx.role.highlights[0] ?? ctx.role.summary });
      }

      for (let i = 0; i < ORBS; i++) {
        const it = orbs[i];
        if (!it.live) continue;
        it.z += move;
        tmp.set(it.x, it.y, it.z);
        if (tmp.distanceTo(pos) < radius + 0.45) {
          it.live = false;
          const stack = ctx.role.stack;
          const label = stack.length ? stack[stackIdx++ % stack.length] : 'Energy';
          ctx.emit({ type: 'collect', label });
        } else if (it.z > DESPAWN_Z) it.live = false;
        if (it.live) {
          dummy.position.set(it.x, it.y + Math.sin(t * 3 + it.spin) * 0.15, it.z);
          dummy.rotation.set(t + it.spin, t * 0.7, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          orbMesh.setMatrixAt(i, dummy.matrix);
        } else orbMesh.setMatrixAt(i, hidden);
      }
      for (let i = 0; i < CUBES; i++) {
        const it = cubes[i];
        if (!it.live) continue;
        it.z += move;
        tmp.set(it.x, it.y, it.z);
        if (tmp.distanceTo(pos) < radius + 0.5) {
          it.live = false;
          ctx.emit({ type: 'hit', label: 'Bug' });
        } else if (it.z > DESPAWN_Z) it.live = false;
        if (it.live) {
          dummy.position.set(it.x, it.y, it.z);
          dummy.rotation.set(t * 1.3 + it.spin, t + it.spin, 0);
          dummy.scale.setScalar(1);
          dummy.updateMatrix();
          cubeMesh.setMatrixAt(i, dummy.matrix);
        } else cubeMesh.setMatrixAt(i, hidden);
      }
      orbMesh.instanceMatrix.needsUpdate = true;
      cubeMesh.instanceMatrix.needsUpdate = true;

      if (ringZ <= DESPAWN_Z) {
        const before = ringZ;
        ringZ += move;
        ring.visible = true;
        ring.position.set(ringX, ringY, ringZ);
        if (ringArmed && before < pos.z && ringZ >= pos.z) {
          ringArmed = false;
          const dx = pos.x - ringX;
          const dy = pos.y - ringY;
          if (dx * dx + dy * dy < 1.3 * 1.3) ctx.emit({ type: 'gate', label: 'Shipped' });
        }
      } else ring.visible = false;
    },
    exit() {
      for (const m of [orbMesh, cubeMesh, ring]) {
        if (!m) continue;
        m.geometry.dispose();
        (m.material as MeshBasicMaterial).dispose();
        m.removeFromParent();
      }
      orbMesh = cubeMesh = null;
      ring = null;
      ctx = null;
    },
  };
}
