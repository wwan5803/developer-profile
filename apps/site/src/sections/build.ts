import '../styles/sections/build.css';
import { $, $$, esc, pad2 } from '@profile/shared/dom';
import { whenVisible } from '../perf/visibility';
import { prefersReducedMotion } from '@profile/shared/quality';
import { SCENARIOS, type Chart, type Scenario } from '../data/walkthrough';
import { head } from './shared';

/*
 * "How I build": one change delivered with AI agents, as a scripted
 * walkthrough of about a minute. The tickets, code and readings are examples.
 * Wesley writes the spec and sets up the harness, the agents build, Wesley
 * challenges and steers them, and Wesley verifies the result himself before it
 * ships. The rail marks which steps he owns and which the agents do.
 */

type StationId = 'spec' | 'harness' | 'build' | 'steer' | 'review' | 'verify' | 'ship';
type Owner = 'me' | 'agents';
type Tone = 'ok' | 'crit' | 'minor' | 'cite' | 'dim' | 'me';

const STATIONS: { id: StationId; label: string; owner: Owner }[] = [
  { id: 'spec', label: 'Spec', owner: 'me' },
  { id: 'harness', label: 'Harness', owner: 'me' },
  { id: 'build', label: 'Build', owner: 'agents' },
  { id: 'steer', label: 'Steer', owner: 'me' },
  { id: 'review', label: 'Review', owner: 'agents' },
  { id: 'verify', label: 'Verify', owner: 'me' },
  { id: 'ship', label: 'Ship', owner: 'me' },
];

const W = 600;
const H = 240;
const PAD = { l: 8, r: 8, t: 36, b: 22 };

function chartSvg(c: Chart): string {
  const x = (t: number) => PAD.l + (t / 100) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - c.min) / (c.max - c.min)) * (H - PAD.t - PAD.b);
  const path = (from: number, to: number) => {
    let d = '';
    for (let t = from; t <= to; t += 0.5) d += `${d ? 'L' : 'M'}${x(t).toFixed(1)} ${y(c.at(t)).toFixed(1)}`;
    return d;
  };
  const zero = c.min < 0 ? `<line class="build__chart-zero" x1="${PAD.l}" x2="${W - PAD.r}" y1="${y(0)}" y2="${y(0)}" />` : '';
  const ry = y(c.ref.y);
  const events = c.events
    .map((e, i) => {
      const ex = x(e.t);
      const anchor = e.t > 75 ? 'end' : 'start';
      const ty = 4 + (i % 2) * 14;
      return `<g class="build__chart-ev${e.tone ? ` is-${e.tone}` : ''}" style="--t:${e.t}">
        <line x1="${ex}" x2="${ex}" y1="${PAD.t}" y2="${H - PAD.b}" />
        <text x="${anchor === 'end' ? ex - 5 : ex + 5}" y="${ty + 8}" text-anchor="${anchor}">${esc(e.text)}</text>
      </g>`;
    })
    .join('');
  return `<svg class="build__chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Example reading in ${esc(c.unit)}: ${esc(c.events.map((e) => e.text).join(', then '))}">
      <line class="build__chart-ref is-${c.ref.tone}" x1="${PAD.l}" x2="${W - PAD.r}" y1="${ry}" y2="${ry}" />
      <text class="build__chart-ref-label is-${c.ref.tone}" x="${W - PAD.r}" y="${ry + 14}" text-anchor="end">${esc(c.ref.label)}</text>
      ${zero}
      ${events}
      <path class="build__chart-line" d="${path(0, 100)}" pathLength="1" />
      ${c.bad ? `<path class="build__chart-line is-bad" d="${path(c.bad[0], c.bad[1])}" pathLength="1" style="--t0:${c.bad[0]};--t1:${c.bad[1]}" />` : ''}
      <text class="build__chart-unit" x="${PAD.l}" y="${H - 6}">${esc(c.unit)}</text>
      <text class="build__chart-unit" x="${W - PAD.r}" y="${H - 6}" text-anchor="end">60 s</text>
    </svg>`;
}

/** Colours a diff: "+" lines added, "-" lines removed, the rest context. */
function diffHtml(diff: string): string {
  return diff
    .split('\n')
    .map((l) => {
      const k = l.startsWith('+') ? 'add' : l.startsWith('-') ? 'del' : 'ctx';
      return `<span class="build__code-line is-${k}">${esc(l) || ' '}</span>`;
    })
    .join('');
}

const ownerTag = (o: Owner) =>
  o === 'me' ? '<span class="build__who is-me">Wesley</span>' : '<span class="build__who is-agents">Agents</span>';

const criteriaHtml = (s: Scenario, met: boolean) =>
  `<ul class="build__criteria${met ? ' is-met' : ''}">${s.spec.criteria
    .map((c) => `<li><span class="build__box" aria-hidden="true">${met ? '✓' : ''}</span>${esc(c)}${met ? '<span class="visually-hidden"> (met)</span>' : ''}</li>`)
    .join('')}</ul>`;

/** A log line, a pause in ms, or TYPE to reveal the panel's code line by line. */
type Beat = [who: string, text: string, tone?: Tone] | number | typeof TYPE;
const TYPE = 'type';

interface Step {
  station: StationId;
  kicker: string;
  /** Read out to screen readers as the step starts. */
  announce?: (s: Scenario) => string;
  panel: (s: Scenario) => string;
  beats: (s: Scenario) => Beat[];
}

const buildStep = (round: 'draft' | 'rework', kicker: string, note: (s: Scenario) => string, rest: number): Step => ({
  station: 'build',
  kicker,
  panel: (s) => `
        <pre class="build__code"><code>${diffHtml(s[round].diff)}</code></pre>
        <p class="build__tests">${esc(s[round].tests)}</p>`,
  beats: (s) => [['developer', note(s)], TYPE, 500, ['tester', s[round].tests, 'ok'], rest],
});

/** The walkthrough: each step moves the rail, shows a panel, then plays its beats. */
const STEPS: Step[] = [
  {
    station: 'spec',
    kicker: 'Spec · requirements and acceptance criteria, before any code',
    announce: (s) => `Walkthrough started: ${s.title}. Wesley writes the spec.`,
    panel: (s) => `
        <h3 class="build__h">${esc(s.spec.goal)}</h3>
        ${criteriaHtml(s, false)}
        <p class="build__hint">Out of scope: ${esc(s.spec.out)}</p>`,
    beats: (s) => [['ticket', s.ticket, 'dim'], ['wesley', `Spec: ${s.spec.goal}`, 'me'], 2200],
  },
  {
    station: 'harness',
    kicker: 'Harness · the agents work inside rules I set',
    panel: (s) => `
        <ul class="build__harness">
          <li><span>Agents</span><b>developer · tester · reviewer</b></li>
          <li><span>House rules</span><b>${s.skills.map((k) => `<span class="chip">${esc(k)}</span>`).join(' ')}</b></li>
          <li><span>Loop</span><b>at most 5 rounds, then stop and report to me</b></li>
          <li><span>Guardrails</span><b>no writes to tickets or devices without my approval</b></li>
        </ul>`,
    beats: (s) => [['wesley', `Harness: developer, tester and reviewer agents, with ${s.skills.join(', ')}.`, 'me'], 2200],
  },
  buildStep('draft', 'Build · round 1 · developer agent drafts against the spec', (s) => s.draft.note, 1000),
  {
    station: 'steer',
    kicker: 'Steer · I review progress and challenge the decision',
    announce: () => 'Wesley reviews the draft and challenges the agent’s decision.',
    panel: (s) => `
        <div class="build__steer">
          <p class="build__steer-row is-agent"><span>Agent proposed</span><s>${esc(s.steer.proposal)}</s></p>
          <p class="build__steer-row is-me"><span>My direction</span>${esc(s.steer.challenge)}</p>
          <p class="build__steer-row is-why"><span>Why</span>${esc(s.steer.why)}</p>
        </div>`,
    beats: (s) => [['wesley', `Challenge: ${s.steer.challenge}`, 'me'], 4200],
  },
  buildStep('rework', 'Build · round 2 · reworked to my direction', () => 'Reworking to Wesley’s direction.', 900),
  {
    station: 'review',
    kicker: 'Review · reviewer agent grades critical, major or minor',
    panel: (s) => `
        <div class="build__finding">
          <p class="build__finding-head"><span class="chip chip--volt">No critical</span><span class="chip">1 minor</span></p>
          <p class="build__p">${esc(s.review.text)}</p>
          <p class="build__p build__p--dim">Minor: ${esc(s.review.minor)} Minor findings come to me, not back into the loop.</p>
        </div>`,
    beats: (s) => [
      ['reviewer', s.review.text, 'ok'], 1600,
      ['reviewer', `minor · ${s.review.minor}`, 'minor'], 600,
      ['wesley', s.review.myCall, 'me'], 900,
    ],
  },
  {
    station: 'verify',
    kicker: 'Verify · my own code review, tests and a live check',
    announce: () => 'Wesley verifies the result himself.',
    panel: (s) => `
        <ul class="build__checks">${s.verify.checks.map((c) => `<li><span aria-hidden="true">✓</span> ${esc(c)}</li>`).join('')}</ul>
        <p class="build__hint">${esc(s.verify.live)}</p>
        <div class="build__chart">${chartSvg(s.verify.chart)}</div>`,
    // The device log keeps time with the chart, which draws over 4.2 s.
    beats: (s) => [
      ...s.verify.checks.flatMap((c): Beat[] => [450, ['wesley', `✓ ${c}`, 'me']]),
      ...s.verify.chart.events.flatMap((e, i, ev): Beat[] => [((e.t - (ev[i - 1]?.t ?? 0)) / 100) * 4200, ['device (example)', e.text, e.tone]]),
      900,
    ],
  },
  {
    station: 'ship',
    kicker: 'Ship · signed off against the spec',
    announce: (s) => `Shipped. ${s.done}`,
    panel: (s) => `
        <h3 class="build__h">${esc(s.done)}</h3>
        ${criteriaHtml(s, true)}
        <dl class="build__stats">
          <div><dt>Decisions I challenged</dt><dd>1</dd></div>
          <div><dt>Agent rounds</dt><dd>2</dd></div>
          <div><dt>Tests</dt><dd>${s.testCount}</dd></div>
          <div class="is-process"><dt>Before any merge</dt><dd>I verify it myself</dd></div>
        </dl>
        <div class="build__gate">
          <button type="button" class="btn btn--primary" data-next>Next ticket <span aria-hidden="true">→</span></button>
          <a class="btn btn--ghost" href="#case-amber-oem-platform">Read the design doc</a>
        </div>`,
    beats: (s) => [['wesley', `Signed off: all ${s.spec.criteria.length} acceptance criteria met.`, 'me'], ['shipped', s.done, 'ok']],
  },
];

export function mount(root: HTMLElement): void {
  const reduced = prefersReducedMotion();

  root.innerHTML = `
    <div class="section__inner">
      ${head('build', 'Agents write the code. <em>I own</em> the engineering.', 'This is how I deliver with AI at Amber, as a walkthrough of about a minute. I write the spec and set up the agent harness. While the agents build, I review their progress, challenge their decisions and steer the design. Then I verify the result myself, with my own code review, tests and a live check, before anything ships.')}

      <p class="build__note" data-reveal><strong>Illustrative walkthrough.</strong> The steps are how I work. The tickets, code and readings are simplified examples, not recordings. The real work is written up in the <a href="#case-amber-oem-platform">Amber case study</a>.</p>

      <div class="build card" data-reveal>
        <div class="build__top">
          <div class="build__quirks" role="group" aria-label="Pick an example ticket">
            ${SCENARIOS.map((s, i) => `<button type="button" class="build__quirk" data-quirk="${s.id}" aria-pressed="false">
                <span class="build__quirk-n">Ticket ${pad2(i + 1)}</span>
                <span class="build__quirk-t">${esc(s.title)}</span>
              </button>`).join('')}
          </div>
          <div class="build__controls">
            <button type="button" class="btn btn--ghost build__ctl" data-fast aria-pressed="false"><span aria-hidden="true">»</span> Fast</button>
            <button type="button" class="btn btn--ghost build__ctl" data-replay><span aria-hidden="true">↻</span> Start again</button>
          </div>
        </div>

        <div class="build__rail-wrap" aria-hidden="true">
          <ol class="build__rail" style="--n:${STATIONS.length}">
            ${STATIONS.map((s) => `<li class="build__st build__st--${s.owner}" data-st="${s.id}"><span class="build__dot"></span><span class="build__st-l">${esc(s.label)}</span><span class="build__st-o">${s.owner === 'me' ? 'Wesley' : 'Agents'}</span></li>`).join('')}
          </ol>
          <span class="build__fill"></span>
          <svg class="build__arc" viewBox="0 0 100 40" preserveAspectRatio="none"><path d="M100 40 C 100 4, 0 4, 0 40" vector-effect="non-scaling-stroke" /></svg>
          <span class="build__arc-l">I challenge → rework</span>
          <span class="build__legend"><i class="is-me"></i>Wesley <i class="is-agents"></i>Agents</span>
        </div>

        <div class="build__deck">
          <div class="build__console" role="log" aria-label="Example log" aria-live="off" data-log></div>
          <div class="build__stage" data-stage></div>
        </div>
        <p class="visually-hidden" aria-live="polite" data-announce></p>
      </div>
    </div>`;

  const box = $<HTMLElement>('.build', root)!;
  const log = $<HTMLElement>('[data-log]', root)!;
  const stage = $<HTMLElement>('[data-stage]', root)!;
  const announce = $<HTMLElement>('[data-announce]', root)!;
  const fastBtn = $<HTMLButtonElement>('[data-fast]', root)!;
  const quirkBtns = $$<HTMLButtonElement>('[data-quirk]', root);
  const stEls = $$<HTMLElement>('[data-st]', root);

  // Each run takes a new token; a run whose token is stale stops at its next pause.
  let token = 0;
  let fast = false;
  let clock = 0;
  let current = SCENARIOS[0];
  let timers: number[] = [];

  const speed = () => (reduced ? 0 : fast ? 0.25 : 1);
  const syncChartSpeed = () => box.style.setProperty('--chart-ms', `${4200 * (speed() || 0.001)}`);

  /** Resolves after `ms`, scaled by the speed, or never if a newer run has started. */
  const sleep = (ms: number, run: number) =>
    new Promise<void>((res) => timers.push(window.setTimeout(() => run === token && res(), ms * speed())));

  function say(who: string, text: string, tone?: Tone) {
    clock += 1 + Math.round(Math.abs(Math.sin(clock + text.length)) * 3);
    const line = document.createElement('p');
    line.className = `build__line${tone ? ` is-${tone}` : ''}${who === 'wesley' ? ' is-me' : ''}`;
    line.innerHTML = `<span class="build__line-t">${pad2(Math.floor(clock / 60))}:${pad2(clock % 60)}</span><span class="build__line-who">${esc(who)}</span><span class="build__line-x">${esc(text)}</span>`;
    log.append(line);
    log.scrollTop = log.scrollHeight;
  }

  function setStation(id: StationId) {
    const i = STATIONS.findIndex((s) => s.id === id);
    stEls.forEach((el, j) => {
      el.classList.toggle('is-done', j < i);
      el.classList.toggle('is-active', j === i);
    });
    box.style.setProperty('--p', String(i / (STATIONS.length - 1)));
    box.dataset.owner = STATIONS[i].owner;
    box.classList.toggle('is-looping', id === 'steer');
    box.classList.toggle('is-shipped', id === 'ship');
  }

  async function typeCode(run: number) {
    const lines = $$<HTMLElement>('.build__code-line', stage);
    if (!speed()) return;
    for (const l of lines) l.classList.add('is-hidden');
    for (const l of lines) {
      await sleep(140, run);
      l.classList.remove('is-hidden');
    }
  }

  async function play(s: Scenario) {
    const run = ++token;
    timers.forEach(clearTimeout);
    timers = [];
    current = s;
    clock = 0;
    log.innerHTML = '';
    box.classList.remove('is-looping', 'is-shipped');
    syncChartSpeed();
    quirkBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.quirk === s.id)));
    stEls.forEach((el) => el.classList.remove('is-done', 'is-active'));
    box.style.setProperty('--p', '0');

    for (const step of STEPS) {
      const owner = STATIONS.find((st) => st.id === step.station)!.owner;
      setStation(step.station);
      if (step.announce) announce.textContent = step.announce(s);
      stage.innerHTML = `<div class="build__panel is-${owner}">
        <p class="build__kicker">${ownerTag(owner)}<span>${esc(step.kicker)}</span></p>
        ${step.panel(s)}
      </div>`;
      for (const beat of step.beats(s)) {
        if (beat === TYPE) await typeCode(run);
        else if (typeof beat === 'number') await sleep(beat, run);
        else say(...beat);
      }
    }
  }

  box.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const quirk = t.closest<HTMLButtonElement>('[data-quirk]');
    if (quirk) return void play(SCENARIOS.find((x) => x.id === quirk.dataset.quirk)!);
    if (t.closest('[data-replay]')) return void play(current);
    if (t.closest('[data-fast]')) {
      fast = !fast;
      fastBtn.setAttribute('aria-pressed', String(fast));
      syncChartSpeed();
      return;
    }
    if (t.closest('[data-next]')) {
      const next = SCENARIOS[(SCENARIOS.indexOf(current) + 1) % SCENARIOS.length];
      play(next);
      quirkBtns.find((b) => b.dataset.quirk === next.id)?.focus({ preventScroll: true });
    }
  });

  // The first run starts the first time the section comes on screen.
  let started = false;
  whenVisible(box, () => {
    if (started) return;
    started = true;
    play(SCENARIOS[0]);
  });
}
