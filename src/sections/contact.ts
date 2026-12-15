import '../styles/sections/contact.css';
import type { Profile } from '../data/types';
import { availability } from '../ui/availability';
import { esc } from '../ui/dom';
import { icon, iconFor } from '../ui/icons';

export function mount(root: HTMLElement, p: Profile): () => void {
  const { email, links, name, availableFrom } = p.identity;
  const available = availability(availableFrom).replace(/^A/, 'a');
  const year = new Date().getFullYear();

  const pills = links
    .map((l) => {
      const external = /^https?:/i.test(l.href);
      return `
        <li><a class="contact__link btn btn--ghost" href="${esc(l.href)}" data-magnetic
          ${external ? 'target="_blank" rel="noopener noreferrer"' : ''}>
          ${icon(l.icon ?? iconFor(l.href), 'contact__icon')}
          <span>${esc(l.label)}</span>${external ? '<span class="visually-hidden"> (opens in a new tab)</span>' : ''}
        </a></li>`;
    })
    .join('');

  const emailBlock = email
    ? `
      <div class="contact__email" data-reveal>
        <button type="button" class="contact__copy" data-copy-email="${esc(email)}"
          aria-describedby="contact-copy-hint">
          ${icon('mail', 'contact__copy-icon')}
          <span class="contact__address">${esc(email)}</span>
          <span class="contact__copy-tag" aria-hidden="true">Copy</span>
        </button>
        <p class="contact__copy-hint" id="contact-copy-hint">
          Click to copy the address, or <a href="mailto:${esc(email)}">open it in your mail app</a>.
        </p>
        <p class="contact__status" role="status" aria-live="polite" data-copy-status></p>
      </div>`
    : '';

  root.innerHTML = `
    <div class="section__inner">
      <header class="section__head" data-reveal>
        <p class="eyebrow"><span>07</span> Contact</p>
        <h2 class="section__title" id="contact-title">Open a channel</h2>
        <p class="section__lede">Hiring for a senior or lead role, or untangling a gnarly integration? I'm ${esc(available)}, and I'd like to hear about it.</p>
      </header>

      <p class="contact__display" data-reveal>Let's build something that <em>stays up.</em></p>

      ${emailBlock}

      <ul class="contact__links" role="list" data-reveal="stagger">
        ${pills}
        <li><a class="contact__link btn btn--ghost" href="./cv/?print" data-magnetic>
          ${icon('pdf', 'contact__icon')}<span>Download CV (PDF)</span>
        </a></li>
      </ul>

      <p class="contact__game" data-reveal><a href="./game/">Short on time? Fly through my career in 90 seconds <span aria-hidden="true">→</span></a></p>

      <footer class="contact__footer">
        <p>© ${year} ${esc(name)} · Built with Vite, TypeScript &amp; Three.js · Designed as a live system</p>
        <a class="contact__top" href="#top">Back to top <span aria-hidden="true">↑</span></a>
      </footer>
    </div>`;

  const status = root.querySelector<HTMLElement>('[data-copy-status]');
  let timer = 0;

  const onClick = async (e: MouseEvent) => {
    const target = e.target as Element;
    const btn = target.closest<HTMLButtonElement>('[data-copy-email]');
    if (!btn) return;
    const address = btn.dataset.copyEmail!;
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard unavailable');
      await navigator.clipboard.writeText(address);
      btn.classList.add('is-copied');
      if (status) status.textContent = `Copied ${address} to the clipboard`;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        btn.classList.remove('is-copied');
        if (status) status.textContent = '';
      }, 2600);
    } catch {
      window.location.href = `mailto:${address}`;
    }
  };

  root.addEventListener('click', onClick);
  return () => {
    root.removeEventListener('click', onClick);
    window.clearTimeout(timer);
  };
}
