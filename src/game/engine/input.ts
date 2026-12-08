// Steering input: absolute pointer on mouse, relative drag on touch, arrows/WASD
// on keyboard. Produces a target inside the corridor bounds.
import { BOUNDS } from '../contract';

const KEY_SPEED = 9;

export class Input {
  /** Steering target in world units, clamped to the corridor. */
  tx = 0;
  ty = 0;
  /** 'mouse' | 'touch' | 'keys': the last device that steered. */
  device: 'mouse' | 'touch' | 'keys' = 'mouse';
  enabled = false;

  private keys = { l: false, r: false, u: false, d: false };
  private dragId = -1;
  private lastX = 0;
  private lastY = 0;
  private w = 1;
  private h = 1;

  constructor(private el: HTMLElement) {
    window.addEventListener('pointermove', this.onMove, { passive: true });
    window.addEventListener('pointerdown', this.onDown, { passive: true });
    window.addEventListener('pointerup', this.onUp, { passive: true });
    window.addEventListener('pointercancel', this.onUp, { passive: true });
    window.addEventListener('keydown', this.onKey);
    window.addEventListener('keyup', this.onKey);
    window.addEventListener('blur', this.clearKeys);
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
    this.tx = Math.max(-BOUNDS.x, Math.min(BOUNDS.x, this.tx));
    this.ty = Math.max(-BOUNDS.y, Math.min(BOUNDS.y, this.ty));
  }

  private onDown = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    this.device = 'touch';
    this.dragId = e.pointerId;
    this.lastX = e.clientX;
    this.lastY = e.clientY;
  };

  private onUp = (e: PointerEvent) => {
    if (e.pointerId === this.dragId) this.dragId = -1;
  };

  private onMove = (e: PointerEvent) => {
    if (!this.enabled) return;
    if (e.pointerType === 'mouse') {
      this.device = 'mouse';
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
  };

  private onKey = (e: KeyboardEvent) => {
    const down = e.type === 'keydown';
    const k = e.key.toLowerCase();
    let hit = true;
    if (k === 'arrowleft' || k === 'a') this.keys.l = down;
    else if (k === 'arrowright' || k === 'd') this.keys.r = down;
    else if (k === 'arrowup' || k === 'w') this.keys.u = down;
    else if (k === 'arrowdown' || k === 's') this.keys.d = down;
    else hit = false;
    if (hit && this.enabled) {
      this.device = 'keys';
      // Arrow keys would scroll or move focus otherwise.
      if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
    }
  };

  private clearKeys = () => {
    this.keys.l = this.keys.r = this.keys.u = this.keys.d = false;
  };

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

  dispose() {
    window.removeEventListener('pointermove', this.onMove);
    window.removeEventListener('pointerdown', this.onDown);
    window.removeEventListener('pointerup', this.onUp);
    window.removeEventListener('pointercancel', this.onUp);
    window.removeEventListener('keydown', this.onKey);
    window.removeEventListener('keyup', this.onKey);
    window.removeEventListener('blur', this.clearKeys);
  }
}
