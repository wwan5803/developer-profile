// ?debug=1 overlay: fps, frame time, draw calls and the quality tier.
import { addFrame } from '@profile/shared/loop';
import type { Game } from '../engine/game';

export function mountDebug(el: HTMLElement, game: Game) {
  el.hidden = false;
  // Frames shown per second, counted over half-second windows.
  let fps = 0;
  let frames = 0;
  let since = 0;
  addFrame((_t, dt) => {
    frames++;
    since += dt;
    if (since < 0.5) return;
    fps = Math.round(frames / since);
    frames = since = 0;
  });
  window.setInterval(() => {
    const d = game.debug();
    el.textContent =
      `fps   ${fps}\n` +
      `ms    ${d.ms.toFixed(1)}\n` +
      `calls ${d.calls}\n` +
      `tris  ${(d.tris / 1000).toFixed(1)}k\n` +
      `geo   ${d.geos}  tex ${d.tex}\n` +
      `tier  ${d.tier}  dpr ${d.dpr}\n` +
      `bloom ${d.bloom ? 'on' : 'off'}  drops ${d.drops}\n` +
      `state ${d.state}  ${d.stage}\n` +
      `speed ${d.speed.toFixed(1)}`;
  }, 250);
}
