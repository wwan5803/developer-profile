import '../styles/sections/hero.css';
import type { Profile } from '../data/types';
import { availability } from '../ui/availability';
import { esc, html } from '../ui/dom';

/**
 * Renders the hero text layer over the WebGL canvas. Appends to `root`
 * rather than replacing it, because the canvas already lives inside.
 */
export function mountHeroCopy(root: HTMLElement, p: Profile): void {
  const id = p.identity;
  // The kicker carries the logistics a recruiter checks first. The header repeats the availability when it has room.
  const opt = (cls: string, text: string) => (text ? `<p class="${cls}">${esc(text)}</p>` : '');
  const proof = (id.proof ?? [])
    .map((r) => {
      const body = `<span class="hero__proof-value">${esc(r.value)}</span><span class="hero__proof-label">${esc(r.cta ? `${r.label}. ${r.cta}` : r.label)}</span>`;
      return `<li>${r.href ? `<a class="hero__proof-item" href="${esc(r.href)}">${body}</a>` : `<span class="hero__proof-item">${body}</span>`}</li>`;
    })
    .join('');

  const copy = html(`
    <div class="hero__copy">
      <p class="hero__kicker"><span class="hero__live" aria-hidden="true">●</span><span>${esc(id.location)} · <strong>${esc(availability(id.availableFrom, 'short'))}</strong></span></p>
      <h1 class="hero__name" data-scramble>${esc(id.name)}</h1>
      ${opt('hero__title', id.title)}
      ${opt('hero__now', id.now)}
      ${opt('hero__tagline', id.tagline)}
      ${opt('hero__summary', id.summary)}
      ${proof ? `<ul class="hero__proof" aria-label="Highlights">${proof}</ul>` : ''}
      <div class="hero__cta">
        <a class="btn btn--primary hero__build" href="#build" data-magnetic>See how I build<span class="hero__build-tag">1-min walkthrough</span></a>
        <a class="btn btn--ghost" href="./cv/" data-magnetic>Plain CV (PDF)</a>
        <a class="btn btn--ghost hero__play" href="./game/" data-magnetic><span aria-hidden="true">▶</span> Play my career · 90s</a>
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
