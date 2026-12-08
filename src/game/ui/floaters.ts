// Floating labels for pickups, gates and hits, in screen space. Each is a dark
// pill placed up and to the side of the player, clear of its glow. At most
// three show at once, stacked so they never overlap; a fourth replaces the oldest.
const MAX = 3;
const ROW = 52;
const GAP_X = 36;
const LIFT = 96;
const LIFE = { collect: 900, gate: 1100, hit: 900 } as const;

type Kind = keyof typeof LIFE;

interface Slot {
  el: HTMLElement;
  label: HTMLElement;
  sub: HTMLElement;
  anim: Animation | null;
  born: number;
  x: number;
  y: number;
  w: number;
}

export class Floaters {
  private slots: Slot[] = [];

  constructor(root: HTMLElement, private reduced: boolean) {
    for (let i = 0; i < MAX; i++) {
      const el = document.createElement('span');
      el.className = 'od-float';
      const label = document.createElement('b');
      const sub = document.createElement('small');
      el.append(label, sub);
      root.appendChild(el);
      this.slots.push({ el, label, sub, anim: null, born: 0, x: 0, y: 0, w: 0 });
    }
  }

  private live(s: Slot) {
    return !!s.anim && s.anim.playState === 'running';
  }

  show(text: string, x: number, y: number, kind: Kind, sub = '') {
    const now = performance.now();
    let slot = this.slots.find((s) => !this.live(s));
    if (!slot) slot = this.slots.reduce((a, b) => (a.born <= b.born ? a : b));
    slot.anim?.cancel();
    const { el } = slot;
    el.dataset.kind = kind;
    slot.label.textContent = text;
    slot.sub.textContent = sub;
    slot.sub.hidden = !sub;

    // Up and towards the middle of the screen, so it stays on screen and off the glow.
    const vw = window.innerWidth;
    const w = el.offsetWidth;
    const side = x > vw / 2 ? -1 : 1;
    let cx = x + side * (GAP_X + w / 2);
    cx = Math.max(w / 2 + 8, Math.min(vw - w / 2 - 8, cx));
    let cy = y - LIFT;
    // Stack above any label still showing nearby.
    for (let pass = 0; pass < MAX; pass++) {
      let moved = false;
      for (const o of this.slots) {
        if (o === slot || !this.live(o)) continue;
        if (Math.abs(o.x - cx) < (o.w + w) / 2 + 6 && Math.abs(o.y - cy) < ROW) {
          cy = o.y - ROW;
          moved = true;
        }
      }
      if (!moved) break;
    }
    cy = Math.max(ROW, cy);
    slot.x = cx;
    slot.y = cy;
    slot.w = w;
    slot.born = now;

    const x0 = Math.round(cx);
    const y0 = Math.round(cy);
    const rise = this.reduced ? 0 : -16;
    const at = (dy: number) => `translate3d(${x0}px, ${y0 + dy}px, 0) translate(-50%, -50%)`;
    slot.anim = el.animate(
      [
        { opacity: 0, transform: at(6) },
        { opacity: 1, transform: at(0), offset: 0.14 },
        { opacity: 1, transform: at(rise * 0.7), offset: 0.72 },
        { opacity: 0, transform: at(rise) },
      ],
      { duration: LIFE[kind], easing: 'cubic-bezier(.22,1,.36,1)', fill: 'forwards' },
    );
  }

  clear() {
    for (const s of this.slots) {
      s.anim?.cancel();
      s.anim = null;
    }
  }
}
