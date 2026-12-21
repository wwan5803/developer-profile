import '../styles/sections/metrics.css';
import type { Metric, Profile } from '@profile/shared/types';
import { esc, pad2 } from '@profile/shared/dom';
import { counterAttrs, head } from './shared';

const TICKS = 24;
const CX = 60;
const CY = 60;
const R_OUT = 54;
const R_IN = 44;

/**
 * How full the gauge reads. Percentages map directly; other units have no
 * natural maximum, so they get a high, slightly varied reading per tile.
 */
function fill(m: Metric, i: number): number {
  if (m.suffix?.trim().startsWith('%')) return Math.min(1, Math.max(0.08, m.value / 100));
  return [0.86, 0.72, 0.94, 0.8][i % 4];
}

/** A semicircular meter built from tick segments; lit ticks fade in on reveal. */
function gauge(level: number): string {
  const lit = Math.round(level * TICKS);
  let ticks = '';
  for (let k = 0; k < TICKS; k++) {
    const a = Math.PI - (Math.PI * (k + 0.5)) / TICKS;
    const at = (r: number) => [(CX + r * Math.cos(a)).toFixed(2), (CY - r * Math.sin(a)).toFixed(2)];
    const [[x1, y1], [x2, y2]] = [at(R_IN), at(R_OUT)];
    ticks += `<line class="metrics__tick${k < lit ? ' is-lit' : ''}" style="--k:${k}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  return `<svg class="metrics__gauge" viewBox="0 0 120 64" aria-hidden="true" focusable="false">${ticks}</svg>`;
}

export function mount(root: HTMLElement, p: Profile): void {
  const tiles = p.metrics
    .map((m, i) => {
      const base = `metric-${i}`;
      // The final value is also the no-JS text.
      const value = `${m.prefix ?? ''}${m.value.toLocaleString('en-AU', { maximumFractionDigits: 2 })}${m.suffix ?? ''}`;
      return `
        <li class="metrics__tile card" tabindex="0" aria-labelledby="${base}-value ${base}-label" aria-describedby="${base}-ctx">
          <div class="metrics__dial">
            ${gauge(fill(m, i))}
            <p class="metrics__value" id="${base}-value" ${counterAttrs(m.value, m.prefix, m.suffix)}>${esc(value)}</p>
          </div>
          <p class="metrics__label" id="${base}-label">${esc(m.label)}</p>
          ${m.placeholder ? '<span class="metrics__tbc chip" title="Figure to be confirmed">TBC<span class="visually-hidden">, figure to be confirmed</span></span>' : ''}
          <p class="metrics__context" id="${base}-ctx">${esc(m.context)}</p>
          <span class="metrics__idx" aria-hidden="true">CH-${pad2(i + 1)}</span>
        </li>`;
    })
    .join('');

  root.innerHTML = `
    <div class="section__inner">
      ${head('metrics', 'Readings from the instrument panel', "The numbers behind the work: what changed for the platforms, teams and customers I've built for.")}
      <ul class="metrics__grid" role="list" data-reveal="stagger">${tiles}</ul>
    </div>`;
}
