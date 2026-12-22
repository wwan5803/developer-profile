// The career timeline's data: each role placed in time, coloured by era and
// laid out on the power line. Dates are absolute month counts (year * 12 + month).
import { fmtMonth, pad2 } from '@profile/shared/dom';
import type { Role } from '@profile/shared/types';

export const ERA_LABEL = {
  early: 'Early career',
  frontend: 'Frontend',
  fullstack: 'Full-stack',
  lead: 'Lead',
} as const;
export type Era = keyof typeof ERA_LABEL;

/** The y position of the main line and the parallel wire, in % of the track's height. */
export const LANE_Y = [44, 18] as const;

interface Item {
  role: Role;
  /** Position in chronological (oldest-first) order. */
  idx: number;
  /** First and last month; `e` is inclusive. */
  s: number;
  e: number;
  months: number;
  era: Era;
  lane: 0 | 1;
  /** The id of the role's list item, which a station controls. */
  dom: string;
}

const toMonths = (ym: string) => {
  const [y, m] = ym.split('-').map(Number);
  return y * 12 + ((m || 1) - 1);
};
export const nowMonths = (d = new Date()) => d.getFullYear() * 12 + d.getMonth();
export const ymOf = (abs: number) => `${Math.floor(abs / 12)}-${pad2((abs % 12) + 1)}`;
export const monthLabel = (abs: number) => fmtMonth(ymOf(abs));

/** "2y 7m", "2y" or "7m". */
export function dur(months: number): string {
  const y = Math.floor(months / 12);
  const m = months % 12;
  return y && m ? `${y}y ${m}m` : y ? `${y}y` : `${m}m`;
}

/** "2 years 7 months", for the title and screen readers. */
export function durLong(months: number): string {
  const part = (n: number, w: string) => (n ? `${n} ${w}${n === 1 ? '' : 's'}` : '');
  return [part(Math.floor(months / 12), 'year'), part(months % 12, 'month')].filter(Boolean).join(' ') || '1 month';
}

/**
 * Colour family for a role. Explicit titles win; otherwise the first two years
 * are "early", senior roles late in the career read as "lead", and the rest
 * fall back to their place in the career.
 */
function eraOf(r: Role, idx: number, n: number, sinceFirst: number): Era {
  const t = r.title.toLowerCase();
  const q = n <= 1 ? 1 : idx / (n - 1);
  if (/\b(lead|principal|head|staff|manager|architect|cto)\b/.test(t)) return 'lead';
  if (/front[\s-]?end|\bui\b/.test(t)) return 'frontend';
  if (sinceFirst < 24) return 'early';
  if (/\bsenior\b/.test(t) && q >= 0.6) return 'lead';
  if (/full[\s-]?stack|back[\s-]?end|platform|software engineer/.test(t)) return 'fullstack';
  return q < 0.25 ? 'early' : q < 0.5 ? 'frontend' : q < 0.8 ? 'fullstack' : 'lead';
}

/** Whole years from the first role to the end of the line, for the heading. */
export const yearsOnLine = (first: number, t1: number) => Math.max(1, Math.round((t1 - first) / 12));

/** The roles, oldest first, and the span of months the line covers: t0 (a January) up to t1. */
export function buildTimeline(roles: Role[], now = nowMonths()) {
  const chrono = roles
    .map((role) => {
      const s = toMonths(role.start);
      return { role, s, e: Math.max(s, role.end ? toMonths(role.end) : now) };
    })
    .sort((a, b) => a.s - b.s || a.e - b.e);

  let lane0End = -Infinity;
  const items: Item[] = chrono.map(({ role, s, e }, idx) => {
    // A role that overlaps the one on the main line rides a parallel wire.
    // A month or two of handover between jobs stays on the main line.
    const lane = s < lane0End - 1 ? 1 : 0;
    if (lane === 0) lane0End = Math.max(lane0End, e);
    const era = eraOf(role, idx, chrono.length, s - chrono[0].s);
    return { role, idx, s, e, months: e - s + 1, era, lane, dom: `role-${role.id.replace(/[^a-z0-9_-]+/gi, '-')}` };
  });

  const t0 = Math.floor(items[0].s / 12) * 12;
  const t1 = Math.max(now + 1, ...items.map((it) => it.e + 1));
  return { items, t0, t1, totalYears: yearsOnLine(items[0].s, t1) };
}

/** Whether a station is near the live end, where its label hangs to the left. */
export const isEnd = (s: number, t0: number, t1: number) => (s - t0) / (t1 - t0) > 0.9;

export type Segment = Pick<Item, 's' | 'e' | 'lane' | 'era'>;

/**
 * The power line's SVG paths, in a box that is (t1 - t0) months wide and 100
 * high and stretches to the track. `live` draws only the charged segments.
 */
export function wireMarkup(items: Segment[], t0: number, live: boolean): string {
  let out = '';
  let lastEnd: number | undefined;
  for (const { s, e, lane, era } of items) {
    const [x1, x2, y] = [s - t0, e + 1 - t0, LANE_Y[lane]];
    if (lane === 0) {
      if (!live && lastEnd !== undefined && s > lastEnd + 1)
        out += `<path class="timeline__gap" d="M${lastEnd + 1 - t0} ${y}H${x1}"/>`;
      lastEnd = Math.max(lastEnd ?? e, e);
    } else if (!live) {
      // Drop lines tie the parallel wire back to the main line.
      out += `<path class="timeline__drop" d="M${x1} ${LANE_Y[0]}V${y}M${x2} ${LANE_Y[0]}V${y}"/>`;
    }
    out += `<path class="timeline__seg" data-era="${era}" d="M${x1} ${y}Q${(x1 + x2) / 2} ${y + 7} ${x2} ${y}"/>`;
  }
  return out;
}
