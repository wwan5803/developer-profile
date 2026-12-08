// Overdrive engine: owns the scene, camera, player and the run sequencer
// (title → [transition → play] × 6 → finale → results), and implements
// StageContext.emit. Stages only see the contract.
import { Color, Fog, Group, HemisphereLight, PerspectiveCamera, Scene, Vector3 } from 'three';
import type { Role } from '../../data/types';
import { addFrame } from '../../perf/loop';
import { BOUNDS, type GameEvent, type Quality, type Stage, type StageContext } from '../contract';
import { Backdrop } from './backdrop';
import { disposeTree } from './dispose';
import { Fx } from './fx';
import { Input } from './input';
import { PALETTE } from './palette';
import { PLAYER_RADIUS, Player } from './player';
import { Sfx } from './audio';
import type { GameState, RunSummary, UiHooks } from './types';
import { View } from './view';

export interface GameOptions {
  canvas: HTMLCanvasElement;
  quality: Quality;
  reduced: boolean;
  /** Motion-comfort mode; see StageContext.comfort. */
  comfort: boolean;
  fast: boolean;
  stages: Stage[];
  roles: Role[];
  ui: UiHooks;
}

const UPTIME_FLOOR = 80;
const HIT_COST = 1.2;
const HIT_COOLDOWN = 0.4;
const FACT_GAP = 3;
const TITLE_FOG = { color: PALETTE.bg, near: 60, far: 420 };

/** Cruise speeds in world units per second. Comfort mode never ramps between worlds. */
const SPEED = { story: 17, comfort: 21, normal: 26, ramp: 0.4 };

const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export class Game {
  state: GameState = 'title';
  paused = false;
  autopilot = false;
  readonly sfx = new Sfx();
  readonly quality: Quality;
  readonly reduced: boolean;
  /** Motion-comfort mode. Takes effect at once for the engine, and for stages from the next world. */
  comfort: boolean;

  /** World units per second, read by stages via ctx.speed. */
  speed = 10;
  score = 0;
  uptime = 100;
  readonly skills = new Set<string>();

  private scene = new Scene();
  private camera = new PerspectiveCamera(55, 1, 0.1, 700);
  private view: View;
  private backdrop: Backdrop;
  private player: Player;
  private fx = new Fx();
  private input: Input;
  private fog: Fog;
  private bgColor = new Color(PALETTE.bg);

  private stages: Stage[];
  private roles: Role[];
  /** Every stack item in the profile: a gate labelled with one counts as a skill. */
  private stack = new Set<string>();
  private ui: UiHooks;
  private fast: boolean;
  private stop: () => void;

  // Sequencer.
  private idx = -1;
  private active: Stage | null = null;
  private activeRoot: Group | null = null;
  private activeFailed = false;
  private outgoing: Stage | null = null;
  private outgoingRoot: Group | null = null;
  private stageT = 0;
  private outT = 0;
  private phaseT = 0;
  private swapped = false;
  private finaleLen = 2.8;
  private fogFrom = new Color();
  private fogTo = new Color();
  private fogFromFar = 300;
  private fogToNear = 20;
  private fogToFar = 100;
  // Bloom strength per world (meta.bloom), cross-faded with the fog.
  private bloomFrom = 1;
  private bloomTo = 1;
  private bloomNow = 1;

  // Run stats.
  private time = 0;
  private runTime = 0;
  private combo = 0;
  private hits = 0;
  private collects = 0;
  private gates = 0;
  private completed = 0;
  private skipped = false;
  private lastHit = -9;
  private lastFact = -9;
  private pendingFact: string | null = null;
  private lastProgress = -1;

  // Camera.
  private baseFov = 55;
  private baseDist = 7;
  private follow = 0.3;
  private portrait = false;
  private fovKick = 0;
  private shake = 0;
  private roll = 0;
  private pull = 0;
  private camTarget = new Vector3();
  private look = new Vector3();
  private lookTarget = new Vector3();
  private tmp = new Vector3();
  private apOut = new Vector3();
  private apX = 0;
  private apY = 0;

  // Debug stats.
  fps = 0;
  private fpsFrames = 0;
  private fpsT = 0;

  constructor(o: GameOptions) {
    this.quality = o.quality;
    this.reduced = o.reduced;
    this.comfort = o.comfort;
    this.autopilot = o.reduced;
    this.fast = o.fast;
    this.stages = o.stages;
    this.roles = o.roles;
    for (const r of o.roles) for (const k of r.stack) this.stack.add(k);
    this.ui = o.ui;
    if (o.fast) this.finaleLen = 1.6;

    this.fog = new Fog(TITLE_FOG.color, TITLE_FOG.near, TITLE_FOG.far);
    this.scene.fog = this.fog;
    this.scene.background = this.bgColor;
    this.scene.add(new HemisphereLight(0x9db8ff, 0x0a0f1c, 1.1));

    this.view = new View(o.canvas, o.quality, this.scene, this.camera, (w, h) => this.onResize(w, h));
    this.view.renderer.info.autoReset = false;
    this.backdrop = new Backdrop(o.quality);
    this.player = new Player(o.quality);
    this.input = new Input(o.canvas);
    this.input.setSize(this.view.width, this.view.height);
    this.scene.add(this.backdrop.group, this.player.group, this.fx.group);
    this.applyComfort();
    this.onResize(this.view.width, this.view.height);
    this.player.reset(this.idleX(), this.idleY());
    this.camera.position.set(0, 1.1, this.baseDist);
    this.look.set(0, 0, -14);

    this.stop = addFrame((_t, dt) => this.frame(dt));
  }

  get renderer() {
    return this.view.renderer;
  }

  // ---- Public controls ------------------------------------------------------

  /** Start a run from the title or results, or restart one in progress. */
  launch() {
    this.paused = false;
    this.resetRun();
    this.input.enabled = true;
    this.input.reset(this.player.pos.x, this.player.pos.y);
    this.beginTransition(0);
  }

  /** Next stage (N). During a transition this jumps straight into play. */
  skip() {
    if (this.paused) return;
    if (this.state === 'play') {
      this.skipped = true;
      this.endStage();
    } else if (this.state === 'transition') {
      if (!this.swapped) this.swapIn();
      this.startPlay();
    }
  }

  /** Straight to the finale (Esc). */
  skipToResults() {
    if (this.state === 'transition' || this.state === 'play') {
      this.skipped = true;
      this.retireOutgoing();
      this.retireActive();
      this.beginFinale(true);
    } else if (this.state === 'finale') {
      this.phaseT = this.finaleLen;
    }
  }

  setPaused(p: boolean) {
    this.paused = p;
    if (p) this.view.render();
  }

  setAutopilot(on: boolean) {
    this.autopilot = on;
  }

  /** Comfort mode. Stages read ctx.comfort when they enter, so a world in play keeps its look. */
  setComfort(on: boolean) {
    if (this.comfort === on) return;
    this.comfort = on;
    this.applyComfort();
    this.onResize(this.view.width, this.view.height);
  }

  /** Comfort or Story mode: the calm camera and effects. */
  private get calm() {
    return this.comfort || this.reduced;
  }

  private applyComfort() {
    const level = this.reduced ? 2 : this.comfort ? 1 : 0;
    this.backdrop.setComfort(level);
    this.player.setComfort(level);
    this.fx.gain = this.reduced ? 0.35 : this.comfort ? 0.5 : 0.8;
  }

  /** Stats for the ?debug=1 overlay. */
  debug() {
    const info = this.view.renderer.info;
    return {
      fps: this.fps,
      ms: this.view.frameMs,
      calls: info.render.calls,
      tris: info.render.triangles,
      geos: info.memory.geometries,
      tex: info.memory.textures,
      tier: this.quality,
      dpr: this.view.dpr,
      bloom: this.view.bloomOn,
      drops: this.view.drops,
      state: this.state,
      stage: this.idx >= 0 ? this.stages[this.idx]?.meta.id ?? '-' : '-',
      speed: this.speed,
    };
  }

  dispose() {
    this.stop();
    this.retireOutgoing();
    this.retireActive();
    this.backdrop.dispose();
    this.player.dispose();
    this.fx.dispose();
    this.input.dispose();
    this.sfx.dispose();
    this.view.dispose();
  }

  // ---- Layout -----------------------------------------------------------------

  private onResize(w: number, h: number) {
    const aspect = w / h;
    this.portrait = aspect < 1;
    this.camera.aspect = aspect;
    // Widen the FOV and pull back on portrait so the corridor still fits.
    this.baseFov = aspect >= 1.2 ? 55 : Math.min(80, 55 + (1.2 - aspect) * 34);
    // How much of the player's lateral offset the camera follows. Low values
    // keep the world from swinging, at the cost of a slightly wider shot.
    this.follow = this.reduced ? (this.portrait ? 0.34 : 0.24) : this.comfort ? (this.portrait ? 0.4 : 0.3) : this.portrait ? 0.5 : 0.38;
    const tanV = Math.tan((this.baseFov * Math.PI) / 360);
    const needW = BOUNDS.x * (1 - this.follow) + 1.3;
    const needH = BOUNDS.y * (1 - this.follow) + 1.6;
    this.baseDist = Math.max(7, needW / (tanV * aspect), needH / tanV);
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
    // Where the horizon sits on screen, for the HUD's fixed horizon ticks.
    this.ui.horizon(0.5 - (0.5 * (1 / (14 + this.baseDist))) / tanV);
    this.player?.setViewport(h, this.baseFov);
    this.input?.setSize(w, h);
    if (this.paused) this.view?.render();
  }

  private idleX() {
    return this.portrait ? 0 : 2.5;
  }
  private idleY() {
    return this.portrait ? 1.9 : 0.35;
  }

  // ---- Sequencer --------------------------------------------------------------

  private resetRun() {
    this.retireOutgoing();
    this.retireActive();
    this.score = 0;
    this.uptime = 100;
    this.skills.clear();
    this.time = this.runTime = 0;
    this.combo = this.hits = this.collects = this.gates = this.completed = 0;
    this.skipped = false;
    this.lastHit = this.lastFact = -9;
    this.pendingFact = null;
    this.pull = 0;
    this.fx.clear();
    this.ui.stats(0, 100, 0, 1);
  }

  private roleFor(stage: Stage, i: number): Role {
    return this.roles.find((r) => r.id === stage.meta.roleId) ?? this.roles[i] ?? this.roles[0];
  }

  private beginTransition(i: number) {
    this.idx = i;
    this.state = 'transition';
    this.phaseT = 0;
    this.swapped = false;
    this.lastProgress = -1;
    this.pendingFact = null;
    const next = this.stages[i];
    this.fogFrom.copy(this.fog.color);
    this.fogFromFar = this.fog.far;
    this.fogTo.setHex(next.meta.fog.color);
    this.fogToNear = next.meta.fog.near;
    this.fogToFar = next.meta.fog.far;
    this.bloomFrom = this.bloomNow;
    this.bloomTo = next.meta.bloom ?? 1;
    if (!this.calm) this.fovKick = Math.max(this.fovKick, 2);
    this.sfx.whoosh(this.transLen());
    this.ui.stageCard(i, this.stages.length, next, this.roleFor(next, i));
    this.ui.progress(i, 0);
  }

  private transLen() {
    return this.fast ? 1.1 : 1.8;
  }

  /** Mid-transition: retire the previous world and build the next one. */
  private swapIn() {
    this.swapped = true;
    this.retireOutgoing();
    const stage = this.stages[this.idx];
    const root = new Group();
    root.name = `stage:${stage.meta.id}`;
    this.scene.add(root);
    this.active = stage;
    this.activeRoot = root;
    this.activeFailed = false;
    const ctx = this.makeCtx(stage, root, this.idx);
    try {
      stage.enter(ctx);
    } catch (err) {
      console.error(`[overdrive] stage "${stage.meta.id}" enter() failed`, err);
      this.activeFailed = true;
    }
    this.view.hold(1.2);
  }

  private startPlay() {
    this.state = 'play';
    this.stageT = 0;
    this.phaseT = 0;
    this.fog.color.copy(this.fogTo);
    this.bloomNow = this.bloomTo;
    this.fog.near = this.fogToNear;
    this.fog.far = this.fogToFar;
    this.ui.stagePlay(this.idx);
  }

  private endStage() {
    if (!this.active) return;
    if (!this.skipped || this.stageT >= this.duration()) this.completed++;
    // The finished world keeps running while the fog closes over it.
    this.outgoing = this.active;
    this.outgoingRoot = this.activeRoot;
    this.outT = this.stageT;
    this.active = null;
    this.activeRoot = null;
    if (this.idx + 1 < this.stages.length) this.beginTransition(this.idx + 1);
    else {
      this.retireOutgoing();
      this.beginFinale(false);
    }
  }

  private duration() {
    const d = this.stages[this.idx]?.meta.duration ?? 14;
    return this.fast ? d * 0.25 : d;
  }

  private retireOutgoing() {
    if (!this.outgoing) return;
    this.safeExit(this.outgoing, this.outgoingRoot);
    this.outgoing = null;
    this.outgoingRoot = null;
  }

  private retireActive() {
    if (!this.active) return;
    this.safeExit(this.active, this.activeRoot);
    this.active = null;
    this.activeRoot = null;
  }

  private safeExit(stage: Stage, root: Group | null) {
    try {
      stage.exit();
    } catch (err) {
      console.error(`[overdrive] stage "${stage.meta.id}" exit() failed`, err);
    }
    if (root) {
      disposeTree(root);
      root.removeFromParent();
      root.clear();
    }
  }

  private beginFinale(short: boolean) {
    this.state = 'finale';
    this.phaseT = short ? this.finaleLen * 0.35 : 0;
    this.input.enabled = false;
    this.fogFrom.copy(this.fog.color);
    this.fogFromFar = this.fog.far;
    this.bloomFrom = this.bloomNow;
    this.ui.progress(this.stages.length - 1, 1);
    this.ui.finale();
    this.sfx.online();
    // A slow, soft shockwave rather than a flash.
    const calm = this.calm;
    this.fx.burst(this.player.pos.x, this.player.pos.y, 0, PALETTE.flow, calm ? 7 : 16, calm ? 2.4 : 1.8, false);
    this.fx.burst(this.player.pos.x, this.player.pos.y, 0, PALETTE.volt, calm ? 4 : 9, calm ? 1.8 : 1.3, false);
    this.player.flash(calm ? 0.8 : 1.4);
  }

  private finishRun() {
    this.state = 'results';
    const s: RunSummary = {
      score: Math.round(this.score),
      uptime: Math.round(this.uptime * 10) / 10,
      time: this.runTime,
      skills: [...this.skills],
      hits: this.hits,
      collects: this.collects,
      gates: this.gates,
      completed: this.completed,
      skipped: this.skipped,
      autopilot: this.autopilot,
    };
    this.ui.results(s);
  }

  // ---- Stage context ------------------------------------------------------------

  private makeCtx(stage: Stage, root: Group, i: number): StageContext {
    const game = this;
    return {
      scene: this.scene,
      root,
      camera: this.camera,
      renderer: this.view.renderer,
      quality: this.quality,
      reduced: this.reduced,
      comfort: this.calm,
      palette: PALETTE,
      role: this.roleFor(stage, i),
      player: { pos: this.player.pos, radius: PLAYER_RADIUS },
      get speed() {
        return game.speed;
      },
      emit: (e: GameEvent) => this.emit(e),
    };
  }

  private screen(out: { x: number; y: number }) {
    this.tmp.copy(this.player.pos).project(this.camera);
    out.x = (this.tmp.x * 0.5 + 0.5) * this.view.width;
    out.y = (0.5 - this.tmp.y * 0.5) * this.view.height;
    return out;
  }
  private sxy = { x: 0, y: 0 };

  private mult() {
    return 1 + Math.min(3, Math.floor(this.combo / 6));
  }

  private emit(e: GameEvent) {
    if (this.state === 'results' || this.state === 'title') return;
    switch (e.type) {
      case 'collect': {
        this.combo++;
        const pts = Math.round((e.points ?? 100) * this.mult());
        this.score += pts;
        this.collects++;
        if (e.label) this.skills.add(e.label);
        this.player.flash(0.6);
        this.sfx.blip(1 + Math.min(this.combo, 12) * 0.04);
        const p = this.screen(this.sxy);
        this.ui.collect(e.label, p.x, p.y, pts);
        this.ui.stats(this.score, this.uptime, this.skills.size, this.mult());
        break;
      }
      case 'gate': {
        this.combo++;
        const pts = Math.round((e.points ?? 250) * this.mult());
        this.score += pts;
        this.gates++;
        if (e.label && this.stack.has(e.label)) this.skills.add(e.label);
        // In comfort mode the ring stays put instead of drifting past the camera.
        this.fx.burst(this.player.pos.x, this.player.pos.y, this.player.pos.z, PALETTE.volt, this.calm ? 1.6 : 3, 0.8, !this.calm);
        this.player.flash(1);
        if (!this.calm) this.fovKick = Math.max(this.fovKick, 1.5);
        this.sfx.chime();
        const p = this.screen(this.sxy);
        this.ui.gate(e.label, p.x, p.y, pts);
        this.ui.stats(this.score, this.uptime, this.skills.size, this.mult());
        break;
      }
      case 'hit': {
        if (this.time - this.lastHit < HIT_COOLDOWN) return;
        this.lastHit = this.time;
        this.hits++;
        this.combo = 0;
        this.uptime = Math.max(UPTIME_FLOOR, this.uptime - HIT_COST);
        // Comfort mode never shakes the camera; the HUD tints the screen edges instead.
        if (!this.calm) this.shake = 1;
        this.sfx.thud();
        this.fx.burst(this.player.pos.x, this.player.pos.y, this.player.pos.z, PALETTE.heat, this.calm ? 1.2 : 1.8, 0.6, !this.calm);
        const p = this.screen(this.sxy);
        this.ui.hit(e.label, p.x, p.y);
        this.ui.stats(this.score, this.uptime, this.skills.size, this.mult());
        break;
      }
      case 'fact':
        // The outgoing stage still updates early in a transition; its late facts belong to it, not the next world.
        if (this.state !== 'play') return;
        this.pendingFact = e.text;
        this.flushFact();
        break;
    }
  }

  /** Facts never overlap the title card and show at most once every 3 s. */
  private flushFact() {
    if (!this.pendingFact || this.state !== 'play' || this.stageT < 0.9) return;
    if (this.time - this.lastFact < FACT_GAP) return;
    this.lastFact = this.time;
    this.ui.fact(this.pendingFact);
    this.pendingFact = null;
  }

  // ---- Frame ----------------------------------------------------------------------

  private frame(dt: number) {
    if (this.paused) return;
    this.time += dt;
    this.view.sample(dt);
    this.fpsFrames++;
    this.fpsT += dt;
    if (this.fpsT >= 0.5) {
      this.fps = Math.round(this.fpsFrames / this.fpsT);
      this.fpsFrames = 0;
      this.fpsT = 0;
    }

    let warp = 0;
    const calm = this.calm;
    let targetSpeed = this.reduced ? 6 : 10;
    const base = this.reduced
      ? SPEED.story
      : this.comfort
        ? SPEED.comfort
        : SPEED.normal + Math.max(0, this.idx) * SPEED.ramp;
    let grid = this.backdrop.gridLevel;
    let streaks = 0.5;
    let stars = 1;

    switch (this.state) {
      case 'title':
        grid = 1;
        streaks = calm ? 0.35 : 0.5;
        break;
      case 'transition': {
        const T = this.transLen();
        this.phaseT += dt;
        this.runTime += dt;
        const u = this.phaseT / T;
        const swapAt = T * 0.32;
        // Comfort: no surge and no warp, just a fade through the fog. Otherwise a mild jump.
        const hump = Math.sin(Math.PI * clamp01(u));
        warp = calm ? 0 : 0.6 * hump;
        targetSpeed = calm ? base : base + 18 * hump;
        streaks = calm ? (this.reduced ? 0.12 : 0.26) : 0.4 + warp * 0.5;
        grid = Math.max(0, grid - dt * 1.6);
        stars = 0.6;
        // Fog: close over the old world, swap, then open on the new one.
        const cu = easeInOut(clamp01(u / 0.6));
        this.fog.color.copy(this.fogFrom).lerp(this.fogTo, cu);
        this.bloomNow = this.bloomFrom + (this.bloomTo - this.bloomFrom) * cu;
        if (this.phaseT < swapAt) {
          const k = easeInOut(this.phaseT / swapAt);
          this.fog.near = 0;
          this.fog.far = this.fogFromFar + (2 - this.fogFromFar) * k;
          if (this.outgoing) {
            this.outT += dt;
            this.stepStage(this.outgoing, this.outT, dt, 1, true);
          }
        } else {
          if (!this.swapped) this.swapIn();
          const k = easeInOut(clamp01((this.phaseT - swapAt) / (T - swapAt)));
          this.fog.near = this.fogToNear * k;
          this.fog.far = 2 + (this.fogToFar - 2) * k;
          // Hold the new world at t = 0 so its shaders follow the opening fog.
          if (this.active && !this.activeFailed) this.stepStage(this.active, 0, 0, 0, false);
        }
        if (this.phaseT >= T) this.startPlay();
        break;
      }
      case 'play': {
        this.stageT += dt;
        this.runTime += dt;
        targetSpeed = base;
        streaks = this.reduced ? 0.12 : calm ? 0.22 : 0.3;
        grid = Math.max(0, grid - dt * 1.6);
        stars = 0.5;
        const d = this.duration();
        const p = Math.min(1, this.stageT / d);
        if (this.active && !this.activeFailed) {
          this.stepStage(this.active, this.stageT, dt, p, false);
        }
        if (p - this.lastProgress > 0.004 || p === 1) {
          this.lastProgress = p;
          this.ui.progress(this.idx, p);
        }
        this.flushFact();
        if (this.stageT >= d) this.endStage();
        break;
      }
      case 'finale': {
        this.phaseT += dt;
        const u = clamp01(this.phaseT / this.finaleLen);
        targetSpeed = calm ? base * (1 - u) + 8 * u : 36 * (1 - u) + 8;
        warp = calm ? 0 : 0.3 * (1 - u);
        streaks = calm ? 0.25 : 0.55 - u * 0.2;
        grid = Math.min(1, grid + dt * 1.4);
        this.pull = easeInOut(clamp01(u * 1.25));
        this.fog.color.copy(this.fogFrom).lerp(this.bgColor.setHex(PALETTE.bg), clamp01(u * 2));
        this.bloomNow = this.bloomFrom + (1 - this.bloomFrom) * clamp01(u * 2);
        this.fog.near = TITLE_FOG.near * u;
        this.fog.far = this.fogFromFar + (TITLE_FOG.far - this.fogFromFar) * u;
        // A slow swell and fade (no strobe): in over 0.4 s, out by ~2.2 s.
        const swell = smooth(0, 0.4, this.phaseT) * (1 - smooth(0.6, 2.2, this.phaseT));
        this.view.setBloomBoost(1 + (this.reduced ? 0.1 : calm ? 0.2 : 0.45) * swell);
        if (this.phaseT >= this.finaleLen) {
          this.view.setBloomBoost(1);
          this.finishRun();
        }
        break;
      }
      case 'results':
        targetSpeed = 8;
        grid = Math.min(1, grid + dt);
        streaks = 0.45;
        break;
    }
    this.scene.background = this.fog.color;
    this.view.setBloomLevel(this.bloomNow);

    this.speed += (targetSpeed - this.speed) * (1 - Math.exp(-dt * 2.6));
    this.backdrop.gridLevel = grid;
    this.backdrop.streakLevel += (streaks - this.backdrop.streakLevel) * Math.min(1, dt * 4);
    this.backdrop.starLevel += (stars - this.backdrop.starLevel) * Math.min(1, dt * 2);

    // Steering target.
    let tx: number;
    let ty: number;
    let ease = 7;
    const flying = this.state === 'transition' || this.state === 'play';
    if (flying && !this.autopilot) {
      // Manual steering is low-passed too: pointer and drag input arrive in
      // steps, and two chained filters keep the player's motion free of jerk.
      this.input.update(dt);
      const k = 1 - Math.exp(-dt * (calm ? 9 : 12));
      this.apX += (this.input.tx - this.apX) * k;
      this.apY += (this.input.ty - this.apY) * k;
      tx = this.apX;
      ty = this.apY;
      ease = calm ? 6 : 7;
    } else if (flying) {
      // Story mode / autopilot: the stage names a target (the next pickup or
      // gate, clear of hazards); otherwise a smooth Lissajous sweep. The target
      // is low-passed so a hand-over between goals never snaps.
      if (this.stageAutopilot(this.apOut)) {
        tx = Math.max(-BOUNDS.x, Math.min(BOUNDS.x, this.apOut.x));
        ty = Math.max(-BOUNDS.y, Math.min(BOUNDS.y, this.apOut.y));
      } else {
        const t = this.time * (this.reduced ? 0.8 : 1);
        tx = BOUNDS.x * 0.72 * Math.sin(t * 0.55);
        ty = BOUNDS.y * 0.6 * Math.sin(t * 0.83 + 0.6);
      }
      const k = 1 - Math.exp(-dt * 9);
      this.apX += (tx - this.apX) * k;
      this.apY += (ty - this.apY) * k;
      tx = this.apX;
      ty = this.apY;
      ease = 6.5;
    } else if (this.state === 'finale' || this.state === 'results') {
      tx = 0;
      ty = this.portrait ? 0.6 : 0.2;
      ease = 2.5;
    } else {
      tx = this.idleX() + Math.sin(this.time * 0.7) * 0.35;
      ty = this.idleY() + Math.sin(this.time * 1.1) * 0.22;
      ease = 2.5;
    }
    if (!flying) {
      this.apX = this.player.pos.x;
      this.apY = this.player.pos.y;
    }
    this.player.update(dt, this.time, tx, ty, this.speed, ease, this.camera);
    this.fx.update(dt, this.speed);
    this.backdrop.update(dt, this.time, this.speed, warp);
    this.updateCamera(dt, warp);

    this.view.renderer.info.reset();
    this.view.render();
  }

  private stageAutopilot(out: Vector3): boolean {
    const stage = this.active;
    if (this.state !== 'play' || !stage?.autopilot || this.activeFailed) return false;
    try {
      return stage.autopilot(out) && Number.isFinite(out.x) && Number.isFinite(out.y);
    } catch (err) {
      console.error(`[overdrive] stage "${stage.meta.id}" autopilot() failed`, err);
      return false;
    }
  }

  private stepStage(stage: Stage, t: number, dt: number, p: number, outgoing: boolean) {
    try {
      stage.update(t, dt, p);
    } catch (err) {
      console.error(`[overdrive] stage "${stage.meta.id}" update() failed`, err);
      if (outgoing) this.retireOutgoing();
      else this.activeFailed = true;
    }
  }

  private updateCamera(dt: number, warp: number) {
    const cam = this.camera;
    const p = this.player.pos;
    const calm = this.calm;
    const flying = this.state === 'transition' || this.state === 'play';
    const f = flying ? this.follow : this.state === 'title' ? 0 : calm ? 0.1 : 0.2;
    const dist = this.baseDist + this.pull * (calm ? 6 : 12);
    this.camTarget.set(p.x * f, p.y * f * 0.8 + 1.1 + this.pull * (calm ? 1.5 : 3.5), dist);
    // Strong damping: the camera drifts after the player rather than tracking it.
    const rate = flying ? (this.reduced ? 1.6 : this.comfort ? 2.2 : 3.5) : 2;
    const k = 1 - Math.exp(-dt * rate);
    cam.position.lerp(this.camTarget, k);

    // Comfort mode never shakes. Otherwise a short, small, smooth wobble.
    this.shake = Math.max(0, this.shake - dt * 3.5);
    if (this.shake > 0 && !calm) {
      const s = this.shake * this.shake * 0.06;
      cam.position.x += Math.sin(this.time * 41) * s;
      cam.position.y += Math.sin(this.time * 33 + 1.3) * s;
    }

    if (calm) {
      // Translate, never turn: a fixed view direction keeps the horizon level
      // and still, and only near objects show parallax.
      this.look.set(cam.position.x, cam.position.y - 1 - this.pull * 1.5, cam.position.z - 14 - this.baseDist);
      cam.lookAt(this.look);
    } else {
      this.lookTarget.set(p.x * f * 1.1, p.y * f + 0.1 - this.pull * 2, -14);
      this.look.lerp(this.lookTarget, k);
      cam.lookAt(this.look);
      // A hint of bank, heavily smoothed and capped at ~2 degrees.
      const want = flying ? Math.max(-0.035, Math.min(0.035, -this.player.vel.x * 0.004)) : 0;
      this.roll += (want - this.roll) * (1 - Math.exp(-dt * 2.5));
      cam.rotateZ(this.roll);
    }

    // Comfort: a constant FOV. Otherwise at most +3 degrees on gates and warps.
    this.fovKick = Math.max(0, this.fovKick - dt * 4);
    const fov = this.baseFov + (calm ? 0 : Math.min(3, this.fovKick + warp * 2));
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}
