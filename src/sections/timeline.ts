import '../styles/sections/timeline.css';
import type { CaseStudy, Profile, Role } from '../data/types';
import { esc, fmtMonth } from '../ui/dom';
import { addFrame } from '../perf/loop';
import { whenVisible } from '../perf/visibility';

/*
 * Career timeline: a "transmission line" through time.
 *
 * The base markup is a semantic, newest-first <ol> of <details>, which is the
 * whole experience on small screens, with reduced motion and in print. On wide
 * screens the section is enhanced into a pinned stage: an oldest-to-newest
 * power line whose segments are proportional to each role's length, and
 * vertical scrolling drives a glowing current along it. The <li> items become
 * the detail panels for the stations, so no role content is duplicated.
 */

type Era = 'early' | 'frontend' | 'fullstack' | 'lead';
const ERA_LABEL: Record<Era, string> = {
  early: 'Early career',
  frontend: 'Frontend',
  fullstack: 'Full-stack',
  lead: 'Lead',
};

interface Item {
  role: Role;
  /** Position in chronological (oldest-first) order. */
  idx: number;
  /** Start and end as absolute months; `e` is inclusive. */
  s: number;
  e: number;
  months: number;
  era: Era;
  lane: 0 | 1;
  present: boolean;
  dom: string;
}

/** Media condition for the pinned horizontal line. Short screens keep the list. */
const LIVE_MQ = '(min-width: 900px) and (min-height: 620px)';
const PX_PER_YEAR = 150;
const LANE_Y = [44, 18];

const toMonths = (ym: string): number => {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + ((m || 1) - 1);
};
const nowMonths = (): number => {
  const d = new Date();
  return d.getFullYear() * 12 + d.getMonth();
};
const ymOf = (abs: number): string =>
  `${Math.floor(abs / 12)}-${String((abs % 12) + 1).padStart(2, '0')}`;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const slug = (s: string) => s.replace(/[^a-z0-9_-]+/gi, '-');

function dur(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return y && m ? `${y}y ${m}m` : y ? `${y}y` : `${m}m`;
}
function durLong(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(y, 'year'), part(m, 'month')].filter(Boolean).join(' ') || '1 month';
}

/**
 * Colour family for a role. Explicit titles win; otherwise the first two years
 * are "early", senior roles late in the career read as "lead", and the rest
 * fall back to their place in the career.
 */
function eraOf(r: Role, idx: number, n: number, sinceFirst: number): Era {
  const t = r.title.toLowerCase();
  const q = n <= 1 ? 1 : idx / (n - 1);
  if (/\b(lead|principal|head|staff|manager|architect|cto)\b/.test(t)) return 'lead';
  if (/front[\s-]?end|\bui\b/.test(t)) return 'frontend';
  if (sinceFirst < 24) return 'early';
  if (/\bsenior\b/.test(t) && q >= 0.6) return 'lead';
  if (/full[\s-]?stack|back[\s-]?end|platform|software engineer/.test(t)) return 'fullstack';
  return q < 0.25 ? 'early' : q < 0.5 ? 'frontend' : q < 0.8 ? 'fullstack' : 'lead';
}

function buildItems(roles: Role[]): Item[] {
  const now = nowMonths();
  const chrono = roles
    .filter((r) => /^\d{4}(-\d{1,2})?$/.test(r.start))
    .map((role) => {
      const s = toMonths(role.start);
      const e = Math.max(s, role.end ? toMonths(role.end) : now);
      return { role, s, e };
    })
    .sort((a, b) => a.s - b.s || a.e - b.e);

  let lane0End = -Infinity;
  return chrono.map(({ role, s, e }, idx) => {
    // A role that overlaps the one on the main line rides a parallel wire.
    // A month or two of handover between jobs stays on the main line.
    const lane: 0 | 1 = s < lane0End - 1 ? 1 : 0;
    if (lane === 0) lane0End = Math.max(lane0End, e);
    return {
      role,
      idx,
      s,
      e,
      months: e - s + 1,
      era: eraOf(role, idx, chrono.length, s - chrono[0].s),
      lane,
      present: role.end === null,
      dom: `role-${slug(role.id)}`,
    };
  });
}

function tagsMarkup(it: Item): string {
  return `
    <span class="timeline__tags">
      <span class="timeline__tag timeline__tag--era">${ERA_LABEL[it.era]}</span>
      ${it.present ? '<span class="timeline__tag timeline__tag--now"><span class="timeline__pulse" aria-hidden="true"></span>Now</span>' : ''}
      ${it.role.placeholder ? '<span class="timeline__tag timeline__tag--tbc">dates TBC</span>' : ''}
    </span>`;
}

function itemMarkup(it: Item, open: boolean, cases: Map<string, CaseStudy>): string {
  const r = it.role;
  const startYm = ymOf(it.s);
  const endYm = r.end ? ymOf(it.e) : null;
  const links = (r.caseStudies ?? [])
    .map((id) => {
      const cs = cases.get(id);
      return `<a class="btn timeline__case" href="#case-${esc(id)}">${esc(cs ? cs.title : id)}<span aria-hidden="true"> →</span></a>`;
    })
    .join('');
  return `
    <li class="timeline__item" id="${esc(it.dom)}" data-era="${it.era}" data-idx="${it.idx}">
      <details class="timeline__details" data-reveal${open ? ' open' : ''}>
        <summary class="timeline__summary">
          <span class="timeline__node" aria-hidden="true"></span>
          <span class="timeline__when">
            <time datetime="${startYm}">${esc(fmtMonth(startYm))}</time>
            <span aria-hidden="true">–</span><span class="visually-hidden">to</span>
            ${endYm ? `<time datetime="${endYm}">${esc(fmtMonth(endYm))}</time>` : '<span>Present</span>'}
            <span class="timeline__dur" title="${durLong(it.months)}"><span aria-hidden="true">${dur(it.months)}</span><span class="visually-hidden">, ${durLong(it.months)}</span></span>
          </span>
          <h3 class="timeline__title">
            <span class="timeline__role">${esc(r.title)}</span>
            <span class="timeline__company"><span class="visually-hidden">at </span>${esc(r.company)}</span>
          </h3>
          ${tagsMarkup(it)}
          <span class="timeline__chevron" aria-hidden="true"></span>
        </summary>
        <div class="timeline__body card">
          <div class="timeline__main">
            ${r.location ? `<p class="timeline__loc">${esc(r.location)}</p>` : ''}
            <p class="timeline__desc">${esc(r.summary)}</p>
            ${r.highlights.length ? `<ul class="timeline__highlights">${r.highlights.map((h) => `<li>${esc(h)}</li>`).join('')}</ul>` : ''}
          </div>
          <div class="timeline__side">
            ${r.stack.length ? `<p class="timeline__label">Stack</p><ul class="timeline__stack" aria-label="Stack">${r.stack.map((s) => `<li class="chip">${esc(s)}</li>`).join('')}</ul>` : ''}
            ${links ? `<p class="timeline__label">Case studies</p><div class="timeline__cases">${links}</div>` : ''}
          </div>
        </div>
      </details>
    </li>`;
}

/** The horizontal power line, drawn in a 1000 x 100 box that stretches to the track. */
function wireMarkup(items: Item[], fx: (abs: number) => number, cls: string): string {
  const X = (abs: number) => (fx(abs) * 1000).toFixed(2);
  let d = '';
  let lastEnd: number | null = null;
  for (const it of items) {
    const y = LANE_Y[it.lane];
    const x1 = X(it.s);
    const x2 = X(it.e + 1);
    const xm = ((+x1 + +x2) / 2).toFixed(2);
    if (it.lane === 0) {
      if (lastEnd !== null && it.s > lastEnd + 1) {
        d += `<path class="timeline__gap" d="M${X(lastEnd + 1)} ${y}H${x1}"/>`;
      }
      lastEnd = Math.max(lastEnd ?? -Infinity, it.e);
    } else {
      // Drop lines tie the parallel wire back to the main line.
      d += `<path class="timeline__drop" d="M${x1} ${LANE_Y[0]}V${y}M${x2} ${LANE_Y[0]}V${y}"/>`;
    }
    d += `<path class="timeline__seg" data-era="${it.era}" d="M${x1} ${y}Q${xm} ${y + 7} ${x2} ${y}"/>`;
  }
  return `<svg class="timeline__wire ${cls}" viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true" focusable="false">${d}</svg>`;
}

function railMarkup(items: Item[], t0: number, t1: number): string {
  const fx = (abs: number) => (abs - t0) / (t1 - t0);
  const first = Math.floor(t0 / 12);
  const last = Math.floor((t1 - 1) / 12);
  let years = '';
  for (let y = first; y <= last; y++) {
    years += `<li style="--x:${fx(y * 12).toFixed(4)}"><span>${y}</span></li>`;
  }
  const durs = items
    .map(
      (it) =>
        `<span class="timeline__seglabel${it.lane ? ' is-lane' : ''}" data-era="${it.era}" data-idx="${it.idx}" style="--x:${fx((it.s + it.e + 1) / 2).toFixed(4)};--y:${LANE_Y[it.lane]}">${dur(it.months)}</span>`,
    )
    .join('');
  const stations = items
    .map((it) => {
      const r = it.role;
      const label = `${r.company}, ${r.title}, ${fmtMonth(ymOf(it.s))} to ${r.end ? fmtMonth(ymOf(it.e)) : 'present'}`;
      return `
        <li class="timeline__station${it.idx % 2 ? ' is-low' : ''}${it.lane ? ' is-lane' : ''}${fx(it.s) > 0.9 ? ' is-end' : ''}" data-era="${it.era}" style="--x:${fx(it.s).toFixed(4)};--y:${LANE_Y[it.lane]}">
          <button type="button" class="timeline__stop" data-idx="${it.idx}" aria-controls="${esc(it.dom)}" aria-expanded="false" tabindex="-1" aria-label="${esc(label)}">
            <span class="timeline__dot" aria-hidden="true"></span>
            <span class="timeline__stop-text" aria-hidden="true">
              <span class="timeline__stop-co">${esc(r.company.split(' · ')[0])}</span>
              <span class="timeline__stop-yr">${Math.floor(it.s / 12)}${r.placeholder ? ' · TBC' : ''}</span>
            </span>
          </button>
        </li>`;
    })
    .join('');
  const nowItem = items.find((it) => it.present);
  const now = nowItem
    ? `<span class="timeline__now" data-era="${nowItem.era}" style="--y:${LANE_Y[nowItem.lane]}" aria-hidden="true"><span class="timeline__pulse"></span>Now</span>`
    : '';

  return `
    <div class="timeline__rail" data-reveal hidden>
      <div class="timeline__readout" aria-hidden="true">
        <span class="timeline__readout-k">T</span><span class="timeline__clock" data-tl-clock></span>
        <span class="timeline__readout-k">Station</span><span data-tl-count></span>
        <span class="timeline__legend">
          ${(Object.keys(ERA_LABEL) as Era[])
            .filter((e) => items.some((it) => it.era === e))
            .map((e) => `<span data-era="${e}"><i></i>${ERA_LABEL[e]}</span>`)
            .join('')}
        </span>
      </div>
      <div class="timeline__viewport">
        <div class="timeline__track">
          ${wireMarkup(items, fx, 'timeline__wire--base')}
          <div class="timeline__charge" aria-hidden="true">
            <div class="timeline__charge-inner">${wireMarkup(items, fx, 'timeline__wire--live')}</div>
          </div>
          <ol class="timeline__years" aria-hidden="true">${years}</ol>
          <div class="timeline__seglabels" aria-hidden="true">${durs}</div>
          ${now}
          <div class="timeline__current" aria-hidden="true"><span class="timeline__spark"></span></div>
          <ul class="timeline__stations" aria-label="Career stations, oldest to newest">${stations}</ul>
        </div>
      </div>
      <p class="timeline__hint">Scroll to send current down the line. Pick a station, or use the arrow keys, to jump.</p>
    </div>`;
}

export function mount(root: HTMLElement, profile: Profile): () => void {
  const items = buildItems(profile.roles);
  const chronoByDom = new Map(items.map((it) => [it.role.id, it]));
  const cases = new Map(profile.caseStudies.map((c) => [c.id, c]));
  // Data is newest-first; keep that order for the list but trust the dates.
  const listOrder = profile.roles
    .map((r) => chronoByDom.get(r.id))
    .filter((it): it is Item => !!it);

  const t0 = items.length ? Math.floor(items[0].s / 12) * 12 : nowMonths();
  const t1 = Math.max(nowMonths() + 1, ...items.map((it) => it.e + 1));
  const totalYears = items.length ? Math.max(1, Math.round((t1 - items[0].s) / 12)) : 0;

  root.classList.add('timeline-section');
  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head" data-reveal>
        <p class="eyebrow"><span>02</span> Career</p>
        <h2 class="section__title" id="career-title">${totalYears ? `${totalYears} years on the line` : 'Career'}</h2>
        <p class="section__lede">${items.length} roles, one continuous line: from first agency builds to leading the integrations that put home batteries and solar on the grid.</p>
      </header>
      <div class="timeline" style="--n:${items.length}">
        <div class="timeline__stage">
          ${items.length ? railMarkup(items, t0, t1) : ''}
          <ol class="timeline__list">
            ${listOrder.map((it, i) => itemMarkup(it, i === 0, cases)).join('')}
          </ol>
        </div>
      </div>
    </div>`;

  const timeline = root.querySelector<HTMLElement>('.timeline')!;
  const rail = root.querySelector<HTMLElement>('.timeline__rail');
  const listItems = Array.from(root.querySelectorAll<HTMLLIElement>('.timeline__item'));
  const allDetails = Array.from(root.querySelectorAll<HTMLDetailsElement>('.timeline__details'));
  const cleanups: (() => void)[] = [];

  // Printing always shows every role in full.
  let printState: boolean[] = [];
  const beforePrint = () => {
    printState = allDetails.map((d) => d.open);
    allDetails.forEach((d) => (d.open = true));
  };
  const afterPrint = () => allDetails.forEach((d, i) => (d.open = printState[i] ?? d.open));
  addEventListener('beforeprint', beforePrint);
  addEventListener('afterprint', afterPrint);
  cleanups.push(() => {
    removeEventListener('beforeprint', beforePrint);
    removeEventListener('afterprint', afterPrint);
  });

  if (!rail || !items.length) return () => cleanups.forEach((f) => f());

  const viewport = rail.querySelector<HTMLElement>('.timeline__viewport')!;
  const track = rail.querySelector<HTMLElement>('.timeline__track')!;
  const charge = rail.querySelector<HTMLElement>('.timeline__charge')!;
  const chargeInner = rail.querySelector<HTMLElement>('.timeline__charge-inner')!;
  const current = rail.querySelector<HTMLElement>('.timeline__current')!;
  const clock = rail.querySelector<HTMLElement>('[data-tl-clock]')!;
  const count = rail.querySelector<HTMLElement>('[data-tl-count]')!;
  const stops = Array.from(rail.querySelectorAll<HTMLButtonElement>('.timeline__stop'));
  const stations = stops.map((b) => b.parentElement as HTMLElement);
  const segLabels = Array.from(rail.querySelectorAll<HTMLElement>('.timeline__seglabel'));
  const panels = items.map((it) => listItems.find((li) => li.id === it.dom)!);
  const summaries = Array.from(root.querySelectorAll<HTMLElement>('.timeline__summary'));

  const span = t1 - t0;
  const fx = (abs: number) => (abs - t0) / span;

  let live = false;
  let active = -1;
  let trackW = 0;
  let viewW = 0;
  let p = -1; // eased progress, 0..1 along the axis
  let drawnP = -2;
  let drawnMonth = -1;
  let lockIdx = -1;
  let lockUntil = 0;
  let stopFrame: (() => void) | null = null;
  let stopVisible: (() => void) | null = null;
  let inView = false;

  const setActive = (i: number) => {
    if (i === active) return;
    active = i;
    items.forEach((_, k) => {
      const on = k === i;
      stops[k].setAttribute('aria-expanded', String(on));
      stops[k].tabIndex = on ? 0 : -1;
      stations[k].classList.toggle('is-active', on);
      panels[k].classList.toggle('is-active', on);
      segLabels[k].classList.toggle('is-active', on);
    });
    count.textContent = `${String(i + 1).padStart(2, '0')}/${String(items.length).padStart(2, '0')}`;
    timeline.dataset.era = items[i].era;
  };

  /** Role under the current: the latest-starting role that spans it, else the nearest. */
  const roleAt = (abs: number): number => {
    let spanning = -1;
    let nearest = 0;
    let nearestDist = Infinity;
    for (const it of items) {
      if (abs >= it.s && abs <= it.e + 1) spanning = it.idx;
      const d = abs < it.s ? it.s - abs : Math.max(0, abs - it.e - 1);
      if (d < nearestDist) { nearestDist = d; nearest = it.idx; }
    }
    return spanning >= 0 ? spanning : nearest;
  };

  const measure = () => {
    viewW = viewport.clientWidth;
    trackW = Math.max(viewW, (span / 12) * PX_PER_YEAR);
    track.style.width = `${trackW}px`;
    // Hide duration labels that would not fit their segment.
    items.forEach((it, k) => segLabels[k].classList.toggle('is-tight', (it.months / span) * trackW < 52));
    drawnP = -2;
  };

  const draw = (prog: number) => {
    const x = prog * trackW;
    const pad = 28;
    const tx = clamp(viewW * 0.42 - x, viewW - trackW - pad, pad);
    track.style.transform = `translate3d(${tx.toFixed(1)}px,0,0)`;
    charge.style.transform = `translate3d(${(x - trackW).toFixed(1)}px,0,0)`;
    chargeInner.style.transform = `translate3d(${(trackW - x).toFixed(1)}px,0,0)`;
    current.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    const month = Math.min(t1 - 1, Math.floor(t0 + prog * span));
    if (month !== drawnMonth) {
      drawnMonth = month;
      clock.textContent = fmtMonth(ymOf(month));
      items.forEach((it, k) => stations[k].classList.toggle('is-live', it.s <= month));
    }
  };

  const tick = (_t: number, dt: number) => {
    // Read
    const r = timeline.getBoundingClientRect();
    const range = r.height - innerHeight;
    const target = range > 0 ? clamp(-r.top / range, 0, 1) : 0;
    // Write
    p = p < 0 ? target : p + (target - p) * (1 - Math.exp(-dt * 10));
    if (Math.abs(target - p) < 0.0004) p = target;
    if (Math.abs(p - drawnP) < 0.00005) {
      // Settled: leave the shared loop until the next scroll or resize.
      if (p === target) { stopFrame?.(); stopFrame = null; }
      return;
    }
    drawnP = p;
    draw(p);
    const now = performance.now();
    if (lockIdx >= 0 && now < lockUntil && Math.abs(target - p) > 0.002) setActive(lockIdx);
    else {
      lockIdx = -1;
      setActive(roleAt(t0 + target * span));
    }
  };

  const jumpTo = (i: number, focus: boolean) => {
    const it = items[i];
    const prog = fx(it.s + Math.min(it.months * 0.4, 8));
    const r = timeline.getBoundingClientRect();
    const range = r.height - innerHeight;
    lockIdx = i;
    lockUntil = performance.now() + 1400;
    setActive(i);
    if (focus) stops[i].focus({ preventScroll: true });
    scrollTo({ top: scrollY + r.top + prog * range + 1, behavior: 'smooth' });
  };

  const onClick = (e: Event) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.timeline__stop');
    if (b) jumpTo(Number(b.dataset.idx), false);
  };
  const onKey = (e: KeyboardEvent) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.timeline__stop');
    if (!b) return;
    const i = Number(b.dataset.idx);
    const last = items.length - 1;
    const next =
      e.key === 'ArrowRight' || e.key === 'ArrowDown' ? Math.min(last, i + 1)
      : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? Math.max(0, i - 1)
      : e.key === 'Home' ? 0
      : e.key === 'End' ? last
      : -1;
    if (next < 0) return;
    e.preventDefault();
    if (next !== i) jumpTo(next, true);
  };
  // Focus can make the clipped viewport scroll itself; the transform owns position.
  const onViewportScroll = () => { viewport.scrollLeft = 0; };
  // While pinned, summaries are panel headers, not toggles.
  const onSummaryClick = (e: Event) => { if (live) e.preventDefault(); };

  rail.addEventListener('click', onClick);
  rail.addEventListener('keydown', onKey);
  viewport.addEventListener('scroll', onViewportScroll);
  summaries.forEach((s) => s.addEventListener('click', onSummaryClick));

  const wake = () => { if (live && inView) stopFrame ??= addFrame(tick); };
  const ro = new ResizeObserver(() => { if (live) { measure(); wake(); } });
  ro.observe(viewport);

  const setLive = (on: boolean) => {
    if (on === live) return;
    live = on;
    timeline.classList.toggle('timeline--live', on);
    rail.hidden = !on;
    if (on) {
      allDetails.forEach((d) => (d.open = true));
      summaries.forEach((s) => (s.tabIndex = -1));
      measure();
      p = -1;
      active = -1;
      drawnMonth = -1;
      setActive(0);
      stopVisible = whenVisible(
        timeline,
        () => { inView = true; wake(); },
        () => { inView = false; stopFrame?.(); stopFrame = null; },
      );
      addEventListener('scroll', wake, { passive: true });
    } else {
      removeEventListener('scroll', wake);
      inView = false;
      stopVisible?.();
      stopFrame?.();
      stopVisible = stopFrame = null;
      allDetails.forEach((d) => (d.open = listItems.indexOf(d.parentElement as HTMLLIElement) === 0));
      summaries.forEach((s) => s.removeAttribute('tabindex'));
      panels.forEach((li) => li.classList.remove('is-active'));
      timeline.removeAttribute('data-era');
      track.style.transform = '';
    }
  };

  const mqLive = matchMedia(LIVE_MQ);
  const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => setLive(mqLive.matches && !mqReduced.matches);
  mqLive.addEventListener('change', update);
  mqReduced.addEventListener('change', update);
  update();

  cleanups.push(() => {
    setLive(false);
    ro.disconnect();
    mqLive.removeEventListener('change', update);
    mqReduced.removeEventListener('change', update);
    rail.removeEventListener('click', onClick);
    rail.removeEventListener('keydown', onKey);
    viewport.removeEventListener('scroll', onViewportScroll);
    summaries.forEach((s) => s.removeEventListener('click', onSummaryClick));
  });
  return () => cleanups.forEach((f) => f());
}
