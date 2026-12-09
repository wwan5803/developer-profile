import '../styles/sections/philosophy.css';
import type { Profile } from '../data/types';
import { $, $$, esc } from '../ui/dom';
import { whenVisible } from '../perf/visibility';

const pad = (n: number) => String(n).padStart(2, '0');

/** Steps of the delivery loop, shared by people and AI agents. */
const LOOP = [
  { label: 'Plan', note: 'Ticket, acceptance criteria and a written plan before any code.' },
  { label: 'Build', note: 'Agents draft against the plan; I own the design calls.' },
  { label: 'Verify', note: 'Types, tests and a real run of the change, every round.' },
  { label: 'Review', note: 'A separate reviewer reads the diff, then a human signs off.' },
  { label: 'Learn', note: 'Findings become house rules, so the next loop starts smarter.' },
];

function loopSvg(): string {
  // Centre must match transform-origin in philosophy.css (.loop__pulse).
  const cx = 160;
  const cy = 125;
  const r = 84;
  const nodes = LOOP.map((s, i) => {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / LOOP.length;
    const x = cx + Math.cos(a) * r;
    const y = cy + Math.sin(a) * r;
    // Labels sit outside the ring, pushed along the same radius.
    const lx = cx + Math.cos(a) * (r + 22);
    const ly = cy + Math.sin(a) * (r + 22);
    const anchor = Math.cos(a) > 0.3 ? 'start' : Math.cos(a) < -0.3 ? 'end' : 'middle';
    return `
      <g class="loop__step" style="--i:${i}">
        <circle class="loop__node" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" />
        <text class="loop__label" x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}">${esc(s.label)}</text>
      </g>`;
  }).join('');
  return `
    <svg class="loop__svg" viewBox="0 0 320 250" role="img" aria-labelledby="loop-title loop-desc">
      <title id="loop-title">Operating loop</title>
      <desc id="loop-desc">A repeating cycle: ${LOOP.map((s) => s.label).join(', then ')}, then back to Plan.</desc>
      <circle class="loop__ring" cx="${cx}" cy="${cy}" r="${r}" />
      <circle class="loop__ring loop__ring--dash" cx="${cx}" cy="${cy}" r="${r - 14}" />
      ${nodes}
      <g class="loop__pulse" aria-hidden="true">
        <circle class="loop__pulse-glow" cx="${cx}" cy="${cy - r}" r="11" />
        <circle class="loop__pulse-dot" cx="${cx}" cy="${cy - r}" r="4" />
      </g>
      <text class="loop__core" x="${cx}" y="${cy - 4}" text-anchor="middle">Humans</text>
      <text class="loop__core loop__core--alt" x="${cx}" y="${cy + 14}" text-anchor="middle">+ agents</text>
    </svg>`;
}

export function mount(root: HTMLElement, profile: Profile): () => void {
  const principles = profile.principles ?? [];
  const leadership = profile.leadership ?? [];
  const education = profile.education ?? [];
  const total = pad(principles.length);

  const principlesMarkup = principles
    .map(
      (p, i) => `
      <li class="philosophy__principle" data-reveal>
        <div class="philosophy__rail" aria-hidden="true">
          <span class="philosophy__num">${pad(i + 1)}</span><span class="philosophy__of">/ ${total}</span>
        </div>
        <div class="philosophy__body">
          <h3 class="philosophy__title" data-scramble>${esc(p.title)}</h3>
          <p class="philosophy__statement">${esc(p.statement)}</p>
          <aside class="philosophy__note" aria-label="In practice: ${esc(p.title)}">
            <span class="philosophy__note-label">In practice</span>
            <p class="philosophy__note-text">${esc(p.inPractice)}</p>
          </aside>
        </div>
      </li>`,
    )
    .join('');

  const tabs = leadership
    .map(
      (l, i) => `
      <button type="button" role="tab" class="lead__tab" id="lead-tab-${i}" aria-controls="lead-panel-${i}"
        aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">
        <span class="lead__tab-num" aria-hidden="true">${pad(i + 1)}</span>
        <span class="lead__tab-label">${esc(l.title)}</span>
      </button>`,
    )
    .join('');

  const panels = leadership
    .map(
      (l, i) => `
      <div role="tabpanel" class="lead__panel${i === 0 ? ' is-active' : ''}" id="lead-panel-${i}" aria-labelledby="lead-tab-${i}" tabindex="0">
        <p class="lead__panel-kicker" aria-hidden="true">${pad(i + 1)} / ${pad(leadership.length)}</p>
        <h4 class="lead__panel-title">${esc(l.title)}</h4>
        <p class="lead__panel-body">${esc(l.body)}</p>
      </div>`,
    )
    .join('');

  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head" data-reveal>
        <p class="eyebrow"><span>06</span> Philosophy</p>
        <h2 class="section__title" id="philosophy-title">How I think about engineering</h2>
        <p class="section__lede">A few principles I keep coming back to, and what they look like on an ordinary Tuesday.</p>
      </header>

      ${
        principles.length
          ? `<ol class="philosophy__principles" role="list">${principlesMarkup}</ol>`
          : ''
      }

      ${
        leadership.length
          ? `<section class="lead" aria-labelledby="lead-title">
        <div class="lead__head" data-reveal>
          <p class="eyebrow"><span>06.2</span> Leadership</p>
          <h3 class="lead__title" id="lead-title" data-scramble>How I lead teams</h3>
        </div>
        <div class="lead__grid">
          <div class="lead__tabs" role="tablist" aria-label="Leadership practices" aria-orientation="vertical" data-reveal="stagger">${tabs}</div>
          <div class="lead__panels card" data-reveal>${panels}</div>
          <figure class="lead__loop" data-reveal>
            ${loopSvg()}
            <figcaption class="loop__caption">
              <span class="loop__caption-title">How delivery runs with humans and AI agents</span>
              <ol class="loop__steps">
                ${LOOP.map((s) => `<li><strong>${esc(s.label)}</strong> ${esc(s.note)}</li>`).join('')}
              </ol>
            </figcaption>
          </figure>
        </div>
      </section>`
          : ''
      }

      ${
        education.length
          ? `<section class="foundations" aria-labelledby="foundations-title" data-reveal>
        <h3 class="foundations__title" id="foundations-title">Foundations</h3>
        <ul class="foundations__list" role="list" data-reveal="stagger">
          ${education
            .map(
              (e) => `
            <li class="foundations__item">
              <span class="foundations__degree">${esc(e.degree)}</span>
              <span class="foundations__school">${esc(e.school)}</span>
              <span class="foundations__period">${esc(e.period)}</span>
            </li>`,
            )
            .join('')}
        </ul>
      </section>`
          : ''
      }
    </div>`;

  const cleanups: (() => void)[] = [];

  // ---- Leadership tabs (roving tabindex, arrow keys, Home/End) ----
  const tabEls = $$<HTMLButtonElement>('.lead__tab', root);
  const panelEls = $$<HTMLElement>('.lead__panel', root);
  if (tabEls.length) {
    const select = (i: number, focus: boolean) => {
      tabEls.forEach((t, j) => {
        const on = j === i;
        t.setAttribute('aria-selected', String(on));
        t.tabIndex = on ? 0 : -1;
        panelEls[j].classList.toggle('is-active', on);
      });
      if (focus) tabEls[i].focus();
    };
    const tablist = $<HTMLElement>('.lead__tabs', root)!;
    const onClick = (e: Event) => {
      const t = (e.target as HTMLElement).closest<HTMLButtonElement>('.lead__tab');
      if (t) select(tabEls.indexOf(t), false);
    };
    const onKey = (e: KeyboardEvent) => {
      const cur = tabEls.indexOf(document.activeElement as HTMLButtonElement);
      if (cur < 0) return;
      const n = tabEls.length;
      let next = -1;
      if (e.key === 'ArrowDown' || e.key === 'ArrowRight') next = (cur + 1) % n;
      else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') next = (cur - 1 + n) % n;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = n - 1;
      if (next < 0) return;
      e.preventDefault();
      select(next, true);
    };
    tablist.addEventListener('click', onClick);
    tablist.addEventListener('keydown', onKey);
    cleanups.push(() => {
      tablist.removeEventListener('click', onClick);
      tablist.removeEventListener('keydown', onKey);
    });
  }

  // ---- Loop pulse only runs while the diagram is on screen ----
  const fig = $<HTMLElement>('.lead__loop', root);
  if (fig) {
    cleanups.push(
      whenVisible(
        fig,
        () => fig.classList.add('is-live'),
        () => fig.classList.remove('is-live'),
      ),
    );
  }

  return () => cleanups.forEach((fn) => fn());
}
