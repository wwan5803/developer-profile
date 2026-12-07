import '../styles/sections/metrics.css';
import type { Metric, Profile } from '../data/types';
import { esc } from '../ui/dom';

const TICKS = 24;
const CX = 60;
const CY = 60;
const R_OUT = 54;
const R_IN = 44;

/** Formats the final counter value, which is also the no-JS text. */
function fmt(m: Metric): string {
  const n = m.value.toLocaleString('en-AU', { maximumFractionDigits: 2 });
  return `${m.prefix ?? ''}${n}${m.suffix ?? ''}`;
}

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
    const cos = Math.cos(a);
    const sin = Math.sin(a);
    const x1 = (CX + R_IN * cos).toFixed(2);
    const y1 = (CY - R_IN * sin).toFixed(2);
    const x2 = (CX + R_OUT * cos).toFixed(2);
    const y2 = (CY - R_OUT * sin).toFixed(2);
    ticks += `<line class="metrics__tick${k < lit ? ' is-lit' : ''}" style="--k:${k}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
  }
  return `<svg class="metrics__gauge" viewBox="0 0 120 64" aria-hidden="true" focusable="false">${ticks}</svg>`;
}

export function mount(root: HTMLElement, p: Profile): void {
  const tiles = p.metrics
    .map((m, i) => {
      const base = `metric-${i}`;
      return `
        <li class="metrics__tile card" tabindex="0" aria-labelledby="${base}-value ${base}-label" aria-describedby="${base}-ctx">
          <div class="metrics__dial">
            ${gauge(fill(m, i))}
            <p class="metrics__value" id="${base}-value"
               data-counter data-counter-to="${esc(m.value)}"
               data-prefix="${esc(m.prefix ?? '')}" data-suffix="${esc(m.suffix ?? '')}">${esc(fmt(m))}</p>
          </div>
          <p class="metrics__label" id="${base}-label">${esc(m.label)}</p>
          ${m.placeholder ? '<span class="metrics__tbc chip" title="Figure to be confirmed">TBC<span class="visually-hidden">, figure to be confirmed</span></span>' : ''}
          <p class="metrics__context" id="${base}-ctx">${esc(m.context)}</p>
          <span class="metrics__idx" aria-hidden="true">CH-${String(i + 1).padStart(2, '0')}</span>
        </li>`;
    })
    .join('');

  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head" data-reveal>
        <p class="eyebrow"><span>01</span> Impact</p>
        <h2 class="section__title" id="impact-title">Readings from the instrument panel</h2>
        <p class="section__lede">The numbers behind the work: what changed for the platforms, teams and customers I've built for.</p>
      </header>
      <ul class="metrics__grid" role="list" data-reveal="stagger">${tiles}</ul>
    </div>`;
}
