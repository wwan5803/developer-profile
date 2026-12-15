// The payoff screen: run stats, collected skills, the six stages and CTAs.
import type { Identity, Role } from '../../data/types';
import { availability } from '../../ui/availability';
import { esc } from '../../ui/dom';
import type { Stage } from '../contract';
import type { RunSummary } from '../engine/types';
import { shortCompany } from './roster';

const fmt = new Intl.NumberFormat('en-AU');
const BEST_KEY = 'overdrive.best';

export interface Best { score: number; uptime: number }

export function readBest(): Best | null {
  try {
    const v = JSON.parse(localStorage.getItem(BEST_KEY) ?? 'null') as Best | null;
    return v && typeof v.score === 'number' ? v : null;
  } catch {
    return null;
  }
}

function saveBest(b: Best) {
  try {
    localStorage.setItem(BEST_KEY, JSON.stringify(b));
  } catch {
    /* private mode: no best score */
  }
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

/** A tongue-in-cheek read of how the run went. */
function engineerProfile(s: RunSummary, coverage: number): { level: string; line: string } {
  const rating = 0.55 * ((s.uptime - 80) / 20) + 0.45 * Math.min(1, coverage / 0.6);
  if (s.completed === 0 && s.skipped) {
    return { level: 'Outcome-first', line: 'Skipped straight to the outcome. Very product-minded. The case studies have the detail.' };
  }
  const level = rating >= 0.9 ? 'Principal' : rating >= 0.74 ? 'Lead' : rating >= 0.55 ? 'Senior' : rating >= 0.35 ? 'Mid-level' : 'Graduate';
  let line: string;
  if (s.autopilot) line = 'Trusted the automation and watched the metrics. Wesley builds the harnesses that make that safe.';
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
  const stack = new Set<string>();
  for (const r of roles) for (const k of r.stack) stack.add(k);
  const collectedStack = s.skills.filter((k) => stack.has(k));
  const coverage = stack.size ? collectedStack.length / stack.size : 0;
  const prof = engineerProfile(s, coverage);

  const prev = readBest();
  const isBest = !prev || s.score > prev.score;
  if (isBest && s.score > 0) saveBest({ score: s.score, uptime: s.uptime });
  const best = isBest ? s.score : prev!.score;

  const missed = [...stack].filter((k) => !s.skills.includes(k));
  const chips = s.skills.length
    ? s.skills.map((k, i) => `<li class="od-skill" style="--i:${i}">${esc(k)}</li>`).join('')
    : missed.slice(0, 18).map((k) => `<li class="od-skill od-skill--dim">${esc(k)}</li>`).join('');

  const cards = stages
    .map((st, i) => {
      const role = roles.find((r) => r.id === st.meta.roleId) ?? roles[i];
      const hl = role?.highlights[0] ?? role?.summary ?? '';
      return `
        <li class="od-scard" style="--i:${i}">
          <p class="od-scard__year">${esc(st.meta.year)}</p>
          <h3 class="od-scard__co">${esc(shortCompany(role?.company ?? ''))}</h3>
          <p class="od-scard__title">${esc(role?.title ?? '')}</p>
          <p class="od-scard__hl">${esc(hl)}</p>
          <p class="od-scard__world"><span aria-hidden="true">◇</span> ${esc(st.meta.world)}</p>
        </li>`;
    })
    .join('');

  el.innerHTML = `
    <div class="od-res">
      <header class="od-res__head">
        <p class="od-eyebrow"><span class="od-eyebrow__dot" aria-hidden="true"></span>Grid online · run report</p>
        <h1 class="od-res__h" id="od-res-h" tabindex="-1">Career run <em>complete</em></h1>
        <p class="od-res__who"><b>${esc(who.name)}</b> · ${esc(who.title)} · ${esc(who.location.split(' · ')[0])}</p>
        <p class="od-res__tag">${esc(who.tagline)} <span>${esc(`${who.openTo} · ${availability(who.availableFrom)}`)}.</span></p>
      </header>
      <div class="od-res__score">
        <dl class="od-res__stats">
          <div class="od-res__stat od-res__stat--up"><dt>Uptime</dt><dd>${s.uptime.toFixed(1)}<small>%</small></dd></div>
          <div class="od-res__stat"><dt>Score</dt><dd>${fmt.format(s.score)}</dd></div>
          <div class="od-res__stat"><dt>Time</dt><dd>${fmtTime(s.time)}</dd></div>
          <div class="od-res__stat"><dt>Skills</dt><dd>${s.skills.length}</dd></div>
        </dl>
        ${isBest && s.score > 0 ? '<p class="od-res__best"><b>New personal best</b></p>' : best > 0 ? `<p class="od-res__best">Best on this device: <b>${fmt.format(best)}</b></p>` : ''}
      </div>
      <div class="od-res__you">
        <div class="od-res__profile">
          <p class="od-res__k">Engineer profile</p>
          <p class="od-res__level">${esc(prof.level)}<span> engineer</span></p>
          <p class="od-res__line">${esc(prof.line)}</p>
        </div>
        <nav class="od-res__ctas" aria-label="Next steps">
          <a class="od-cta od-cta--primary" href="../#work">Read the case studies <span aria-hidden="true">→</span></a>
          <a class="od-cta" href="../#career">See the full CV</a>
          <a class="od-cta" href="../#contact">Get in touch</a>
          <button type="button" class="od-cta od-cta--ghost" data-again><span aria-hidden="true">↻</span> Fly again</button>
        </nav>
      </div>

      <section class="od-res__skills" aria-labelledby="od-res-skills">
        <h2 class="od-res__sh" id="od-res-skills">${s.skills.length ? 'Skills you collected' : 'Skills on the route'}</h2>
        <ul class="od-skills" role="list">${chips}</ul>
        <p class="od-res__more">${
          missed.length
            ? `${collectedStack.length} of ${stack.size} items in Wesley’s stack. <a href="../#stack">See the full stack</a>.`
            : `All ${stack.size} items in Wesley’s stack. Impressive.`
        }</p>
      </section>

      <section class="od-res__route" aria-labelledby="od-res-route">
        <h2 class="od-res__sh" id="od-res-route">What you just flew through</h2>
        <ol class="od-scards" role="list">${cards}</ol>
      </section>
    </div>`;
  return { isBest };
}
