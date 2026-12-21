// TRANSITION: mounts the sections that still render in the browser. Each
// section is being rewritten as a component that renders at build time
// (see MIGRATION.md); delete its line in `legacy` when it is.
import { profile } from '@profile/shared/profile';
import type { Profile } from '@profile/shared/types';

type Section = { mount(root: HTMLElement, p: Profile): void };

// Each section loads on its own, so one that fails leaves the others working.
const legacy: Record<string, () => Promise<Section>> = {
  metrics: () => import('../sections/metrics'),
  timeline: () => import('../sections/timeline'),
  build: () => import('../sections/build'),
  cases: () => import('../sections/cases'),
  skills: () => import('../sections/skills'),
  philosophy: () => import('../sections/philosophy'),
  contact: () => import('../sections/contact'),
};

/** Renders every legacy section now, so anchors, find-in-page and printing all work. */
export function mountLegacySections(): Promise<unknown> {
  const roots = [...document.querySelectorAll<HTMLElement>('[data-section]')].filter((el) => el.dataset.section! in legacy);
  return Promise.all(
    roots.map(async (root) => {
      try {
        (await legacy[root.dataset.section!]()).mount(root, profile);
      } catch (err) {
        console.error(`Section "${root.dataset.section}" failed to load`, err);
        showSectionError(root);
      }
    }),
  );
}

/** Replaces a section that failed to load with a short message and two ways forward. */
function showSectionError(root: HTMLElement) {
  // The section is labelled by its heading, so the message keeps that id.
  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head">
        <h2 class="section__title" id="${root.getAttribute('aria-labelledby')}">This section failed to load</h2>
        <p class="section__lede">The rest of the page still works. You can <a href="./" data-reload>reload the page</a> or read the <a href="./cv/">plain CV</a>.</p>
      </header>
    </div>`;
  // reload() checks for a newer page, where following the link could reuse the cached one.
  root.querySelector('[data-reload]')!.addEventListener('click', (e) => {
    e.preventDefault();
    location.reload();
  });
}
