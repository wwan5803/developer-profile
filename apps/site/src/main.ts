import '@profile/shared/tokens.css';
import './styles/base.css';
import './styles/sections.css'; // shared section primitives; each section imports its own CSS
import { profile } from '@profile/shared/profile';
import type { SectionKey } from './data/sections';
import type { Profile } from '@profile/shared/types';
import { $, $$ } from '@profile/shared/dom';
import { mountHud } from './ui/hud';
import { showSectionError } from './ui/section-error';
import { mountHeroCopy } from './sections/hero-copy';
import { getQuality, prefersReducedMotion } from '@profile/shared/quality';
import { initMotion } from './motion';

type Section = { mount(root: HTMLElement, p: Profile): void };

// Sections below the fold load on demand, so first paint ships only the shell.
const sections: Record<SectionKey, () => Promise<Section>> = {
  metrics: () => import('./sections/metrics'),
  timeline: () => import('./sections/timeline'),
  build: () => import('./sections/build'),
  cases: () => import('./sections/cases'),
  skills: () => import('./sections/skills'),
  philosophy: () => import('./sections/philosophy'),
  contact: () => import('./sections/contact'),
};

async function boot() {
  const reduced = prefersReducedMotion();
  const quality = getQuality();
  document.documentElement.dataset.quality = quality;
  if (reduced) document.documentElement.dataset.reducedMotion = '';

  const heroRoot = $('[data-section="hero"]')!;
  mountHeroCopy(heroRoot, profile);
  mountHud($('[data-hud]')!, profile);

  // Render every section now, so anchors, find-in-page and printing all work.
  // Their JS chunks are small, and the motion layer handles reveal timing.
  // A section that fails shows a message, and everything else carries on.
  await Promise.all(
    $$('[data-section]')
      .filter((el) => el.dataset.section! in sections)
      .map(async (el) => {
        try {
          (await sections[el.dataset.section as SectionKey]()).mount(el, profile);
        } catch (err) {
          console.error(`Section "${el.dataset.section}" failed to load`, err);
          showSectionError(el);
        }
      }),
  );

  initMotion({ reduced });
  document.documentElement.classList.add('is-ready');

  // The WebGL hero loads last and never blocks content.
  const canvas = $<HTMLCanvasElement>('[data-hero-canvas]')!;
  const startHero = async () => {
    try {
      const { createHero } = await import('./scene');
      const hero = await createHero(canvas, { quality, reducedMotion: reduced });
      (window as unknown as { __hero?: typeof hero }).__hero = hero;
      document.dispatchEvent(new CustomEvent('hero:ready', { detail: hero }));
    } catch (err) {
      console.warn('Hero scene unavailable, using static fallback', err);
      heroRoot.classList.add('hero--static');
    }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(startHero, { timeout: 600 });
  else setTimeout(startHero, 50);
}

boot();
