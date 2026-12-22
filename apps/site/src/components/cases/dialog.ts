// The case study dialog and the decision record tabs. Each dossier is rendered
// in the page, hidden until found, so search, find-in-page and fragment links
// reach it; opening a case moves its dossier into the dialog, closing moves it back.
import { hashLinkClicked, pad2 } from '@profile/shared/dom';
import { prefersReducedMotion } from '@profile/shared/quality';
import { wireTabs } from '../../ui/tabs';

const CLOSE_MS = 260;

// Decision records, when a case has more than one.
document.querySelectorAll<HTMLElement>('[data-adr-tabs]').forEach((list) => {
  const tabs = [...list.querySelectorAll<HTMLElement>('[role="tab"]')];
  const panels = tabs.map((t) => document.getElementById(t.getAttribute('aria-controls')!)!);
  wireTabs(tabs, (i) => panels.forEach((p, j) => (p.hidden = i !== j)));
});

const dialog = document.querySelector<HTMLDialogElement>('[data-cases-dialog]')!;
const slot = dialog.querySelector<HTMLElement>('[data-slot]')!;
const crumb = dialog.querySelector<HTMLElement>('[data-crumb]')!;
const prevBtn = dialog.querySelector<HTMLButtonElement>('[data-prev]')!;
const nextBtn = dialog.querySelector<HTMLButtonElement>('[data-next]')!;
const ids = [...document.querySelectorAll<HTMLElement>('[data-case]')].map((a) => a.dataset.case!);
const store = (id: string) => document.querySelector<HTMLElement>(`[data-store="${id}"]`)!;
const article = (id: string) => document.getElementById(`case-${id}`)!;
const reduced = prefersReducedMotion();

let current: string | null = null;
let pushed = false;
let lastFocus: HTMLElement | null = null;
let closeTimer = 0;

/** Maps a hash such as #case-foo or #case-foo--decisions to a case id. */
function fromHash(hash = location.hash): { id: string; target: string } | null {
  const h = decodeURIComponent(hash.replace(/^#/, ''));
  const id = ids.find((x) => h === `case-${x}` || h.startsWith(`case-${x}--`));
  return id ? { id, target: h } : null;
}

function setHash(hash: string, push: boolean) {
  const url = `${location.pathname}${location.search}${hash}`;
  if (push) history.pushState({ cases: true }, '', url);
  else history.replaceState(history.state, '', url);
}

const restore = (id: string) => store(id).append(article(id));

function open(id: string, opts: { push?: boolean; opener?: HTMLElement | null; target?: string } = {}) {
  const i = ids.indexOf(id);
  if (i < 0) return;
  clearTimeout(closeTimer);
  dialog.classList.remove('is-closing');
  if (current !== id) {
    if (current) restore(current);
    else {
      // A deep link opens with nothing focused, so closing it falls back to the case's row.
      const focused = document.activeElement as HTMLElement | null;
      lastFocus = opts.opener ?? (focused === document.body ? null : focused);
      document.documentElement.classList.add('cases-locked');
      if (!dialog.open) dialog.showModal();
    }
    slot.append(article(id));
    current = id;
    dialog.setAttribute('aria-labelledby', `case-${id}-title`);
    crumb.textContent = `${pad2(i + 1)} of ${pad2(ids.length)}`;
    prevBtn.disabled = i === 0;
    nextBtn.disabled = i === ids.length - 1;
    dialog.scrollTop = 0;
    document.getElementById(`case-${id}-title`)?.focus({ preventScroll: true });
  }
  const hash = `#${opts.target ?? `case-${id}`}`;
  if (opts.push) {
    setHash(hash, true);
    pushed = true;
  } else if (location.hash !== hash) setHash(hash, false);
  if (opts.target && opts.target !== `case-${id}`)
    document.getElementById(opts.target)?.scrollIntoView({ block: 'start' });
}

function requestClose() {
  if (!dialog.open) return;
  if (reduced) return dialog.close();
  dialog.classList.add('is-closing');
  clearTimeout(closeTimer);
  closeTimer = window.setTimeout(() => dialog.close(), CLOSE_MS);
}

dialog.addEventListener('close', () => {
  const id = current;
  dialog.classList.remove('is-closing');
  if (id) restore(id);
  current = null;
  document.documentElement.classList.remove('cases-locked');
  const back =
    lastFocus?.isConnected && !dialog.contains(lastFocus)
      ? lastFocus
      : id
        ? document.getElementById(`case-${id}-row`)
        : null;
  if (pushed) {
    pushed = false;
    // Going back to an entry such as #career makes the browser scroll to and
    // focus that section, so hold the reader's place once the hash settles.
    const y = scrollY;
    addEventListener(
      'hashchange',
      () => {
        scrollTo({ top: y, behavior: 'instant' });
        back?.focus({ preventScroll: true });
      },
      { once: true },
    );
    history.back();
  } else if (fromHash()) setHash('', false);
  back?.focus({ preventScroll: true });
  lastFocus = null;
});
dialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  requestClose();
});
dialog.querySelector('[data-close]')!.addEventListener('click', requestClose);
const go = (step: number) => {
  const id = current && ids[ids.indexOf(current) + step];
  if (id) open(id);
};
prevBtn.addEventListener('click', () => go(-1));
nextBtn.addEventListener('click', () => go(1));

// Capture phase, so case links win over the motion layer's smooth-anchor handler.
document.addEventListener(
  'click',
  (e) => {
    const a = hashLinkClicked(e);
    const hit = a && fromHash(a.hash);
    if (!hit || hit.target !== `case-${hit.id}`) return; // in-dossier contents links scroll normally
    e.preventDefault();
    open(hit.id, { push: !dialog.open, opener: a });
  },
  true,
);

function sync() {
  const hit = fromHash();
  if (hit) open(hit.id, { target: hit.target });
  else if (dialog.open) {
    pushed = false;
    requestClose();
  }
}
addEventListener('popstate', sync);
addEventListener('hashchange', sync);

// Find-in-page (and fragment navigation) reveals an until-found store; show
// that case in the dialog instead, then hide the store again.
for (const id of ids) {
  const s = store(id);
  s.addEventListener('beforematch', () => {
    open(id);
    requestAnimationFrame(() => s.setAttribute('hidden', 'until-found'));
  });
}

// Deep links open the dossier on load.
if (fromHash()) sync();
