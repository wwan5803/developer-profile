import type { Profile } from '@profile/shared/types';
import { availability } from '@profile/shared/availability';
import { SECTIONS } from '../data/sections';
import { esc, pad2, $$ } from '@profile/shared/dom';
import './hud-play.css';

/** Fixed top bar: monogram, section nav with live "active node" indicator, and a status light. */
export function mountHud(root: HTMLElement, p: Profile) {
  const initials = p.identity.name.split(' ').map((s) => s[0]).join('');
  root.innerHTML = `
    <a class="hud__mark" href="#top" aria-label="${esc(initials)}, ${esc(p.identity.name)}, back to top">
      <span class="hud__glyph">${esc(initials)}</span>
    </a>
    <nav class="hud__nav" aria-label="Sections">
      <ol>${SECTIONS.map(({ id, nav }, i) => `
        <li><a href="#${id}" data-nav="${id}"><span class="hud__idx">${pad2(i + 1)}</span>${esc(nav)}</a></li>`).join('')}
      </ol>
    </nav>
    <div class="hud__end">
      <a class="hud__play" href="./game/" aria-label="Play Overdrive: fly through my career in 90 seconds">
        <svg viewBox="0 0 12 12" width="10" height="10" aria-hidden="true"><path d="M2.5 1.5v9l8-4.5z" fill="currentColor"/></svg>
        <span class="hud__play-label">Play</span>
      </a>
      <span class="hud__status"><i aria-hidden="true"></i><span><span class="hud__status-role">${esc(p.identity.openTo)} · </span>${esc(availability(p.identity.availableFrom, 'short'))}</span></span>
    </div>`;

  const links = $$<HTMLAnchorElement>('[data-nav]', root);
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        for (const a of links) {
          if (a.dataset.nav === e.target.id) a.setAttribute('aria-current', 'true');
          else a.removeAttribute('aria-current');
        }
      }
    },
    { rootMargin: '-45% 0px -50% 0px' },
  );
  // The hero is observed too, so scrolling back to the top clears the indicator.
  for (const id of ['top', ...SECTIONS.map((s) => s.id)]) {
    const s = document.getElementById(id);
    if (s) io.observe(s);
  }
}
