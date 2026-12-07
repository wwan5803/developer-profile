import '../styles/sections/hero.css';
import type { Profile } from '../data/types';
import { esc, html } from '../ui/dom';

/**
 * Renders the hero text layer over the WebGL canvas. Appends to `root`
 * rather than replacing it, because the canvas already lives inside.
 */
export function mountHeroCopy(root: HTMLElement, p: Profile): void {
  const id = p.identity;
  const city = id.location.split(',')[0].trim().toUpperCase();
  const opt = (cls: string, text: string) => (text ? `<p class="${cls}">${esc(text)}</p>` : '');

  const copy = html(`
    <div class="hero__copy">
      <p class="hero__kicker"><span class="hero__live" aria-hidden="true">●</span> LIVE — ${esc(city || 'MELBOURNE')} GRID</p>
      <h1 class="hero__name" data-scramble>${esc(id.name)}</h1>
      ${opt('hero__title', id.title)}
      ${opt('hero__tagline', id.tagline)}
      ${opt('hero__summary', id.summary)}
      <ul class="hero__meta" aria-label="Status">
        ${id.location ? `<li><span class="hero__meta-key">LOC</span> ${esc(id.location)}</li>` : ''}
        ${id.availability ? `<li><span class="hero__meta-key">STATUS</span> ${esc(id.availability)}</li>` : ''}
      </ul>
      <div class="hero__cta">
        <a class="btn btn--primary" href="#career" data-magnetic>Explore the system</a>
        <a class="btn btn--ghost" href="#contact" data-magnetic>Get in touch</a>
      </div>
      <p class="hero__hint" aria-hidden="true">Click the grid to send a pulse</p>
    </div>`);

  const scroll = html(`
    <a class="hero__scroll" href="#impact">
      <span class="hero__scroll-label">Scroll</span>
      <span class="visually-hidden">to the impact section</span>
    </a>`);

  root.append(copy, scroll);
}

export const mount = mountHeroCopy;
