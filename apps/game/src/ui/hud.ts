// In-run HUD: stage chip, uptime, score, skills count and the 6-part progress bar.
import type { Role } from '@profile/shared/types';
import type { Stage } from '../contract';
import { shortCompany } from './roster';
import { fmt, replay } from './util';

export class Hud {
  private chip: HTMLElement;
  private uptime: HTMLElement;
  private score: HTMLElement;
  private skills: HTMLElement;
  private combo: HTMLElement;
  private segs: HTMLElement[] = [];
  private hitTimer = 0;
  private last = { score: -1, uptime: -1, skills: -1, mult: -1 };

  constructor(
    private el: HTMLElement,
    private ctrl: HTMLElement,
  ) {
    this.chip = el.querySelector('[data-stage-chip-text]')!;
    this.uptime = el.querySelector('[data-uptime]')!;
    this.score = el.querySelector('[data-score]')!;
    this.skills = el.querySelector('[data-skills]')!;
    this.combo = el.querySelector('[data-combo]')!;
  }

  build(stages: Stage[]) {
    const bar = this.el.querySelector<HTMLElement>('[data-progress]')!;
    // Segment widths follow each world's real duration.
    bar.style.gridTemplateColumns = stages.map((s) => `${s.meta.duration}fr`).join(' ');
    const seg = `<li class="relative overflow-hidden bg-[rgb(140_170_255/0.14)]"><span class="absolute inset-0 origin-left bg-(image:--charge) [transform:scaleX(var(--p,0))]"></span></li>`;
    bar.innerHTML = stages.map(() => seg).join('');
    this.segs = Array.from(bar.querySelectorAll<HTMLElement>('li'));
  }

  show(on: boolean) {
    this.el.hidden = !on;
    this.ctrl.hidden = !on;
    document.documentElement.classList.toggle('is-flying', on);
  }

  stage(i: number, stage: Stage, role: Role) {
    this.chip.textContent = `${stage.meta.year} · ${shortCompany(role.company)}`;
    this.segs.forEach((s, j) => {
      s.classList.toggle('is-done', j < i);
      s.classList.toggle('is-now', j === i);
      if (j !== i) s.style.setProperty('--p', j < i ? '1' : '0');
    });
  }

  progress(i: number, p: number) {
    this.segs[i]?.style.setProperty('--p', p.toFixed(3));
  }

  stats(score: number, uptime: number, skills: number, mult: number) {
    const L = this.last;
    if (score !== L.score) this.score.textContent = fmt.format(Math.round(score));
    if (uptime !== L.uptime) {
      this.uptime.textContent = `${uptime.toFixed(1)}%`;
      if (uptime < L.uptime) {
        const box = this.uptime.parentElement!;
        replay(box, 'is-hit');
        window.clearTimeout(this.hitTimer);
        this.hitTimer = window.setTimeout(() => box.classList.remove('is-hit'), 700);
      }
    }
    if (skills !== L.skills) this.skills.textContent = String(skills);
    if (mult !== L.mult) {
      this.combo.hidden = mult <= 1;
      this.combo.textContent = `×${mult}`;
    }
    this.last = { score, uptime, skills, mult };
  }

  finish() {
    this.segs.forEach((s) => {
      s.classList.add('is-done');
      s.classList.remove('is-now');
      s.style.setProperty('--p', '1');
    });
  }
}
