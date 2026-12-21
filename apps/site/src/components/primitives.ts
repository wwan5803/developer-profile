// Class names and attributes for the shared primitives in styles/sections.css,
// so components spell them one way. They work on any element: <a>, <li>, <div>.

/** Joins class names, skipping empty ones: cx('btn', active && 'is-on'). */
export const cx = (...names: (string | false | null | undefined)[]): string => names.filter(Boolean).join(' ');

/** A surface panel with corner marks. */
export const card = 'card';

/** A small pill label. `volt` is the accented one. */
export const chip = (volt = false): string => cx('chip', volt && 'chip--volt');

/** A row of chips. */
export const chips = 'chips';

/** A button or button-styled link. */
export const btn = (variant?: 'primary' | 'ghost'): string => cx('btn', variant && `btn--${variant}`);

/** Attributes for a number the motion layer counts up to; the element's text stays the final value. */
export const counter = (to: string | number, prefix = '', suffix = '') => ({
  'data-counter': '',
  'data-counter-to': String(to),
  'data-prefix': prefix,
  'data-suffix': suffix,
});
