// Stage metadata for Centr (2021). Kept apart from the stage code
// so the registry can read it without loading the stage.
import type { StageMeta } from '../contract';

const meta: StageMeta = {
  id: 'centr',
  roleId: 'centr',
  year: '2021',
  world: 'Heartbeat tunnel',
  verb: 'Survive',
  instruction: 'Stay crash-free: grab test shields, dodge bugs',
  duration: 14,
  fog: { color: 0x0f0508, near: 12, far: 90 },
  legend: { good: 'Test shields', bad: 'Crash bugs' },
};

export default meta;
