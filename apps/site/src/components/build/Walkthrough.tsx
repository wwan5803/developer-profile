import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { pad2 } from '@profile/shared/dom';
import { prefersReducedMotion } from '@profile/shared/quality';
import { SCENARIOS, type Scenario } from '../../data/walkthrough';
import { btn, card, cx } from '../primitives';
import { STATIONS, STEPS, vars, type Beat, type Tone } from './steps';

/*
 * "How I build": one change delivered with AI agents, as a scripted
 * walkthrough of about a minute. The tickets, code and readings are examples.
 * A run is the scenario's steps and beats flattened into one list. The state
 * is how far into that list the run has got: everything up to the next pause
 * is on screen, and a timer moves past it.
 */

type Event = Beat | { step: number };
type Line = { who: string; text: string; tone?: Tone; time: string };

const script = (s: Scenario): Event[] => STEPS.flatMap((step, i) => [{ step: i }, ...step.beats(s)]);
const nextPause = (events: Event[], from: number) => events.findIndex((e, i) => i >= from && typeof e === 'number');

/** What is on screen once these events have played. */
function replay(s: Scenario, events: Event[]) {
  let step = -1;
  let typed: number | undefined;
  let announce = '';
  let clock = 0;
  const log: Line[] = [];
  for (const e of events) {
    if (typeof e === 'number') continue;
    if (Array.isArray(e)) {
      const [who, text, tone] = e;
      clock += 1 + Math.round(Math.abs(Math.sin(clock + text.length)) * 3);
      log.push({ who, text, tone, time: `${pad2(Math.floor(clock / 60))}:${pad2(clock % 60)}` });
    } else if ('step' in e) {
      step = e.step;
      typed = undefined;
      announce = STEPS[step].announce?.(s) ?? announce;
    } else typed = e.typed;
  }
  return { step, typed, announce, log };
}

const lineColour: Partial<Record<Tone, string>> = {
  ok: 'text-volt',
  crit: 'text-heat',
  minor: 'text-ink-faint',
  dim: 'text-ink-faint',
  me: 'text-flow',
};
const ctl = cx(
  btn('ghost'),
  'min-h-10 px-[1em] aria-pressed:border-volt aria-pressed:bg-volt aria-pressed:text-volt-ink',
);

const noSubscribe = () => () => {};
/** False in the build-time HTML and while it hydrates, then `read()` in the browser. */
const useBrowser = (read: () => boolean) => useSyncExternalStore(noSubscribe, read, () => false);

export default function Walkthrough() {
  const [run, setRun] = useState({ id: 0, scenario: 0 });
  const [at, setAt] = useState(0);
  const [fast, setFast] = useState(false);
  // The first run starts once the island hydrates, when the section first comes on screen.
  const started = useBrowser(() => true);
  const reduced = useBrowser(prefersReducedMotion);
  const logRef = useRef<HTMLDivElement>(null);

  const s = SCENARIOS[run.scenario];
  const events = started ? script(s) : [];
  // With reduced motion there are no pauses: the whole run lands at once.
  const pause = reduced ? -1 : nextPause(events, at);
  const shown = pause < 0 ? events.length : pause;
  const { step, typed, announce, log } = replay(s, events.slice(0, shown));
  const station = STATIONS.findIndex((st) => st.id === STEPS[step]?.station);
  const owner = STATIONS[station]?.owner;
  const speed = reduced ? 0 : fast ? 0.25 : 1;
  const delay = useEffectEvent((ms: number) => ms * speed);

  const play = (scenario: number) => {
    setRun((r) => ({ id: r.id + 1, scenario }));
    setAt(0);
  };
  const next = () => {
    const i = (run.scenario + 1) % SCENARIOS.length;
    play(i);
    document.querySelector<HTMLElement>(`[data-quirk="${SCENARIOS[i].id}"]`)?.focus({ preventScroll: true });
  };

  // Plays the run: waits out each pause, at the speed set when it starts, then moves past it.
  useEffect(() => {
    if (!started || reduced) return;
    const events = script(SCENARIOS[run.scenario]);
    let timer = 0;
    const wait = (from: number) => {
      const p = nextPause(events, from);
      if (p < 0) return;
      timer = window.setTimeout(
        () => {
          setAt(p + 1);
          wait(p + 1);
        },
        delay(events[p] as number),
      );
    };
    wait(0);
    return () => clearTimeout(timer);
  }, [run, started, reduced]);

  // Keeps the newest log line in view, before the browser paints.
  useLayoutEffect(() => {
    logRef.current!.scrollTop = logRef.current!.scrollHeight;
  }, [log.length, run.id]);

  return (
    <div
      className={cx('build', card, 'grid gap-m')}
      data-reveal
      data-station={STATIONS[station]?.id}
      style={vars({ '--p': Math.max(station, 0) / (STATIONS.length - 1), '--chart-ms': 4200 * (speed || 0.001) })}
    >
      <div className="flex flex-wrap items-stretch justify-between gap-xs">
        <div
          className="grid flex-[1_1_36rem] grid-cols-3 gap-2xs max-[640px]:grid-cols-1"
          role="group"
          aria-label="Pick an example ticket"
        >
          {SCENARIOS.map((x, i) => (
            <button
              key={x.id}
              type="button"
              className="group grid content-start gap-[0.35rem] rounded-sm border border-line bg-surface-2 px-[0.9rem] py-3 text-left text-ink-dim transition-[border-color,color,background-color] duration-(--dur-fast) ease-[ease] hover:border-line-strong hover:text-ink aria-pressed:border-volt-dim aria-pressed:bg-volt-soft aria-pressed:text-ink max-[640px]:grid-cols-[5.5em_1fr] max-[640px]:items-baseline max-[640px]:px-[0.8rem] max-[640px]:py-[0.6rem]"
              data-quirk={x.id}
              aria-pressed={started && i === run.scenario}
              onClick={() => play(i)}
            >
              <span className="font-mono text-step--2 tracking-[0.14em] text-heat uppercase group-aria-pressed:text-volt">
                Ticket {pad2(i + 1)}
              </span>
              <span className="text-step--1 leading-[1.35]">{x.title}</span>
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2xs print:hidden">
          <button type="button" className={ctl} data-fast aria-pressed={fast} onClick={() => setFast(!fast)}>
            <span aria-hidden="true">»</span> Fast
          </button>
          <button type="button" className={ctl} data-replay onClick={() => play(run.scenario)}>
            <span aria-hidden="true">↻</span> Start again
          </button>
        </div>
      </div>

      <div className="build__rail-wrap print:hidden" aria-hidden="true">
        <ol className="relative grid grid-cols-7">
          {STATIONS.map((st, i) => (
            <li
              key={st.id}
              className={cx(
                'build__st',
                `build__st--${st.owner}`,
                i < station && 'is-done',
                i === station && 'is-active',
              )}
              data-st={st.id}
            >
              <span className="build__dot"></span>
              <span className="build__st-l">{st.label}</span>
              <span className="build__st-o">{st.owner === 'me' ? 'Wesley' : 'Agents'}</span>
            </li>
          ))}
        </ol>
        <span className="build__fill"></span>
        <svg className="build__arc" viewBox="0 0 100 40" preserveAspectRatio="none">
          <path d="M100 40 C 100 4, 0 4, 0 40" vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="build__arc-l">I challenge → rework</span>
        <span className="build__legend">
          <i className="is-me"></i>Wesley <i className="is-agents"></i>Agents
        </span>
      </div>

      <div className="grid h-[27rem] grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] gap-s max-[860px]:h-auto max-[860px]:grid-cols-1 print:h-auto print:grid-cols-1">
        <div
          ref={logRef}
          className="min-h-0 [scrollbar-width:thin] overflow-y-auto rounded-sm border border-line bg-bg/85 px-4 py-[0.85rem] font-mono text-step--2 leading-[1.55] max-[860px]:h-44"
          role="log"
          aria-label="Example log"
          aria-live="off"
          data-log
        >
          {log.map((l, i) => (
            <p
              key={`${run.id}-${i}`}
              className="mb-[0.35rem] grid animate-[build-in_var(--dur-base)_var(--ease-out-expo)] grid-cols-[3.4em_6.6em_1fr] gap-[0.6em] text-ink-dim max-[640px]:grid-cols-[6.2em_1fr]"
            >
              <span className="text-ink-faint max-[640px]:hidden">{l.time}</span>
              <span className={l.tone === 'crit' ? 'text-heat' : 'text-flow'}>{l.who}</span>
              <span className={l.tone && lineColour[l.tone]}>{l.text}</span>
            </p>
          ))}
        </div>
        <div
          className={cx(
            'relative min-h-0 overflow-hidden rounded-sm border bg-surface-2 transition-[border-color,box-shadow] duration-(--dur-base) ease-[ease] max-[860px]:min-h-[23rem]',
            STEPS[step]?.station === 'ship' ? 'border-volt-dim' : 'border-line',
          )}
          data-stage
        >
          {step >= 0 && (
            <div
              key={`${run.id}-${step}`}
              className={cx(
                'grid h-full animate-[build-in_var(--dur-slow)_var(--ease-out-expo)] content-start gap-xs overflow-y-auto px-5 py-[1.1rem]',
                owner === 'me' ? 'shadow-[inset_3px_0_0_var(--flow)]' : 'shadow-[inset_3px_0_0_var(--volt-dim)]',
              )}
            >
              <p className="flex flex-wrap items-center gap-[0.6em] font-mono text-step--2 tracking-[0.12em] text-ink-faint uppercase">
                <span
                  className={cx(
                    'rounded-pill px-[0.55em] py-[0.2em] font-medium tracking-[0.1em]',
                    owner === 'me' ? 'bg-flow text-bg' : 'bg-volt text-volt-ink',
                  )}
                >
                  {owner === 'me' ? 'Wesley' : 'Agents'}
                </span>
                <span>{STEPS[step].kicker}</span>
              </p>
              {STEPS[step].panel(s, { next, typed })}
            </div>
          )}
        </div>
      </div>
      <p className="visually-hidden" aria-live="polite">
        {announce}
      </p>
    </div>
  );
}
