import type { Role } from '@profile/shared/types';
import type { Stage } from '../contract';

export type GameState = 'title' | 'transition' | 'play' | 'finale' | 'results';

export interface RunSummary {
  score: number;
  /** 80..100 */
  uptime: number;
  /** Seconds from launch to the finale. */
  time: number;
  skills: string[];
  hits: number;
  collects: number;
  gates: number;
  /** Stages that were played to the end without skipping. */
  completed: number;
  skipped: boolean;
  autopilot: boolean;
}

/** Everything the engine tells the HTML layer. Keep implementations cheap. */
export interface UiHooks {
  /** A transition started: show the title card for stage `i`. */
  stageCard(i: number, total: number, stage: Stage, role: Role): void;
  /** Play started for stage `i`. */
  stagePlay(i: number): void;
  /** Score, uptime, skill count or combo multiplier changed. */
  stats(score: number, uptime: number, skills: number, mult: number): void;
  /** Stage `i` progress 0..1. Called often; only write a style. */
  progress(i: number, p: number): void;
  collect(label: string, sx: number, sy: number, points: number): void;
  gate(label: string | undefined, sx: number, sy: number, points: number): void;
  hit(label: string | undefined, sx: number, sy: number): void;
  fact(text: string): void;
  finale(): void;
  /** Where the horizon sits on screen (0 = top, 1 = bottom), for the HUD's fixed horizon ticks. */
  horizon(y: number): void;
  results(s: RunSummary): void;
}
