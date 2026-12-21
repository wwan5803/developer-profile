import '../styles/sections/cases.css';
import type { CaseStudy, Decision, Profile } from '@profile/shared/types';
import { esc, hashLinkClicked, pad2 } from '@profile/shared/dom';
import { wireTabs } from '../ui/tabs';
import { prefersReducedMotion } from '@profile/shared/quality';
import { miniDiagram, renderDiagram } from './diagram';
import { counterAttrs, head, sectionNo } from './shared';

const num = (i: number) => pad2(i + 1);
const DRAFT = '<span class="cases__draft chip" title="Placeholder case study">Draft — details TBC</span>';
const CLOSE_MS = 260;

/** Splits "40%", "$1.2M" or "<200ms" into counter parts; anything else stays plain text. */
function counterParts(value: string): { pre: string; to: string; suf: string } | null {
  const m = /^([^\d\s]{0,3})(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)([^\d\s]{0,6})$/.exec(value.trim());
  if (!m) return null;
  return { pre: m[1], to: m[2].replace(/,/g, ''), suf: m[3] };
}

function outcome(o: { value: string; label: string }): string {
  const c = counterParts(o.value);
  const value = c ? `<span ${counterAttrs(c.to, c.pre, c.suf)}>${esc(o.value)}</span>` : esc(o.value);
  return `<li class="cases__outcome">
      <p class="cases__outcome-value">${value}</p>
      <p class="cases__outcome-label">${esc(o.label)}</p>
    </li>`;
}

function decisions(c: CaseStudy, base: string): string {
  const list = c.decisions;
  const multi = list.length > 1;
  const panel = (d: Decision, i: number) => {
    const opts = d.options.includes(d.chosen) ? d.options : [d.chosen, ...d.options];
    const chips = opts.map((o) => o === d.chosen
      ? `<li class="chip cases__opt cases__opt--chosen"><span class="cases__opt-mark" aria-hidden="true">✓</span>${esc(o)}<span class="visually-hidden"> (chosen)</span></li>`
      : `<li class="chip cases__opt cases__opt--rejected"><s>${esc(o)}</s><span class="visually-hidden"> (rejected)</span></li>`).join('');
    const pid = `${base}-adr-${i}`;
    const attrs = multi
      ? `role="tabpanel" id="${pid}" aria-labelledby="${pid}-tab" tabindex="0"${i ? ' hidden' : ''}`
      : `id="${pid}"`;
    return `<div class="cases__adr" ${attrs}>
        <p class="cases__adr-id"><span>ADR-${num(i)}</span><span class="cases__adr-state">Accepted</span></p>
        <h5 class="cases__adr-q">${esc(d.question)}</h5>
        <p class="cases__adr-label" id="${pid}-opts">Options considered</p>
        <ul class="cases__opts" aria-labelledby="${pid}-opts">${chips}</ul>
        <div class="cases__adr-grid">
          <div class="cases__adr-block"><h6>Why</h6><p>${esc(d.why)}</p></div>
          <div class="cases__adr-block cases__adr-block--trade"><h6>Trade-off accepted</h6><p>${esc(d.tradeoff)}</p></div>
        </div>
      </div>`;
  };
  const tabs = multi
    ? `<div class="cases__adr-tabs" role="tablist" aria-label="Decision records">${list.map((d, i) => `
        <button type="button" class="cases__adr-tab" role="tab" id="${base}-adr-${i}-tab" aria-controls="${base}-adr-${i}"
          aria-selected="${i === 0}" tabindex="${i === 0 ? 0 : -1}">
          <span class="cases__adr-tab-id">ADR-${num(i)}</span><span class="cases__adr-tab-q">${esc(d.question)}</span>
        </button>`).join('')}</div>`
    : '';
  return `<div class="cases__adrs${multi ? ' cases__adrs--tabs' : ''}" data-adrs>${tabs}<div class="cases__adr-panels">${list.map(panel).join('')}</div></div>`;
}

function dossier(c: CaseStudy, i: number): string {
  const base = `case-${c.id}`;
  // Each part shows only when the case has something for it.
  const parts = [
    { key: 'problem', title: 'Problem', show: c.problem, body: `<p class="cases__prose cases__prose--lead">${esc(c.problem)}</p>` },
    {
      key: 'constraints', title: 'Constraints', show: c.constraints.length,
      body: `<ol class="cases__constraints">${c.constraints.map((k, j) => `<li><span class="cases__tag" aria-hidden="true">C${j + 1}</span><span>${esc(k)}</span></li>`).join('')}</ol>`,
    },
    { key: 'architecture', title: 'Architecture', show: c.diagram.nodes.length, body: `<div class="cases__diagram" data-diagram="${esc(c.id)}"></div>` },
    { key: 'decisions', title: 'Key decisions', show: c.decisions.length, body: decisions(c, base) },
    {
      key: 'approach', title: 'Approach', show: c.approach.length,
      body: `<ol class="cases__steps">${c.approach.map((s, j) => `<li class="cases__step"><span class="cases__step-n" aria-hidden="true">${num(j)}</span><p>${esc(s)}</p></li>`).join('')}</ol>`,
    },
    { key: 'outcomes', title: 'Outcomes', show: c.outcomes.length, body: `<ul class="cases__outcomes">${c.outcomes.map(outcome).join('')}</ul>` },
    { key: 'lessons', title: 'Lessons', show: c.lessons, body: `<blockquote class="cases__lesson"><p>${esc(c.lessons)}</p></blockquote>` },
  ].filter((p) => p.show);

  const toc = parts.map((p, j) => `<li><a href="#${base}--${p.key}"><span>${num(j)}</span>${p.title}</a></li>`).join('');
  const sections = parts.map((p, j) => `
      <section class="cases__part cases__part--${p.key}" id="${base}--${p.key}" aria-labelledby="${base}--${p.key}-h">
        <h4 class="cases__part-title" id="${base}--${p.key}-h"><span class="cases__part-n">${num(j)}</span>${p.title}</h4>
        ${p.body}
      </section>`).join('');

  return `<article class="cases__dossier" id="${base}" aria-labelledby="${base}-title">
      <header class="cases__doc-head">
        <p class="cases__doc-kicker"><span>Case ${num(i)}</span><span>Design doc</span>${c.placeholder ? DRAFT : ''}</p>
        <h3 class="cases__doc-title" id="${base}-title" tabindex="-1">${esc(c.title)}</h3>
        <p class="cases__doc-hook">${esc(c.hook)}</p>
        <dl class="cases__doc-meta">
          <div><dt>Client</dt><dd>${esc(c.client)}</dd></div>
          <div><dt>Role</dt><dd>${esc(c.role)}</dd></div>
          <div><dt>Period</dt><dd>${esc(c.period)}</dd></div>
        </dl>
      </header>
      <div class="cases__doc-body">
        <nav class="cases__toc" aria-label="Contents of ${esc(c.title)}"><p class="cases__toc-title" aria-hidden="true">Contents</p><ol>${toc}</ol></nav>
        <div class="cases__doc-main">
          ${sections}
          ${c.stack.length ? `<footer class="cases__doc-stack"><h4 class="cases__part-title"><span class="cases__part-n">//</span>Stack</h4><ul class="chips cases__chips">${c.stack.map((s) => `<li class="chip">${esc(s)}</li>`).join('')}</ul></footer>` : ''}
        </div>
      </div>
    </article>`;
}

/** One case link. It is named by its own text, so its spoken name holds everything it shows. */
function row(c: CaseStudy, i: number): string {
  const base = `case-${c.id}`;
  const top = c.outcomes[0];
  return `<li class="cases__item">
      <a class="cases__row card" href="#${base}" id="${base}-row" data-case="${esc(c.id)}" data-tilt data-cursor="Open" aria-haspopup="dialog">
        <span class="cases__row-n">${num(i)}</span>
        <span class="cases__row-main">
          <span class="cases__row-meta"><span>${esc(c.client)}</span> <span>${esc(c.period)}</span> ${c.placeholder ? DRAFT : ''}</span>
          <h3 class="cases__row-title">${esc(c.title)}</h3>
          <span class="cases__row-hook">${esc(c.hook)}</span>
        </span>
        ${top ? `<span class="cases__row-out"><span class="cases__row-out-v">${esc(top.value)}</span> <span class="cases__row-out-l">${esc(top.label)}</span></span>` : ''}
        ${miniDiagram(c.diagram)}
        <span class="cases__row-cta">Open dossier <span class="cases__row-arrow" aria-hidden="true">→</span></span>
      </a>
    </li>`;
}

export function mount(root: HTMLElement, profile: Profile): void {
  const cases = profile.caseStudies;
  const reduced = prefersReducedMotion();

  root.innerHTML = `<div class="section__inner">
      ${head('cases', 'How I build systems', 'Each engagement is written up the way I would write a design doc: the problem, the constraints, the architecture, the decisions and the trade-offs I accepted, then what shipped and what I learned.')}
      <ol class="cases__index" data-reveal="stagger" aria-label="Case studies">${cases.map(row).join('')}</ol>
      <div class="cases__archive">${cases.map((c, i) => `<div class="cases__store" data-store="${esc(c.id)}" hidden="until-found">${dossier(c, i)}</div>`).join('')}</div>
    </div>`;

  const articles = new Map<string, HTMLElement>();
  const stores = new Map<string, HTMLElement>();
  root.querySelectorAll<HTMLElement>('.cases__store').forEach((s) => {
    const id = s.dataset.store!;
    stores.set(id, s);
    articles.set(id, s.querySelector<HTMLElement>('.cases__dossier')!);
  });
  for (const c of cases) {
    const host = articles.get(c.id)!.querySelector<HTMLElement>('[data-diagram]');
    if (host) renderDiagram(host, c.diagram);
  }
  // Decision records, when a case has more than one.
  root.querySelectorAll<HTMLElement>('.cases__adr-tabs').forEach((list) => {
    const tabs = Array.from(list.querySelectorAll<HTMLElement>('[role="tab"]'));
    const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')!)!);
    wireTabs(tabs, (i) => panels.forEach((p, j) => (p.hidden = i !== j)));
  });

  // The dialog is a progressive enhancement over the in-page articles: opening
  // a case moves its article into the dialog, closing moves it back.
  const dialog = document.createElement('dialog');
  dialog.className = 'cases__dialog';
  dialog.innerHTML = `
    <div class="cases__bar">
      <p class="cases__crumb"><span>${sectionNo('cases')} / Case studies</span><span data-crumb></span></p>
      <div class="cases__bar-actions">
        <button type="button" class="btn btn--ghost cases__nav" data-prev aria-label="Previous case study"><span aria-hidden="true">←</span></button>
        <button type="button" class="btn btn--ghost cases__nav" data-next aria-label="Next case study"><span aria-hidden="true">→</span></button>
        <button type="button" class="btn btn--primary cases__close" data-close>Close <kbd aria-hidden="true">Esc</kbd></button>
      </div>
      <span class="cases__progress" aria-hidden="true"></span>
    </div>
    <div class="cases__slot" data-slot></div>`;
  document.body.append(dialog);
  const slot = dialog.querySelector<HTMLElement>('[data-slot]')!;
  const crumb = dialog.querySelector<HTMLElement>('[data-crumb]')!;
  const prevBtn = dialog.querySelector<HTMLButtonElement>('[data-prev]')!;
  const nextBtn = dialog.querySelector<HTMLButtonElement>('[data-next]')!;

  let current: string | null = null;
  let pushed = false;
  let lastFocus: HTMLElement | null = null;
  let closeTimer = 0;

  const indexOf = (id: string) => cases.findIndex((c) => c.id === id);

  /** Maps a hash such as #case-foo or #case-foo--decisions to a case id. */
  const fromHash = (hash = location.hash): { id: string; target: string } | null => {
    const h = decodeURIComponent(hash.replace(/^#/, ''));
    const c = cases.find((x) => h === `case-${x.id}` || h.startsWith(`case-${x.id}--`));
    return c ? { id: c.id, target: h } : null;
  };

  const setHash = (hash: string, push: boolean) => {
    const url = `${location.pathname}${location.search}${hash}`;
    if (push) history.pushState({ cases: true }, '', url);
    else history.replaceState(history.state, '', url);
  };

  const restore = (id: string) => stores.get(id)!.append(articles.get(id)!);

  function open(id: string, opts: { push?: boolean; opener?: HTMLElement | null; target?: string } = {}) {
    const i = indexOf(id);
    if (i < 0) return;
    clearTimeout(closeTimer);
    dialog.classList.remove('is-closing');
    if (current !== id) {
      if (current) restore(current);
      else {
        // A deep link opens with nothing focused, so closing it falls back to the case's row.
        const focused = document.activeElement as HTMLElement | null;
        lastFocus = opts.opener ?? (focused === document.body ? null : focused);
        document.documentElement.classList.add('cases-locked');
        if (!dialog.open) dialog.showModal();
      }
      const art = articles.get(id)!;
      slot.append(art);
      current = id;
      dialog.setAttribute('aria-labelledby', `case-${id}-title`);
      crumb.textContent = `${num(i)} of ${num(cases.length - 1)}`;
      prevBtn.disabled = i === 0;
      nextBtn.disabled = i === cases.length - 1;
      dialog.scrollTop = 0;
      art.querySelector<HTMLElement>('.cases__doc-title')?.focus({ preventScroll: true });
    }
    const hash = `#${opts.target ?? `case-${id}`}`;
    if (opts.push) { setHash(hash, true); pushed = true; }
    else if (location.hash !== hash) setHash(hash, false);
    if (opts.target && opts.target !== `case-${id}`) {
      document.getElementById(opts.target)?.scrollIntoView({ block: 'start' });
    }
  }

  function requestClose() {
    if (!dialog.open) return;
    if (reduced) { dialog.close(); return; }
    dialog.classList.add('is-closing');
    clearTimeout(closeTimer);
    closeTimer = window.setTimeout(() => dialog.close(), CLOSE_MS);
  }

  dialog.addEventListener('close', () => {
    const id = current;
    dialog.classList.remove('is-closing');
    if (id) restore(id);
    current = null;
    document.documentElement.classList.remove('cases-locked');
    const back = lastFocus?.isConnected && !dialog.contains(lastFocus)
      ? lastFocus
      : id ? document.getElementById(`case-${id}-row`) : null;
    if (pushed) {
      pushed = false;
      // Going back to an entry such as #career makes the browser scroll to and
      // focus that section, so hold the reader's place once the hash settles.
      const y = scrollY;
      addEventListener('hashchange', () => {
        scrollTo({ top: y, behavior: 'instant' });
        back?.focus({ preventScroll: true });
      }, { once: true });
      history.back();
    } else if (fromHash()) setHash('', false);
    back?.focus({ preventScroll: true });
    lastFocus = null;
  });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); requestClose(); });
  dialog.querySelector('[data-close]')!.addEventListener('click', requestClose);
  const go = (d: number) => {
    if (!current) return;
    const c = cases[indexOf(current) + d];
    if (c) open(c.id);
  };
  prevBtn.addEventListener('click', () => go(-1));
  nextBtn.addEventListener('click', () => go(1));

  // Capture phase, so case links win over the motion layer's smooth-anchor handler.
  document.addEventListener('click', (e) => {
    const a = hashLinkClicked(e);
    if (!a) return;
    const hit = fromHash(a.hash);
    if (!hit || hit.target !== `case-${hit.id}`) return; // in-dossier contents links scroll normally
    e.preventDefault();
    open(hit.id, { push: !dialog.open, opener: a });
  }, true);

  const sync = () => {
    const hit = fromHash();
    if (hit) open(hit.id, { target: hit.target });
    else if (dialog.open) { pushed = false; requestClose(); }
  };
  addEventListener('popstate', sync);
  addEventListener('hashchange', sync);

  // Find-in-page (and fragment navigation) reveals an until-found store; show
  // that case in the dialog instead, then hide the store again.
  stores.forEach((store, id) =>
    store.addEventListener('beforematch', () => {
      open(id);
      requestAnimationFrame(() => store.setAttribute('hidden', 'until-found'));
    }),
  );

  // Deep links open the dossier on load.
  if (fromHash()) sync();
}
