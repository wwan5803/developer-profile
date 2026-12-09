/** How far from the target a long jump lands before the smooth glide, in viewports. */
const GLIDE = 0.8;

/**
 * Smoothly scrolls to `target`. A native smooth scroll over a long distance
 * spends its slow ease-out tail in whatever lies just before the target. Here
 * that is the pinned Career timeline, 5000+ px tall, so the page looked stuck
 * on the previous section. Long jumps instead move instantly to just short of
 * the target, then glide the last stretch, which also skips rendering every
 * section in between.
 */
function glideTo(target: HTMLElement, reduced: boolean) {
  if (reduced) {
    target.scrollIntoView({ behavior: 'auto', block: 'start' });
    return;
  }
  const top = target.getBoundingClientRect().top;
  const near = innerHeight * GLIDE;
  if (Math.abs(top) > near * 1.5) {
    scrollTo({ top: scrollY + top - Math.sign(top) * near, behavior: 'instant' });
  }
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

export function initAnchors(reduced: boolean) {
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element).closest?.('a[href^="#"]') as HTMLAnchorElement | null;
    if (!a || a.hash.length < 2) return;
    const target = document.getElementById(decodeURIComponent(a.hash.slice(1)));
    if (!target) return;
    e.preventDefault();
    glideTo(target, reduced);
    if (!target.hasAttribute('tabindex') && !target.matches('a[href],button,input,select,textarea')) {
      target.setAttribute('tabindex', '-1');
    }
    target.focus({ preventScroll: true });
    history.replaceState(history.state, '', a.hash);
  });
}
