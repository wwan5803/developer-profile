type Handlers = { enter: () => void; leave?: () => void };
const handlers = new WeakMap<Element, Handlers>();

const io = new IntersectionObserver(
  (entries) => {
    for (const e of entries) {
      const h = handlers.get(e.target);
      if (!h) continue;
      if (e.isIntersecting) h.enter();
      else h.leave?.();
    }
  },
  { rootMargin: '100px 0px' },
);

/** Calls onEnter/onLeave as the element enters or leaves the viewport (one shared observer). */
export function whenVisible(el: Element, onEnter: () => void, onLeave?: () => void): () => void {
  handlers.set(el, { enter: onEnter, leave: onLeave });
  io.observe(el);
  return () => {
    io.unobserve(el);
    handlers.delete(el);
  };
}
