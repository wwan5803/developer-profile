import { $, esc } from '@profile/shared/dom';

/** Replaces a section that failed to load with a short message and two ways forward. */
export function showSectionError(root: HTMLElement) {
  // The section is labelled by its heading, so the message keeps that id.
  const titleId = root.getAttribute('aria-labelledby') ?? '';
  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head">
        <h2 class="section__title" id="${esc(titleId)}">This section failed to load</h2>
        <p class="section__lede">The rest of the page still works. You can <a href="./" data-reload>reload the page</a> or read the <a href="./cv/">plain CV</a>.</p>
      </header>
    </div>`;
  // reload() checks for a newer page, where following the link could reuse the cached one.
  $('[data-reload]', root)!.addEventListener('click', (e) => {
    e.preventDefault();
    location.reload();
  });
}
