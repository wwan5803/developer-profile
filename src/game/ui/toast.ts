// The "fact" toast. The engine already rate-limits facts; this only animates.
export class Toast {
  private timer = 0;
  private text: HTMLElement;

  constructor(private el: HTMLElement) {
    this.text = el.querySelector('[data-toast-text]')!;
  }

  show(text: string) {
    this.text.textContent = text;
    this.el.classList.remove('is-on');
    void this.el.offsetWidth;
    this.el.classList.add('is-on');
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), 3400);
  }

  hide() {
    window.clearTimeout(this.timer);
    this.el.classList.remove('is-on');
  }
}
