// Stage metadata for Covaler (2019). Kept apart from the stage code
// so the registry can read it without loading the stage.
import type { StageMeta } from '../contract';

const meta: StageMeta = {
  id: 'covaler',
  roleId: 'covaler',
  year: '2019',
  world: 'Data river',
  verb: 'Thread',
  instruction: 'Fly through the filters to build the dashboard',
  duration: 14,
  fog: { color: 0x021019, near: 16, far: 100 },
  legend: { good: 'Filter rings' },
  bloom: 0.85,
};

export default meta;
