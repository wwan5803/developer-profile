// Cinematic title card shown during each between-world transition.
import type { Role } from '@profile/shared/types';
import type { Stage } from '../contract';
import { shortCompany } from './roster';
import { replay } from './util';

/** The stage's legend, or generic labels for a stage without one. */
export function legendOf(stage: Stage): { good: string; bad?: string } {
  return stage.meta.legend ?? { good: 'Volt targets', bad: 'Heat hazards' };
}

const pad = (n: number) => String(n).padStart(2, '0');

export class Card {
  private timer = 0;

  constructor(private el: HTMLElement) {}

  show(i: number, total: number, stage: Stage, role: Role) {
    const m = stage.meta;
    // The legend: what to touch and what to avoid. A world with a legend but
    // no `bad` has no hazards, so that row hides.
    const { good, bad } = legendOf(stage);
    const text: Record<string, string> = {
      'card-idx': `${pad(i + 1)} / ${pad(total)}`,
      'card-year': m.year,
      'card-company': shortCompany(role.company),
      'card-title': role.title,
      'card-verb': m.verb,
      'card-world': m.world,
      'card-ins': m.instruction,
      'legend-good': good,
      'legend-bad': bad ?? '',
    };
    for (const [k, v] of Object.entries(text)) this.el.querySelector(`[data-${k}]`)!.textContent = v;
    this.el.querySelector<HTMLElement>('[data-legend-bad-row]')!.hidden = !bad;
    // Long verbs get a smaller size so they never overflow on phones.
    this.el.style.setProperty('--verb-len', String(Math.max(5, m.verb.length)));
    window.clearTimeout(this.timer);
    this.el.classList.remove('is-out');
    replay(this.el, 'is-on');
  }

  hide() {
    if (!this.el.classList.contains('is-on')) return;
    this.el.classList.add('is-out');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.el.classList.remove('is-on', 'is-out'), 600);
  }

  reset() {
    window.clearTimeout(this.timer);
    this.el.classList.remove('is-on', 'is-out');
  }
}
