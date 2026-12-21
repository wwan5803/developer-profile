import type { Profile } from '@profile/shared/types';
import { availability } from '@profile/shared/availability';
import { esc, fmtMonth } from '@profile/shared/dom';

// A plain, single-column CV built from the same data as the interactive site.
// It is written for applicant tracking systems and for print: real text, standard
// headings, no images, and two A4 pages.
// vite.config.ts calls this in Node, so it must not touch the DOM or window. Its
// imports resolve in Node too: @profile/shared maps each module to its .ts file.

// Older roles keep their strongest points, so the CV stays on two pages:
// every point for roles since 2023, four for 2019–2023, three before that.
const maxPoints = (start: string) => (start >= '2023-01' ? Infinity : start >= '2019-01' ? 4 : 3);

/**
 * The CV as an HTML string. `siteUrl` is the site's absolute address, ending in
 * a slash. Without it, links to the site are relative and no address is shown.
 */
export function renderCv(p: Profile, siteUrl?: string): string {
  const id = p.identity;
  const site = siteUrl ?? '../';
  const address = siteUrl?.replace(/^https?:\/\//, '');

  const links = [
    `<a href="mailto:${esc(id.email)}">${esc(id.email)}</a>`,
    ...id.links.filter((l) => /^https?:/.test(l.href)).map((l) => `<a href="${esc(l.href)}">${esc(l.href.replace(/^https?:\/\/(www\.)?/, ''))}</a>`),
    `<a href="${esc(site)}">${esc(address?.replace(/\/$/, '') ?? 'Interactive CV')}</a>`,
  ];

  const roles = p.roles
    .map(
      (r) => `
    <article class="cv-role">
      <header class="cv-role__head">
        <h3><span class="cv-role__title">${esc(r.title)}</span> · ${esc(r.company)}</h3>
        <p class="cv-role__when">${esc(fmtMonth(r.start))} – ${esc(fmtMonth(r.end))} · ${esc(r.location)}</p>
      </header>
      ${r.start >= '2019-01' ? `<p class="cv-role__summary">${esc(r.summary)}</p>` : ''}
      <ul>${r.highlights.slice(0, maxPoints(r.start)).map((h) => `<li>${esc(h)}</li>`).join('')}</ul>
      ${r.stack.length ? `<p class="cv-role__stack"><span>Stack:</span> ${r.stack.map(esc).join(', ')}</p>` : ''}
    </article>`,
    )
    .join('');

  const skills = p.skills
    .map((g) => {
      const names = g.skills.filter((s) => s.level >= 3).map((s) => s.name);
      return names.length ? `<li><span>${esc(g.name)}:</span> ${names.map(esc).join(', ')}</li>` : '';
    })
    .join('');

  return `
  <header class="cv-head">
    <h1>${esc(id.name)}</h1>
    <p class="cv-head__title">${esc(id.title)}</p>
    <p class="cv-head__meta">${esc(id.location)} · ${esc(id.openTo)} · <span data-available-from="${esc(id.availableFrom)}">${esc(availability(id.availableFrom))}</span></p>
    <p class="cv-head__links">${links.join('<span aria-hidden="true"> · </span>')}</p>
  </header>

  <section aria-labelledby="cv-summary">
    <h2 id="cv-summary">Summary</h2>
    <p>${esc(id.tagline)} ${esc(id.summary)}</p>
    ${id.proof?.length ? `<ul class="cv-proof">${id.proof.map((r) => `<li><strong>${esc(r.value)}</strong> ${esc(r.label)}</li>`).join('')}</ul>` : ''}
    <p class="cv-note">${p.caseStudies.length} case studies, with architecture diagrams and decision records${address ? ': ' : ', in the '}<a href="${esc(site)}#work">${esc(address ? `${address}#work` : 'interactive CV')}</a></p>
  </section>

  <section aria-labelledby="cv-exp">
    <h2 id="cv-exp">Experience</h2>
    ${roles}
  </section>

  <section aria-labelledby="cv-skills">
    <h2 id="cv-skills">Skills</h2>
    <ul class="cv-skills">${skills}</ul>
  </section>

  <section aria-labelledby="cv-edu">
    <h2 id="cv-edu">Education</h2>
    <ul class="cv-edu">${p.education.map((e) => `<li><strong>${esc(e.degree)}</strong>, ${esc(e.school)} · ${esc(e.period)}</li>`).join('')}</ul>
  </section>`;
}
