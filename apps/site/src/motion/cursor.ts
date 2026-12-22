import { addFrame } from '@profile/shared/loop';
import { damp } from './util';

const HOT = 'a,button,[data-cursor]';

export function initCursor() {
  const dot = document.createElement('div');
  const ring = document.createElement('div');
  dot.className = 'mc mc-dot';
  ring.className = 'mc mc-ring';
  ring.innerHTML = '<i></i><b></b>';
  dot.setAttribute('aria-hidden', 'true');
  ring.setAttribute('aria-hidden', 'true');
  const label = ring.lastChild as HTMLElement;
  document.body.append(ring, dot);
  const root = document.documentElement;

  let x = -99,
    y = -99,
    rx = -99,
    ry = -99,
    off: (() => void) | null = null;

  const frame = (_: number, dt: number) => {
    const k = damp(0.2, dt);
    rx += (x - rx) * k;
    ry += (y - ry) * k;
    ring.style.transform = `translate3d(${rx}px,${ry}px,0)`;
    if (Math.abs(x - rx) + Math.abs(y - ry) < 0.1) {
      off?.();
      off = null;
    }
  };

  addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType !== 'mouse') return;
      if (rx < -98) {
        rx = e.clientX;
        ry = e.clientY;
      }
      x = e.clientX;
      y = e.clientY;
      dot.style.transform = `translate3d(${x}px,${y}px,0)`;
      root.classList.add('mc-on');
      off ||= addFrame(frame);
    },
    { passive: true },
  );

  document.addEventListener(
    'pointerover',
    (e) => {
      const hot = (e.target as Element).closest?.<HTMLElement>(HOT);
      ring.classList.toggle('mc-hot', !!hot);
      label.textContent = hot?.dataset.cursor ?? '';
    },
    { passive: true },
  );

  document.addEventListener(
    'pointerout',
    (e) => {
      if (!e.relatedTarget) root.classList.remove('mc-on');
    },
    { passive: true },
  );
}
