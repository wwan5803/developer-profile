// Stage metadata for ACY Capital (2017). Kept apart from the stage code
// so the registry can read it without loading the stage.
import type { StageMeta } from '../contract';

const meta: StageMeta = {
  id: 'acy',
  roleId: 'acy-capital',
  year: '2017',
  world: 'Market canyon',
  verb: 'Dodge',
  instruction: 'Ride the green, dodge the red',
  duration: 14,
  fog: { color: 0x020604, near: 16, far: 94 },
  legend: { good: 'Green lanes', bad: 'Red candles' },
};

export default meta;
