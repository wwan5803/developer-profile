import { initReveal } from './reveal';
import { initCounters } from './counters';
import { initProgress } from './progress';
import { initCursor } from './cursor';
import { initMagnetic } from './magnetic';
import { initTilt } from './tilt';
import { initScramble } from './scramble';
import { initAnchors } from './anchors';
import { finePointer } from './util';

export { scrambleText } from './scramble';

/** Wires up every motion behaviour. Call once, after all sections have mounted. */
export function initMotion(opts: { reduced: boolean }): void {
  const { reduced } = opts;
  // Counters and scramble register before reveal so above-the-fold elements catch their first reveal.
  initCounters(reduced);
  initScramble(reduced);
  initReveal(reduced);
  initProgress();
  initAnchors(reduced);
  if (reduced) return;
  if (finePointer()) {
    initCursor();
    initMagnetic();
    initTilt();
  }
}
