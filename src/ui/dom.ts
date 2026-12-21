const ESC: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapes text for safe insertion into an HTML string. */
export const esc = (s: string | number): string => String(s).replace(/[&<>"']/g, (c) => ESC[c]);

/** Zero-pads a number to two digits: 3 → "03". */
export const pad2 = (n: number): string => String(n).padStart(2, '0');

/** Builds an element from an HTML string. */
export function html<T extends Element = HTMLElement>(markup: string): T {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstElementChild as T;
}

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  root.querySelector<T>(sel);
export const $$ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) =>
  Array.from(root.querySelectorAll<T>(sel));

/** Formats YYYY-MM as "Mon YYYY"; null renders as "Present". */
export function fmtMonth(ym: string | null): string {
  if (!ym) return 'Present';
  const [y, m] = ym.split('-').map(Number);
  return new Date(y, (m || 1) - 1).toLocaleString('en-AU', { month: 'short', year: 'numeric' });
}

/**
 * The in-page link (href="#…") a plain left click landed on, or null. Clicks
 * with a modifier key are left alone, so opening a link in a new tab still works.
 */
export function hashLinkClicked(e: MouseEvent): HTMLAnchorElement | null {
  if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return null;
  return (e.target as Element).closest?.<HTMLAnchorElement>('a[href^="#"]') ?? null;
}
