// Pooled floating labels for pickups, gates and hits, positioned in screen space.
const POOL = 14;

export class Floaters {
  private els: HTMLElement[] = [];
  private head = 0;

  constructor(root: HTMLElement, private reduced: boolean) {
    for (let i = 0; i < POOL; i++) {
      const el = document.createElement('span');
      el.className = 'od-float';
      root.appendChild(el);
      this.els.push(el);
    }
  }

  show(text: string, x: number, y: number, kind: 'collect' | 'gate' | 'hit', sub = '') {
    const el = this.els[this.head];
    this.head = (this.head + 1) % POOL;
    el.getAnimations().forEach((a) => a.cancel());
    el.dataset.kind = kind;
    el.textContent = text;
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      el.appendChild(s);
    }
    const jitter = kind === 'collect' ? (Math.random() - 0.5) * 40 : 0;
    const x0 = Math.round(x + jitter);
    const y0 = Math.round(y - 34);
    const rise = this.reduced ? 0 : kind === 'hit' ? 30 : -70;
    el.animate(
      [
        { opacity: 0, transform: `translate3d(${x0}px, ${y0 + 10}px, 0) translate(-50%, -50%) scale(.85)` },
        { opacity: 1, transform: `translate3d(${x0}px, ${y0}px, 0) translate(-50%, -50%) scale(1)`, offset: 0.15 },
        { opacity: 1, transform: `translate3d(${x0}px, ${y0 + rise * 0.6}px, 0) translate(-50%, -50%) scale(1)`, offset: 0.7 },
        { opacity: 0, transform: `translate3d(${x0}px, ${y0 + rise}px, 0) translate(-50%, -50%) scale(.96)` },
      ],
      { duration: kind === 'gate' ? 1200 : 1000, easing: 'cubic-bezier(.16,1,.3,1)', fill: 'forwards' },
    );
  }

  clear() {
    for (const el of this.els) el.getAnimations().forEach((a) => a.cancel());
  }
}
