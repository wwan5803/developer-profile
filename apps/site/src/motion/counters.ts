import { addFrame } from '@profile/shared/loop';
import { onceVisible } from './reveal';

const DURATION = 1.4;
const expoOut = (t: number) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t));

export function initCounters(reduced: boolean) {
  if (reduced) return;
  const finals = new Map<HTMLElement, string | null>();
  // Printing snapshots the page as it is, so counters not yet scrolled to would print as zero.
  addEventListener('beforeprint', () => finals.forEach((text, el) => (el.textContent = text)));
  document.querySelectorAll<HTMLElement>('[data-counter]').forEach((el) => {
    const raw = el.dataset.counterTo ?? el.textContent!.replace(/[^\d.-]/g, '');
    const to = parseFloat(raw);
    if (!isFinite(to)) return;
    const dec = (raw.split('.')[1] || '').length;
    const fmt = new Intl.NumberFormat('en-AU', { minimumFractionDigits: dec, maximumFractionDigits: dec });
    const pre = el.dataset.prefix ?? '';
    const suf = el.dataset.suffix ?? '';
    const final = el.textContent;
    finals.set(el, final);
    const zero = pre + fmt.format(0) + suf;
    el.style.fontVariantNumeric = 'tabular-nums';
    // Counters in hidden content (closed dialogs, find-in-page stores) keep their
    // final text until shown, so search and print never see a zero.
    if (!el.closest('[hidden]')) el.textContent = zero;

    onceVisible(el, () => {
      el.textContent = zero;
      let t = 0;
      const off = addFrame((_, dt) => {
        t += dt / DURATION;
        if (t >= 1) {
          el.textContent = final;
          off();
          return;
        }
        el.textContent = pre + fmt.format(to * expoOut(t)) + suf;
      });
    });
  });
}
