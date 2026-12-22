import { useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { cx } from '../primitives';
import { CH, CW, KIND_LABEL, LABEL_CH, SUB_CH, f, layout, packetVars, type Diagram as Data, type Kind } from './layout';

const TRACE_STEP_MS = 1100;
const END = 'End of the data path.';
const vars = (v: Record<string, string | number>) => v as CSSProperties;

/** Squeezes text that would overflow its node instead of letting it spill out. */
const fit = (text: string, ch: number, max: number) =>
  text.length * ch > max ? { textLength: f(max), lengthAdjust: 'spacingAndGlyphs' } : {};

/** A node kind's outline, fitted to the rectangle. `mini` is the legend's version. */
function Shape({
  kind,
  l,
  t,
  w,
  h,
  mini = false,
}: {
  kind: Kind;
  l: number;
  t: number;
  w: number;
  h: number;
  mini?: boolean;
}) {
  const r = l + w,
    b = t + h,
    cx = l + w / 2,
    cy = t + h / 2;
  const rect = (rx: number, cls = 'diagram__shape') => (
    <rect className={cls} x={f(l)} y={f(t)} width={f(w)} height={f(h)} rx={rx} />
  );
  switch (kind) {
    case 'external':
      return rect(mini ? 2 : 4, 'diagram__shape diagram__shape--dashed');
    case 'store': {
      const e = Math.min(9, h * 0.17),
        rx = f(w / 2);
      return (
        <>
          <path
            className="diagram__shape"
            d={`M${f(l)},${f(t + e)} V${f(b - e)} A${rx},${f(e)} 0 0 0 ${f(r)},${f(b - e)} V${f(t + e)} A${rx},${f(e)} 0 0 0 ${f(l)},${f(t + e)} Z`}
          />
          <path className="diagram__detail" d={`M${f(l)},${f(t + e)} A${rx},${f(e)} 0 0 0 ${f(r)},${f(t + e)}`} />
        </>
      );
    }
    case 'queue': {
      const bars = mini ? [0.3, 0.5, 0.7].map((p) => l + w * p) : [14, 21, 28].map((d) => r - d);
      const inset = mini ? 4 : 13;
      return (
        <>
          {rect(mini ? 2 : 6)}
          {bars.map((x) => (
            <line key={x} className="diagram__detail" x1={f(x)} y1={f(t + inset)} x2={f(x)} y2={f(b - inset)} />
          ))}
        </>
      );
    }
    case 'client':
      return mini ? (
        <>
          <rect className="diagram__shape" x={f(l + 3)} y={f(t + 1)} width={f(w - 6)} height={f(h - 7)} rx="2" />
          <line className="diagram__detail" x1={f(cx - 5)} y1={f(b - 1)} x2={f(cx + 5)} y2={f(b - 1)} />
        </>
      ) : (
        <>
          {rect(14)}
          <rect className="diagram__detail" x={f(l + 13)} y={f(cy - 10)} width="20" height="14" rx="2" />
          <line className="diagram__detail" x1={f(l + 18)} y1={f(cy + 9)} x2={f(l + 28)} y2={f(cy + 9)} />
        </>
      );
    case 'agent': {
      const i = Math.min(16, h * 0.3);
      return (
        <polygon
          className="diagram__shape"
          points={`${f(l + i)},${f(t)} ${f(r - i)},${f(t)} ${f(r)},${f(cy)} ${f(r - i)},${f(b)} ${f(l + i)},${f(b)} ${f(l)},${f(cy)}`}
        />
      );
    }
    default:
      return rect(mini ? 4 : 12);
  }
}

type Props = { id: string; diagram: Data };

/**
 * An interactive architecture diagram. Hovering or focusing a component lights
 * its connections, clicking pins it, and "Trace the flow" walks the data path.
 */
export default function Diagram({ id, diagram }: Props) {
  const { boxes, edges, view, order, kinds, hasFlow, describe } = useMemo(() => layout(diagram), [diagram]);
  const scroller = useRef<HTMLDivElement>(null);
  const fig = useRef<HTMLElement>(null);
  const [hot, setHot] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  /** The trace step, order.length once it has finished, or null when no trace runs. */
  const [trace, setTrace] = useState<number | null>(null);
  /** What the status line says once no trace runs. */
  const [note, setNote] = useState('');
  const [seen, setSeen] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [scrollable, setScrollable] = useState(false);

  const stopTrace = (message = '') => {
    setTrace(null);
    setHot(null);
    setNote(message);
  };
  const pin = (node: string | null) => {
    setPinned(node);
    setHot(null);
  };

  // Each trace step lights the next edge, then the trace ends on its own.
  useEffect(() => {
    if (trace === null) return;
    const end = trace >= order.length;
    const timer = setTimeout(
      () => (end ? stopTrace(END) : setTrace(trace + 1)),
      end ? TRACE_STEP_MS * 1.6 : TRACE_STEP_MS,
    );
    return () => clearTimeout(timer);
  }, [trace, order.length]);

  // Packets run only while the diagram is on screen. A scrollable diagram must
  // be reachable by keyboard, so it becomes a named region.
  useEffect(() => {
    const measure = () => setScrollable(scroller.current!.scrollWidth > scroller.current!.clientWidth + 2);
    let raf = 0;
    const onResize = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    };
    addEventListener('resize', onResize, { passive: true });
    const io = new IntersectionObserver(
      ([entry]) => {
        setPlaying(entry.isIntersecting);
        if (!entry.isIntersecting) return stopTrace();
        setSeen(true);
        measure();
      },
      { rootMargin: '100px 0px' },
    );
    io.observe(fig.current!);
    return () => {
      io.disconnect();
      removeEventListener('resize', onResize);
    };
  }, []);

  // What is lit: the trace so far, or the hovered, focused or pinned component and its neighbours.
  const active = hot ?? pinned;
  const litNodes = new Set<string>();
  const litEdges = new Set<number>();
  let currentNode: string | null = null;
  let currentEdge = -1;
  if (trace !== null) {
    for (const i of order.slice(0, trace + 1)) {
      litEdges.add(i);
      litNodes.add(edges[i].e.from).add(edges[i].e.to);
    }
    currentEdge = order[Math.min(trace, order.length - 1)];
    currentNode = edges[currentEdge].e.to;
  } else if (active) {
    currentNode = active;
    litNodes.add(active);
    edges.forEach(({ e }, i) => {
      if (e.from !== active && e.to !== active) return;
      litEdges.add(i);
      litNodes.add(e.from).add(e.to);
    });
  }
  const focusing = trace !== null || !!active;
  const status =
    trace === null
      ? note
      : trace >= order.length
        ? END
        : `Step ${trace + 1} of ${order.length}: ${describe(edges[order[trace]].e)}.`;

  const onNodeKey = (e: KeyboardEvent, node: string) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      pin(pinned === node ? null : node);
    } else if (e.key === 'Escape' && pinned) {
      // Clear the pin first; a second Esc reaches the dialog.
      e.preventDefault();
      e.stopPropagation();
      pin(null);
    }
  };

  const scrollAttrs = scrollable
    ? { tabIndex: 0, role: 'region', 'aria-label': 'Architecture diagram, scrolls horizontally' }
    : {};
  const mark = 'inline-flex items-center gap-[0.5em] font-mono text-step--2 text-ink-dim';

  return (
    <figure
      ref={fig}
      className={cx(
        'diagram min-w-0 overflow-hidden rounded-lg border border-line',
        seen && 'is-in',
        playing && 'is-playing',
        trace !== null && 'is-tracing',
      )}
      data-reveal
      aria-labelledby={`${id}-cap`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-s gap-y-2xs border-b border-line px-s py-2xs">
        <p className="font-mono text-step--2 tracking-[0.04em] text-ink-dim" id={`${id}-help`}>
          Hover or focus a component to trace its connections.
        </p>
        {hasFlow && (
          <button
            type="button"
            className="group btn btn--ghost min-h-10 px-[1em] py-[0.55em] text-step--2 aria-pressed:border-volt aria-pressed:text-volt"
            aria-pressed={trace !== null}
            aria-describedby={`${id}-status`}
            onClick={() => (trace !== null ? stopTrace('Trace stopped.') : setTrace(0))}
          >
            <span
              className="size-[7px] rounded-full bg-volt shadow-[0_0_6px_rgb(var(--volt-rgb)/0.7)] group-aria-pressed:animate-[diagram-blink_0.9s_var(--ease-in-out)_infinite_alternate]"
              aria-hidden="true"
            />
            <span>{trace !== null ? 'Stop trace' : 'Trace the flow'}</span>
          </button>
        )}
      </div>
      <div
        ref={scroller}
        className="[scrollbar-width:thin] overflow-x-auto overscroll-x-contain focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-volt"
        data-scroll
        {...scrollAttrs}
      >
        <svg
          className="diagram__svg block h-auto w-full min-w-(--min-w) overflow-visible font-mono"
          viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`}
          role="group"
          aria-labelledby={`${id}-cap`}
          aria-describedby={`${id}-help`}
          style={vars({ '--min-w': `${Math.round(view.w * 0.6)}px` })}
        >
          <defs>
            <pattern id={`${id}-grid`} x={CW / 2} y={CH / 2} width={CW} height={CH} patternUnits="userSpaceOnUse">
              <path className="diagram__grid" d={`M${CW / 2 - 4},${CH / 2} h8 M${CW / 2},${CH / 2 - 4} v8`} />
            </pattern>
          </defs>
          <rect x={view.x} y={view.y} width={view.w} height={view.h} fill={`url(#${id}-grid)`} aria-hidden="true" />
          <g aria-hidden="true">
            {edges.map(({ e, d, arrow, mid, len, period }, i) => (
              <g
                key={i}
                className={cx(
                  'diagram__edge',
                  e.flow && 'diagram__edge--flow',
                  litEdges.has(i) && 'is-lit',
                  currentEdge === i && 'is-current',
                  focusing && !litEdges.has(i) && 'opacity-12',
                )}
                style={vars({ '--i': i, '--len': f(len + 1) })}
              >
                <path className="diagram__line" d={d} />
                {e.flow && (
                  <path className="diagram__flow motion-reduce:hidden" d={d} style={vars(packetVars(period))} />
                )}
                <polygon className="diagram__arrow" points={arrow} />
                {e.label && (
                  <text className="diagram__edge-label" x={f(mid[0])} y={f(mid[1] - 7)} textAnchor="middle">
                    {e.label}
                  </text>
                )}
              </g>
            ))}
          </g>
          <g>
            {diagram.nodes.map(({ id: node, kind, label }, i) => {
              const b = boxes.get(node)!;
              const tx = b.cx + (kind === 'client' ? 12 : kind === 'queue' ? -12 : 0);
              // Cylinders lose height to the lid, so drop the text below the rim.
              const dy = kind === 'store' ? 5 : 0;
              return (
                <g
                  key={node}
                  className={cx(
                    `diagram__node diagram__node--${kind}`,
                    litNodes.has(node) && 'is-lit',
                    currentNode === node && 'is-current',
                    focusing && !litNodes.has(node) && 'opacity-22',
                  )}
                  role="button"
                  tabIndex={0}
                  aria-pressed={pinned === node}
                  aria-label={b.aria}
                  style={vars({ '--i': i })}
                  onPointerEnter={() => setHot(node)}
                  onPointerLeave={() => setHot(null)}
                  onFocus={() => setHot(node)}
                  onBlur={() => setHot(null)}
                  onClick={() => pin(pinned === node ? null : node)}
                  onKeyDown={(e) => onNodeKey(e, node)}
                >
                  <g className="diagram__node-body">
                    <Shape kind={kind} l={b.l} t={b.t} w={b.w} h={b.h} />
                    <text
                      className="diagram__label"
                      x={f(tx)}
                      y={f(b.cy + dy + 6 - b.sub.length * 9)}
                      textAnchor="middle"
                      {...fit(label, LABEL_CH, b.inner)}
                    >
                      {label}
                    </text>
                    {b.sub.map((line, j) => (
                      <text
                        key={j}
                        className="diagram__sub"
                        x={f(tx)}
                        y={f(b.cy + dy + 15 - (b.sub.length - 1) * 9 + j * 17)}
                        textAnchor="middle"
                        {...fit(line, SUB_CH, b.inner)}
                      >
                        {line}
                      </text>
                    ))}
                  </g>
                </g>
              );
            })}
          </g>
        </svg>
      </div>
      <p
        className={cx('px-s py-3xs text-right font-mono text-step--2 text-ink-dim', scrollable ? 'block' : 'hidden')}
        aria-hidden="true"
      >
        Swipe to explore the diagram{' '}
        <span className="inline-block text-volt motion-safe:animate-[diagram-nudge_1.6s_var(--ease-in-out)_infinite]">
          →
        </span>
      </p>
      <p className="sr-only" id={`${id}-status`} aria-live="polite">
        {status}
      </p>
      <div className="grid gap-xs border-t border-line p-s">
        <ul className="flex flex-wrap gap-x-s gap-y-3xs" aria-label="Legend">
          {kinds.map((k) => (
            <li key={k} className={mark}>
              <svg
                className="diagram__key h-[1.375rem] w-8 overflow-visible"
                viewBox="0 0 32 22"
                aria-hidden="true"
                focusable="false"
              >
                <g className={`diagram__node--${k}`}>
                  <Shape kind={k} l={2} t={2} w={28} h={18} mini />
                </g>
              </svg>
              {KIND_LABEL[k]}
            </li>
          ))}
          {hasFlow && (
            <li className={mark}>
              <svg
                className="h-[1.375rem] w-8 overflow-visible"
                viewBox="0 0 32 22"
                aria-hidden="true"
                focusable="false"
              >
                <line className="diagram__line" x1="2" y1="11" x2="30" y2="11" />
                <line
                  className="stroke-volt [stroke-width:3] [stroke-linecap:round] motion-reduce:hidden"
                  x1="12"
                  y1="11"
                  x2="20"
                  y2="11"
                />
              </svg>
              Live data flow
            </li>
          )}
        </ul>
        <figcaption className="max-w-measure text-step--1 text-pretty text-ink-dim" id={`${id}-cap`}>
          {diagram.caption}
        </figcaption>
      </div>
    </figure>
  );
}
