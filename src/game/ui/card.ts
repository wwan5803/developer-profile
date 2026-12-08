// Cinematic title card shown during each between-world transition.
import type { Role } from '../../data/types';
import type { Stage } from '../contract';
import { shortCompany } from './roster';

export class Card {
  private f: Record<'idx' | 'year' | 'company' | 'title' | 'verb' | 'world' | 'ins', HTMLElement>;
  private timer = 0;

  constructor(private el: HTMLElement) {
    const q = (k: string) => el.querySelector<HTMLElement>(`[data-card-${k}]`)!;
    this.f = {
      idx: q('idx'), year: q('year'), company: q('company'), title: q('title'),
      verb: q('verb'), world: q('world'), ins: q('ins'),
    };
  }

  show(i: number, total: number, stage: Stage, role: Role) {
    const m = stage.meta;
    this.f.idx.textContent = `${String(i + 1).padStart(2, '0')} / ${String(total).padStart(2, '0')}`;
    this.f.year.textContent = m.year;
    this.f.company.textContent = shortCompany(role.company);
    this.f.title.textContent = role.title;
    this.f.verb.textContent = m.verb;
    this.f.world.textContent = m.world;
    this.f.ins.textContent = m.instruction;
    // Long verbs get a smaller size so they never overflow on phones.
    this.el.style.setProperty('--verb-len', String(Math.max(5, m.verb.length)));
    window.clearTimeout(this.timer);
    this.el.classList.remove('is-out');
    this.el.classList.remove('is-on');
    void this.el.offsetWidth;
    this.el.classList.add('is-on');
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
