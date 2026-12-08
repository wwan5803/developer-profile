// The six career stages in flight order, by profile role id. The title screen
// uses this before the stage modules (and three.js) have loaded.
import type { Role } from '../../data/types';

export const ROSTER_ROLE_IDS = ['sk8tech', 'acy-capital', 'covaler', 'centr', 'onetwo', 'everest-amber'] as const;

/** "Everest Engineering · embedded with Amber Electric" → "Everest Engineering". */
export const shortCompany = (c: string) => c.split(' · ')[0].replace(/\s*\(.*\)$/, '');

export const startYear = (r: Role) => r.start.slice(0, 4);
