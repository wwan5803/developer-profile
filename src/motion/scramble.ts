import { addFrame } from '../perf/loop';
import { onReveal, onceVisible } from './reveal';

const GLYPHS = '01<>/\\_-=+*';

export interface ScrambleOpts { duration?: number; glyphs?: string; }

/**
 * Decodes `finalText` into `el` from random glyphs. Screen readers get the final
 * text via aria-label while an aria-hidden span animates; plain text is restored at the end.
 */
export function scrambleText(el: HTMLElement, finalText: string, opts: ScrambleOpts = {}): Promise<void> {
  const { duration = 0.9, glyphs = GLYPHS } = opts;
  const chars = Array.from(finalText);
  // Each character settles at its own time, sweeping left to right with some jitter.
  const settle = chars.map((_, i) => (i / chars.length) * 0.7 + Math.random() * 0.3);
  const hadLabel = el.hasAttribute('aria-label');
  el.setAttribute('aria-label', finalText);
  const span = document.createElement('span');
  span.setAttribute('aria-hidden', 'true');
  el.replaceChildren(span);

  return new Promise((done) => {
    let t = 0, tick = 0;
    const off = addFrame((_, dt) => {
      t += dt / duration;
      if (t >= 1) {
        off();
        el.textContent = finalText;
        if (!hadLabel) el.removeAttribute('aria-label');
        return done();
      }
      if (tick++ % 2) return; // new glyphs every other frame reads better than every frame
      span.textContent = chars
        .map((c, i) => (c === ' ' || t >= settle[i] ? c : glyphs[(Math.random() * glyphs.length) | 0]))
        .join('');
    });
  });
}

export function initScramble(reduced: boolean) {
  if (reduced) return;
  const pending = new Set(document.querySelectorAll<HTMLElement>('[data-scramble]'));
  const run = (el: HTMLElement) => {
    if (!pending.delete(el)) return;
    scrambleText(el, el.dataset.scramble || el.textContent!.trim());
  };
  onReveal((r) => {
    if (r instanceof HTMLElement && r.matches('[data-scramble]')) run(r);
    r.querySelectorAll<HTMLElement>('[data-scramble]').forEach(run);
  });
  // Elements outside any [data-reveal] scramble when they themselves come into view.
  pending.forEach((el) => { if (!el.closest('[data-reveal]')) onceVisible(el, () => run(el)); });
}
