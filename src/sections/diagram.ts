import type { CaseStudy, DiagramEdge, DiagramNode } from '../data/types';
import { esc } from '../ui/dom';
import { whenVisible } from '../perf/visibility';

type Diagram = CaseStudy['diagram'];
type Kind = DiagramNode['kind'];
type Side = 'l' | 'r' | 't' | 'b';

/** One grid cell of the 12 x 8 board, in viewBox units. */
const CW = 120;
const CH = 100;
const NH = 62;
/** Arrowhead length and half-width. */
const AL = 9;
const AW = 5;
/** Packet length and travel speed (viewBox units per second) for flow edges. */
const PACKET = 10;
const SPEED = 120;
const TRACE_STEP_MS = 1100;

export const KIND_LABEL: Record<Kind, string> = {
  client: 'Client / device',
  service: 'Service',
  agent: 'Agent / worker',
  queue: 'Queue / stream',
  store: 'Data store',
  external: 'External system',
};

const NORMAL: Record<Side, [number, number]> = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };

interface Box {
  n: DiagramNode;
  cx: number;
  cy: number;
  w: number;
  h: number;
  /** Sub-label lines after wrapping, and the width text may occupy. */
  sub: string[];
  inner: number;
  l: number;
  r: number;
  t: number;
  b: number;
}

interface Route {
  e: DiagramEdge;
  i: number;
  a: Box;
  b: Box;
  sa: Side;
  sb: Side;
  offA: number;
  offB: number;
}

let uid = 0;
const f = (n: number) => n.toFixed(1);
/** Squeezes text that would overflow its node instead of letting it spill out. */
const fit = (text: string, ch: number, max: number) =>
  text.length * ch > max ? ` textLength="${f(max)}" lengthAdjust="spacingAndGlyphs"` : '';

/** Approximate advance widths of the mono label and sub-label fonts (17px and 13px). */
const LABEL_CH = 10.3;
const SUB_CH = 7.9;
const MAX_W = 280;

/** Greedy word wrap into at most two lines; the second line is squeezed if it still overflows. */
function wrap(text: string, max: number): string[] {
  if (text.length <= max) return [text];
  const words = text.split(' ');
  let first = '';
  while (words.length && (first ? `${first} ${words[0]}` : words[0]).length <= max) {
    first = first ? `${first} ${words.shift()}` : words.shift()!;
  }
  if (!first) return [text];
  return words.length ? [first, words.join(' ')] : [first];
}

function box(n: DiagramNode): Box {
  const extra = n.kind === 'client' || n.kind === 'queue' ? 26 : n.kind === 'agent' ? 22 : 0;
  const pad = 36 + extra;
  const want = Math.max(n.label.length * LABEL_CH, (n.sub?.length ?? 0) * SUB_CH) + pad;
  const w = Math.min(MAX_W, Math.max(140, want));
  const sub = n.sub ? wrap(n.sub, Math.floor((w - pad) / SUB_CH)) : [];
  const h = sub.length > 1 ? NH + 18 : NH;
  const cx = n.x * CW + CW / 2;
  const cy = n.y * CH + CH / 2;
  return { n, cx, cy, w, h, sub, inner: w - pad, l: cx - w / 2, r: cx + w / 2, t: cy - h / 2, b: cy + h / 2 };
}

/** Outline markup for a node kind, fitted to the given rectangle. */
export function shape(kind: Kind, l: number, t: number, w: number, h: number, mini = false): string {
  const r = l + w;
  const b = t + h;
  const cx = l + w / 2;
  const cy = t + h / 2;
  switch (kind) {
    case 'external':
      return `<rect class="diagram__shape diagram__shape--dashed" x="${f(l)}" y="${f(t)}" width="${f(w)}" height="${f(h)}" rx="${mini ? 2 : 4}"/>`;
    case 'store': {
      const e = Math.min(9, h * 0.17);
      const rx = w / 2;
      return `<path class="diagram__shape" d="M${f(l)},${f(t + e)} V${f(b - e)} A${f(rx)},${f(e)} 0 0 0 ${f(r)},${f(b - e)} V${f(t + e)} A${f(rx)},${f(e)} 0 0 0 ${f(l)},${f(t + e)} Z"/>`
        + `<path class="diagram__detail" d="M${f(l)},${f(t + e)} A${f(rx)},${f(e)} 0 0 0 ${f(r)},${f(t + e)}"/>`;
    }
    case 'queue': {
      const bars = mini
        ? [0.3, 0.5, 0.7].map((p) => `<line class="diagram__detail" x1="${f(l + w * p)}" y1="${f(t + 4)}" x2="${f(l + w * p)}" y2="${f(b - 4)}"/>`).join('')
        : [14, 21, 28].map((d) => `<line class="diagram__detail" x1="${f(r - d)}" y1="${f(t + 13)}" x2="${f(r - d)}" y2="${f(b - 13)}"/>`).join('');
      return `<rect class="diagram__shape" x="${f(l)}" y="${f(t)}" width="${f(w)}" height="${f(h)}" rx="${mini ? 2 : 6}"/>${bars}`;
    }
    case 'client': {
      if (mini) {
        return `<rect class="diagram__shape" x="${f(l + 3)}" y="${f(t + 1)}" width="${f(w - 6)}" height="${f(h - 7)}" rx="2"/>`
          + `<line class="diagram__detail" x1="${f(cx - 5)}" y1="${f(b - 1)}" x2="${f(cx + 5)}" y2="${f(b - 1)}"/>`;
      }
      const gx = l + 13;
      return `<rect class="diagram__shape" x="${f(l)}" y="${f(t)}" width="${f(w)}" height="${f(h)}" rx="14"/>`
        + `<rect class="diagram__detail" x="${f(gx)}" y="${f(cy - 10)}" width="20" height="14" rx="2"/>`
        + `<line class="diagram__detail" x1="${f(gx + 5)}" y1="${f(cy + 9)}" x2="${f(gx + 15)}" y2="${f(cy + 9)}"/>`;
    }
    case 'agent': {
      const i = Math.min(16, h * 0.3);
      return `<polygon class="diagram__shape" points="${f(l + i)},${f(t)} ${f(r - i)},${f(t)} ${f(r)},${f(cy)} ${f(r - i)},${f(b)} ${f(l + i)},${f(b)} ${f(l)},${f(cy)}"/>`;
    }
    default:
      return `<rect class="diagram__shape" x="${f(l)}" y="${f(t)}" width="${f(w)}" height="${f(h)}" rx="${mini ? 4 : 12}"/>`;
  }
}

/** Picks the facing sides of two boxes: horizontal when the horizontal gap dominates. */
function sides(a: Box, b: Box): [Side, Side] {
  const gx = Math.abs(b.cx - a.cx) - (a.w + b.w) / 2;
  const gy = Math.abs(b.cy - a.cy) - (a.h + b.h) / 2;
  if (gx >= gy) return b.cx >= a.cx ? ['r', 'l'] : ['l', 'r'];
  return b.cy >= a.cy ? ['b', 't'] : ['t', 'b'];
}

function port(bx: Box, side: Side, off: number): [number, number] {
  if (side === 'l' || side === 'r') {
    // Hexagon flanks slope inwards, so pull the port in to meet the outline.
    const inset = bx.n.kind === 'agent' ? (Math.min(16, bx.h * 0.3) * Math.abs(off)) / (bx.h / 2) : 0;
    return [side === 'r' ? bx.r - inset : bx.l + inset, bx.cy + off];
  }
  return [bx.cx + off, side === 'b' ? bx.b : bx.t];
}

function cubicAt(p: number[], t: number): [number, number] {
  const u = 1 - t;
  const k0 = u * u * u, k1 = 3 * u * u * t, k2 = 3 * u * t * t, k3 = t * t * t;
  return [k0 * p[0] + k1 * p[2] + k2 * p[4] + k3 * p[6], k0 * p[1] + k1 * p[3] + k2 * p[5] + k3 * p[7]];
}

function cubicLength(p: number[]): number {
  let len = 0;
  let [px, py] = cubicAt(p, 0);
  for (let s = 1; s <= 24; s++) {
    const [x, y] = cubicAt(p, s / 24);
    len += Math.hypot(x - px, y - py);
    px = x;
    py = y;
  }
  return len;
}

/** Flow edges in narrative order: walk the flow graph from its sources, then any leftovers. */
function traceOrder(edges: DiagramEdge[]): number[] {
  const flow = edges.map((e, i) => ({ e, i })).filter((x) => x.e.flow);
  const hasIn = new Set(flow.map((x) => x.e.to));
  const starts = flow.filter((x) => !hasIn.has(x.e.from)).map((x) => x.e.from);
  const order: number[] = [];
  const seen = new Set<number>();
  const queue = [...new Set(starts.length ? starts : flow.slice(0, 1).map((x) => x.e.from))];
  while (queue.length) {
    const node = queue.shift()!;
    for (const x of flow) {
      if (x.e.from !== node || seen.has(x.i)) continue;
      seen.add(x.i);
      order.push(x.i);
      queue.push(x.e.to);
    }
  }
  flow.forEach((x) => { if (!seen.has(x.i)) order.push(x.i); });
  return order;
}

/** A tiny decorative thumbnail of a diagram (dots and lines), for index rows. */
export function miniDiagram(d: Diagram): string {
  if (!d.nodes.length) return '';
  const pos = new Map(d.nodes.map((n) => [n.id, [n.x * 10 + 5, n.y * 10 + 5] as const]));
  const xs = d.nodes.map((n) => n.x * 10 + 5);
  const ys = d.nodes.map((n) => n.y * 10 + 5);
  const x0 = Math.min(...xs) - 6, y0 = Math.min(...ys) - 6;
  const w = Math.max(...xs) - x0 + 6, h = Math.max(...ys) - y0 + 6;
  const lines = d.edges.map((e) => {
    const a = pos.get(e.from), b = pos.get(e.to);
    if (!a || !b) return '';
    return `<line class="${e.flow ? 'is-flow' : ''}" x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}"/>`;
  }).join('');
  const dots = d.nodes.map((n) => `<circle cx="${n.x * 10 + 5}" cy="${n.y * 10 + 5}" r="2.2"/>`).join('');
  return `<svg class="cases__mini" viewBox="${x0} ${y0} ${w} ${h}" aria-hidden="true" focusable="false">${lines}${dots}</svg>`;
}

/**
 * Renders an interactive architecture diagram into `container`.
 * Returns a cleanup function that stops timers and observers.
 */
export function renderDiagram(container: HTMLElement, d: Diagram): () => void {
  const id = `dg${++uid}`;
  const boxes = new Map(d.nodes.map((n) => [n.id, box(n)]));
  const edges = d.edges.filter((e) => boxes.has(e.from) && boxes.has(e.to));

  // Route every edge, then spread the ports that share a node side.
  const routes: Route[] = edges.map((e, i) => {
    const a = boxes.get(e.from)!, b = boxes.get(e.to)!;
    const [sa, sb] = sides(a, b);
    return { e, i, a, b, sa, sb, offA: 0, offB: 0 };
  });
  const groups = new Map<string, { r: Route; end: 'A' | 'B'; key: number }[]>();
  for (const r of routes) {
    for (const end of ['A', 'B'] as const) {
      const self = end === 'A' ? r.a : r.b;
      const other = end === 'A' ? r.b : r.a;
      const side = end === 'A' ? r.sa : r.sb;
      const key = side === 'l' || side === 'r' ? other.cy : other.cx;
      const k = `${self.n.id}:${side}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push({ r, end, key: key + r.i * 0.01 });
    }
  }
  for (const [k, list] of groups) {
    const side = k.slice(-1) as Side;
    const self = boxes.get(k.slice(0, -2))!;
    const span = (side === 'l' || side === 'r' ? self.h : self.w) * 0.6;
    const step = list.length > 1 ? Math.min(side === 'l' || side === 'r' ? 16 : 28, span / (list.length - 1)) : 0;
    list.sort((p, q) => p.key - q.key).forEach((it, j) => {
      const off = (j - (list.length - 1) / 2) * step;
      if (it.end === 'A') it.r.offA = off; else it.r.offB = off;
    });
  }

  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const b of boxes.values()) {
    minX = Math.min(minX, b.l); minY = Math.min(minY, b.t);
    maxX = Math.max(maxX, b.r); maxY = Math.max(maxY, b.b);
  }
  if (!isFinite(minX)) { minX = 0; minY = 0; maxX = CW * 12; maxY = CH * 8; }
  const PAD = 44;
  const vx = Math.floor(minX - PAD), vy = Math.floor(minY - PAD);
  const vw = Math.ceil(maxX - minX + PAD * 2), vh = Math.ceil(maxY - minY + PAD * 2);

  const edgeSvg = routes.map((r) => {
    const [sx, sy] = port(r.a, r.sa, r.offA);
    const [tx, ty] = port(r.b, r.sb, r.offB);
    const [nax, nay] = NORMAL[r.sa];
    const [nbx, nby] = NORMAL[r.sb];
    const ex = tx + nbx * AL, ey = ty + nby * AL;
    const axis = r.sa === 'l' || r.sa === 'r' ? Math.abs(ex - sx) : Math.abs(ey - sy);
    const k = Math.max(26, axis * 0.5);
    const p = [sx, sy, sx + nax * k, sy + nay * k, ex + nbx * k, ey + nby * k, ex, ey];
    const dAttr = `M${f(p[0])},${f(p[1])} C${f(p[2])},${f(p[3])} ${f(p[4])},${f(p[5])} ${f(p[6])},${f(p[7])}`;
    const len = cubicLength(p);
    // Arrowhead points back along the target side's normal.
    const px = -nby, py = nbx;
    const arrow = `${f(tx)},${f(ty)} ${f(ex + px * AW)},${f(ey + py * AW)} ${f(ex - px * AW)},${f(ey - py * AW)}`;
    const [mx, my] = cubicAt(p, 0.5);
    const n = Math.max(1, Math.round(len / 150));
    const period = len / n;
    const label = r.e.label
      ? `<text class="diagram__edge-label" x="${f(mx)}" y="${f(my - 7)}" text-anchor="middle">${esc(r.e.label)}</text>`
      : '';
    const flow = r.e.flow
      ? `<path class="diagram__flow" d="${dAttr}" style="--period:${f(period)};--gap:${f(period - PACKET)};--dur:${(period / SPEED).toFixed(2)}s"/>`
      : '';
    return `<g class="diagram__edge${r.e.flow ? ' diagram__edge--flow' : ''}" data-edge="${r.i}" data-from="${esc(r.e.from)}" data-to="${esc(r.e.to)}" style="--i:${r.i};--len:${f(len + 1)}">
      <path class="diagram__line" d="${dAttr}"/>${flow}
      <polygon class="diagram__arrow" points="${arrow}"/>${label}
    </g>`;
  }).join('');

  const out = new Map<string, string[]>(), inc = new Map<string, string[]>();
  for (const e of edges) {
    (out.get(e.from) ?? out.set(e.from, []).get(e.from)!).push(boxes.get(e.to)!.n.label);
    (inc.get(e.to) ?? inc.set(e.to, []).get(e.to)!).push(boxes.get(e.from)!.n.label);
  }

  const nodeSvg = d.nodes.map((n, i) => {
    const b = boxes.get(n.id)!;
    const shift = n.kind === 'client' ? 12 : n.kind === 'queue' ? -12 : 0;
    const tx = b.cx + shift;
    // Cylinders lose height to the lid, so drop the text below the rim.
    const dy = n.kind === 'store' ? 5 : 0;
    const parts = [`${n.label}${n.sub ? `, ${n.sub}` : ''} (${KIND_LABEL[n.kind]})`];
    if (out.get(n.id)?.length) parts.push(`Sends to ${out.get(n.id)!.join(', ')}`);
    if (inc.get(n.id)?.length) parts.push(`Receives from ${inc.get(n.id)!.join(', ')}`);
    return `<g class="diagram__node diagram__node--${n.kind}" data-node="${esc(n.id)}" role="button" tabindex="0" aria-pressed="false" aria-label="${esc(parts.join('. '))}" style="--i:${i}">
      <g class="diagram__node-body">
        ${shape(n.kind, b.l, b.t, b.w, b.h)}
        <text class="diagram__label" x="${f(tx)}" y="${f(b.cy + dy + 6 - b.sub.length * 9)}" text-anchor="middle"${fit(n.label, LABEL_CH, b.inner)}>${esc(n.label)}</text>
        ${b.sub.map((line, j) => `<text class="diagram__sub" x="${f(tx)}" y="${f(b.cy + dy + 15 - (b.sub.length - 1) * 9 + j * 17)}" text-anchor="middle"${fit(line, SUB_CH, b.inner)}>${esc(line)}</text>`).join('')}
      </g>
    </g>`;
  }).join('');

  const kinds = (Object.keys(KIND_LABEL) as Kind[]).filter((k) => d.nodes.some((n) => n.kind === k));
  const hasFlow = edges.some((e) => e.flow);
  const legend = kinds.map((k) => `<li class="diagram__key"><svg viewBox="0 0 32 22" aria-hidden="true" focusable="false"><g class="diagram__node--${k}">${shape(k, 2, 2, 28, 18, true)}</g></svg>${esc(KIND_LABEL[k])}</li>`).join('')
    + (hasFlow ? `<li class="diagram__key diagram__key--flow"><svg viewBox="0 0 32 22" aria-hidden="true" focusable="false"><line class="diagram__line" x1="2" y1="11" x2="30" y2="11"/><line class="diagram__key-packet" x1="12" y1="11" x2="20" y2="11"/></svg>Live data flow</li>` : '');

  container.innerHTML = `
    <figure class="diagram" data-reveal aria-labelledby="${id}-cap">
      <div class="diagram__bar">
        <p class="diagram__hint" id="${id}-help">Hover or focus a component to trace its connections.</p>
        ${hasFlow ? `<button type="button" class="btn btn--ghost diagram__trace" aria-pressed="false" aria-describedby="${id}-status"><span class="diagram__trace-dot" aria-hidden="true"></span><span data-trace-label>Trace the flow</span></button>` : ''}
      </div>
      <div class="diagram__scroll" data-scroll>
        <svg class="diagram__svg" viewBox="${vx} ${vy} ${vw} ${vh}" role="group" aria-labelledby="${id}-cap" aria-describedby="${id}-help" style="--min-w:${Math.round(vw * 0.6)}px">
          <defs>
            <pattern id="${id}-grid" x="${CW / 2}" y="${CH / 2}" width="${CW}" height="${CH}" patternUnits="userSpaceOnUse">
              <path class="diagram__grid" d="M${CW / 2 - 4},${CH / 2} h8 M${CW / 2},${CH / 2 - 4} v8"/>
            </pattern>
          </defs>
          <rect x="${vx}" y="${vy}" width="${vw}" height="${vh}" fill="url(#${id}-grid)" aria-hidden="true"/>
          <g class="diagram__edges" aria-hidden="true">${edgeSvg}</g>
          <g class="diagram__nodes">${nodeSvg}</g>
        </svg>
      </div>
      <p class="diagram__scroll-hint" aria-hidden="true">Swipe to explore the diagram <span>→</span></p>
      <p class="diagram__status visually-hidden" id="${id}-status" aria-live="polite"></p>
      <div class="diagram__foot">
        <ul class="diagram__legend" aria-label="Legend">${legend}</ul>
        <figcaption class="diagram__caption" id="${id}-cap">${esc(d.caption)}</figcaption>
      </div>
    </figure>`;

  const fig = container.querySelector<HTMLElement>('.diagram')!;
  const scroller = fig.querySelector<HTMLElement>('[data-scroll]')!;
  const nodeEls = Array.from(fig.querySelectorAll<SVGGElement>('.diagram__node'));
  const edgeEls = Array.from(fig.querySelectorAll<SVGGElement>('.diagram__edge'));
  const status = fig.querySelector<HTMLElement>('.diagram__status')!;
  const traceBtn = fig.querySelector<HTMLButtonElement>('.diagram__trace');
  const byNode = new Map(nodeEls.map((el) => [el.dataset.node!, el]));

  let pinned: string | null = null;
  let tracing = false;
  let timer = 0;

  const clear = () => {
    fig.classList.remove('is-focusing', 'is-tracing');
    for (const el of [...nodeEls, ...edgeEls]) el.classList.remove('is-lit', 'is-current');
  };

  const light = (nodeId: string | null) => {
    if (tracing) return;
    clear();
    if (!nodeId) return;
    fig.classList.add('is-focusing');
    byNode.get(nodeId)?.classList.add('is-lit', 'is-current');
    for (const el of edgeEls) {
      if (el.dataset.from !== nodeId && el.dataset.to !== nodeId) continue;
      el.classList.add('is-lit');
      byNode.get(el.dataset.from!)?.classList.add('is-lit');
      byNode.get(el.dataset.to!)?.classList.add('is-lit');
    }
  };

  const setPinned = (nodeId: string | null) => {
    pinned = nodeId;
    nodeEls.forEach((el) => el.setAttribute('aria-pressed', String(el.dataset.node === nodeId)));
    light(nodeId);
  };

  for (const el of nodeEls) {
    const nid = el.dataset.node!;
    el.addEventListener('pointerenter', () => light(nid));
    el.addEventListener('pointerleave', () => light(pinned));
    el.addEventListener('focus', () => light(nid));
    el.addEventListener('blur', () => light(pinned));
    el.addEventListener('click', () => setPinned(pinned === nid ? null : nid));
    el.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        setPinned(pinned === nid ? null : nid);
      } else if (e.key === 'Escape' && pinned) {
        // Clear the pin first; a second Esc reaches the dialog.
        e.stopPropagation();
        e.preventDefault();
        setPinned(null);
      }
    });
  }

  const order = traceOrder(edges);
  const label = (i: number) => {
    const e = edges[i];
    return `${boxes.get(e.from)!.n.label} to ${boxes.get(e.to)!.n.label}${e.label ? `: ${e.label}` : ''}`;
  };

  const stopTrace = (announce = true) => {
    clearTimeout(timer);
    if (!tracing) return;
    tracing = false;
    traceBtn?.setAttribute('aria-pressed', 'false');
    const lbl = traceBtn?.querySelector('[data-trace-label]');
    if (lbl) lbl.textContent = 'Trace the flow';
    clear();
    light(pinned);
    if (announce) status.textContent = 'Trace stopped.';
  };

  const step = (k: number) => {
    if (k >= order.length) {
      status.textContent = 'End of the data path.';
      timer = window.setTimeout(() => stopTrace(false), TRACE_STEP_MS * 1.6);
      return;
    }
    edgeEls.forEach((el) => el.classList.remove('is-current'));
    nodeEls.forEach((el) => el.classList.remove('is-current'));
    const el = edgeEls[order[k]];
    el.classList.add('is-lit', 'is-current');
    byNode.get(el.dataset.from!)?.classList.add('is-lit');
    byNode.get(el.dataset.to!)?.classList.add('is-lit', 'is-current');
    status.textContent = `Step ${k + 1} of ${order.length}: ${label(order[k])}.`;
    timer = window.setTimeout(() => step(k + 1), TRACE_STEP_MS);
  };

  traceBtn?.addEventListener('click', () => {
    if (tracing) { stopTrace(); return; }
    clear();
    tracing = true;
    traceBtn.setAttribute('aria-pressed', 'true');
    traceBtn.querySelector('[data-trace-label]')!.textContent = 'Stop trace';
    fig.classList.add('is-focusing', 'is-tracing');
    step(0);
  });

  const measure = () => {
    const scrollable = scroller.scrollWidth > scroller.clientWidth + 2;
    fig.classList.toggle('is-scrollable', scrollable);
    if (scrollable) {
      scroller.setAttribute('tabindex', '0');
      scroller.setAttribute('role', 'region');
      scroller.setAttribute('aria-label', 'Architecture diagram, scrolls horizontally');
    } else {
      scroller.removeAttribute('tabindex');
      scroller.removeAttribute('role');
      scroller.removeAttribute('aria-label');
    }
  };
  let resizeRaf = 0;
  const onResize = () => {
    cancelAnimationFrame(resizeRaf);
    resizeRaf = requestAnimationFrame(measure);
  };
  addEventListener('resize', onResize, { passive: true });

  // Packets run only while the diagram is on screen. The motion layer adds
  // .is-in on first reveal; adding it here too covers a diagram that first
  // appears inside the dialog, after the motion layer has initialised.
  const unwatch = whenVisible(
    fig,
    () => {
      fig.classList.add('is-in', 'is-playing');
      measure();
    },
    () => {
      fig.classList.remove('is-playing');
      stopTrace(false);
    },
  );

  return () => {
    unwatch();
    clearTimeout(timer);
    cancelAnimationFrame(resizeRaf);
    removeEventListener('resize', onResize);
  };
}
