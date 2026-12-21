import { initReveal } from './reveal';
import { initCounters } from './counters';
import { initCursor } from './cursor';
import { initMagnetic } from './magnetic';
import { initTilt } from './tilt';
import { initScramble } from './scramble';
import { initAnchors } from './anchors';
import { finePointer } from './util';

/**
 * Wires up the motion behaviours that need JavaScript. Reveal-on-scroll and the
 * progress bar are CSS scroll-driven animations in styles/site.css. Call once,
 * after the page's content is in the DOM.
 */
export function initMotion({ reduced }: { reduced: boolean }): void {
  // Counters and scramble register before reveal so above-the-fold elements catch their first reveal.
  initCounters(reduced);
  initScramble(reduced);
  initReveal(reduced);
  initAnchors(reduced);
  if (reduced) return;
  if (finePointer()) {
    initCursor();
    initMagnetic();
    initTilt();
  }
}
