// Stage registry. Loads the six career stages in order and falls back to the
// stub for any module that is missing or fails to load, so a stage still in
// progress never breaks the build or the run. Each stage's metadata lives in
// meta.ts, which both the stage and this registry import.
import type { Stage } from '../contract';
import { makeStub } from './_stub';
import { STAGE_META } from './meta';

type StageId = keyof typeof STAGE_META;
type Mod = { default?: Stage };
// Only stage modules: helpers (`_*.ts`, kit/), metadata and this file are excluded.
const modules = import.meta.glob<Mod>(['./*.ts', '!./index.ts', '!./_*.ts', '!./meta.ts']);

function isStage(s: unknown): s is Stage {
  const st = s as Stage | undefined;
  return (
    !!st &&
    typeof st.enter === 'function' &&
    typeof st.update === 'function' &&
    typeof st.exit === 'function' &&
    !!st.meta &&
    typeof st.meta.duration === 'number'
  );
}

/** Loads all six stages in career order. Never rejects. */
export async function loadStages(): Promise<{ stages: Stage[]; stubbed: StageId[] }> {
  const stubbed: StageId[] = [];
  const stages = await Promise.all(
    (Object.keys(STAGE_META) as StageId[]).map(async (id) => {
      const load = modules[`./${id}.ts`];
      if (load) {
        try {
          const mod = await load();
          if (isStage(mod.default)) return mod.default;
          console.warn(`[overdrive] stage "${id}" has no valid default export; using the stub.`);
        } catch (err) {
          console.warn(`[overdrive] stage "${id}" failed to load; using the stub.`, err);
        }
      }
      stubbed.push(id);
      return makeStub(STAGE_META[id]);
    }),
  );
  return { stages, stubbed };
}
