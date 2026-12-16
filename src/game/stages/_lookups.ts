// What the stages search the profile for. Every search has a fallback, so a
// reworded profile would quietly change what the game says.
// tests/content.test.ts checks that each one still finds something.

/** Searches of a role's highlights, by role id. */
export const HIGHLIGHTS = {
  'acy-capital': { library: /component library/i, mobile: /React Native/i },
  covaler: { dashboard: /Dashboard/i, delivery: /CI\/CD|Buildkite/i, product: /Narratiive/i },
  centr: {
    coverage: /(\d+%\+?) test coverage/i,
    typescript: /TypeScript/,
    delivery: /CI\/CD/,
    crashFree: /crash-free/i,
    ssr: /server-side rendering|SSR/i,
  },
};

/** Metric label that the Centr world reads its crash-free fact from. */
export const CRASH_FREE_METRIC = /crash-free/i;

/** Case study and outcome label behind the OneTwo world's facts. */
export const CONDUCTOR = { id: 'conductor-v2', outcome: /operator time/i };

/** Case study, diagram node and company name behind the Everest world's hub label. */
export const AMBER = { id: 'amber-oem-platform', hub: 'smartshift', company: /Amber[\w ]*/ };
