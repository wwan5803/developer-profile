// Overdrive shell: wires the static HTML screens to the engine. The title is
// already painted by index.html; three.js and the stages load in parallel.
import './game.css';
import { profile } from '@profile/shared/profile';
import { getQuality, prefersReducedMotion } from '@profile/shared/quality';
import { esc } from '@profile/shared/dom';
import type { Stage } from './contract';
import type { Game } from './engine/game';
import type { UiHooks } from './engine/types';
import { Card, legendOf } from './ui/card';
import { mountDebug } from './ui/debug';
import { Floaters } from './ui/floaters';
import { Hud } from './ui/hud';
import { readBest, renderResults } from './ui/results';
import { ROSTER_ROLE_IDS, shortCompany, startYear } from './ui/roster';
import { Toast } from './ui/toast';
import { fmt, replay, store } from './ui/util';

const q = <T extends HTMLElement = HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const params = new URLSearchParams(location.search);
const DEBUG = params.get('debug') === '1';
const FAST = params.get('fast') === '1';
const reduced = prefersReducedMotion() || params.get('reduced') === '1';
const quality = getQuality();
const coarse = matchMedia('(pointer: coarse)').matches;
const root = document.documentElement;
root.dataset.quality = quality;
if (reduced) root.dataset.reducedMotion = '';

// Comfort mode is on unless the player turned it off (stored) or the URL says
// ?comfort=0. The URL wins for this visit but is not stored.
const COMFORT_KEY = 'overdrive.comfort';
function readComfort(): boolean {
  const p = params.get('comfort');
  if (p === '0' || p === 'off' || p === 'false') return false;
  if (p === '1' || p === 'on' || p === 'true') return true;
  return store.get(COMFORT_KEY) !== '0';
}
let comfort = readComfort();
root.toggleAttribute('data-comfort', comfort || reduced);

const canvas = q<HTMLCanvasElement>('[data-canvas]');
const titleEl = q('[data-screen="title"]');
const resultsEl = q('[data-screen="results"]');
const launchBtn = q<HTMLButtonElement>('[data-launch]');
const pauseMenu = q('[data-pause-menu]');
const live = q('[data-live]');
const vignette = q('[data-vignette]');
const flash = q('[data-flash]');
const hudEl = q('[data-hud]');

const hud = new Hud(hudEl, q('[data-ctrl]'));
const card = new Card(q('[data-card]'));
const toast = new Toast(q('[data-toast]'));
const floaters = new Floaters(q('[data-floaters]'), reduced);

let screen: 'title' | 'run' | 'results' = 'title';
let game: Game | null = null;
let stages: Stage[] = [];
let autopilot = reduced;
let pauseOpen = false;
let wantLaunch = false;

// ---- Title ------------------------------------------------------------------

const roles = ROSTER_ROLE_IDS.map((id) => profile.roles.find((r) => r.id === id)).filter((r) => !!r);
const ROUTE_ITEM =
  'relative flex flex-col gap-[0.15rem] pt-[0.85rem] pr-3 font-mono text-step--2 tracking-mono uppercase text-ink-faint';
q('[data-route]').innerHTML = roles
  .map(
    (r, i) =>
      `<li class="${ROUTE_ITEM}" style="--i:${i}"><span class="text-volt">${esc(startYear(r))}</span>` +
      `<span class="truncate text-ink-dim">${esc(shortCompany(r.company))}</span></li>`,
  )
  .join('');

const hint = q('[data-controls-hint]');
if (reduced) {
  hint.textContent = 'Story mode is on: autopilot flies and the camera stays steady. Sit back and watch.';
  q('[data-autopilot-label]').textContent = 'Story mode';
} else if (coarse) {
  hint.textContent = 'Drag anywhere to steer. You can’t crash, so just fly.';
}

function showBest() {
  const best = readBest();
  const el = q('[data-best]');
  if (best) {
    el.hidden = false;
    el.textContent = `Your best: ${fmt.format(best.score)} pts · ${best.uptime.toFixed(1)}% uptime`;
  }
}
showBest();

/** Wires aria-pressed buttons to one on/off setting. A click flips it and calls `apply`. */
function toggle(sel: string, on: boolean, apply: (on: boolean) => void) {
  const btns = Array.from(document.querySelectorAll<HTMLButtonElement>(sel));
  const press = () => btns.forEach((b) => b.setAttribute('aria-pressed', String(on)));
  const set = (v: boolean) => {
    on = v;
    press();
    apply(v);
  };
  for (const b of btns) b.addEventListener('click', () => set(!on));
  press();
  return { set, get: () => on };
}

toggle('[data-autopilot]', autopilot, (on) => {
  autopilot = on;
  game?.setAutopilot(on);
});

toggle('[data-comfort-toggle]', comfort, (on) => {
  comfort = on;
  root.toggleAttribute('data-comfort', on || reduced);
  store.set(COMFORT_KEY, on ? '1' : '0');
  game?.setComfort(on);
});

const sound = toggle('[data-sound], [data-sound-hud]', false, (on) => {
  q('[data-sound-hud]').setAttribute('aria-label', on ? 'Mute sound (M)' : 'Turn sound on (M)');
  game?.sfx.setMuted(!on);
});
sound.set(false);

launchBtn.addEventListener('click', () => void launch());

// ---- Engine boot --------------------------------------------------------------

const ui: UiHooks = {
  stageCard(i, total, stage, role) {
    toast.hide();
    card.show(i, total, stage, role);
    hud.stage(i, stage, role);
    const legend = legendOf(stage);
    announce(
      `Stage ${i + 1} of ${total}: ${stage.meta.year}, ${shortCompany(role.company)}, ${role.title}. ` +
        `${stage.meta.world}. ${stage.meta.verb}: ${stage.meta.instruction}. ` +
        `Collect: ${legend.good}.${legend.bad ? ` Avoid: ${legend.bad}.` : ''}`,
    );
  },
  stagePlay() {
    card.hide();
  },
  stats: (s, u, k, m) => hud.stats(s, u, k, m),
  progress: (i, p) => hud.progress(i, p),
  collect(label, x, y, pts) {
    floaters.show(label, x, y, 'collect', `+${pts}`);
  },
  gate(label, x, y, pts) {
    floaters.show(label ?? 'Gate', x, y, 'gate', `+${pts}`);
  },
  hit(label, x, y) {
    floaters.show(label ?? 'Hit', x, y, 'hit', '−uptime');
    // An edge tint instead of camera shake: eased in and out, never a blink.
    const calm = comfort || reduced;
    vignette.getAnimations().forEach((a) => a.cancel());
    vignette.animate([{ opacity: 0 }, { opacity: calm ? 0.55 : 0.8, offset: 0.3 }, { opacity: 0 }], {
      duration: calm ? 700 : 560,
      easing: 'ease-in-out',
    });
  },
  fact(text) {
    toast.show(text);
  },
  horizon(y) {
    root.style.setProperty('--horizon', y.toFixed(4));
  },
  finale() {
    card.reset();
    toast.hide();
    hud.finish();
    replay(flash, 'is-on');
    announce('Grid online.');
  },
  results(s) {
    screen = 'results';
    hud.show(false);
    floaters.clear();
    const { isBest } = renderResults(resultsEl, s, stages, profile.roles, profile.identity);
    resultsEl.hidden = false;
    resultsEl.scrollTop = 0;
    requestAnimationFrame(() => resultsEl.classList.add('is-on'));
    resultsEl.querySelector<HTMLButtonElement>('[data-again]')!.addEventListener('click', () => void launch());
    resultsEl.querySelector<HTMLElement>('#od-res-h')!.focus({ preventScroll: true });
    announce(
      `Career run complete. Uptime ${s.uptime.toFixed(1)} percent, score ${s.score}, ` +
        `${s.skills.length} skills collected.${isBest && s.score > 0 ? ' New personal best.' : ''}`,
    );
    showBest();
  },
};

function announce(text: string) {
  live.textContent = '';
  window.setTimeout(() => (live.textContent = text), 30);
}

async function boot() {
  try {
    const [{ Game }, { loadStages }] = await Promise.all([import('./engine/game'), import('./stages')]);
    const loaded = await loadStages();
    stages = loaded.stages;
    if (loaded.stubbed.length && DEBUG) console.info('[overdrive] stub stages:', loaded.stubbed.join(', '));
    hud.build(stages);
    game = new Game({ canvas, quality, reduced, comfort, fast: FAST, stages, roles: profile.roles, ui });
    game.setAutopilot(autopilot);
    game.sfx.setMuted(!sound.get());
    if (DEBUG) {
      mountDebug(q('[data-debug]'), game);
      (window as unknown as { __overdrive?: Game }).__overdrive = game;
    }
    requestAnimationFrame(() => root.classList.add('is-live'));
    root.classList.add('is-ready');
    if (wantLaunch) void launch();
  } catch (err) {
    console.warn('[overdrive] WebGL unavailable', err);
    root.classList.add('is-ready', 'no-webgl');
    q('[data-fallback]').hidden = false;
    launchBtn.disabled = true;
  }
}

// ---- Run control -------------------------------------------------------------

async function launch() {
  if (!game) {
    wantLaunch = true;
    launchBtn.classList.add('is-loading');
    return;
  }
  wantLaunch = false;
  closePause(false);
  screen = 'run';
  titleEl.classList.add('is-leaving');
  window.setTimeout(
    () => {
      if (screen !== 'title') titleEl.hidden = true;
    },
    reduced ? 0 : 650,
  );
  resultsEl.classList.remove('is-on');
  resultsEl.hidden = true;
  flash.classList.remove('is-on');
  hud.show(true);
  hudEl.focus({ preventScroll: true });
  game.launch();
}

function openPause() {
  if (!game || screen !== 'run' || pauseOpen) return;
  pauseOpen = true;
  game.setPaused(true);
  pauseMenu.hidden = false;
  pauseMenu.querySelector<HTMLButtonElement>('[data-resume]')!.focus();
}

function closePause(resume = true) {
  if (!pauseOpen) return;
  pauseOpen = false;
  pauseMenu.hidden = true;
  if (resume) game?.setPaused(false);
  hudEl.focus({ preventScroll: true });
}

q('[data-pause]').addEventListener('click', openPause);
q('[data-resume]').addEventListener('click', () => closePause());
q('[data-restart]').addEventListener('click', () => {
  closePause(false);
  card.reset();
  toast.hide();
  void launch();
});
q('[data-pause-results]').addEventListener('click', () => {
  closePause();
  game?.skipToResults();
});
q('[data-skip]').addEventListener('click', () => game?.skip());
q('[data-skip-all]').addEventListener('click', () => game?.skipToResults());

// Keep focus inside the pause dialog.
pauseMenu.addEventListener('keydown', (e) => {
  if (e.key !== 'Tab') return;
  const items = pauseMenu.querySelectorAll<HTMLElement>('button, a');
  const edge = items[e.shiftKey ? 0 : items.length - 1];
  if (document.activeElement === edge) {
    e.preventDefault();
    items[e.shiftKey ? items.length - 1 : 0].focus();
  }
});

const interactive = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('button, a, input, select, textarea, [contenteditable]');

window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (pauseOpen) {
    if (k === 'Escape' || k === 'p' || k === 'P') {
      e.preventDefault();
      closePause();
    }
    return;
  }
  if (screen === 'title') {
    if ((k === 'Enter' || k === ' ') && !interactive(e.target)) {
      e.preventDefault();
      void launch();
    }
    return;
  }
  if (screen !== 'run' || !game) return;
  if (k === 'n' || k === 'N') {
    e.preventDefault();
    game.skip();
  } else if (k === 'Escape') {
    e.preventDefault();
    game.skipToResults();
  } else if (k === 'p' || k === 'P') {
    e.preventDefault();
    openPause();
  } else if (k === 'm' || k === 'M') {
    sound.set(!sound.get());
  }
});

// A hidden tab already stops the loop; bring the player back to a pause menu.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'run' && game && (game.state === 'play' || game.state === 'transition'))
    openPause();
});

void boot();
