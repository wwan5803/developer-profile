import { Fragment, type ReactNode } from 'react';
import type { Profile } from '@profile/shared/types';
import { fmtMonth } from '@profile/shared/dom';
import { Available } from './Available';

// A plain, single-column CV built from the same data as the interactive site.
// It is written for applicant tracking systems and for print: real text, standard
// headings, no images, and two A4 pages. It renders to static HTML at build time.
// Adjacent text is joined into one string, so the HTML has no React text markers.

// Older roles keep their strongest points, so the CV stays on two pages:
// every point for roles since 2023, four for 2019–2023, three before that.
const maxPoints = (start: string) => (start >= '2023-01' ? Infinity : start >= '2019-01' ? 4 : 3);

const list = 'mt-[1mm] mb-0 pl-[4.5mm]';
const plainList = 'mt-[1mm] mb-0 p-0 list-none';
const item = 'my-[0.3mm] marker:text-paper-dim';
const small = 'mt-[1mm] mb-0 text-[8.8pt] text-paper-dim';
const label = 'font-semibold text-paper-ink';

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2
        id={id}
        className="border-paper-rule text-paper-accent mt-[4mm] mb-[1.5mm] border-b pb-[1mm] font-sans text-[9pt] leading-[1.2] font-bold tracking-[0.12em] uppercase print:break-after-avoid"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

/**
 * The CV. `siteUrl` is the site's absolute address, ending in a slash.
 * Without it, links to the site are relative and no address is shown.
 */
export function Cv({ profile: p, siteUrl }: { profile: Profile; siteUrl?: string }) {
  const id = p.identity;
  const site = siteUrl ?? '../';
  const address = siteUrl?.replace(/^https?:\/\//, '');
  const links = [
    { href: `mailto:${id.email}`, text: id.email },
    ...id.links
      .filter((l) => /^https?:/.test(l.href))
      .map((l) => ({ href: l.href, text: l.href.replace(/^https?:\/\/(www\.)?/, '') })),
    { href: site, text: address?.replace(/\/$/, '') ?? 'Interactive CV' },
  ];

  return (
    <>
      <header className="border-paper-ink border-b-2 pb-[3.5mm]">
        <h1 className="m-0 font-display text-[24pt] leading-none font-bold tracking-[-0.02em]">{id.name}</h1>
        <p className="mt-[1.5mm] mb-0 font-display text-[12pt] leading-[1.3] font-medium">{id.title}</p>
        <p className="text-paper-dim mt-[1mm] mb-0 text-[9pt]">
          {`${id.location} · ${id.openTo} · `}
          <Available from={id.availableFrom} />
        </p>
        <p className="text-paper-dim mt-[1mm] mb-0 text-[9pt]">
          {links.map((l, i) => (
            <Fragment key={l.href}>
              {i > 0 && <span aria-hidden="true"> · </span>}
              <a className="text-paper-ink" href={l.href}>
                {l.text}
              </a>
            </Fragment>
          ))}
        </p>
      </header>

      <Section id="cv-summary" title="Summary">
        <p className="m-0">{`${id.tagline} ${id.summary}`}</p>
        {!!id.proof?.length && (
          <ul className="mt-[2.5mm] mb-0 grid list-none grid-cols-3 gap-[3mm] p-0 narrow:grid-cols-1">
            {id.proof.map((r) => (
              <li key={r.label} className="border-paper-accent text-paper-dim m-0 border-l-2 pl-[2.5mm] text-[8.8pt]">
                <strong className="text-paper-ink block font-display text-[12pt] leading-[1.2] font-bold">
                  {r.value}
                </strong>
                {` ${r.label}`}
              </li>
            ))}
          </ul>
        )}
        <p className={small}>
          {`${p.caseStudies.length} case studies, with architecture diagrams and decision records${address ? ': ' : ', in the '}`}
          <a href={`${site}#work`}>{address ? `${address}#work` : 'interactive CV'}</a>
        </p>
      </Section>

      <Section id="cv-exp" title="Experience">
        {p.roles.map((r) => (
          <article key={r.id} className="mt-[2.5mm]" data-cv-role>
            <header
              className="flex break-inside-avoid break-after-avoid items-baseline justify-between gap-[4mm] narrow:flex-col narrow:gap-0"
              data-cv-role-head
            >
              <h3 className="m-0 text-[10.5pt] font-medium">
                <span className="font-bold">{r.title}</span>
                {` · ${r.company}`}
              </h3>
              <p className="text-paper-dim m-0 flex-none text-[8.8pt]">{`${fmtMonth(r.start)} – ${fmtMonth(r.end)} · ${r.location}`}</p>
            </header>
            {r.start >= '2019-01' && <p className="text-paper-dim mt-[0.8mm] mb-0 italic">{r.summary}</p>}
            <ul className={list}>
              {r.highlights.slice(0, maxPoints(r.start)).map((h) => (
                <li key={h} className={`${item} break-inside-avoid`}>
                  {h}
                </li>
              ))}
            </ul>
            {r.stack.length > 0 && (
              <p className={small}>
                <span className={label}>Stack:</span>
                {` ${r.stack.join(', ')}`}
              </p>
            )}
          </article>
        ))}
      </Section>

      <Section id="cv-skills" title="Skills">
        <ul className={plainList}>
          {p.skills.map((g) => {
            const names = g.skills.filter((s) => s.level >= 3).map((s) => s.name);
            return (
              names.length > 0 && (
                <li key={g.name} className={item}>
                  <span className={label}>{`${g.name}:`}</span>
                  {` ${names.join(', ')}`}
                </li>
              )
            );
          })}
        </ul>
      </Section>

      <Section id="cv-edu" title="Education">
        <ul className={plainList}>
          {p.education.map((e) => (
            <li key={e.degree} className={item}>
              <strong>{e.degree}</strong>
              {`, ${e.school} · ${e.period}`}
            </li>
          ))}
        </ul>
      </Section>
    </>
  );
}
