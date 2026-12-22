import { addFrame } from '@profile/shared/loop';

const MAX = 5;

export function initTilt() {
  document.querySelectorAll<HTMLElement>('[data-tilt]').forEach((el) => {
    let rect: DOMRect | null = null,
      px = 0.5,
      py = 0.5,
      off: (() => void) | null = null;

    // One write per frame at most, then the callback unsubscribes itself.
    const write = () => {
      off?.();
      off = null;
      if (!rect) return;
      el.style.setProperty('--mx', `${(px * 100).toFixed(1)}%`);
      el.style.setProperty('--my', `${(py * 100).toFixed(1)}%`);
      el.style.transform = `perspective(900px) rotateX(${((0.5 - py) * 2 * MAX).toFixed(2)}deg) rotateY(${((px - 0.5) * 2 * MAX).toFixed(2)}deg)`;
    };

    el.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType === 'mouse') rect = el.getBoundingClientRect();
      },
      { passive: true },
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        if (!rect) return;
        px = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
        py = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
        off ||= addFrame(write);
      },
      { passive: true },
    );
    el.addEventListener(
      'pointerleave',
      () => {
        rect = null;
        off?.();
        off = null;
        el.style.transform = '';
        el.style.removeProperty('--mx');
        el.style.removeProperty('--my');
      },
      { passive: true },
    );
    // Scrolling moves the card under a still pointer, so the cached rect goes stale.
    addEventListener(
      'scroll',
      () => {
        if (rect) rect = el.getBoundingClientRect();
      },
      { passive: true },
    );
  });
}
