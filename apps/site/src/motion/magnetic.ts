import { addFrame } from '@profile/shared/loop';
import { damp } from './util';

const PULL = 0.3;

export function initMagnetic() {
  document.querySelectorAll<HTMLElement>('[data-magnetic]').forEach((el) => {
    let rect: DOMRect,
      tx = 0,
      ty = 0,
      x = 0,
      y = 0,
      off: (() => void) | null = null;

    const frame = (_: number, dt: number) => {
      const k = damp(0.18, dt);
      x += (tx - x) * k;
      y += (ty - y) * k;
      el.style.transform = `translate3d(${x.toFixed(2)}px,${y.toFixed(2)}px,0)`;
      if (Math.abs(tx - x) + Math.abs(ty - y) < 0.05) {
        if (!tx && !ty) el.style.transform = '';
        off?.();
        off = null;
      }
    };
    const run = () => {
      off ||= addFrame(frame);
    };

    el.addEventListener(
      'pointerenter',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        // The rect is read once per hover, before any transform is written.
        el.style.willChange = 'transform';
        rect = el.getBoundingClientRect();
        rect = new DOMRect(rect.x - x, rect.y - y, rect.width, rect.height);
      },
      { passive: true },
    );
    el.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse' || !rect) return;
        tx = (e.clientX - rect.x - rect.width / 2) * PULL;
        ty = (e.clientY - rect.y - rect.height / 2) * PULL;
        run();
      },
      { passive: true },
    );
    el.addEventListener(
      'pointerleave',
      () => {
        tx = ty = 0;
        el.style.willChange = '';
        run();
      },
      { passive: true },
    );
  });
}
