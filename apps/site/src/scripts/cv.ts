import './availability';

// The CV itself is static HTML. This script only adds what needs a browser.
document.querySelector('[data-print]')!.addEventListener('click', () => print());
// The interactive site's "Download PDF" links here with ?print.
if (new URLSearchParams(location.search).has('print')) {
  document.fonts.ready.then(() => setTimeout(print, 150));
}
