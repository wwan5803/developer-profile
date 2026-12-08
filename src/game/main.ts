// Overdrive shell: wires the static HTML screens to the engine. The title is
// already painted by game/index.html; three.js and the stages load in parallel.
import '../styles/tokens.css';
import './game.css';
import { profile } from '../data/profile';
import { getQuality, prefersReducedMotion } from '../perf/quality';
import { esc } from '../ui/dom';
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
  try {
    return localStorage.getItem(COMFORT_KEY) !== '0';
  } catch {
    return true;
  }
}
let comfort = readComfort();
root.toggleAttribute('data-comfort', comfort || reduced);

const canvas = q<HTMLCanvasElement>('[data-canvas]');
const titleEl = q('[data-screen="title"]');
const resultsEl = q('[data-screen="results"]');
const launchBtn = q<HTMLButtonElement>('[data-launch]');
const autoBtn = q<HTMLButtonElement>('[data-autopilot]');
const comfortBtn = q<HTMLButtonElement>('[data-comfort-toggle]');
const soundBtns = [q<HTMLButtonElement>('[data-sound]'), q<HTMLButtonElement>('[data-sound-hud]')];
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
let soundOn = false;
let pauseOpen = false;
let wantLaunch = false;

// ---- Title ------------------------------------------------------------------

const roles = ROSTER_ROLE_IDS.map((id) => profile.roles.find((r) => r.id === id)).filter((r) => !!r);
q('[data-route]').innerHTML = roles
  .map((r, i) => `<li style="--i:${i}"><span class="od-route__y">${esc(startYear(r))}</span><span class="od-route__c">${esc(shortCompany(r.company))}</span></li>`)
  .join('');

const hint = q('[data-controls-hint]');
if (reduced) {
  hint.textContent = 'Story mode is on: autopilot flies and the camera stays steady. Sit back and watch.';
  q('[data-autopilot-label]').textContent = 'Story mode';
} else if (coarse) {
  hint.textContent = 'Drag anywhere to steer. You can’t crash, so just fly.';
}

function setPressed(btn: HTMLButtonElement, on: boolean) {
  btn.setAttribute('aria-pressed', String(on));
}
setPressed(autoBtn, autopilot);

function showBest() {
  const best = readBest();
  const el = q('[data-best]');
  if (best) {
    el.hidden = false;
    el.textContent = `Your best: ${new Intl.NumberFormat('en-AU').format(best.score)} pts · ${best.uptime.toFixed(1)}% uptime`;
  }
}
showBest();

autoBtn.addEventListener('click', () => {
  autopilot = !autopilot;
  setPressed(autoBtn, autopilot);
  game?.setAutopilot(autopilot);
});

setPressed(comfortBtn, comfort);
comfortBtn.addEventListener('click', () => {
  comfort = !comfort;
  setPressed(comfortBtn, comfort);
  root.toggleAttribute('data-comfort', comfort || reduced);
  try {
    localStorage.setItem(COMFORT_KEY, comfort ? '1' : '0');
  } catch {
    /* private mode: the choice lasts for this visit */
  }
  game?.setComfort(comfort);
});

function setSound(on: boolean) {
  soundOn = on;
  for (const b of soundBtns) setPressed(b, on);
  soundBtns[1].setAttribute('aria-label', on ? 'Mute sound (M)' : 'Turn sound on (M)');
  game?.sfx.setMuted(!on);
}
for (const b of soundBtns) b.addEventListener('click', () => setSound(!soundOn));
setSound(false);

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
    flash.classList.remove('is-on');
    void flash.offsetWidth;
    flash.classList.add('is-on');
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
    game.sfx.setMuted(!soundOn);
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
  window.setTimeout(() => {
    if (screen !== 'title') titleEl.hidden = true;
  }, reduced ? 0 : 650);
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
  const items = Array.from(pauseMenu.querySelectorAll<HTMLElement>('button, a'));
  const first = items[0];
  const last = items[items.length - 1];
  if (e.shiftKey && document.activeElement === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && document.activeElement === last) {
    e.preventDefault();
    first.focus();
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
    setSound(!soundOn);
  }
});

// A hidden tab already stops the loop; bring the player back to a pause menu.
document.addEventListener('visibilitychange', () => {
  if (document.hidden && screen === 'run' && game && (game.state === 'play' || game.state === 'transition')) openPause();
});

void boot();
