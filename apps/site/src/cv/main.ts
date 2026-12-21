import { availability } from '@profile/shared/availability';

// The CV itself is already in the page: vite.config.ts writes it there from
// render.ts. This script only adds what needs a browser.

// The page may have been built before the start date, so check the wording again.
const available = document.querySelector<HTMLElement>('[data-available-from]')!;
available.textContent = availability(available.dataset.availableFrom!);

document.querySelector('[data-print]')!.addEventListener('click', () => print());
// The interactive site's "Download PDF" links here with ?print.
if (new URLSearchParams(location.search).has('print')) {
  document.fonts.ready.then(() => setTimeout(print, 150));
}
