import { addFrame } from '@profile/shared/loop';
import { addStyle, damp } from './util';

const HOT = 'a,button,[data-cursor]';

export function initCursor() {
  addStyle(`.mc{position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;mix-blend-mode:difference;will-change:transform;opacity:0;transition:opacity .25s}
.mc-on .mc{opacity:1}
.mc-dot{width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:var(--volt,#c6ff3d)}
.mc-ring{display:grid;place-items:center;width:0;height:0}
.mc-ring i{position:absolute;width:34px;height:34px;margin:-17px 0 0 -17px;left:0;top:0;border:1px solid var(--volt,#c6ff3d);border-radius:50%;transition:transform .35s cubic-bezier(.2,.8,.2,1),background-color .35s}
.mc-hot i{transform:scale(2.2);background:color-mix(in srgb,var(--volt,#c6ff3d) 12%,transparent)}
.mc-ring b{position:absolute;transform:translate(-50%,-50%);font:500 10px/1 'JetBrains Mono',ui-monospace,monospace;letter-spacing:.08em;text-transform:uppercase;color:var(--volt,#c6ff3d);white-space:nowrap;opacity:0;transition:opacity .2s}
.mc-hot b{opacity:1}`);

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
