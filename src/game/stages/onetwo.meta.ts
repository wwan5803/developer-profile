// Stage metadata for OneTwo (2023). Kept apart from the stage code
// so the registry can read it without loading the stage.
import type { StageMeta } from '../contract';

const meta: StageMeta = {
  id: 'onetwo',
  roleId: 'onetwo',
  year: '2023',
  world: 'Ticket storm',
  verb: 'Sort',
  instruction: 'Steer tickets: automate left, escalate right',
  duration: 14,
  fog: { color: 0x04070f, near: 28, far: 100 },
  legend: { good: 'Tickets → matching gate', bad: 'Wrong gate' },
};

export default meta;
