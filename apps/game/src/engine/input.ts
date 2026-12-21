// Steering input: absolute pointer on mouse, relative drag on touch, arrows/WASD
// on keyboard. Produces a target inside the corridor bounds.
import { MathUtils } from 'three';
import { BOUNDS } from '../contract';

const KEY_SPEED = 9;

export class Input {
  /** Steering target in world units, clamped to the corridor. */
  tx = 0;
  ty = 0;
  enabled = false;

  private keys = { l: false, r: false, u: false, d: false };
  private dragId = -1;
  private lastX = 0;
  private lastY = 0;
  private w = 1;
  private h = 1;

  constructor(private el: HTMLElement) {
    const passive = { passive: true };
    window.addEventListener('pointermove', (e) => this.onMove(e), passive);
    window.addEventListener('pointerdown', (e) => this.onDown(e), passive);
    window.addEventListener('pointerup', (e) => this.onUp(e), passive);
    window.addEventListener('pointercancel', (e) => this.onUp(e), passive);
    window.addEventListener('keydown', (e) => this.onKey(e));
    window.addEventListener('keyup', (e) => this.onKey(e));
    window.addEventListener('blur', () => this.clearKeys());
  }

  setSize(w: number, h: number) {
    this.w = w;
    this.h = h;
  }

  reset(x = 0, y = 0) {
    this.tx = x;
    this.ty = y;
    this.clearKeys();
  }

  private clamp() {
    this.tx = MathUtils.clamp(this.tx, -BOUNDS.x, BOUNDS.x);
    this.ty = MathUtils.clamp(this.ty, -BOUNDS.y, BOUNDS.y);
  }

  private onDown(e: PointerEvent) {
    if (e.pointerType === 'mouse') return;
    this.dragId = e.pointerId;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  }

  private onUp(e: PointerEvent) {
    if (e.pointerId === this.dragId) this.dragId = -1;
  }

  private onMove(e: PointerEvent) {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      const r = this.el.getBoundingClientRect();
      const nx = ((e.clientX - r.left) / Math.max(1, r.width)) * 2 - 1;
      const ny = -(((e.clientY - r.top) / Math.max(1, r.height)) * 2 - 1);
      // A little overshoot so the corridor edges are reachable without touching the screen edge.
      this.tx = nx * BOUNDS.x * 1.15;
      this.ty = ny * BOUNDS.y * 1.2;
      this.clamp();
      return;
    }
    if (e.pointerId !== this.dragId) return;
    // Touch: relative drag, so the finger never covers the player.
    const dx = e.clientX - this.lastX;
    const dy = e.clientY - this.lastY;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
    const unit = Math.min(this.w, this.h);
    this.tx += (dx / unit) * BOUNDS.x * 2.4;
    this.ty -= (dy / unit) * BOUNDS.y * 3.2;
    this.clamp();
  }

  private onKey(e: KeyboardEvent) {
    const down = e.type === 'keydown';
    const k = e.key.toLowerCase();
    let hit = true;
    if (k === 'arrowleft' || k === 'a') this.keys.l = down;
    else if (k === 'arrowright' || k === 'd') this.keys.r = down;
    else if (k === 'arrowup' || k === 'w') this.keys.u = down;
    else if (k === 'arrowdown' || k === 's') this.keys.d = down;
    else hit = false;
    // Arrow keys would scroll or move focus otherwise.
    if (hit && this.enabled && !(e.target instanceof HTMLInputElement)) e.preventDefault();
  }

  private clearKeys() {
    this.keys.l = this.keys.r = this.keys.u = this.keys.d = false;
  }

  update(dt: number) {
    if (!this.enabled) return;
    const kx = (this.keys.r ? 1 : 0) - (this.keys.l ? 1 : 0);
    const ky = (this.keys.u ? 1 : 0) - (this.keys.d ? 1 : 0);
    if (kx || ky) {
      this.tx += kx * KEY_SPEED * dt;
      this.ty += ky * KEY_SPEED * 0.75 * dt;
      this.clamp();
    }
  }
}
