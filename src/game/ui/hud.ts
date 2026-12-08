// In-run HUD: stage chip, uptime, score, skills count and the 6-part progress bar.
import type { Role } from '../../data/types';
import type { Stage } from '../contract';
import { shortCompany } from './roster';

const fmt = new Intl.NumberFormat('en-AU');

export class Hud {
  private chip: HTMLElement;
  private uptime: HTMLElement;
  private uptimeBox: HTMLElement;
  private score: HTMLElement;
  private skills: HTMLElement;
  private combo: HTMLElement;
  private segs: HTMLElement[] = [];
  private hitTimer = 0;
  private last = { score: -1, uptime: -1, skills: -1, mult: -1 };

  constructor(private el: HTMLElement, private ctrl: HTMLElement) {
    this.chip = el.querySelector('[data-stage-chip-text]')!;
    this.uptime = el.querySelector('[data-uptime]')!;
    this.uptimeBox = this.uptime.parentElement!;
    this.score = el.querySelector('[data-score]')!;
    this.skills = el.querySelector('[data-skills]')!;
    this.combo = el.querySelector('[data-combo]')!;
  }

  build(stages: Stage[]) {
    const bar = this.el.querySelector<HTMLElement>('[data-progress]')!;
    // Segment widths follow each world's real duration.
    bar.style.gridTemplateColumns = stages.map((s) => `${s.meta.duration}fr`).join(' ');
    bar.innerHTML = stages.map(() => '<li><span></span></li>').join('');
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
      if (j < i) s.style.setProperty('--p', '1');
      else if (j > i) s.style.setProperty('--p', '0');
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
        this.uptimeBox.classList.remove('is-hit');
        void this.uptimeBox.offsetWidth;
        this.uptimeBox.classList.add('is-hit');
        window.clearTimeout(this.hitTimer);
        this.hitTimer = window.setTimeout(() => this.uptimeBox.classList.remove('is-hit'), 700);
      }
    }
    if (skills !== L.skills) this.skills.textContent = String(skills);
    if (mult !== L.mult) {
      this.combo.hidden = mult <= 1;
      this.combo.textContent = `×${mult}`;
    }
    L.score = score;
    L.uptime = uptime;
    L.skills = skills;
    L.mult = mult;
  }

  finish() {
    this.segs.forEach((s) => {
      s.classList.add('is-done');
      s.classList.remove('is-now');
      s.style.setProperty('--p', '1');
    });
  }
}
