import { SECTIONS, type SectionKey } from '../data/sections';
import { esc, pad2 } from '@profile/shared/dom';

/** The section's number, 01–07, from its place in SECTIONS. */
export const sectionNo = (key: SectionKey): string => pad2(SECTIONS.findIndex((s) => s.key === key) + 1);

/** The shared heading every section starts with. `title` and `lede` are HTML. */
export function head(key: SectionKey, title: string, lede: string): string {
  const s = SECTIONS.find((x) => x.key === key)!;
  return `<header class="section__head" data-reveal>
        <p class="eyebrow"><span>${sectionNo(key)}</span> ${esc(s.eyebrow)}</p>
        <h2 class="section__title" id="${s.id}-title">${title}</h2>
        <p class="section__lede">${lede}</p>
      </header>`;
}

/** Attributes for a number the motion layer counts up to; the element's text stays the no-JS value. */
export const counterAttrs = (to: string | number, prefix = '', suffix = ''): string =>
  `data-counter data-counter-to="${esc(to)}" data-prefix="${esc(prefix)}" data-suffix="${esc(suffix)}"`;
