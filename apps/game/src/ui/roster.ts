// The six career stages in flight order, by profile role id, and the role
// lookups that the title, the engine and the results share. The title screen
// uses this before the stage modules (and three.js) have loaded.
import type { Role } from '@profile/shared/types';
import type { Stage } from '../contract';

export const ROSTER_ROLE_IDS = ['sk8tech', 'acy-capital', 'covaler', 'centr', 'onetwo', 'everest-amber'] as const;

/** "Everest Engineering · embedded with Amber Electric" → "Everest Engineering". */
export const shortCompany = (c: string) => c.split(' · ')[0].replace(/\s*\(.*\)$/, '');

export const startYear = (r: Role) => r.start.slice(0, 4);

/** The role a stage stands for: its meta.roleId, else the role in the same position. */
export const roleFor = (roles: Role[], stage: Stage, i: number): Role =>
  roles.find((r) => r.id === stage.meta.roleId) ?? roles[i] ?? roles[0];

/** Every stack item in the profile: a gate labelled with one counts as a skill. */
export const stackOf = (roles: Role[]) => new Set(roles.flatMap((r) => r.stack));
