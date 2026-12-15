import '../styles/sections/build.css';
import type { Profile } from '../data/types';
import { $, $$, esc } from '../ui/dom';
import { whenVisible } from '../perf/visibility';
import { prefersReducedMotion } from '../perf/quality';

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

interface Chart {
  unit: string;
  min: number;
  max: number;
  ref: { y: number; label: string; tone: 'volt' | 'heat' };
  /** Reading at time t, for t from 0 to 100. */
  at: (t: number) => number;
  /** Time range drawn as a fault. */
  bad?: [number, number];
  events: { t: number; text: string; tone?: 'ok' | 'crit' }[];
}

interface Scenario {
  id: string;
  title: string;
  ticket: string;
  spec: { goal: string; criteria: string[]; out: string };
  skills: string[];
  /** The developer agent's first draft. */
  draft: { note: string; diff: string; tests: string };
  /** Where Wesley challenges the agent and sets the direction. */
  steer: { proposal: string; challenge: string; why: string };
  /** The draft after Wesley's direction. */
  rework: { diff: string; tests: string };
  review: { text: string; minor: string; myCall: string };
  verify: { checks: string[]; live: string; chart: Chart };
  done: string;
  testCount: number;
}

const jitter = (t: number, amp: number) => Math.sin(t * 1.7) * amp * 0.6 + Math.sin(t * 4.3 + 1) * amp * 0.4;
const ramp = (t: number, t0: number, t1: number, a: number, b: number) =>
  t <= t0 ? a : t >= t1 ? b : a + ((t - t0) / (t1 - t0)) * (b - a);

const SCENARIOS: Scenario[] = [
  {
    id: 'sign',
    title: 'Charging shows up as discharging',
    ticket: '#142 Customers see their battery “discharging” while it is charging. This brand reports power with the opposite sign (+/−).',
    spec: {
      goal: 'Battery power is positive while charging, on every dashboard.',
      criteria: [
        'Charging at 2 kW normalises to +2000 W',
        'The sign is cited from an observed device, not assumed',
        'Tested once, in the normaliser',
      ],
      out: 'Other vendors’ normalisers.',
    },
    skills: ['vendor-claims', 'test-once', 'zod-validation'],
    draft: {
      note: 'Flipping the sign; a forum thread says this vendor reports charging as negative.',
      diff: `  const Reading = z.object({ batteryPower: z.number() });
- power: raw.batteryPower,
+ power: -raw.batteryPower, // per vendor forum`,
      tests: '✓ typecheck  ✓ lint  ✓ 14 tests',
    },
    steer: {
      proposal: 'Flip the sign, based on a forum thread.',
      challenge: 'A forum post is not evidence. Run the dispatch runner on the test battery, record the sign, and cite that run. Then add one test in the normaliser.',
      why: 'If the guess is wrong, every customer’s dashboard and every SmartShift decision is wrong with it.',
    },
    rework: {
      diff: `+ // Sign observed on a test battery (dispatch runner).
+ // The vendor docs do not state it.
  power: -raw.batteryPower,
+ it('reports charging at 2 kW as +2000 W', …);`,
      tests: '✓ typecheck  ✓ lint  ✓ 15 tests',
    },
    review: {
      text: 'No critical findings. The claim is cited and the behaviour is tested once.',
      minor: 'One test name could say “charging” instead of “positive”.',
      myCall: 'Agreed. I renamed it myself.',
    },
    verify: {
      checks: ['Read the diff against the spec', 'Re-ran the suite locally: 15 passing', 'Checked the citation points at its test run'],
      live: 'Live check on the test battery: charge at 2.0 kW, restore, read back.',
      chart: {
        unit: 'kW, normalised',
        min: -3,
        max: 3,
        ref: { y: 2, label: 'setpoint +2.0', tone: 'volt' },
        at: (t) => (t < 70 ? ramp(t, 12, 18, 0, 2) : ramp(t, 70, 76, 2, 0)) + jitter(t, 0.06),
        events: [
          { t: 12, text: 'write: charge 2.0 kW' },
          { t: 34, text: 'observed +2.0 kW · sign correct', tone: 'ok' },
          { t: 70, text: 'restore' },
          { t: 90, text: 'read back ✓', tone: 'ok' },
        ],
      },
    },
    done: 'Charging now reads +2.0 kW on every customer’s dashboard.',
    testCount: 15,
  },
  {
    id: 'restore',
    title: 'A battery keeps charging after it should stop',
    ticket: '#157 After a forced charge ends, one battery keeps charging from the grid.',
    spec: {
      goal: 'After any forced dispatch, the battery returns to its previous mode.',
      criteria: [
        'Every restore is read back',
        'A missed restore retries once, then raises an operational error',
        'Verified on a real device',
      ],
      out: 'Changing how dispatch is scheduled.',
    },
    skills: ['oem-red-flags', 'test-once', 'oem-pr-scoping'],
    draft: {
      note: 'The device answered “OK” (200) to setMode, so the reset is done.',
      diff: `  async restore(prev) {
+   await api.setMode(prev.mode);
  }`,
      tests: '✓ typecheck  ✓ lint  ✓ 21 tests',
    },
    steer: {
      proposal: 'Treat an “OK” (200) from setMode as a finished reset.',
      challenge: 'An “OK” means the device accepted the request, not that it carried it out. Read the mode back, retry once, and raise an error for the operations team if it is still wrong.',
      why: 'A device can accept a restore and silently skip it, and then a customer’s battery stays changed with nobody noticing.',
    },
    rework: {
      diff: `  async restore(prev) {
    await api.setMode(prev.mode);
+   if ((await api.getMode()) !== prev.mode) {
+     await retryOnce(() => api.setMode(prev.mode));
+   } // still wrong: raise an operational error
  }`,
      tests: '✓ typecheck  ✓ lint  ✓ 23 tests',
    },
    review: {
      text: 'No critical findings. Every restore is read back, and a miss is retried, then raised.',
      minor: 'The closing comment repeats what the code says.',
      myCall: 'Agreed. I deleted the comment.',
    },
    verify: {
      checks: ['Read the diff against the spec', 'Re-ran the suite locally: 23 passing', 'Checked the retry cannot write twice'],
      live: 'Live check on a real battery: force a charge, restore, read back.',
      chart: {
        unit: 'kW from the grid',
        min: -1,
        max: 4,
        ref: { y: 3, label: 'forced charge 3.0', tone: 'volt' },
        at: (t) => (t < 80 ? ramp(t, 10, 16, 0, 3) : ramp(t, 80, 86, 3, 0)) + jitter(t, 0.05),
        bad: [64, 82],
        events: [
          { t: 10, text: 'write: force charge' },
          { t: 64, text: 'restore sent' },
          { t: 72, text: 'read back ✗ still charging', tone: 'crit' },
          { t: 80, text: 'retry' },
          { t: 93, text: 'read back ✓', tone: 'ok' },
        ],
      },
    },
    done: 'The new read-back caught a silent miss and put the battery back.',
    testCount: 23,
  },
  {
    id: 'rate',
    title: 'Too many calls to the manufacturer',
    ticket: '#163 Battery readings have gaps every few minutes. The manufacturer rejects calls with “too many requests” (HTTP 429).',
    spec: {
      goal: 'Readings at every interval, with no gaps, under the manufacturer’s call limit.',
      criteria: [
        'Calls per minute stay under the manufacturer’s published limit',
        'Firmware and capacity are read on their own schedule',
        'No 429s across a staging run',
      ],
      out: 'Changing the telemetry interval.',
    },
    skills: ['implement-metadata-poller', 'vendor-claims', 'oem-pr-scoping'],
    draft: {
      note: 'Wrapping the poll in exponential backoff.',
      diff: `  async poll(device) {
-   return api.readAll(device);
+   return withBackoff(() => api.readAll(device));
  }`,
      tests: '✓ typecheck  ✓ lint  ✓ 18 tests',
    },
    steer: {
      proposal: 'Add exponential backoff to the poller.',
      challenge: 'Backing off and retrying hides the symptom and still makes the same number of calls. Firmware and capacity rarely change, so read them separately, once an hour.',
      why: 'That cuts the calls at the source and keeps the frequent readings quick.',
    },
    rework: {
      diff: `  async poll(device) {
-   return withBackoff(() => api.readAll(device));
+   return api.readTelemetry(device);
  }
+ async pollMetadata(device) { // hourly
+   return api.readInfo(device);
+ }`,
      tests: '✓ typecheck  ✓ lint  ✓ 20 tests',
    },
    review: {
      text: 'No critical findings. Frequent readings stay quick, and slow-changing data runs on its own schedule.',
      minor: 'The PR also renames a helper.',
      myCall: 'Agreed. I split the rename into its own PR.',
    },
    verify: {
      checks: ['Read the diff against the spec', 'Re-ran the suite locally: 20 passing', 'Checked the limit against the manufacturer’s partner portal'],
      live: 'Staging run: calls per minute against the manufacturer’s limit.',
      chart: {
        unit: 'calls / min',
        min: 0,
        max: 100,
        ref: { y: 60, label: 'manufacturer limit', tone: 'heat' },
        at: (t) => ramp(t, 40, 46, 78, 31) + jitter(t * 1.6, t < 43 ? 7 : 3),
        bad: [0, 43],
        events: [
          { t: 14, text: 'before: 429 × 12', tone: 'crit' },
          { t: 42, text: 'deploy' },
          { t: 80, text: '0 throttled calls', tone: 'ok' },
        ],
      },
    },
    done: 'Readings stay under the manufacturer’s limit, with no gaps.',
    testCount: 20,
  },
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

class Cancelled extends Error {}

export function mount(root: HTMLElement, _profile: Profile): () => void {
  const reduced = prefersReducedMotion();

  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head" data-reveal>
        <p class="eyebrow"><span>03</span> How I build</p>
        <h2 class="section__title" id="build-title">Agents write the code. <em>I own</em> the engineering.</h2>
        <p class="section__lede">This is how I deliver with AI at Amber, as a walkthrough of about a minute. I write the spec and set up the agent harness. While the agents build, I review their progress, challenge their decisions and steer the design. Then I verify the result myself, with my own code review, tests and a live check, before anything ships.</p>
      </header>

      <p class="build__note" data-reveal><strong>Illustrative walkthrough.</strong> The steps are how I work. The tickets, code and readings are simplified examples, not recordings. The real work is written up in the <a href="#case-amber-oem-platform">Amber case study</a>.</p>

      <div class="build card" data-reveal>
        <div class="build__top">
          <div class="build__quirks" role="group" aria-label="Pick an example ticket">
            ${SCENARIOS.map(
              (s, i) => `<button type="button" class="build__quirk" data-quirk="${s.id}" aria-pressed="false">
                <span class="build__quirk-n">Ticket ${String(i + 1).padStart(2, '0')}</span>
                <span class="build__quirk-t">${esc(s.title)}</span>
              </button>`,
            ).join('')}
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
  const stEls = new Map($$<HTMLElement>('[data-st]', root).map((el) => [el.dataset.st as StationId, el]));

  let token = 0;
  let fast = false;
  let clock = 0;
  let current = SCENARIOS[0];
  let timers: number[] = [];

  const speed = () => (reduced ? 0 : fast ? 0.25 : 1);
  const syncChartSpeed = () => box.style.setProperty('--chart-ms', `${4200 * (speed() || 0.001)}`);

  function sleep(ms: number, run: number): Promise<void> {
    return new Promise((res, rej) => {
      if (run !== token) return rej(new Cancelled());
      const id = window.setTimeout(() => (run === token ? res() : rej(new Cancelled())), ms * speed());
      timers.push(id);
    });
  }

  function say(who: string, text: string, tone?: Tone) {
    clock += 1 + Math.round(Math.abs(Math.sin(clock + text.length)) * 3);
    const t = `${String(Math.floor(clock / 60)).padStart(2, '0')}:${String(clock % 60).padStart(2, '0')}`;
    const line = document.createElement('p');
    line.className = `build__line${tone ? ` is-${tone}` : ''}${who === 'wesley' ? ' is-me' : ''}`;
    line.innerHTML = `<span class="build__line-t">${t}</span><span class="build__line-who">${esc(who)}</span><span class="build__line-x">${esc(text)}</span>`;
    log.append(line);
    log.scrollTop = log.scrollHeight;
  }

  function setStation(id: StationId, state?: 'crit') {
    const i = STATIONS.findIndex((s) => s.id === id);
    STATIONS.forEach((s, j) => {
      const el = stEls.get(s.id)!;
      el.classList.toggle('is-done', j < i);
      el.classList.toggle('is-active', j === i);
      el.classList.toggle('is-crit', j === i && state === 'crit');
    });
    box.style.setProperty('--p', String(i / (STATIONS.length - 1)));
    box.dataset.owner = STATIONS[i].owner;
  }

  function show(owner: Owner, kicker: string, body: string) {
    stage.innerHTML = `<div class="build__panel is-${owner}">
        <p class="build__kicker">${ownerTag(owner)}<span>${esc(kicker)}</span></p>
        ${body}
      </div>`;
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

  const criteriaHtml = (s: Scenario, met: boolean) =>
    `<ul class="build__criteria${met ? ' is-met' : ''}">${s.spec.criteria
      .map((c) => `<li><span class="build__box" aria-hidden="true">${met ? '✓' : ''}</span>${esc(c)}${met ? '<span class="visually-hidden"> (met)</span>' : ''}</li>`)
      .join('')}</ul>`;

  function reset(s: Scenario) {
    token++;
    timers.forEach(clearTimeout);
    timers = [];
    current = s;
    clock = 0;
    log.innerHTML = '';
    box.classList.remove('is-looping', 'is-shipped');
    syncChartSpeed();
    quirkBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.quirk === s.id)));
    STATIONS.forEach((st) => stEls.get(st.id)!.classList.remove('is-done', 'is-active', 'is-crit'));
    box.style.setProperty('--p', '0');
  }

  async function play(s: Scenario) {
    reset(s);
    const run = token;
    try {
      // ---- Spec: Wesley defines the requirement and the finish line ----
      setStation('spec');
      say('ticket', s.ticket, 'dim');
      say('wesley', `Spec: ${s.spec.goal}`, 'me');
      announce.textContent = `Walkthrough started: ${s.title}. Wesley writes the spec.`;
      show('me', 'Spec · requirements and acceptance criteria, before any code', `
        <h3 class="build__h">${esc(s.spec.goal)}</h3>
        ${criteriaHtml(s, false)}
        <p class="build__hint">Out of scope: ${esc(s.spec.out)}</p>`);
      await sleep(2200, run);

      // ---- Harness: Wesley sets up the agents and their guardrails ----
      setStation('harness');
      say('wesley', `Harness: developer, tester and reviewer agents, with ${s.skills.join(', ')}.`, 'me');
      show('me', 'Harness · the agents work inside rules I set', `
        <ul class="build__harness">
          <li><span>Agents</span><b>developer · tester · reviewer</b></li>
          <li><span>House rules</span><b>${s.skills.map((k) => `<span class="chip">${esc(k)}</span>`).join(' ')}</b></li>
          <li><span>Loop</span><b>at most 5 rounds, then stop and report to me</b></li>
          <li><span>Guardrails</span><b>no writes to tickets or devices without my approval</b></li>
        </ul>`);
      await sleep(2200, run);

      // ---- Build, round 1: the agents draft against the spec ----
      setStation('build');
      say('developer', s.draft.note);
      show('agents', 'Build · round 1 · developer agent drafts against the spec', `
        <pre class="build__code"><code>${diffHtml(s.draft.diff)}</code></pre>
        <p class="build__tests">${esc(s.draft.tests)}</p>`);
      await typeCode(run);
      await sleep(500, run);
      say('tester', s.draft.tests, 'ok');
      await sleep(1000, run);

      // ---- Steer: Wesley reviews progress and challenges the decision ----
      setStation('steer');
      box.classList.add('is-looping');
      say('wesley', `Challenge: ${s.steer.challenge}`, 'me');
      announce.textContent = 'Wesley reviews the draft and challenges the agent’s decision.';
      show('me', 'Steer · I review progress and challenge the decision', `
        <div class="build__steer">
          <p class="build__steer-row is-agent"><span>Agent proposed</span><s>${esc(s.steer.proposal)}</s></p>
          <p class="build__steer-row is-me"><span>My direction</span>${esc(s.steer.challenge)}</p>
          <p class="build__steer-row is-why"><span>Why</span>${esc(s.steer.why)}</p>
        </div>`);
      await sleep(4200, run);
      box.classList.remove('is-looping');

      // ---- Build, round 2: the agents apply the direction ----
      setStation('build');
      say('developer', 'Reworking to Wesley’s direction.');
      show('agents', 'Build · round 2 · reworked to my direction', `
        <pre class="build__code"><code>${diffHtml(s.rework.diff)}</code></pre>
        <p class="build__tests">${esc(s.rework.tests)}</p>`);
      await typeCode(run);
      await sleep(500, run);
      say('tester', s.rework.tests, 'ok');
      await sleep(900, run);

      // ---- Review: the reviewer agent grades; Wesley makes the minor calls ----
      setStation('review');
      say('reviewer', s.review.text, 'ok');
      show('agents', 'Review · reviewer agent grades critical, major or minor', `
        <div class="build__finding">
          <p class="build__finding-head"><span class="chip chip--volt">No critical</span><span class="chip">1 minor</span></p>
          <p class="build__p">${esc(s.review.text)}</p>
          <p class="build__p build__p--dim">Minor: ${esc(s.review.minor)} Minor findings come to me, not back into the loop.</p>
        </div>`);
      await sleep(1600, run);
      say('reviewer', `minor · ${s.review.minor}`, 'minor');
      await sleep(600, run);
      say('wesley', s.review.myCall, 'me');
      await sleep(900, run);

      // ---- Verify: Wesley's own review, tests and live check ----
      setStation('verify');
      announce.textContent = 'Wesley verifies the result himself.';
      show('me', 'Verify · my own code review, tests and a live check', `
        <ul class="build__checks">${s.verify.checks.map((c) => `<li><span aria-hidden="true">✓</span> ${esc(c)}</li>`).join('')}</ul>
        <p class="build__hint">${esc(s.verify.live)}</p>
        <div class="build__chart">${chartSvg(s.verify.chart)}</div>`);
      for (const c of s.verify.checks) {
        await sleep(450, run);
        say('wesley', `✓ ${c}`, 'me');
      }
      const ev = s.verify.chart.events;
      for (let i = 0; i < ev.length; i++) {
        await sleep(((ev[i].t - (ev[i - 1]?.t ?? 0)) / 100) * 4200, run);
        say('device (example)', ev[i].text, ev[i].tone === 'crit' ? 'crit' : ev[i].tone === 'ok' ? 'ok' : undefined);
      }
      await sleep(900, run);

      // ---- Ship: every acceptance criterion met, signed off by Wesley ----
      setStation('ship');
      box.classList.add('is-shipped');
      say('wesley', `Signed off: all ${s.spec.criteria.length} acceptance criteria met.`, 'me');
      say('shipped', s.done, 'ok');
      announce.textContent = `Shipped. ${s.done}`;
      show('me', 'Ship · signed off against the spec', `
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
        </div>`);
    } catch (err) {
      if (!(err instanceof Cancelled)) throw err;
    }
  }

  const onClick = (e: MouseEvent) => {
    const t = e.target as HTMLElement;
    const quirk = t.closest<HTMLButtonElement>('[data-quirk]');
    if (quirk) {
      const s = SCENARIOS.find((x) => x.id === quirk.dataset.quirk);
      if (s) play(s);
      return;
    }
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
  };
  box.addEventListener('click', onClick);

  // The first run starts the first time the section comes on screen.
  let started = false;
  const stopWatch = whenVisible(box, () => {
    if (started) return;
    started = true;
    play(SCENARIOS[0]);
  });

  return () => {
    token++;
    timers.forEach(clearTimeout);
    stopWatch();
    box.removeEventListener('click', onClick);
  };
}
