// CSS draws the reveal itself (scroll-driven animations in styles/site.css).
// This module marks each [data-reveal] element .is-in the first time it comes
// into view, which section styles, counters and the scramble effect hook into.

type Cb = (el: Element) => void;
const cbs = new WeakMap<Element, Cb[]>();
let io: IntersectionObserver | null = null;

function fire(el: Element) {
  const list = cbs.get(el);
  cbs.delete(el);
  io?.unobserve(el);
  list?.forEach((cb) => cb(el));
}

/** Runs `cb` once when `el` enters the viewport. All motion modules share this one observer. */
export function onceVisible(el: Element, cb: Cb) {
  io ||= new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && fire(e.target)), {
    threshold: 0.15,
    rootMargin: '0px 0px -10% 0px',
  });
  const list = cbs.get(el);
  if (list) list.push(cb);
  else {
    cbs.set(el, [cb]);
    io.observe(el);
  }
}

const listeners: Cb[] = [];
/** Subscribes to every [data-reveal] element as it reveals. */
export const onReveal = (cb: Cb) => listeners.push(cb);

function reveal(el: HTMLElement) {
  el.classList.add('is-in');
  listeners.forEach((cb) => cb(el));
}

export function initReveal(reduced: boolean) {
  const els = Array.from(document.querySelectorAll<HTMLElement>('[data-reveal]'));
  if (reduced) {
    els.forEach(reveal);
    return;
  }
  document.documentElement.classList.add('motion');
  for (const el of els) {
    // Stagger children start their reveal one after another (--i in site.css).
    if (el.dataset.reveal === 'stagger') {
      Array.from(el.children).forEach((c, i) => (c as HTMLElement).style.setProperty('--i', String(i)));
    }
    onceVisible(el, () => reveal(el));
  }
}
