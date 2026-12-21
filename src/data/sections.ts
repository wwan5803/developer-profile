// The page's sections, in order. index.html, the header nav, the section
// eyebrows (01–07) and the lazy loaders in main.ts all come from this list.
export const SECTIONS = [
  { id: 'impact', key: 'metrics', nav: 'Impact', eyebrow: 'Impact' },
  { id: 'career', key: 'timeline', nav: 'Career', eyebrow: 'Career' },
  { id: 'build', key: 'build', nav: 'Build', eyebrow: 'How I build' },
  { id: 'work', key: 'cases', nav: 'Work', eyebrow: 'Case studies' },
  { id: 'stack', key: 'skills', nav: 'Stack', eyebrow: 'Stack' },
  { id: 'philosophy', key: 'philosophy', nav: 'Philosophy', eyebrow: 'Philosophy' },
  { id: 'contact', key: 'contact', nav: 'Contact', eyebrow: 'Contact' },
] as const;

export type SectionKey = (typeof SECTIONS)[number]['key'];

/** The empty section elements that main.ts mounts into, written into index.html at build time. */
export const sectionsHtml = (): string =>
  SECTIONS.map(
    ({ id, key }) =>
      `<section class="section${key === 'contact' ? ' section--contact' : ''}" id="${id}" data-section="${key}" aria-labelledby="${id}-title"></section>`,
  ).join('\n      ');
