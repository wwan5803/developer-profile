import '../styles/sections/timeline.css';
import type { CaseStudy, Profile, Role } from '@profile/shared/types';
import { $, $$, esc, fmtMonth, pad2 } from '@profile/shared/dom';
import { keyTarget } from '../ui/tabs';
import { addFrame } from '@profile/shared/loop';
import { whenVisible } from '../perf/visibility';
import { clamp } from '../motion/util';
import { head } from './shared';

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
/**
 * Scroll-driven animations let the compositor move the current in step with
 * the scroll. Browsers without them (Firefox, older Safari) get the same
 * motion written from an animation frame.
 */
const SCROLL_DRIVEN =
  typeof CSS !== 'undefined' &&
  CSS.supports('animation-timeline: view()') &&
  CSS.supports('animation-range: contain 0% contain 100%');

const toMonths = (ym: string): number => {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + ((m || 1) - 1);
};
const nowMonths = (): number => {
  const d = new Date();
  return d.getFullYear() * 12 + d.getMonth();
};
const ymOf = (abs: number): string => `${Math.floor(abs / 12)}-${pad2((abs % 12) + 1)}`;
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
    .map((it) => `<span class="timeline__seglabel${it.lane ? ' is-lane' : ''}" data-era="${it.era}" data-idx="${it.idx}" style="--x:${fx((it.s + it.e + 1) / 2).toFixed(4)};--y:${LANE_Y[it.lane]}">${dur(it.months)}</span>`)
    .join('');
  const stations = items
    .map((it) => {
      const r = it.role;
      const [company, ...rest] = r.company.split(' · ');
      const year = `${Math.floor(it.s / 12)}${r.placeholder ? ' · TBC' : ''}`;
      // The spoken name starts with the visible text, so voice control users can say what they see.
      const label = `${company} ${year}: ${[r.title, ...rest, `${fmtMonth(ymOf(it.s))} to ${r.end ? fmtMonth(ymOf(it.e)) : 'present'}`].join(', ')}`;
      return `
        <li class="timeline__station${it.idx % 2 ? ' is-low' : ''}${it.lane ? ' is-lane' : ''}${fx(it.s) > 0.9 ? ' is-end' : ''}" data-era="${it.era}" style="--x:${fx(it.s).toFixed(4)};--y:${LANE_Y[it.lane]}">
          <button type="button" class="timeline__stop" data-idx="${it.idx}" aria-controls="${esc(it.dom)}" aria-expanded="false" tabindex="-1" aria-label="${esc(label)}">
            <span class="timeline__dot" aria-hidden="true"></span>
            <span class="timeline__stop-text" aria-hidden="true">
              <span class="timeline__stop-co">${esc(company)}</span>
              <span class="timeline__stop-yr">${esc(year)}</span>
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

export function mount(root: HTMLElement, profile: Profile): void {
  const items = buildItems(profile.roles);
  const byId = new Map(items.map((it) => [it.role.id, it]));
  const cases = new Map(profile.caseStudies.map((c) => [c.id, c]));
  // Data is newest-first; keep that order for the list but trust the dates.
  const listOrder = profile.roles.map((r) => byId.get(r.id)!);

  const t0 = Math.floor(items[0].s / 12) * 12;
  const t1 = Math.max(nowMonths() + 1, ...items.map((it) => it.e + 1));
  const totalYears = Math.max(1, Math.round((t1 - items[0].s) / 12));

  root.classList.add('timeline-section');
  root.innerHTML = `
    <div class="section__inner">
      ${head('timeline', `${totalYears} years on the line`, `${items.length} roles, one continuous line: from first agency builds to leading the integrations that put home batteries and solar on the grid.`)}
      <div class="timeline" style="--n:${items.length}">
        <div class="timeline__stage">
          ${railMarkup(items, t0, t1)}
          <ol class="timeline__list">
            ${listOrder.map((it, i) => itemMarkup(it, i === 0, cases)).join('')}
          </ol>
        </div>
      </div>
    </div>`;

  const timeline = $<HTMLElement>('.timeline', root)!;
  const rail = $<HTMLElement>('.timeline__rail', root)!;
  const listItems = $$<HTMLLIElement>('.timeline__item', root);
  const allDetails = $$<HTMLDetailsElement>('.timeline__details', root);

  // Printing always shows every role in full.
  let printState: boolean[] = [];
  addEventListener('beforeprint', () => {
    printState = allDetails.map((d) => d.open);
    allDetails.forEach((d) => (d.open = true));
  });
  addEventListener('afterprint', () => allDetails.forEach((d, i) => (d.open = printState[i] ?? d.open)));

  const viewport = $<HTMLElement>('.timeline__viewport', rail)!;
  const track = $<HTMLElement>('.timeline__track', rail)!;
  const charge = $<HTMLElement>('.timeline__charge', rail)!;
  const chargeInner = $<HTMLElement>('.timeline__charge-inner', rail)!;
  const current = $<HTMLElement>('.timeline__current', rail)!;
  const clock = $<HTMLElement>('[data-tl-clock]', rail)!;
  const count = $<HTMLElement>('[data-tl-count]', rail)!;
  const stops = $$<HTMLButtonElement>('.timeline__stop', rail);
  const stations = stops.map((b) => b.parentElement as HTMLElement);
  const segLabels = $$<HTMLElement>('.timeline__seglabel', rail);
  const panels = items.map((it) => listItems.find((li) => li.id === it.dom)!);
  const summaries = $$<HTMLElement>('.timeline__summary', root);

  const span = t1 - t0;
  const fx = (abs: number) => (abs - t0) / span;

  let live = false, inView = false;
  let active = -1;
  let trackW = 0, viewW = 0;
  // Section geometry, cached outside the scroll path so scrolling never reads layout.
  let secTop = 0, range = 1, scrollPos = 0;
  /** The current's scroll-driven animation, whose progress is the scrub position. */
  let scrub: Animation | null = null;
  let drawnP = -1, drawnMonth = -1;
  // After a jump, the picked station stays active while the smooth scroll gets there.
  let lockIdx = -1, lockP = 0, lockUntil = 0;
  let queued: (() => void) | null = null;
  let stopVisible: (() => void) | null = null;

  const setActive = (i: number) => {
    if (i === active) return;
    const prev = active;
    active = i;
    // Touch only the outgoing and incoming station, so a switch restyles two
    // elements of each kind rather than the whole stage.
    for (const k of prev < 0 ? items.map((it) => it.idx) : [prev, i]) {
      const on = k === i;
      stops[k].setAttribute('aria-expanded', String(on));
      stops[k].tabIndex = on ? 0 : -1;
      stations[k].classList.toggle('is-active', on);
      panels[k].classList.toggle('is-active', on);
      segLabels[k].classList.toggle('is-active', on);
    }
    count.textContent = `${pad2(i + 1)}/${pad2(items.length)}`;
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

  const PAD = 28;
  /** Track offset for a progress value: the current rides at 42% of the view, clamped at both ends. */
  const trackX = (prog: number) => clamp(viewW * 0.42 - prog * trackW, viewW - trackW - PAD, PAD);

  // Runs outside the scroll path (mount, resize, entering view), where layout is already clean.
  const measure = () => {
    viewW = viewport.clientWidth;
    trackW = Math.max(viewW, (span / 12) * PX_PER_YEAR);
    const r = timeline.getBoundingClientRect();
    scrollPos = scrollY;
    secTop = scrollPos + r.top;
    range = Math.max(1, r.height - innerHeight);
    track.style.width = `${trackW}px`;
    // Hide duration labels that would not fit their segment.
    items.forEach((it, k) => segLabels[k].classList.toggle('is-tight', (it.months / span) * trackW < 52));
    if (SCROLL_DRIVEN) {
      // The compositor animates the line from these. The track holds still
      // until the current reaches 42% of the view, then pans, then holds again.
      const a = viewW * 0.42;
      const r0 = clamp((a - PAD) / trackW, 0, 1);
      const r1 = Math.max(r0 + 1e-4, clamp((a - (viewW - trackW - PAD)) / trackW, 0, 1));
      const st = timeline.style;
      st.setProperty('--tl-w', `${trackW.toFixed(1)}px`);
      st.setProperty('--tl-x0', `${trackX(r0).toFixed(1)}px`);
      st.setProperty('--tl-x1', `${trackX(r1).toFixed(1)}px`);
      st.setProperty('--tl-r0', `${(r0 * 100).toFixed(3)}%`);
      st.setProperty('--tl-r1', `${(r1 * 100).toFixed(3)}%`);
      scrub = current.getAnimations()[0] ?? null;
    }
    drawnP = -1;
  };

  /**
   * Scrub position, 0..1. With scroll-driven animations it comes from the
   * animation itself: the browser samples the scroll offset once at the start
   * of the frame, so reading it never forces style or layout.
   */
  const progress = () => {
    const p = scrub?.effect?.getComputedTiming().progress;
    return p != null ? p : clamp((scrollPos - secTop) / range, 0, 1);
  };

  /** Writes only: called once per frame at most, after every read. */
  const render = () => {
    queued?.();
    queued = null;
    const prog = progress();
    if (prog === drawnP) return;
    drawnP = prog;
    if (!SCROLL_DRIVEN) {
      // Fallback: the same motion as the CSS animations, written per frame.
      const x = prog * trackW;
      track.style.transform = `translate3d(${trackX(prog).toFixed(1)}px,0,0)`;
      charge.style.transform = `translate3d(${(x - trackW).toFixed(1)}px,0,0)`;
      chargeInner.style.transform = `translate3d(${(trackW - x).toFixed(1)}px,0,0)`;
      current.style.transform = `translate3d(${x.toFixed(1)}px,0,0)`;
    }
    const month = Math.min(t1 - 1, Math.floor(t0 + prog * span));
    if (month !== drawnMonth) {
      drawnMonth = month;
      clock.textContent = fmtMonth(ymOf(month));
      items.forEach((it, k) => stations[k].classList.toggle('is-live', it.s <= month));
    }
    if (lockIdx >= 0 && performance.now() < lockUntil && Math.abs(prog - lockP) > 0.002) setActive(lockIdx);
    else {
      lockIdx = -1;
      setActive(roleAt(t0 + prog * span));
    }
  };

  // One frame per change, no idle loop. Scroll events are dispatched in the
  // same frame update as animation frames, before them, so a frame requested
  // here runs in this frame, not the next one.
  const schedule = () => { if (live && inView) queued ??= addFrame(render); };

  const jumpTo = (i: number, focus: boolean) => {
    const it = items[i];
    const prog = fx(it.s + Math.min(it.months * 0.4, 8));
    lockIdx = i;
    lockP = prog;
    lockUntil = performance.now() + 1400;
    setActive(i);
    if (focus) stops[i].focus({ preventScroll: true });
    scrollTo({ top: secTop + prog * range + 1, behavior: 'smooth' });
  };

  rail.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.timeline__stop');
    if (b) jumpTo(Number(b.dataset.idx), false);
  });
  rail.addEventListener('keydown', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.timeline__stop');
    if (!b) return;
    const i = Number(b.dataset.idx);
    const next = keyTarget(e.key, i, items.length, false);
    if (next < 0) return;
    e.preventDefault();
    if (next !== i) jumpTo(next, true);
  });
  // Focus can make the clipped viewport scroll itself; the transform owns position.
  viewport.addEventListener('scroll', () => { viewport.scrollLeft = 0; });
  // While pinned, summaries are panel headers, not toggles.
  summaries.forEach((s) => s.addEventListener('click', (e) => { if (live) e.preventDefault(); }));

  // The fallback reads the scroll position here, before any frame callback
  // writes styles. The scroll-driven path does not need it at all.
  const onScroll = () => {
    if (!scrub) scrollPos = scrollY;
    schedule();
  };
  const ro = new ResizeObserver(() => { if (live) { measure(); schedule(); } });
  ro.observe(viewport);
  // Content above the section can move it without resizing it.
  ro.observe(document.body);

  const setLive = (on: boolean) => {
    if (on === live) return;
    live = on;
    timeline.classList.toggle('timeline--live', on);
    rail.hidden = !on;
    if (on) {
      allDetails.forEach((d) => (d.open = true));
      summaries.forEach((s) => (s.tabIndex = -1));
      measure();
      active = -1;
      drawnMonth = -1;
      setActive(0);
      stopVisible = whenVisible(
        timeline,
        () => { inView = true; measure(); schedule(); },
        () => { inView = false; queued?.(); queued = null; },
      );
      addEventListener('scroll', onScroll, { passive: true });
    } else {
      removeEventListener('scroll', onScroll);
      inView = false;
      stopVisible?.();
      queued?.();
      stopVisible = queued = null;
      allDetails.forEach((d) => (d.open = listItems.indexOf(d.parentElement as HTMLLIElement) === 0));
      summaries.forEach((s) => s.removeAttribute('tabindex'));
      panels.forEach((li) => li.classList.remove('is-active'));
      timeline.removeAttribute('data-era');
      for (const el of [track, charge, chargeInner, current]) el.style.transform = '';
      scrub = null;
    }
  };

  const mqLive = matchMedia(LIVE_MQ);
  const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => setLive(mqLive.matches && !mqReduced.matches);
  mqLive.addEventListener('change', update);
  mqReduced.addEventListener('change', update);
  update();
}
