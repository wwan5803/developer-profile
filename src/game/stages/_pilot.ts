// Autopilot planner shared by the stages. Each frame a stage lists its goals
// (things to fly through) and hazards (things to avoid) in corridor space, and
// the planner scores a grid of candidate positions: close to the goal, clear of
// every hazard that arrives soon, and not far from the player. Allocation free.
import type { Vector3 } from 'three';
import { BOUNDS } from '../contract';

const MAX_HAZ = 160;
const GX = 11;
const GY = 9;
const MARGIN = 0.42;

export class Pilot {
  // Hazards as rounded rectangles: [x0, x1] × [y0, y1] grown by r, at depth z.
  private hx0 = new Float32Array(MAX_HAZ);
  private hx1 = new Float32Array(MAX_HAZ);
  private hy0 = new Float32Array(MAX_HAZ);
  private hy1 = new Float32Array(MAX_HAZ);
  private hr = new Float32Array(MAX_HAZ);
  private hw = new Float32Array(MAX_HAZ);
  private n = 0;
  private gx = 0;
  private gy = 0;
  private gz = -1e9;
  private has = false;
  private lastX = 0;
  private lastY = 0;
  private px = 0;
  private py = 0;
  private pr = 0.4;
  private speed = 28;
  /** Distance ahead at which a trail goal hands over to the next one. */
  private lead = 7;
  // Best candidate of the current resolve().
  private bx = 0;
  private by = 0;
  private best = Infinity;

  /**
   * Starts a frame. `lag` is roughly how long the engine takes to reach a new
   * target, so trail goals hand over early enough to stay on the line.
   */
  begin(player: { pos: Vector3; radius: number }, speed: number, lag = 0.26) {
    this.n = 0;
    this.has = false;
    this.gz = -1e9;
    this.px = player.pos.x;
    this.py = player.pos.y;
    this.pr = player.radius;
    this.speed = Math.max(1, speed);
    this.lead = this.speed * lag;
  }

  /** Seconds until something at depth z reaches the player. */
  eta(z: number) {
    return -z / this.speed;
  }

  /**
   * Something to fly through at depth z (negative is ahead). The planner aims
   * at the soonest goal. A `hold` goal (a gate, a catch) is kept until it is
   * crossed; a trail goal hands over to the next one `lead` units early.
   */
  goal(x: number, y: number, z: number, hold = false) {
    if (z > (hold ? 0.3 : -this.lead) || z < -this.speed * 2.4 || z <= this.gz) return;
    this.gx = x;
    this.gy = y;
    this.gz = z;
    this.has = true;
  }

  /** A sphere to avoid. Ignored when it is far ahead or already behind. */
  sphere(x: number, y: number, z: number, r: number) {
    this.box(x, x, y, y, z, r);
  }

  /** An axis-aligned rectangle (grown by r) to avoid at depth z. */
  box(x0: number, x1: number, y0: number, y1: number, z: number, r = 0) {
    if (this.n >= MAX_HAZ || z > 1.6) return;
    const ta = -z / this.speed;
    if (ta > 1.5) return;
    const i = this.n++;
    this.hx0[i] = x0;
    this.hx1[i] = x1;
    this.hy0[i] = y0;
    this.hy1[i] = y1;
    this.hr[i] = r;
    // Urgency: anything within ~0.7 s counts fully; further ones only nudge.
    this.hw[i] = ta < 0.7 ? 1 : Math.max(0.15, 1 - (ta - 0.7) / 0.8);
  }

  private penalty(x: number, y: number) {
    let pen = 0;
    const clear = this.pr + MARGIN;
    for (let i = 0; i < this.n; i++) {
      const dx = x < this.hx0[i] ? this.hx0[i] - x : x > this.hx1[i] ? x - this.hx1[i] : 0;
      const dy = y < this.hy0[i] ? this.hy0[i] - y : y > this.hy1[i] ? y - this.hy1[i] : 0;
      const d = Math.sqrt(dx * dx + dy * dy) - this.hr[i];
      if (d < clear) pen += this.hw[i] * (40 + 60 * (clear - d));
    }
    return pen;
  }

  private cost(x: number, y: number) {
    let c = this.penalty(x, y) + 0.5 * this.penalty((x + this.px) * 0.5, (y + this.py) * 0.5);
    if (this.has) c += Math.hypot(x - this.gx, y - this.gy);
    else c += 0.35 * Math.hypot(x - this.px * 0.6, y - this.py * 0.6);
    c += 0.12 * Math.hypot(x - this.px, y - this.py);
    // A little hysteresis so equal options do not flicker.
    if (Math.abs(x - this.lastX) + Math.abs(y - this.lastY) < 0.3) c -= 0.15;
    return c;
  }

  private test(x: number, y: number) {
    const c = this.cost(x, y);
    if (c < this.best) {
      this.best = c;
      this.bx = x;
      this.by = y;
    }
  }

  /** Writes the best target into `out`. False when there is nothing to steer for. */
  resolve(out: Vector3): boolean {
    if (!this.has && this.n === 0) return false;
    const mx = BOUNDS.x * 0.92;
    const my = BOUNDS.y * 0.88;
    this.best = Infinity;
    if (this.has) this.test(Math.max(-mx, Math.min(mx, this.gx)), Math.max(-my, Math.min(my, this.gy)));
    this.test(this.lastX, this.lastY);
    for (let i = 0; i < GX; i++) {
      for (let j = 0; j < GY; j++) this.test(-mx + (2 * mx * i) / (GX - 1), -my + (2 * my * j) / (GY - 1));
    }
    this.lastX = this.bx;
    this.lastY = this.by;
    out.set(this.bx, this.by, 0);
    return true;
  }

  /**
   * Read-only view of the goal chosen this frame (after the stage's
   * autopilot() ran): writes it into `out` and returns true, or returns false
   * when the stage listed no goal. No allocations.
   */
  currentGoal(out: Vector3): boolean {
    if (!this.has) return false;
    out.set(this.gx, this.gy, this.gz);
    return true;
  }

  /** Forget the last choice, e.g. when a stage starts again. */
  reset() {
    this.lastX = this.lastY = 0;
  }
}
