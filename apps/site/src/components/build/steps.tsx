// The walkthrough's script: the rail's stations, and the steps that move along
// it. Each step shows a panel, then plays its beats into the log.
import { Fragment, type CSSProperties, type ReactNode } from 'react';
import type { Chart, Scenario } from '../../data/walkthrough';
import { btn, chip, cx } from '../primitives';

export type Owner = 'me' | 'agents';
export type Tone = 'ok' | 'crit' | 'minor' | 'dim' | 'me';
/** A log line, a pause in ms, or how many of the panel's code lines are typed so far. */
export type Beat = [who: string, text: string, tone?: Tone] | number | { typed: number };

export const STATIONS = [
  { id: 'spec', label: 'Spec', owner: 'me' },
  { id: 'harness', label: 'Harness', owner: 'me' },
  { id: 'build', label: 'Build', owner: 'agents' },
  { id: 'steer', label: 'Steer', owner: 'me' },
  { id: 'review', label: 'Review', owner: 'agents' },
  { id: 'verify', label: 'Verify', owner: 'me' },
  { id: 'ship', label: 'Ship', owner: 'me' },
] as const satisfies { id: string; label: string; owner: Owner }[];

type StationId = (typeof STATIONS)[number]['id'];

/** What a panel needs from the player: how many code lines are typed so far, and the next ticket. */
type PanelUi = { typed?: number; next: () => void };

export interface Step {
  station: StationId;
  kicker: string;
  /** Read out to screen readers as the step starts. */
  announce?: (s: Scenario) => string;
  panel: (s: Scenario, ui: PanelUi) => ReactNode;
  beats: (s: Scenario) => Beat[];
}

/** CSS custom properties for a style attribute. */
export const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** Fades an item in; lists stagger their items with an animation delay. */
const fadeIn = {
  slow: 'animate-[build-in_var(--dur-slow)_var(--ease-out-expo)_backwards]',
  base: 'animate-[build-in_var(--dur-base)_var(--ease-out-expo)_backwards]',
};
const delay = (seconds: number) => ({ animationDelay: `${seconds}s` });

const label = 'font-mono text-step--2 uppercase';
const hint = 'font-mono text-step--2 text-ink-faint';
const title = 'font-display text-step-2 font-medium leading-[1.15] tracking-title text-ink text-balance';
const box = 'border border-line rounded-sm';

const W = 600;
const H = 240;
const PAD = { l: 8, r: 8, t: 36, b: 22 };

function ChartSvg({ c }: { c: Chart }) {
  const x = (t: number) => PAD.l + (t / 100) * (W - PAD.l - PAD.r);
  const y = (v: number) => PAD.t + (1 - (v - c.min) / (c.max - c.min)) * (H - PAD.t - PAD.b);
  const path = (from: number, to: number) => {
    let d = '';
    for (let t = from; t <= to; t += 0.5) d += `${d ? 'L' : 'M'}${x(t).toFixed(1)} ${y(c.at(t)).toFixed(1)}`;
    return d;
  };
  const ry = y(c.ref.y);
  return (
    <svg
      className="build__chart-svg"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Example reading in ${c.unit}: ${c.events.map((e) => e.text).join(', then ')}`}
    >
      <line className={`build__chart-ref is-${c.ref.tone}`} x1={PAD.l} x2={W - PAD.r} y1={ry} y2={ry} />
      <text className={`build__chart-ref-label is-${c.ref.tone}`} x={W - PAD.r} y={ry + 14} textAnchor="end">
        {c.ref.label}
      </text>
      {c.min < 0 && <line className="build__chart-zero" x1={PAD.l} x2={W - PAD.r} y1={y(0)} y2={y(0)} />}
      {c.events.map((e, i) => {
        const ex = x(e.t);
        const end = e.t > 75;
        return (
          <g key={e.t} className={cx('build__chart-ev', e.tone && `is-${e.tone}`)} style={vars({ '--t': e.t })}>
            <line x1={ex} x2={ex} y1={PAD.t} y2={H - PAD.b} />
            <text x={end ? ex - 5 : ex + 5} y={12 + (i % 2) * 14} textAnchor={end ? 'end' : 'start'}>
              {e.text}
            </text>
          </g>
        );
      })}
      <path className="build__chart-line" d={path(0, 100)} pathLength={1} />
      {c.bad && (
        <path
          className="build__chart-line is-bad"
          d={path(...c.bad)}
          pathLength={1}
          style={vars({ '--t0': c.bad[0], '--t1': c.bad[1] })}
        />
      )}
      <text className="build__chart-unit" x={PAD.l} y={H - 6}>
        {c.unit}
      </text>
      <text className="build__chart-unit" x={W - PAD.r} y={H - 6} textAnchor="end">
        60 s
      </text>
    </svg>
  );
}

const Criteria = ({ s, met }: { s: Scenario; met: boolean }) => (
  <ul className="grid gap-2 text-step--1 text-ink">
    {s.spec.criteria.map((c) => (
      <li key={c} className="flex items-baseline gap-[0.6rem]">
        <span
          className={cx(
            'inline-grid size-[1.05em] flex-none translate-y-[0.15em] place-items-center rounded-[3px] border text-[0.85em] leading-none',
            met ? 'border-flow bg-flow text-bg' : 'border-line-strong',
          )}
          aria-hidden="true"
        >
          {met ? '✓' : ''}
        </span>
        {c}
        {met && <span className="visually-hidden"> (met)</span>}
      </li>
    ))}
  </ul>
);

/** A build round: the developer agent's diff, typed out a line at a time, then the tests. */
const buildStep = (round: 'draft' | 'rework', kicker: string, note: (s: Scenario) => string, rest: number): Step => ({
  station: 'build',
  kicker,
  panel: (s, { typed }) => (
    <>
      <pre className={`${box} overflow-x-auto bg-bg/85 py-[0.9rem] font-mono text-step--1 leading-[1.7]`}>
        <code>
          {s[round].diff.split('\n').map((l, i) => (
            <span
              key={i}
              className={cx(
                'block px-4 whitespace-pre',
                l.startsWith('+')
                  ? 'bg-volt-soft text-volt'
                  : l.startsWith('-')
                    ? 'bg-heat-soft text-heat line-through decoration-[rgb(var(--heat-rgb)/0.5)]'
                    : 'text-ink-dim',
                typed !== undefined && i >= typed && 'invisible',
              )}
            >
              {l || ' '}
            </span>
          ))}
        </code>
      </pre>
      <p className="font-mono text-step--1 text-volt">{s[round].tests}</p>
    </>
  ),
  beats: (s) => [
    ['developer', note(s)],
    { typed: 0 },
    ...s[round].diff.split('\n').flatMap((_, i): Beat[] => [140, { typed: i + 1 }]),
    500,
    ['tester', s[round].tests, 'ok'],
    rest,
  ],
});

const steerRows = (s: Scenario) => [
  {
    label: 'Agent proposed',
    text: <s className="decoration-[rgb(var(--heat-rgb)/0.7)]">{s.steer.proposal}</s>,
    row: 'py-3 text-ink-dim border border-dashed border-line-strong',
    tag: 'text-ink-faint',
  },
  {
    label: 'My direction',
    text: s.steer.challenge,
    row: 'py-3 text-ink bg-flow-soft border-l-3 border-flow',
    tag: 'text-flow',
  },
  { label: 'Why', text: s.steer.why, row: 'py-[0.2rem] text-ink-dim text-step--1', tag: 'text-ink-faint' },
];

const stats = (s: Scenario) =>
  [
    ['Decisions I challenged', 1],
    ['Agent rounds', 2],
    ['Tests', s.testCount],
    ['Before any merge', 'I verify it myself'],
  ] as const;

/** The walkthrough: each step moves the rail, shows a panel, then plays its beats. */
export const STEPS: Step[] = [
  {
    station: 'spec',
    kicker: 'Spec · requirements and acceptance criteria, before any code',
    announce: (s) => `Walkthrough started: ${s.title}. Wesley writes the spec.`,
    panel: (s) => (
      <>
        <h3 className={title}>{s.spec.goal}</h3>
        <Criteria s={s} met={false} />
        <p className={hint}>Out of scope: {s.spec.out}</p>
      </>
    ),
    beats: (s) => [['ticket', s.ticket, 'dim'], ['wesley', `Spec: ${s.spec.goal}`, 'me'], 2200],
  },
  {
    station: 'harness',
    kicker: 'Harness · the agents work inside rules I set',
    panel: (s) => (
      <ul className="grid gap-[0.55rem]">
        {[
          ['Agents', 'developer · tester · reviewer'],
          [
            'House rules',
            s.skills.map((k, i) => (
              <Fragment key={k}>
                {i > 0 && ' '}
                <span className={chip()}>{k}</span>
              </Fragment>
            )),
          ],
          ['Loop', 'at most 5 rounds, then stop and report to me'],
          ['Guardrails', 'no writes to tickets or devices without my approval'],
        ].map(([name, value], i) => (
          <li
            key={i}
            style={delay(i * 0.3)}
            className={`${fadeIn.slow} grid grid-cols-[7.5em_1fr] items-baseline gap-3 border-b border-line pb-[0.55rem]`}
          >
            <span className={`${label} tracking-[0.1em] text-ink-faint`}>{name}</span>
            <b className="text-step--1 leading-[1.6] font-normal text-ink">{value}</b>
          </li>
        ))}
      </ul>
    ),
    beats: (s) => [
      ['wesley', `Harness: developer, tester and reviewer agents, with ${s.skills.join(', ')}.`, 'me'],
      2200,
    ],
  },
  buildStep('draft', 'Build · round 1 · developer agent drafts against the spec', (s) => s.draft.note, 1000),
  {
    station: 'steer',
    kicker: 'Steer · I review progress and challenge the decision',
    announce: () => 'Wesley reviews the draft and challenges the agent’s decision.',
    panel: (s) => (
      <div className="grid gap-[0.6rem]">
        {steerRows(s).map((r, i) => (
          <p
            key={r.label}
            style={delay(i * 0.9)}
            className={`${fadeIn.slow} grid gap-[0.3rem] rounded-sm px-[0.9rem] leading-normal ${r.row}`}
          >
            <span className={`${label} tracking-[0.12em] ${r.tag}`}>{r.label}</span>
            {r.text}
          </p>
        ))}
      </div>
    ),
    beats: (s) => [['wesley', `Challenge: ${s.steer.challenge}`, 'me'], 4200],
  },
  buildStep('rework', 'Build · round 2 · reworked to my direction', () => 'Reworking to Wesley’s direction.', 900),
  {
    station: 'review',
    kicker: 'Review · reviewer agent grades critical, major or minor',
    panel: (s) => (
      <div className="grid gap-[0.7rem] rounded-sm border border-volt-dim bg-volt-soft p-4">
        <p className="flex flex-wrap gap-[0.4rem]">
          <span className={chip(true)}>No critical</span>
          <span className={chip()}>1 minor</span>
        </p>
        <p className="leading-[1.55] text-ink">{s.review.text}</p>
        <p className="text-step--1 leading-[1.55] text-ink">
          Minor: {s.review.minor} Minor findings come to me, not back into the loop.
        </p>
      </div>
    ),
    beats: (s) => [
      ['reviewer', s.review.text, 'ok'],
      1600,
      ['reviewer', `minor · ${s.review.minor}`, 'minor'],
      600,
      ['wesley', s.review.myCall, 'me'],
      900,
    ],
  },
  {
    station: 'verify',
    kicker: 'Verify · my own code review, tests and a live check',
    announce: () => 'Wesley verifies the result himself.',
    panel: (s) => (
      <>
        <ul className="grid gap-2 font-mono text-step--1">
          {s.verify.checks.map((c, i) => (
            <li key={c} style={delay(i * 0.25)} className={`${fadeIn.base} text-ink`}>
              <span className="mr-[0.4em] text-volt" aria-hidden="true">
                ✓
              </span>{' '}
              {c}
            </li>
          ))}
        </ul>
        <p className={hint}>{s.verify.live}</p>
        <div className={`${box} bg-bg/85`}>
          <ChartSvg c={s.verify.chart} />
        </div>
      </>
    ),
    // The device log keeps time with the chart, which draws over 4.2 s.
    beats: (s) => [
      ...s.verify.checks.flatMap((c): Beat[] => [450, ['wesley', `✓ ${c}`, 'me']]),
      ...s.verify.chart.events.flatMap((e, i, ev): Beat[] => [
        ((e.t - (ev[i - 1]?.t ?? 0)) / 100) * 4200,
        ['device (example)', e.text, e.tone],
      ]),
      900,
    ],
  },
  {
    station: 'ship',
    kicker: 'Ship · signed off against the spec',
    announce: (s) => `Shipped. ${s.done}`,
    panel: (s, { next }) => (
      <>
        <h3 className={title}>{s.done}</h3>
        <Criteria s={s} met />
        <dl className="grid grid-cols-4 gap-2xs max-[860px]:grid-cols-2">
          {stats(s).map(([term, value]) => (
            <div key={term} className={`${box} flex flex-col justify-between bg-bg/50 px-[0.8rem] py-[0.7rem]`}>
              <dt className={`${label} tracking-[0.08em] text-ink-faint`}>{term}</dt>
              {/* A statement of process rather than a count, so it is set as text. */}
              <dd
                className={cx(
                  'mt-[0.3rem] font-display text-volt',
                  typeof value === 'string' ? 'text-step-0 leading-[1.2]' : 'text-step-3 leading-none',
                )}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-wrap gap-2xs">
          <button type="button" className={btn('primary')} onClick={next} data-next>
            Next ticket <span aria-hidden="true">→</span>
          </button>
          <a className={btn('ghost')} href="#case-amber-oem-platform">
            Read the design doc
          </a>
        </div>
      </>
    ),
    beats: (s) => [
      ['wesley', `Signed off: all ${s.spec.criteria.length} acceptance criteria met.`, 'me'],
      ['shipped', s.done, 'ok'],
    ],
  },
];
