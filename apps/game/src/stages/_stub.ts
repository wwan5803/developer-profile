// Placeholder stage used by the engine whenever a real stage module is missing.
// Spawns volt orbs to collect (labelled with the role's stack), heat cubes to
// dodge and the occasional flow ring to pass through. Pooled, allocation free.
import {
  AdditiveBlending,
  BoxGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  TorusGeometry,
} from 'three';
import { BOUNDS, DESPAWN_Z, SPAWN_Z, type Stage, type StageContext, type StageMeta } from '../contract';
import { Bin, HIDDEN } from './kit/core';

interface Item {
  x: number;
  y: number;
  z: number;
  live: boolean;
  spin: number;
}

const pool = (n: number): Item[] => Array.from({ length: n }, () => ({ x: 0, y: 0, z: 0, live: false, spin: 0 }));
const spread = (k: number) => (Math.random() * 2 - 1) * k;

export function makeStub(meta: StageMeta): Stage {
  const bin = new Bin();
  let ctx: StageContext | null = null;
  let orbMesh: InstancedMesh | null = null;
  let cubeMesh: InstancedMesh | null = null;
  let ring: Mesh | null = null;
  let ringZ = 999;
  let ringX = 0;
  let ringY = 0;
  let ringArmed = false;
  const orbs = pool(24);
  const cubes = pool(18);
  const dummy = new Object3D();
  let orbClock = 0;
  let cubeClock = 0;
  let ringClock = 0;
  let stackIdx = 0;
  let factDone = false;

  const spawn = (items: Item[]) => {
    for (const it of items) {
      if (it.live) continue;
      it.live = true;
      it.x = spread(BOUNDS.x * 0.9);
      it.y = spread(BOUNDS.y * 0.9);
      it.z = SPAWN_Z;
      it.spin = Math.random() * 6;
      return;
    }
  };

  /** Moves a pool, writes its matrices and returns how many items touched the player. */
  const step = (items: Item[], mesh: InstancedMesh, t: number, move: number, reach: number, orb: boolean) => {
    const { pos, radius } = ctx!.player;
    let hits = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.live) continue;
      it.z += move;
      if (Math.hypot(it.x - pos.x, it.y - pos.y, it.z - pos.z) < radius + reach) {
        it.live = false;
        hits++;
      } else if (it.z > DESPAWN_Z) it.live = false;
      if (!it.live) {
        mesh.setMatrixAt(i, HIDDEN);
        continue;
      }
      if (orb) {
        dummy.position.set(it.x, it.y + Math.sin(t * 3 + it.spin) * 0.15, it.z);
        dummy.rotation.set(t + it.spin, t * 0.7, 0);
      } else {
        dummy.position.set(it.x, it.y, it.z);
        dummy.rotation.set(t * 1.3 + it.spin, t + it.spin, 0);
      }
      dummy.updateMatrix();
      mesh.setMatrixAt(i, dummy.matrix);
    }
    mesh.instanceMatrix.needsUpdate = true;
    return hits;
  };

  return {
    meta,
    enter(c) {
      ctx = c;
      orbMesh = bin.track(
        new InstancedMesh(
          new IcosahedronGeometry(0.32, 1),
          new MeshBasicMaterial({ color: c.palette.volt }),
          orbs.length,
        ),
      );
      cubeMesh = bin.track(
        new InstancedMesh(
          new BoxGeometry(0.9, 0.9, 0.9),
          new MeshBasicMaterial({ color: c.palette.heat, wireframe: true }),
          cubes.length,
        ),
      );
      for (let i = 0; i < orbs.length; i++) orbMesh.setMatrixAt(i, HIDDEN);
      for (let i = 0; i < cubes.length; i++) cubeMesh.setMatrixAt(i, HIDDEN);
      ring = bin.track(
        new Mesh(
          new TorusGeometry(1.3, 0.06, 8, 48),
          new MeshBasicMaterial({ color: c.palette.flow, blending: AdditiveBlending, transparent: true }),
        ),
      );
      ring.visible = false;
      c.root.add(orbMesh, cubeMesh, ring);
      for (const it of [...orbs, ...cubes]) it.live = false;
      orbClock = cubeClock = 0;
      ringClock = 2;
      ringZ = 999;
      stackIdx = 0;
      factDone = false;
    },
    update(t, dt, p) {
      if (!ctx || !orbMesh || !cubeMesh || !ring) return;
      const c = ctx;
      const move = c.speed * dt;
      const pos = c.player.pos;
      if (p < 0.92) {
        orbClock -= dt;
        cubeClock -= dt;
        ringClock -= dt;
        if (orbClock <= 0) {
          spawn(orbs);
          orbClock = 0.45;
        }
        if (cubeClock <= 0) {
          spawn(cubes);
          cubeClock = 0.7;
        }
        if (ringClock <= 0 && ringZ > DESPAWN_Z) {
          ringZ = SPAWN_Z;
          ringArmed = true;
          ringX = spread(BOUNDS.x * 0.6);
          ringY = spread(BOUNDS.y * 0.6);
          ringClock = 4;
        }
      }
      if (!factDone && t > 3) {
        factDone = true;
        c.emit({ type: 'fact', text: c.role.highlights[0] ?? c.role.summary });
      }
      const stack = c.role.stack;
      for (let n = step(orbs, orbMesh, t, move, 0.45, true); n > 0; n--) {
        c.emit({ type: 'collect', label: stack.length ? stack[stackIdx++ % stack.length] : 'Energy' });
      }
      for (let n = step(cubes, cubeMesh, t, move, 0.5, false); n > 0; n--) c.emit({ type: 'hit', label: 'Bug' });

      ring.visible = ringZ <= DESPAWN_Z;
      if (!ring.visible) return;
      const before = ringZ;
      ringZ += move;
      ring.position.set(ringX, ringY, ringZ);
      if (ringArmed && before < pos.z && ringZ >= pos.z) {
        ringArmed = false;
        const dx = pos.x - ringX;
        const dy = pos.y - ringY;
        if (dx * dx + dy * dy < 1.3 * 1.3) c.emit({ type: 'gate', label: 'Shipped' });
      }
    },
    exit() {
      ctx?.root.clear();
      bin.dispose();
      orbMesh = cubeMesh = null;
      ring = null;
      ctx = null;
    },
  };
}
