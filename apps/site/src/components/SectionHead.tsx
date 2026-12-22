import type { ReactNode } from 'react';
import { pad2 } from '@profile/shared/dom';
import { SECTIONS, type SectionKey } from '../data/sections';

/** The section's number, 01–07, from its place in SECTIONS. */
export const sectionNo = (key: SectionKey): string => pad2(SECTIONS.findIndex((s) => s.key === key) + 1);

// Astro passes a named `lede` slot as this prop, which astro check cannot see.
type Props = { section: SectionKey; title: ReactNode; lede?: ReactNode };

/** The heading every section starts with. Its h2 has the id the <section> is labelled by. */
export function SectionHead({ section, title, lede }: Props) {
  const { id, eyebrow } = SECTIONS.find((s) => s.key === section)!;
  return (
    <header className="section__head" data-reveal>
      <p className="eyebrow">
        <span>{sectionNo(section)}</span>
        {` ${eyebrow}`}
      </p>{' '}
      <h2 className="section__title" id={`${id}-title`}>
        {title}
      </h2>{' '}
      <p className="section__lede">{lede}</p>
    </header>
  );
}
