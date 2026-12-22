// The pinned stage on wide screens (see Timeline.astro). CSS scroll-driven
// animations move the line with the scroll on the compositor; this script
// sizes the track and keeps the discrete state in step: the active station
// and its panel, the clock, and which stations the current has reached.
// Browsers without scroll-driven animations keep the plain list.
import { pad2 } from '@profile/shared/dom';
import { keyTarget } from '../../ui/tabs';
import { dur, durLong, type Era, isEnd, monthLabel, nowMonths, wireMarkup, yearsOnLine } from './model';

/** Short screens keep the list. */
const LIVE_MQ = '(min-width: 900px) and (min-height: 620px)';
const SUPPORTED =
  CSS.supports('animation-timeline: view()') && CSS.supports('animation-range: contain 0% contain 100%');
const PX_PER_YEAR = 150;
/** The track keeps this gap at both ends, and the current rides at 42% of the view. */
const PAD = 28;
const RIDE = 0.42;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * The page may have been built months ago. Brings what depends on today up to
 * date: the present role's length, the end of the line and the heading's years.
 */
function extendToToday(timeline: HTMLElement, stops: HTMLButtonElement[], labels: HTMLElement[]) {
  const t0 = Number(timeline.dataset.t0);
  const t1 = nowMonths() + 1;
  if (t1 <= Number(timeline.dataset.t1)) return;
  const present = stops.find((b) => 'present' in b.dataset);
  if (present) {
    const s = Number(present.dataset.s);
    const months = t1 - s;
    present.dataset.e = String(t1 - 1);
    const label = labels[stops.indexOf(present)];
    label.textContent = dur(months);
    label.style.setProperty('--m', String((s + t1) / 2 - t0));
    const text = timeline.querySelector<HTMLElement>('[data-tl-dur]')!;
    text.title = durLong(months);
    text.firstElementChild!.textContent = dur(months);
    text.lastElementChild!.textContent = `, ${durLong(months)}`;
  }
  timeline.dataset.t1 = String(t1);
  timeline.style.setProperty('--span', String(t1 - t0));
  const segments = stops.map(({ dataset: d }) => ({
    s: Number(d.s),
    e: Number(d.e),
    lane: Number(d.lane) as 0 | 1,
    era: d.era as Era,
  }));
  timeline.querySelectorAll('.timeline__wire').forEach((svg, i) => {
    svg.setAttribute('viewBox', `0 0 ${t1 - t0} 100`);
    svg.innerHTML = wireMarkup(segments, t0, i === 1);
  });
  stops.forEach((b) => b.parentElement!.toggleAttribute('data-end', isEnd(Number(b.dataset.s), t0, t1)));
  // Each new year gets a tick, copied from the last one.
  const years = timeline.querySelector('[data-tl-years]')!;
  for (let y = Number(years.lastElementChild!.textContent) + 1; y * 12 < t1; y++) {
    const tick = years.lastElementChild!.cloneNode(true) as HTMLElement;
    tick.style.setProperty('--m', String(y * 12 - t0));
    tick.firstElementChild!.textContent = String(y);
    years.append(tick);
  }
  const title = timeline.closest('section')!.querySelector('h2')!;
  title.textContent = title.textContent!.replace(/^\d+/, String(yearsOnLine(segments[0].s, t1)));
}

export function mountTimeline(timeline: HTMLElement): void {
  const $ = <T extends Element = HTMLElement>(sel: string) => [...timeline.querySelectorAll<T>(sel)];
  const [rail] = $('.timeline__rail');
  const [viewport] = $('.timeline__viewport');
  const [track] = $('.timeline__track');
  const [current] = $('.timeline__current');
  const [clock] = $('[data-tl-clock]');
  const [count] = $('[data-tl-count]');
  const stops = $<HTMLButtonElement>('.timeline__stop');
  const labels = $('.timeline__seglabel');
  const panels = stops.map((b) => document.getElementById(b.getAttribute('aria-controls')!)!);
  const details = $<HTMLDetailsElement>('details');
  const summaries = $('summary');
  extendToToday(timeline, stops, labels);
  const roles = stops.map((b) => ({ s: Number(b.dataset.s), e: Number(b.dataset.e) }));
  const t0 = Number(timeline.dataset.t0);
  const span = Number(timeline.dataset.t1) - t0;

  let live = false;
  let active = -1;
  let shownMonth = -1;
  let scrub: Animation | undefined;
  let frame = 0;
  // After a jump, the picked station stays active while the smooth scroll gets there.
  let lock = { idx: -1, prog: 0, until: 0 };

  const setActive = (i: number) => {
    if (i === active) return;
    active = i;
    stops.forEach((b, k) => {
      b.setAttribute('aria-expanded', String(k === i));
      b.tabIndex = k === i ? 0 : -1;
      panels[k].classList.toggle('is-active', k === i);
      labels[k].classList.toggle('is-active', k === i);
    });
    count.textContent = `${pad2(i + 1)}/${pad2(stops.length)}`;
  };

  /** Role under the current: the latest-starting role that spans it, else the nearest. */
  const roleAt = (abs: number) => {
    let spanning = -1;
    roles.forEach((r, k) => abs >= r.s && abs <= r.e + 1 && (spanning = k));
    if (spanning >= 0) return spanning;
    const dist = roles.map((r) => (abs < r.s ? r.s - abs : abs - r.e - 1));
    return dist.indexOf(Math.min(...dist));
  };

  /** Sizes the track and hands the compositor the lengths its animations run between. */
  const measure = () => {
    const viewW = viewport.clientWidth;
    const trackW = Math.max(viewW, (span / 12) * PX_PER_YEAR);
    const trackX = (prog: number) => clamp(viewW * RIDE - prog * trackW, viewW - trackW - PAD, PAD);
    // The track holds still until the current reaches its ride point, then pans, then holds again.
    const r0 = clamp((viewW * RIDE - PAD) / trackW, 0, 1);
    const r1 = Math.max(r0 + 1e-4, clamp((viewW * RIDE - (viewW - trackW - PAD)) / trackW, 0, 1));
    track.style.width = `${trackW}px`;
    const vars = {
      '--tl-w': `${trackW}px`,
      '--tl-x0': `${trackX(r0)}px`,
      '--tl-x1': `${trackX(r1)}px`,
      '--tl-r0': `${r0 * 100}%`,
      '--tl-r1': `${r1 * 100}%`,
    };
    for (const [k, v] of Object.entries(vars)) timeline.style.setProperty(k, v);
    // Hide duration labels that would not fit their segment.
    roles.forEach((r, k) => labels[k].classList.toggle('is-tight', ((r.e - r.s + 1) / span) * trackW < 52));
    scrub = current.getAnimations()[0];
  };

  /** Reads the scrub position from the current's animation, so scrolling never forces layout. */
  const render = () => {
    frame = 0;
    const prog = Number(scrub?.effect?.getComputedTiming().progress ?? 0);
    const month = Math.min(t0 + span - 1, Math.floor(t0 + prog * span));
    if (month !== shownMonth) {
      shownMonth = month;
      clock.textContent = monthLabel(month);
      stops.forEach((b, k) => b.classList.toggle('is-live', roles[k].s <= month));
    }
    if (lock.idx >= 0 && performance.now() < lock.until && Math.abs(prog - lock.prog) > 0.002)
      return setActive(lock.idx);
    lock.idx = -1;
    setActive(roleAt(t0 + prog * span));
  };
  const onScroll = () => (frame ||= requestAnimationFrame(render));

  const jumpTo = (i: number) => {
    const r = roles[i];
    const prog = (r.s + Math.min((r.e - r.s + 1) * 0.4, 8) - t0) / span;
    lock = { idx: i, prog, until: performance.now() + 1400 };
    setActive(i);
    const box = timeline.getBoundingClientRect();
    scrollTo({ top: scrollY + box.top + prog * Math.max(1, box.height - innerHeight) + 1, behavior: 'smooth' });
  };

  rail.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.timeline__stop');
    if (b) jumpTo(Number(b.dataset.idx));
  });
  rail.addEventListener('keydown', (e) => {
    const b = (e.target as Element).closest<HTMLButtonElement>('.timeline__stop');
    if (!b) return;
    const i = Number(b.dataset.idx);
    const next = keyTarget(e.key, i, stops.length, false);
    if (next < 0) return;
    e.preventDefault();
    if (next === i) return;
    stops[next].focus({ preventScroll: true });
    jumpTo(next);
  });
  // Focus can make the clipped viewport scroll itself; the animation owns position.
  viewport.addEventListener('scroll', () => (viewport.scrollLeft = 0));
  // While pinned, summaries are panel headers, not toggles.
  summaries.forEach((s) => s.addEventListener('click', (e) => live && e.preventDefault()));
  // Content above the section can move it without resizing it, hence the body.
  const ro = new ResizeObserver(() => live && (measure(), onScroll()));
  ro.observe(viewport);
  ro.observe(document.body);

  // Printing always shows every role in full.
  let printOpen: boolean[] = [];
  addEventListener('beforeprint', () => {
    printOpen = details.map((d) => d.open);
    details.forEach((d) => (d.open = true));
  });
  addEventListener('afterprint', () => details.forEach((d, i) => (d.open = printOpen[i] ?? d.open)));

  const setLive = (on: boolean) => {
    if (on === live) return;
    live = on;
    timeline.classList.toggle('timeline--live', on);
    rail.hidden = !on;
    details.forEach((d, i) => (d.open = on || i === 0));
    summaries.forEach((s) => (on ? (s.tabIndex = -1) : s.removeAttribute('tabindex')));
    if (on) {
      measure();
      active = shownMonth = -1;
      setActive(0);
      render();
      addEventListener('scroll', onScroll, { passive: true });
    } else {
      removeEventListener('scroll', onScroll);
      panels.forEach((p) => p.classList.remove('is-active'));
    }
  };

  const mqLive = matchMedia(LIVE_MQ);
  const mqReduced = matchMedia('(prefers-reduced-motion: reduce)');
  const update = () => setLive(SUPPORTED && mqLive.matches && !mqReduced.matches);
  mqLive.addEventListener('change', update);
  mqReduced.addEventListener('change', update);
  update();
}
