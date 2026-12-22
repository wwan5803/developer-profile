import { availability } from '@profile/shared/availability';

// The page may have been built before the start date, so check each <Available> again.
for (const el of document.querySelectorAll<HTMLElement>('[data-available-from]')) {
  el.textContent = availability(el.dataset.availableFrom!, el.dataset.month === 'short' ? 'short' : 'long');
}
