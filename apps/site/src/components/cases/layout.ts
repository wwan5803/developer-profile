// Geometry for the architecture diagrams: where each box sits, how each edge
// curves between them, and the order "Trace the flow" walks. Pure functions of
// the profile data, so the build renders the SVG and the browser only adds state.
import type { CaseStudy, DiagramEdge, DiagramNode } from '@profile/shared/types';

export type Diagram = CaseStudy['diagram'];
export type Kind = DiagramNode['kind'];
type Side = 'l' | 'r' | 't' | 'b';

/** One grid cell of the 12 x 8 board, in viewBox units. */
export const CW = 120;
export const CH = 100;
const NH = 62;
/** Arrowhead length and half-width. */
const AL = 9;
const AW = 5;
/** Packet length and travel speed (viewBox units per second) for flow edges. */
const PACKET = 10;
const SPEED = 120;
/** Approximate advance widths of the mono label and sub-label fonts (17px and 13px). */
export const LABEL_CH = 10.3;
export const SUB_CH = 7.9;
const MAX_W = 280;
const PAD = 44;

export const KIND_LABEL: Record<Kind, string> = {
  client: 'Client / device',
  service: 'Service',
  agent: 'Agent / worker',
  queue: 'Queue / stream',
  store: 'Data store',
  external: 'External system',
};

const NORMAL: Record<Side, [number, number]> = { l: [-1, 0], r: [1, 0], t: [0, -1], b: [0, 1] };
const horizontal = (s: Side) => s === 'l' || s === 'r';

/** SVG number formatting: one decimal place. */
export const f = (n: number) => n.toFixed(1);

/** A node's outline: centre, size and edges (left, right, top, bottom). */
export interface Box {
  n: DiagramNode;
  cx: number;
  cy: number;
  w: number;
  h: number;
  l: number;
  r: number;
  t: number;
  b: number;
  /** Sub-label lines after wrapping, and the width text may occupy. */
  sub: string[];
  inner: number;
  /** What a screen reader hears: name, kind and connections. */
  aria: string;
}

interface Edge {
  e: DiagramEdge;
  /** Path data, arrowhead points and the label's anchor. */
  d: string;
  arrow: string;
  mid: [number, number];
  len: number;
  /** Dash period of the flow packets. */
  period: number;
}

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

function box(n: DiagramNode): Omit<Box, 'aria'> {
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

/** Picks the facing sides of two boxes: horizontal when the horizontal gap dominates. */
function sides(a: Box, b: Box): [Side, Side] {
  const gx = Math.abs(b.cx - a.cx) - (a.w + b.w) / 2;
  const gy = Math.abs(b.cy - a.cy) - (a.h + b.h) / 2;
  if (gx >= gy) return b.cx >= a.cx ? ['r', 'l'] : ['l', 'r'];
  return b.cy >= a.cy ? ['b', 't'] : ['t', 'b'];
}

function port(bx: Box, side: Side, off: number): [number, number] {
  if (horizontal(side)) {
    // Hexagon flanks slope inwards, so pull the port in to meet the outline.
    const inset = bx.n.kind === 'agent' ? (Math.min(16, bx.h * 0.3) * Math.abs(off)) / (bx.h / 2) : 0;
    return [side === 'r' ? bx.r - inset : bx.l + inset, bx.cy + off];
  }
  return [bx.cx + off, side === 'b' ? bx.b : bx.t];
}

function cubicAt(p: number[], t: number): [number, number] {
  const u = 1 - t;
  const k0 = u * u * u,
    k1 = 3 * u * u * t,
    k2 = 3 * u * t * t,
    k3 = t * t * t;
  return [k0 * p[0] + k1 * p[2] + k2 * p[4] + k3 * p[6], k0 * p[1] + k1 * p[3] + k2 * p[5] + k3 * p[7]];
}

function cubicLength(p: number[]): number {
  let len = 0;
  let [px, py] = cubicAt(p, 0);
  for (let s = 1; s <= 24; s++) {
    const [x, y] = cubicAt(p, s / 24);
    len += Math.hypot(x - px, y - py);
    [px, py] = [x, y];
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
  flow.forEach((x) => {
    if (!seen.has(x.i)) order.push(x.i);
  });
  return order;
}

/** Lays out a diagram: boxes, routed edges, the viewBox and the trace order. */
export function layout(d: Diagram) {
  const raw = new Map(d.nodes.map((n) => [n.id, box(n)]));
  const edges = d.edges.filter((e) => raw.has(e.from) && raw.has(e.to));
  const label = (id: string) => raw.get(id)!.n.label;

  const boxes = new Map<string, Box>(
    [...raw].map(([id, b]) => {
      const n = b.n;
      const parts = [`${n.label}${n.sub ? `, ${n.sub}` : ''} (${KIND_LABEL[n.kind]})`];
      const out = edges.filter((e) => e.from === id).map((e) => label(e.to));
      const inc = edges.filter((e) => e.to === id).map((e) => label(e.from));
      if (out.length) parts.push(`Sends to ${out.join(', ')}`);
      if (inc.length) parts.push(`Receives from ${inc.join(', ')}`);
      return [id, { ...b, aria: parts.join('. ') }];
    }),
  );

  // Route every edge, then spread the ports that share a node side.
  const routes = edges.map((e, i) => {
    const a = boxes.get(e.from)!,
      b = boxes.get(e.to)!;
    const [sa, sb] = sides(a, b);
    return { e, i, a, b, sa, sb, offA: 0, offB: 0 };
  });
  type End = { r: (typeof routes)[number]; end: 'A' | 'B'; key: number };
  const groups = new Map<string, { self: Box; side: Side; list: End[] }>();
  for (const r of routes) {
    for (const end of ['A', 'B'] as const) {
      const [self, other, side] = end === 'A' ? [r.a, r.b, r.sa] : [r.b, r.a, r.sb];
      const k = `${self.n.id}:${side}`;
      if (!groups.has(k)) groups.set(k, { self, side, list: [] });
      groups.get(k)!.list.push({ r, end, key: (horizontal(side) ? other.cy : other.cx) + r.i * 0.01 });
    }
  }
  for (const { self, side, list } of groups.values()) {
    const span = (horizontal(side) ? self.h : self.w) * 0.6;
    const step = list.length > 1 ? Math.min(horizontal(side) ? 16 : 28, span / (list.length - 1)) : 0;
    list
      .sort((p, q) => p.key - q.key)
      .forEach((it, j) => {
        const off = (j - (list.length - 1) / 2) * step;
        if (it.end === 'A') it.r.offA = off;
        else it.r.offB = off;
      });
  }

  const all = [...boxes.values()];
  const minX = Math.min(...all.map((b) => b.l)),
    minY = Math.min(...all.map((b) => b.t));
  const maxX = Math.max(...all.map((b) => b.r)),
    maxY = Math.max(...all.map((b) => b.b));
  const view = {
    x: Math.floor(minX - PAD),
    y: Math.floor(minY - PAD),
    w: Math.ceil(maxX - minX + PAD * 2),
    h: Math.ceil(maxY - minY + PAD * 2),
  };

  const routed: Edge[] = routes.map((r) => {
    const [sx, sy] = port(r.a, r.sa, r.offA);
    const [tx, ty] = port(r.b, r.sb, r.offB);
    const [nax, nay] = NORMAL[r.sa];
    const [nbx, nby] = NORMAL[r.sb];
    const ex = tx + nbx * AL,
      ey = ty + nby * AL;
    const axis = horizontal(r.sa) ? Math.abs(ex - sx) : Math.abs(ey - sy);
    const k = Math.max(26, axis * 0.5);
    const p = [sx, sy, sx + nax * k, sy + nay * k, ex + nbx * k, ey + nby * k, ex, ey];
    const len = cubicLength(p);
    // Arrowhead points back along the target side's normal.
    const px = -nby,
      py = nbx;
    return {
      e: r.e,
      d: `M${f(p[0])},${f(p[1])} C${f(p[2])},${f(p[3])} ${f(p[4])},${f(p[5])} ${f(p[6])},${f(p[7])}`,
      arrow: `${f(tx)},${f(ty)} ${f(ex + px * AW)},${f(ey + py * AW)} ${f(ex - px * AW)},${f(ey - py * AW)}`,
      mid: cubicAt(p, 0.5),
      len,
      period: len / Math.max(1, Math.round(len / 150)),
    };
  });

  return {
    boxes,
    edges: routed,
    view,
    order: traceOrder(edges),
    kinds: (Object.keys(KIND_LABEL) as Kind[]).filter((k) => d.nodes.some((n) => n.kind === k)),
    hasFlow: edges.some((e) => e.flow),
    /** "A to B: label", for the trace announcements. */
    describe: (e: DiagramEdge) => `${label(e.from)} to ${label(e.to)}${e.label ? `: ${e.label}` : ''}`,
  };
}

/** CSS variables that time a flow edge's packets. */
export const packetVars = (period: number) => ({
  '--period': f(period),
  '--gap': f(period - PACKET),
  '--dur': `${(period / SPEED).toFixed(2)}s`,
});
