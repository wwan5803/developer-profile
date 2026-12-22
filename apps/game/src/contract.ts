// Contract between the Overdrive engine and its stages. Stage files import
// only from here, from 'three' and from '@profile/shared/*'. Never import engine
// internals.
import type { Group, PerspectiveCamera, Scene, Vector3, WebGLRenderer } from 'three';
import type { Quality } from '@profile/shared/quality';
import type { Role } from '@profile/shared/types';

/**
 * World space. The player flies at z = 0 inside a corridor x ∈ [-BOUNDS.x, BOUNDS.x]
 * and y ∈ [-BOUNDS.y, BOUNDS.y]. The camera sits behind the player at about z = +7,
 * looking down -z. The world moves towards the camera: a stage spawns objects near
 * z = SPAWN_Z and moves them by +ctx.speed * dt each frame. Recycle (pool) objects
 * once z > DESPAWN_Z.
 */
export const BOUNDS = { x: 4, y: 2.4 } as const;
export const SPAWN_Z = -90;
export const DESPAWN_Z = 10;

/**
 * Camera layer for in-world text (label pills). The engine draws this layer in
 * a second pass after bloom and without tone mapping, so labels stay sharp and
 * at full contrast. Put an object on it with `mesh.layers.set(OVERLAY_LAYER)`.
 */
export const OVERLAY_LAYER = 1;

/**
 * GLSL that ends a ShaderMaterial fragment shader: the renderer's tone mapping
 * and output colour space, so custom materials match the built-in ones.
 */
export const GLSL_OUT = /* glsl */ `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;

export type { Quality } from '@profile/shared/quality';

export interface Palette {
  bg: number; // #05070d
  volt: number; // #c6ff3d, the primary accent and the player
  flow: number; // #3de0ff, the secondary accent
  heat: number; // #ff7a45, danger: bugs, crashes, red candles
  ink: number; // #e8ecf7
  dim: number; // #8a93ad
}

export type GameEvent =
  /** The player picked something up. `label` is shown as floating text and added to the results. */
  | { type: 'collect'; label: string; points?: number }
  /** The player hit a hazard. The engine applies shake, flash and an uptime penalty. There is no game over. */
  | { type: 'hit'; label?: string }
  /** The player passed a gate, ring or correct sort. */
  | { type: 'gate'; label?: string; points?: number }
  /** A short fact about Wesley, shown as a toast at most once every 3 s. */
  | { type: 'fact'; text: string };

export interface StageContext {
  scene: Scene;
  /** An empty group that the stage owns. Add everything here; the engine removes it on exit. */
  root: Group;
  camera: PerspectiveCamera;
  renderer: WebGLRenderer;
  quality: Quality;
  reduced: boolean;
  /**
   * Motion-comfort mode. It is on by default; players can turn it off from the title screen.
   * When it is on, stages must avoid anything that commonly causes motion sickness:
   * - pulsing or breathing corridor walls or tunnel radius;
   * - full-screen or large flashes and strobing;
   * - fast flicker;
   * - large background elements that move sideways or rotate across the view;
   * - dense near-field streaks.
   * Keep motion forward-only and the horizon stable.
   */
  comfort: boolean;
  palette: Palette;
  /** The profile role this stage represents. Use it for labels and facts. */
  role: Role;
  /** Player position (read only, updated each frame) and collision radius. */
  player: { pos: Vector3; radius: number };
  /**
   * Current forward speed in world units per second, eased by the engine:
   * ~21 and the same in every world in comfort mode, ~27 otherwise.
   */
  readonly speed: number;
  emit(e: GameEvent): void;
}

export interface StageMeta {
  id: string;
  /** Must match a Role.id in profile.ts. */
  roleId: string;
  year: string; // e.g. '2017'
  world: string; // e.g. 'Market canyon'
  verb: string; // a one-word mechanic shown big on the title card: 'Collect', 'Dodge'…
  instruction: string; // a ≤ 8-word hint: 'Ride the green, dodge the red'
  duration: number; // seconds of play, ~14
  /** Scene background and fog colour for this world; the engine cross-fades between stages. */
  fog: { color: number; near: number; far: number };
  /**
   * Bloom strength for this world, as a multiplier on the engine's (default 1).
   * Author every world for the no-bloom look (low tier, `?nobloom`) and use
   * this to tune how much glow bloom adds; never detect bloom to dim colours.
   */
  bloom?: number;
  /**
   * Optional legend for the title card: what to touch and what to avoid, in
   * one or two words each (e.g. { good: 'Tokens', bad: 'Spaghetti' }). The card
   * shows `good` next to the volt "collect / fly through" glyph and `bad` next
   * to the heat "avoid" glyph. Leave `bad` out when the world has no hazards.
   * Without a legend the card shows generic labels.
   */
  legend?: { good: string; bad?: string };
}

export interface Stage {
  meta: StageMeta;
  /** Build geometry and materials (instanced and pooled). Called during the transition before play. */
  enter(ctx: StageContext): void;
  /** Called every frame. `t` = seconds since the stage started, `p` = progress 0..1. No allocations here. */
  update(t: number, dt: number, p: number): void;
  /** Dispose every geometry, material and texture this stage created. */
  exit(): void;
  /**
   * Optional autopilot hint, called after update() on every play frame while
   * the autopilot or Story mode flies. Write the desired corridor x, y into
   * `out` (next collectible, ring or gate; clear of hazards) and return true,
   * or return false to let the engine fly its default sweep. No allocations.
   */
  autopilot?(out: Vector3): boolean;
}
