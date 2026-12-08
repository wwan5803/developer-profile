// Stage metadata for Everest Engineering (2026). Kept apart from the stage code
// so the registry can read it without loading the stage.
import type { StageMeta } from '../contract';

const meta: StageMeta = {
  id: 'everest',
  roleId: 'everest-amber',
  year: '2026',
  world: 'The live grid',
  verb: 'Charge',
  instruction: 'Collect energy from every vendor, deliver it to Amber',
  duration: 16,
  fog: { color: 0x02050b, near: 30, far: 105 },
  legend: { good: 'Vendor streams', bad: 'Vendor quirks' },
  bloom: 0.8,
};

export default meta;
