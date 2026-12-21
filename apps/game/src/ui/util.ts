// Small DOM, number and storage helpers shared by the game's HTML layer.

/** Whole numbers with Australian digit grouping, e.g. 12,345. */
export const fmt = new Intl.NumberFormat('en-AU');

/** Restarts a CSS animation that is keyed on `cls`. */
export function replay(el: HTMLElement, cls: string) {
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

/** localStorage that fails quietly: in private mode a choice lasts for this visit. */
export const store = {
  get(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode */
    }
  },
};
