// The page's sections, in order. pages/index.astro, the header nav and the
// section eyebrows (01–07) all come from this list.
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

