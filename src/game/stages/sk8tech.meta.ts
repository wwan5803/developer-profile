// Stage metadata for SK8Tech (2015). Kept apart from the stage code
// so the registry can read it without loading the stage.
import type { StageMeta } from '../contract';

const meta: StageMeta = {
  id: 'sk8tech',
  roleId: 'sk8tech',
  year: '2015',
  world: 'Neon boot city',
  verb: 'Collect',
  instruction: 'Grab the components that started it all',
  duration: 14,
  fog: { color: 0x050a17, near: 24, far: 104 },
  legend: { good: 'Tokens', bad: 'Spaghetti' },
  bloom: 0.7,
};

export default meta;
