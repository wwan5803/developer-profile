import type { Quality } from '@profile/shared/quality';

/** Starts the hero's WebGL grid, or shows the static CSS frame when WebGL is unavailable. */
export async function startHero({ quality, reduced }: { quality: Quality; reduced: boolean }) {
  const root = document.querySelector<HTMLElement>('[data-section="hero"]')!;
  try {
    const { createHero } = await import('../scene');
    const hero = await createHero(root.querySelector('canvas')!, { quality, reducedMotion: reduced });
    (window as unknown as { __hero?: typeof hero }).__hero = hero;
    // Scrolling through the hero dollies the camera forward and dims the scene.
    // setScroll only sets a target, which the scene's own frame loop eases to.
    const follow = () => hero.setScroll(scrollY / Math.max(1, root.offsetHeight));
    addEventListener('scroll', follow, { passive: true });
    follow();
  } catch (err) {
    console.warn('Hero scene unavailable, using static fallback', err);
    root.classList.add('hero--static');
  }
}
