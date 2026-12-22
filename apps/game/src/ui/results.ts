// The payoff screen: run stats, collected skills, the six stages and CTAs.
import type { Identity, Role } from '@profile/shared/types';
import { availability } from '@profile/shared/availability';
import { esc } from '@profile/shared/dom';
import type { Stage } from '../contract';
import type { RunSummary } from '../engine/types';
import { roleFor, shortCompany, stackOf } from './roster';
import { fmt, store } from './util';

const BEST_KEY = 'overdrive.best';

export interface Best {
  score: number;
  uptime: number;
}

export function readBest(): Best | null {
  try {
    const v = JSON.parse(store.get(BEST_KEY) ?? 'null') as Best | null;
    return v && typeof v.score === 'number' ? v : null;
  } catch {
    return null;
  }
}

// Class lists that repeat across the results markup.
const LABEL = 'font-mono uppercase text-ink-dim';
const HEADING = `${LABEL} mb-[0.9rem] text-step--1 font-medium tracking-[0.18em]`;
const STAT =
  'py-[0.9rem] pr-4 whitespace-nowrap not-first:border-l not-first:border-line not-first:pl-[0.9rem] phone:nth-3:border-l-0 phone:nth-3:pl-0 phone:nth-[n+3]:border-t';
const STAT_VALUE = 'font-display text-step-3 leading-[1.1] font-bold tracking-[-0.03em] tabular-nums';
const BEST = `${LABEL} text-step--2 tracking-[0.1em]`;
const BEST_B = 'font-medium text-volt';
const SKILL = 'od-skill rounded-pill border px-[0.8rem] py-[0.38rem] font-mono text-step--1';
const SKILL_ON = 'border-volt/40 bg-volt/8 text-volt shadow-[inset_0_0_12px_rgb(var(--volt-rgb)/0.06)]';
const SKILL_OFF = 'border-line-strong text-ink-dim';
const CTA =
  'inline-flex min-h-12 items-center gap-[0.5em] rounded-pill border px-5 font-display text-step-0 no-underline phone:flex-auto phone:justify-center ' +
  'hover:-translate-y-0.5 hover:border-volt-dim [transition:border-color_var(--dur-fast),background-color_var(--dur-fast),translate_var(--dur-base)_var(--ease-spring)]';
const CTA_PLAIN = 'border-line-strong bg-surface/70 font-medium text-ink';
const CTA_PRIMARY = 'border-volt bg-volt font-bold text-volt-ink shadow-[0_0_1.5rem_rgb(var(--volt-rgb)/0.35)]';
const CTA_GHOST = 'border-volt-dim bg-transparent font-medium text-volt';

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** A tongue-in-cheek read of how the run went. */
function engineerProfile(s: RunSummary, coverage: number): { level: string; line: string } {
  const rating = 0.55 * ((s.uptime - 80) / 20) + 0.45 * Math.min(1, coverage / 0.6);
  if (s.completed === 0 && s.skipped) {
    return {
      level: 'Outcome-first',
      line: 'Skipped straight to the outcome. Very product-minded. The case studies have the detail.',
    };
  }
  const level =
    rating >= 0.9
      ? 'Principal'
      : rating >= 0.74
        ? 'Lead'
        : rating >= 0.55
          ? 'Senior'
          : rating >= 0.35
            ? 'Mid-level'
            : 'Graduate';
  let line: string;
  if (s.autopilot)
    line = 'Trusted the automation and watched the metrics. Wesley builds the harnesses that make that safe.';
  else if (s.uptime >= 99) line = 'Reliability-first, like Wesley, who kept Centr above a 99% crash-free rate.';
  else if (s.uptime >= 96 && coverage >= 0.5) line = 'Full-stack and steady: wide coverage without dropping a node.';
  else if (coverage >= 0.5) line = 'Breadth over caution. Collected the whole stack, then learned to love retries.';
  else if (s.uptime >= 96) line = 'Careful lines and clean runs. Ships less, breaks nothing.';
  else line = 'Move-fast energy. Wesley would add a circuit breaker and a postmortem.';
  return { level, line };
}

export function renderResults(
  el: HTMLElement,
  s: RunSummary,
  stages: Stage[],
  roles: Role[],
  who: Identity,
): { isBest: boolean } {
  const stack = stackOf(roles);
  const collectedStack = s.skills.filter((k) => stack.has(k));
  const coverage = stack.size ? collectedStack.length / stack.size : 0;
  const prof = engineerProfile(s, coverage);

  const prev = readBest();
  const isBest = !prev || s.score > prev.score;
  if (isBest && s.score > 0) store.set(BEST_KEY, JSON.stringify({ score: s.score, uptime: s.uptime }));
  const best = isBest ? s.score : prev!.score;

  const missed = [...stack].filter((k) => !s.skills.includes(k));
  const chips = s.skills.length
    ? s.skills.map((k, i) => `<li class="${SKILL} ${SKILL_ON}" style="--i:${i}">${esc(k)}</li>`).join('')
    : missed
        .slice(0, 18)
        .map((k) => `<li class="${SKILL} ${SKILL_OFF}">${esc(k)}</li>`)
        .join('');

  const cards = stages
    .map((st, i) => {
      const role = roleFor(roles, st, i);
      const hl = role?.highlights[0] ?? role?.summary ?? '';
      return `
        <li class="od-scard relative flex flex-col gap-1 rounded-lg border border-line bg-surface/72 px-4 pt-4 pb-[1.1rem]" style="--i:${i}">
          <p class="font-mono text-step--2 tracking-[0.16em] text-volt">${esc(st.meta.year)}</p>
          <h3 class="mt-[0.4rem] font-display text-step-1 leading-snug font-bold tracking-[-0.02em]">${esc(shortCompany(role?.company ?? ''))}</h3>
          <p class="text-step--1 text-flow">${esc(role?.title ?? '')}</p>
          <p class="mt-[0.35rem] line-clamp-5 text-step--1 leading-[1.5] text-ink-dim">${esc(hl)}</p>
          <p class="mt-auto pt-3 font-mono text-step--2 tracking-[0.1em] text-ink-faint uppercase"><span class="text-flow" aria-hidden="true">◇</span> ${esc(st.meta.world)}</p>
        </li>`;
    })
    .join('');

  const stat = (label: string, value: string, extra = '') =>
    `<div class="${STAT}"><dt class="${LABEL} text-step--2 tracking-[0.16em]">${label}</dt><dd class="${STAT_VALUE} ${extra}">${value}</dd></div>`;

  // Two columns that stack below 900px: head and score, profile and skills, then the stages across both.
  el.innerHTML = `
    <div class="od-res mx-auto grid max-w-content grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] items-start gap-x-xl gap-y-l px-gutter tablet:grid-cols-[minmax(0,1fr)]">
      <header class="flex flex-col items-start gap-s">
        <p class="inline-flex items-center gap-[0.75em] font-mono text-step--2 tracking-[0.22em] text-ink-dim uppercase"><span class="od-dot" aria-hidden="true"></span>Grid online · run report</p>
        <h1 class="font-display text-[clamp(2.6rem,1.4rem+4.6vw,5.6rem)] leading-[0.9] font-bold tracking-[-0.05em] focus:outline-none" id="od-res-h" tabindex="-1">Career run <em class="block text-volt not-italic text-shadow-[0_0_40px_rgb(var(--volt-rgb)/0.35)]">complete</em></h1>
        <p class="mt-xs text-step-0 text-ink-dim"><b class="font-semibold text-ink">${esc(who.name)}</b> · ${esc(who.title)} · ${esc(who.location.split(' · ')[0])}</p>
        <p class="max-w-[36rem] text-step--1 text-ink-dim">${esc(who.tagline)} <span class="text-volt">${esc(`${who.openTo} · ${availability(who.availableFrom)}`)}.</span></p>
      </header>
      <div class="flex flex-col gap-[0.7rem] self-end">
        <!-- Columns fit their numbers, so a five-digit score never runs into the time. -->
        <dl class="grid w-full grid-cols-[repeat(4,auto)] justify-between border-y border-t-line-strong border-b-line phone:grid-cols-2 phone:justify-stretch">
          ${stat('Uptime', `${s.uptime.toFixed(1)}<small class="ml-[0.05em] text-[0.55em] text-ink-dim">%</small>`, 'text-volt')}
          ${stat('Score', fmt.format(s.score))}
          ${stat('Time', fmtTime(s.time))}
          ${stat('Skills', String(s.skills.length))}
        </dl>
        ${isBest && s.score > 0 ? `<p class="${BEST}"><b class="${BEST_B}">New personal best</b></p>` : best > 0 ? `<p class="${BEST}">Best on this device: <b class="${BEST_B}">${fmt.format(best)}</b></p>` : ''}
      </div>
      <div class="flex flex-col items-start gap-s">
        <div class="od-res__profile relative w-full overflow-hidden rounded-lg border border-line-strong px-5 pt-[1.1rem] pb-[1.2rem]">
          <p class="${LABEL} text-step--2 tracking-[0.18em]">Engineer profile</p>
          <p class="mt-[0.2rem] font-display text-step-3 leading-[1.1] font-bold tracking-[-0.03em] text-ink">${esc(prof.level)}<span class="font-medium text-ink-dim"> engineer</span></p>
          <p class="mt-[0.35rem] max-w-[48ch] text-ink">${esc(prof.line)}</p>
        </div>
        <nav class="mt-2xs flex flex-wrap gap-[0.6rem] phone:w-full" aria-label="Next steps">
          <a class="${CTA} ${CTA_PRIMARY}" href="../#work">Read the case studies <span aria-hidden="true">→</span></a>
          <a class="${CTA} ${CTA_PLAIN}" href="../#career">See the full CV</a>
          <a class="${CTA} ${CTA_PLAIN}" href="../#contact">Get in touch</a>
          <button type="button" class="${CTA} ${CTA_GHOST}" data-again><span aria-hidden="true">↻</span> Fly again</button>
        </nav>
      </div>

      <section class="rounded-lg border border-line bg-surface/60 px-5 pt-[1.1rem] pb-[1.2rem]" aria-labelledby="od-res-skills">
        <h2 class="${HEADING}" id="od-res-skills">${s.skills.length ? 'Skills you collected' : 'Skills on the route'}</h2>
        <ul class="flex list-none flex-wrap gap-[0.45rem]" role="list">${chips}</ul>
        <p class="mt-[0.9rem] text-step--1 text-ink-dim">${
          missed.length
            ? `${collectedStack.length} of ${stack.size} items in Wesley’s stack. <a class="text-flow" href="../#stack">See the full stack</a>.`
            : `All ${stack.size} items in Wesley’s stack. Impressive.`
        }</p>
      </section>

      <section class="col-span-full" aria-labelledby="od-res-route">
        <h2 class="${HEADING}" id="od-res-route">What you just flew through</h2>
        <ol class="grid list-none grid-cols-6 gap-[0.6rem] laptop:grid-cols-3 phone:grid-cols-1" role="list">${cards}</ol>
      </section>
    </div>`;
  return { isBest };
}
