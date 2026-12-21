// The "fact" toast. The engine already rate-limits facts; this only animates.
import { replay } from './util';

export class Toast {
  private timer = 0;

  constructor(private el: HTMLElement) {}

  show(text: string) {
    this.el.querySelector('[data-toast-text]')!.textContent = text;
    replay(this.el, 'is-on');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), 3400);
  }

  hide() {
    window.clearTimeout(this.timer);
    this.el.classList.remove('is-on');
  }
}
