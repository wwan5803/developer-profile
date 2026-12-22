/**
 * The index a list key moves to from `i` of `n`, or -1 for any other key.
 * Arrows wrap around unless `wrap` is false; Home and End jump to the ends.
 */
export function keyTarget(key: string, i: number, n: number, wrap = true): number {
  const step = key === 'ArrowRight' || key === 'ArrowDown' ? 1 : key === 'ArrowLeft' || key === 'ArrowUp' ? -1 : 0;
  if (step) return wrap ? (i + step + n) % n : Math.min(n - 1, Math.max(0, i + step));
  return key === 'Home' ? 0 : key === 'End' ? n - 1 : -1;
}

/** Wires role="tab" buttons with a roving tabindex. `show` updates the panels for the selected tab. */
export function wireTabs(tabs: HTMLElement[], show: (i: number) => void): void {
  const select = (i: number, focus: boolean) => {
    tabs.forEach((t, j) => {
      t.setAttribute('aria-selected', String(i === j));
      t.tabIndex = i === j ? 0 : -1;
    });
    show(i);
    if (focus) tabs[i].focus();
  };
  tabs.forEach((t, j) => {
    t.addEventListener('click', () => select(j, false));
    t.addEventListener('keydown', (e) => {
      const k = keyTarget(e.key, j, tabs.length);
      if (k < 0) return;
      e.preventDefault();
      select(k, true);
    });
  });
}
