// The interactive page's one script, loaded by layouts/Layout.astro. The page
// is already rendered; this adds what needs a browser, in order of priority.
import '../styles/site.css';
import { getQuality, prefersReducedMotion } from '@profile/shared/quality';
import { initMotion } from '../motion';
import { startHero } from './hero';
import { mountLegacySections } from './legacy-sections';
import './availability';

const reduced = prefersReducedMotion();
const quality = getQuality();
document.documentElement.dataset.quality = quality;
if (reduced) document.documentElement.dataset.reducedMotion = '';

// The motion layer enhances what the sections render, so it starts after them.
await mountLegacySections();
initMotion({ reduced });
document.documentElement.classList.add('is-ready');

// The WebGL hero loads last and never blocks content.
const hero = () => startHero({ quality, reduced });
if ('requestIdleCallback' in window) requestIdleCallback(hero, { timeout: 600 });
else setTimeout(hero, 50);
