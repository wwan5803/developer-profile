import '../styles/sections/skills.css';
import type { Profile, SkillGroup } from '../data/types';
import { $, $$, esc } from '../ui/dom';
import { addFrame } from '../perf/loop';
import { whenVisible } from '../perf/visibility';
import { prefersReducedMotion } from '../perf/quality';

/**
 * Skills that belong together across groups. Names are matched loosely
 * (lowercase, alphanumerics only, prefix match), so "Next.js" matches "nextjs".
 * Every pair inside a cluster that exists in the profile becomes a faint cross-link.
 */
const AFFINITY: string[][] = [
  ['react', 'nextjs', 'typescript', 'javascript'],
  ['nodejs', 'express', 'nestjs', 'typescript'],
  ['playwright', 'cicd', 'jest', 'vitest', 'githubactions'],
  ['claude', 'aiagents', 'claudecode', 'llm', 'promptengineering'],
  ['python', 'fastapi', 'django'],
  ['aws', 'docker', 'terraform', 'kubernetes'],
  ['postgres', 'redis', 'sql', 'mongodb'],
  ['graphql', 'rest', 'openapi'],
];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const matches = (name: string, key: string) => {
  const n = norm(name);
  return n === key || n.startsWith(key);
};

interface SkNode {
  group: number;
  hub: boolean;
  name: string;
  label: string;
  level: number;
  years?: number;
  /** Base radius in CSS pixels before scale. */
  size: number;
  r: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Current spring target (overview or focus layout). */
  hx: number;
  hy: number;
  /** Direction of the label, away from the hub. */
  ca: number;
  sa: number;
  phase: number;
  alpha: number;
  target: number;
  neighbours: number[];
  /** Index of the matching list item, for list-to-canvas hover. */
  li: HTMLElement | null;
}

interface SkLink {
  a: number;
  b: number;
  cross: boolean;
}

const DASH = [2, 5];
const SOLID: number[] = [];
const HOLD_SECONDS = 3.5;

function pips(level: number): string {
  const lv = Math.max(0, Math.min(5, Math.round(level)));
  let out = '';
  for (let i = 1; i <= 5; i++) out += `<span${i <= lv ? ' class="is-on"' : ''}></span>`;
  return `<span class="skills__pips" role="img" aria-label="Level ${lv} of 5">${out}</span>`;
}

const yearsText = (y?: number) => (y ? `${y} yr${y === 1 ? '' : 's'}` : '');

export function mount(root: HTMLElement, profile: Profile): () => void {
  const groups: SkillGroup[] = profile.skills ?? [];
  const tone = (i: number) => (i % 2 === 0 ? 'volt' : 'flow');

  const listMarkup = groups
    .map(
      (g, gi) => `
      <section class="skills__group" data-group="${gi}" data-tone="${tone(gi)}" aria-labelledby="skills-group-${gi}">
        <h3 class="skills__group-title" id="skills-group-${gi}"><span class="skills__swatch" aria-hidden="true"></span>${esc(g.name)}</h3>
        <ul class="skills__items" role="list">
          ${g.skills
            .map(
              (s) => `
            <li class="skills__item">
              <span class="skills__name">${esc(s.name)}</span>
              ${pips(s.level)}
              <span class="skills__years">${s.years ? esc(yearsText(s.years)) : ''}</span>
            </li>`,
            )
            .join('')}
        </ul>
      </section>`,
    )
    .join('');

  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head" data-reveal>
        <p class="eyebrow"><span>05</span> Stack</p>
        <h2 class="section__title" id="stack-title">The toolkit, wired together</h2>
        <p class="section__lede">Each cluster is a subsystem I work in day to day. Node size shows depth; the faint traces show where tools lean on each other in real projects.</p>
      </header>
      ${
        groups.length
          ? `<div class="skills__layout">
        <div class="skills__stage" data-reveal>
          <div class="skills__filters" role="group" aria-label="Highlight a skill group on the circuit board">
            <button type="button" class="chip skills__chip" data-filter="-1" aria-pressed="true">All</button>
            ${groups
              .map(
                (g, gi) =>
                  `<button type="button" class="chip skills__chip" data-filter="${gi}" data-tone="${tone(gi)}" aria-pressed="false">${esc(g.name)}</button>`,
              )
              .join('')}
          </div>
          <div class="skills__board">
            <canvas class="skills__canvas" aria-hidden="true"></canvas>
            <div class="skills__tip" aria-hidden="true"></div>
          </div>
          <p class="skills__hint" aria-hidden="true">Hover a node to trace its links. Pick a group to isolate it.</p>
        </div>
        <div class="skills__list" data-reveal="stagger">${listMarkup}</div>
      </div>`
          : `<p class="skills__empty">Skills are being catalogued.</p>`
      }
    </div>`;

  if (!groups.length) return () => {};

  const canvas = $<HTMLCanvasElement>('.skills__canvas', root)!;
  const board = $<HTMLElement>('.skills__board', root)!;
  const tip = $<HTMLElement>('.skills__tip', root)!;
  const chips = $$<HTMLButtonElement>('.skills__chip', root);
  const groupEls = $$<HTMLElement>('.skills__group', root);
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    board.hidden = true;
    return () => {};
  }

  // ---- Colours and fonts from the design tokens ----
  const cs = getComputedStyle(root);
  const tok = (name: string, fallback: string) => cs.getPropertyValue(name).trim() || fallback;
  const fg = cs.color;
  const C = {
    volt: tok('--volt', fg),
    flow: tok('--flow', fg),
    heat: tok('--heat', fg),
    ink: tok('--ink', fg),
    dim: tok('--ink-dim', fg),
    faint: tok('--ink-faint', tok('--ink-dim', fg)),
    line: tok('--line', fg),
    lineStrong: tok('--line-strong', tok('--line', fg)),
    bg: tok('--bg', 'transparent'),
  };
  const mono = tok('--font-mono', '"JetBrains Mono", ui-monospace, monospace');
  const groupColour = (gi: number) => (gi % 2 === 0 ? C.volt : C.flow);

  // ---- Build the graph once ----
  const nodes: SkNode[] = [];
  const links: SkLink[] = [];
  const hubIndex: number[] = [];
  const listItems = $$<HTMLElement>('.skills__item', root);
  let liCursor = 0;

  const makeNode = (p: Partial<SkNode> & Pick<SkNode, 'group' | 'hub' | 'name' | 'level' | 'size'>): SkNode => ({
    label: p.hub ? p.name.toUpperCase() : p.name,
    r: p.size,
    x: 0, y: 0, vx: 0, vy: 0, hx: 0, hy: 0, ca: 1, sa: 0,
    phase: Math.random() * Math.PI * 2,
    alpha: 1, target: 1,
    neighbours: [],
    li: null,
    ...p,
  });

  groups.forEach((g, gi) => {
    const hub = nodes.length;
    hubIndex.push(hub);
    nodes.push(makeNode({ group: gi, hub: true, name: g.name, level: 5, size: 7 }));
    for (const s of g.skills) {
      const idx = nodes.length;
      const lv = Math.max(1, Math.min(5, s.level || 1));
      nodes.push(makeNode({ group: gi, hub: false, name: s.name, level: lv, years: s.years, size: 2.2 + lv * 1.25 }));
      nodes[idx].li = listItems[liCursor++] ?? null;
      if (nodes[idx].li) nodes[idx].li!.dataset.node = String(idx);
      links.push({ a: hub, b: idx, cross: false });
      nodes[hub].neighbours.push(idx);
      nodes[idx].neighbours.push(hub);
    }
  });

  const seen = new Set<string>();
  for (const cluster of AFFINITY) {
    const members: number[] = [];
    nodes.forEach((n, i) => {
      if (!n.hub && cluster.some((k) => matches(n.name, k))) members.push(i);
    });
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = members[i];
        const b = members[j];
        // Same-group pairs already share a hub, so only link across groups.
        if (nodes[a].group === nodes[b].group) continue;
        const key = a < b ? `${a}-${b}` : `${b}-${a}`;
        if (seen.has(key)) continue;
        seen.add(key);
        links.push({ a, b, cross: true });
        nodes[a].neighbours.push(b);
        nodes[b].neighbours.push(a);
      }
    }
  }

  // ---- State ----
  const reduced = prefersReducedMotion();
  let W = 0;
  let H = 0;
  let dpr = 1;
  let scale = 1;
  const core = { x: 0, y: 0, alpha: 1 };
  let filter = -1;
  let hover = -1;
  let showAllLabels = false;
  let fontHub = '';
  let fontSat = '';
  let fontSatFocus = '';
  let laidOut = false;
  let visible = false;
  let stopLoop: (() => void) | null = null;
  let wakeAt = -1;
  let energy = 0;
  let px = -1e4;
  let py = -1e4;
  let pointerInside = false;

  // ---- Layout: computes spring targets; runs on resize and filter changes only ----
  function layout() {
    const cx = W / 2;
    const cy = H / 2;
    const G = groups.length;
    const minSide = Math.min(W, H);
    scale = Math.max(0.65, Math.min(1.25, minSide / 460));
    showAllLabels = W >= 820;
    fontHub = `600 ${Math.round(10.5 * Math.max(scale, 0.85))}px ${mono}`;
    fontSat = `400 ${Math.round(10.5 * Math.max(scale, 0.9))}px ${mono}`;
    fontSatFocus = `500 ${Math.round(12 * Math.max(scale, 0.9))}px ${mono}`;

    const R = Math.max(30, Math.min(minSide * 0.15, W / (G + 1.5)));
    const rx = G === 1 ? 0 : Math.max(0, W / 2 - R * 1.45 - 14);
    const ry = G === 1 ? 0 : Math.max(0, H / 2 - R * 1.45 - 14);
    const offset = G % 2 === 0 ? Math.PI / G : 0;

    for (let gi = 0; gi < G; gi++) {
      const hub = nodes[hubIndex[gi]];
      const ang = -Math.PI / 2 + offset + (gi * Math.PI * 2) / G;
      const ox = cx + Math.cos(ang) * rx;
      const oy = cy + Math.sin(ang) * ry;
      const sats = hub.neighbours.filter((i) => !nodes[i].hub && nodes[i].group === gi);
      const n = sats.length;
      const focus = filter === gi;
      const hx = focus ? cx : filter >= 0 ? cx + (ox - cx) * 1.7 : ox;
      const hy = focus ? cy : filter >= 0 ? cy + (oy - cy) * 1.7 : oy;
      hub.hx = hx;
      hub.hy = hy;
      hub.r = hub.size * scale * (focus ? 1.5 : 1);
      // Satellites fan out starting from the side facing away from the centre.
      const base = G === 1 ? -Math.PI / 2 : ang;
      const ring = focus ? Math.min(W * 0.36, H * 0.38) : R;
      for (let k = 0; k < n; k++) {
        const s = nodes[sats[k]];
        const a = base + (k * Math.PI * 2) / Math.max(n, 1);
        const stagger = n > 8 && k % 2 ? (focus ? 0.68 : 1.32) : 1;
        s.ca = Math.cos(a);
        s.sa = Math.sin(a);
        s.hx = hx + s.ca * ring * stagger;
        s.hy = hy + s.sa * ring * stagger;
        s.r = s.size * scale * (focus ? 1.35 : 1);
      }
    }
    core.x = cx;
    core.y = cy;
    if (!laidOut || reduced) {
      for (const nd of nodes) {
        nd.x = nd.hx;
        nd.y = nd.hy;
        nd.vx = nd.vy = 0;
      }
      laidOut = true;
    }
  }

  function updateTargets() {
    const focusGroup = filter >= 0 ? filter : hover >= 0 ? nodes[hover].group : -1;
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      let t = 1;
      if (focusGroup >= 0 && nd.group !== focusGroup) t = filter >= 0 ? 0.07 : 0.22;
      if (hover >= 0 && i !== hover && nodes[hover].neighbours.indexOf(i) >= 0 && t < 0.85) t = 0.85;
      nd.target = t;
      if (reduced) nd.alpha = t;
    }
  }

  // ---- Drawing (no allocations) ----
  function draw() {
    ctx!.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx!.clearRect(0, 0, W, H);
    const c = ctx!;
    const hn = hover >= 0 ? nodes[hover] : null;
    const coreAlpha = filter >= 0 ? 0 : 1;
    core.alpha += (coreAlpha - core.alpha) * (reduced ? 1 : 0.12);

    // Core bus: faint traces from the centre to each hub, like a backplane.
    if (core.alpha > 0.01) {
      c.lineWidth = 1;
      c.strokeStyle = C.lineStrong;
      c.setLineDash(SOLID);
      for (let gi = 0; gi < hubIndex.length; gi++) {
        const h = nodes[hubIndex[gi]];
        c.globalAlpha = core.alpha * h.alpha * 0.8;
        c.beginPath();
        // Orthogonal "circuit" routing: horizontal then vertical.
        c.moveTo(core.x, core.y);
        c.lineTo(h.x, core.y);
        c.lineTo(h.x, h.y);
        c.stroke();
      }
      c.globalAlpha = core.alpha;
      c.fillStyle = C.bg;
      c.strokeStyle = C.volt;
      c.lineWidth = 1.5;
      c.beginPath();
      c.arc(core.x, core.y, 5 * scale, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    // Links.
    for (let i = 0; i < links.length; i++) {
      const l = links[i];
      const a = nodes[l.a];
      const b = nodes[l.b];
      const touches = hn !== null && (l.a === hover || l.b === hover);
      let alpha = Math.min(a.alpha, b.alpha);
      if (l.cross) {
        alpha *= touches ? 0.95 : hn ? 0.15 : 0.3;
        c.setLineDash(touches ? SOLID : DASH);
        c.strokeStyle = touches ? C.heat : C.dim;
        c.lineWidth = touches ? 1.25 : 1;
      } else {
        alpha *= touches ? 1 : 0.55;
        c.setLineDash(SOLID);
        c.strokeStyle = touches ? groupColour(a.group) : C.lineStrong;
        c.lineWidth = touches ? 1.5 : 1;
      }
      if (alpha < 0.01) continue;
      c.globalAlpha = alpha;
      c.beginPath();
      c.moveTo(a.x, a.y);
      if (l.cross) {
        // Gentle arc so cross-links read as separate from hub traces.
        const mx = (a.x + b.x) / 2 + (b.y - a.y) * 0.15;
        const my = (a.y + b.y) / 2 - (b.x - a.x) * 0.15;
        c.quadraticCurveTo(mx, my, b.x, b.y);
      } else {
        c.lineTo(b.x, b.y);
      }
      c.stroke();
    }
    c.setLineDash(SOLID);

    // Nodes and labels.
    c.textBaseline = 'middle';
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      if (nd.alpha < 0.01) continue;
      const col = groupColour(nd.group);
      const isHover = i === hover;
      c.globalAlpha = nd.alpha;
      if (nd.hub) {
        c.globalAlpha = nd.alpha * 0.14;
        c.fillStyle = col;
        c.beginPath();
        c.arc(nd.x, nd.y, nd.r * 2.4, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = nd.alpha;
        c.fillStyle = C.bg;
        c.strokeStyle = col;
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(nd.x, nd.y, nd.r, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.fillStyle = col;
        c.beginPath();
        c.arc(nd.x, nd.y, nd.r * 0.45, 0, Math.PI * 2);
        c.fill();
        c.font = fontHub;
        c.textAlign = 'center';
        c.fillStyle = isHover || filter === nd.group ? col : C.ink;
        c.fillText(nd.label, nd.x, nd.y + nd.r + 13 * scale);
      } else {
        c.fillStyle = col;
        c.beginPath();
        c.arc(nd.x, nd.y, isHover ? nd.r * 1.35 : nd.r, 0, Math.PI * 2);
        c.fill();
        if (isHover) {
          c.strokeStyle = C.ink;
          c.lineWidth = 1;
          c.beginPath();
          c.arc(nd.x, nd.y, nd.r * 1.35 + 4, 0, Math.PI * 2);
          c.stroke();
        }
        const focused = filter === nd.group || (hn !== null && hn.group === nd.group);
        if (focused || showAllLabels || isHover) {
          c.font = filter === nd.group ? fontSatFocus : fontSat;
          c.fillStyle = isHover ? C.ink : focused ? C.ink : C.dim;
          c.textAlign = nd.ca > 0.25 ? 'left' : nd.ca < -0.25 ? 'right' : 'center';
          const off = nd.r + 6;
          const dy = Math.abs(nd.ca) <= 0.25 ? (nd.sa > 0 ? 8 : -8) : 0;
          c.fillText(nd.label, nd.x + nd.ca * off, nd.y + nd.sa * off + dy);
        }
      }
    }
    c.globalAlpha = 1;
  }

  // ---- Simulation ----
  function frame(t: number, dt: number) {
    if (wakeAt < 0) wakeAt = t;
    const want = pointerInside || t - wakeAt < HOLD_SECONDS ? 1 : 0;
    energy += (want - energy) * Math.min(1, dt * 1.6);
    if (want === 0 && energy < 0.003) energy = 0;

    const k = 30;
    const damp = 6.5;
    const amp = 5 * scale * energy;
    const ease = Math.min(1, dt * 7);
    let restless = energy > 0 || pointerInside;

    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      const tx = nd.hx + (amp ? Math.sin(t * 0.7 + nd.phase) * amp * (nd.hub ? 0.4 : 1) : 0);
      const ty = nd.hy + (amp ? Math.cos(t * 0.55 + nd.phase * 1.3) * amp * (nd.hub ? 0.4 : 1) : 0);
      let ax = (tx - nd.x) * k - nd.vx * damp;
      let ay = (ty - nd.y) * k - nd.vy * damp;
      if (pointerInside) {
        // The pointer behaves like a small charge that nudges nodes aside.
        const dx = nd.x - px;
        const dy = nd.y - py;
        const d2 = dx * dx + dy * dy;
        const reach = 80 * scale;
        if (d2 < reach * reach && d2 > 1) {
          const d = Math.sqrt(d2);
          const f = (1 - d / reach) * 900 * (nd.hub ? 0.3 : 1) * (i === hover ? 0 : 1);
          ax += (dx / d) * f;
          ay += (dy / d) * f;
        }
      }
      nd.vx += ax * dt;
      nd.vy += ay * dt;
      nd.x += nd.vx * dt;
      nd.y += nd.vy * dt;
      nd.alpha += (nd.target - nd.alpha) * ease;
      if (
        !restless &&
        (Math.abs(nd.vx) > 0.4 ||
          Math.abs(nd.vy) > 0.4 ||
          Math.abs(nd.x - nd.hx) > 0.08 ||
          Math.abs(nd.y - nd.hy) > 0.08 ||
          Math.abs(nd.alpha - nd.target) > 0.004)
      ) {
        restless = true;
      }
    }
    draw();
    if (!restless) {
      // Settled: snap exactly to rest, draw once more, and leave the loop.
      for (let i = 0; i < nodes.length; i++) {
        const nd = nodes[i];
        nd.x = nd.hx;
        nd.y = nd.hy;
        nd.vx = nd.vy = 0;
        nd.alpha = nd.target;
      }
      core.alpha = filter >= 0 ? 0 : 1;
      draw();
      sleep();
    }
  }

  function sleep() {
    if (stopLoop) {
      stopLoop();
      stopLoop = null;
    }
  }

  function wake() {
    if (reduced) {
      draw();
      return;
    }
    wakeAt = -1;
    if (!stopLoop && visible && W > 0) stopLoop = addFrame(frame);
  }

  // ---- Sizing ----
  function resize() {
    const rect = board.getBoundingClientRect();
    const w = Math.round(rect.width);
    const h = Math.round(rect.height);
    if (!w || !h || (w === W && h === H)) return;
    W = w;
    H = h;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    layout();
    updateTargets();
    draw();
    wake();
  }
  const ro = new ResizeObserver(resize);
  ro.observe(board);

  const unwatch = whenVisible(
    board,
    () => {
      visible = true;
      wake();
    },
    () => {
      visible = false;
      sleep();
    },
  );

  // ---- Tooltip ----
  function showTip(i: number) {
    if (i < 0) {
      tip.classList.remove('is-on');
      return;
    }
    const nd = nodes[i];
    const g = groups[nd.group];
    tip.dataset.tone = tone(nd.group);
    tip.innerHTML = nd.hub
      ? `<strong class="skills__tip-name">${esc(g.name)}</strong><span class="skills__tip-meta">${g.skills.length} skill${g.skills.length === 1 ? '' : 's'}</span>`
      : `<strong class="skills__tip-name">${esc(nd.name)}</strong>${pips(nd.level)}<span class="skills__tip-meta">${esc(
          [g.name, yearsText(nd.years)].filter(Boolean).join(' · '),
        )}</span>`;
    const tw = tip.offsetWidth;
    const x = Math.max(tw / 2 + 6, Math.min(W - tw / 2 - 6, nd.x));
    const below = nd.y < 70;
    tip.style.transform = `translate(${x.toFixed(1)}px, ${nd.y.toFixed(1)}px) translate(-50%, ${below ? `${nd.r + 12}px` : `calc(-100% - ${nd.r + 12}px)`})`;
    tip.classList.add('is-on');
  }

  function setHover(i: number) {
    if (i === hover) return;
    hover = i;
    for (const li of listItems) li.classList.toggle('is-hot', i >= 0 && li === nodes[i].li);
    updateTargets();
    showTip(i);
    wake();
  }

  function pick(x: number, y: number): number {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const nd = nodes[i];
      if (nd.alpha < 0.3) continue;
      const dx = nd.x - x;
      const dy = nd.y - y;
      const d2 = dx * dx + dy * dy;
      const hit = nd.r + 9;
      if (d2 < hit * hit && d2 < bestD) {
        bestD = d2;
        best = i;
      }
    }
    return best;
  }

  const local = (e: PointerEvent) => {
    const r = canvas.getBoundingClientRect();
    px = e.clientX - r.left;
    py = e.clientY - r.top;
  };

  const onMove = (e: PointerEvent) => {
    local(e);
    pointerInside = e.pointerType === 'mouse' && !reduced;
    setHover(pick(px, py));
    if (hover >= 0) showTip(hover);
    wake();
  };
  const onLeave = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return;
    pointerInside = false;
    px = py = -1e4;
    setHover(-1);
    wake();
  };
  const onDown = (e: PointerEvent) => {
    local(e);
    const i = pick(px, py);
    if (i >= 0 && nodes[i].hub) {
      setFilter(filter === nodes[i].group ? -1 : nodes[i].group);
      return;
    }
    setHover(i);
  };

  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);

  // ---- Filters ----
  function setFilter(gi: number) {
    filter = gi;
    for (const chip of chips) chip.setAttribute('aria-pressed', String(Number(chip.dataset.filter) === gi));
    for (const el of groupEls) el.classList.toggle('is-dim', gi >= 0 && Number(el.dataset.group) !== gi);
    hover = -1;
    showTip(-1);
    if (W) layout();
    updateTargets();
    wake();
  }
  const onChip = (e: Event) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('.skills__chip');
    if (!btn) return;
    const gi = Number(btn.dataset.filter);
    setFilter(gi === filter ? -1 : gi);
  };
  const filters = $<HTMLElement>('.skills__filters', root)!;
  filters.addEventListener('click', onChip);

  // ---- List -> canvas hover ----
  const list = $<HTMLElement>('.skills__list', root)!;
  const onListOver = (e: Event) => {
    const li = (e.target as HTMLElement).closest<HTMLElement>('.skills__item');
    if (li?.dataset.node) setHover(Number(li.dataset.node));
  };
  const onListOut = (e: PointerEvent) => {
    const to = e.relatedTarget as Node | null;
    if (!to || !list.contains(to)) setHover(-1);
  };
  list.addEventListener('pointerover', onListOver);
  list.addEventListener('pointerout', onListOut);

  resize();

  return () => {
    sleep();
    ro.disconnect();
    unwatch();
    canvas.removeEventListener('pointermove', onMove);
    canvas.removeEventListener('pointerleave', onLeave);
    canvas.removeEventListener('pointerdown', onDown);
    filters.removeEventListener('click', onChip);
    list.removeEventListener('pointerover', onListOver);
    list.removeEventListener('pointerout', onListOut);
  };
}
