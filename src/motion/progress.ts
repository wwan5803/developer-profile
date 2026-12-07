import { addFrame } from '../perf/loop';
import { clamp } from './util';

type Hero = { setScroll(p: number): void };

export function initProgress() {
  const bars = Array.from(document.querySelectorAll<HTMLElement>('[data-progress]'));
  const heroEl = document.querySelector<HTMLElement>('[data-section="hero"]');
  let hero = (window as unknown as { __hero?: Hero }).__hero;
  let max = 1, heroH = 1, off: (() => void) | null = null, idle = 0, dirty = true;

  const measure = () => {
    max = Math.max(1, document.documentElement.scrollHeight - innerHeight);
    heroH = Math.max(1, heroEl?.offsetHeight ?? 1);
    dirty = true;
  };

  const frame = () => {
    if (!dirty) { if (++idle > 12) { off?.(); off = null; } return; }
    dirty = false; idle = 0;
    const y = scrollY;
    const p = clamp(y / max).toFixed(4);
    for (const b of bars) b.style.setProperty('--p', p);
    hero?.setScroll(clamp(y / heroH));
  };

  const wake = () => { dirty = true; off ||= addFrame(frame); };

  document.addEventListener('hero:ready', (e) => { hero = (e as CustomEvent<Hero>).detail; wake(); });
  addEventListener('scroll', wake, { passive: true });
  addEventListener('resize', () => { measure(); wake(); }, { passive: true });
  // Sections and fonts can change the document height after init.
  if ('ResizeObserver' in window) new ResizeObserver(() => { measure(); wake(); }).observe(document.body);
  measure();
  wake();
}
