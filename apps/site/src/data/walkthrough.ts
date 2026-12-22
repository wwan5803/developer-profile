// The example tickets for the "How I build" walkthrough (src/components/build/).
// The tickets, code and readings are simplified examples, not recordings.

export interface Chart {
  unit: string;
  min: number;
  max: number;
  ref: { y: number; label: string; tone: 'volt' | 'heat' };
  /** Reading at time t, for t from 0 to 100. */
  at: (t: number) => number;
  /** Time range drawn as a fault. */
  bad?: [number, number];
  events: { t: number; text: string; tone?: 'ok' | 'crit' }[];
}

export interface Scenario {
  id: string;
  title: string;
  ticket: string;
  spec: { goal: string; criteria: string[]; out: string };
  skills: string[];
  /** The developer agent's first draft. */
  draft: { note: string; diff: string; tests: string };
  /** Where Wesley challenges the agent and sets the direction. */
  steer: { proposal: string; challenge: string; why: string };
  /** The draft after Wesley's direction. */
  rework: { diff: string; tests: string };
  review: { text: string; minor: string; myCall: string };
  verify: { checks: string[]; live: string; chart: Chart };
  done: string;
  testCount: number;
}

const jitter = (t: number, amp: number) => Math.sin(t * 1.7) * amp * 0.6 + Math.sin(t * 4.3 + 1) * amp * 0.4;
const ramp = (t: number, t0: number, t1: number, a: number, b: number) =>
  t <= t0 ? a : t >= t1 ? b : a + ((t - t0) / (t1 - t0)) * (b - a);

export const SCENARIOS: Scenario[] = [
  {
    id: 'sign',
    title: 'Charging shows up as discharging',
    ticket:
      '#142 Customers see their battery “discharging” while it is charging. This brand reports power with the opposite sign (+/−).',
    spec: {
      goal: 'Battery power is positive while charging, on every dashboard.',
      criteria: [
        'Charging at 2 kW normalises to +2000 W',
        'The sign is cited from an observed device, not assumed',
        'Tested once, in the normaliser',
      ],
      out: 'Other vendors’ normalisers.',
    },
    skills: ['vendor-claims', 'test-once', 'zod-validation'],
    draft: {
      note: 'Flipping the sign; a forum thread says this vendor reports charging as negative.',
      diff: `  const Reading = z.object({ batteryPower: z.number() });
- power: raw.batteryPower,
+ power: -raw.batteryPower, // per vendor forum`,
      tests: '✓ typecheck  ✓ lint  ✓ 14 tests',
    },
    steer: {
      proposal: 'Flip the sign, based on a forum thread.',
      challenge:
        'A forum post is not evidence. Run the dispatch runner on the test battery, record the sign, and cite that run. Then add one test in the normaliser.',
      why: 'If the guess is wrong, every customer’s dashboard and every SmartShift decision is wrong with it.',
    },
    rework: {
      diff: `+ // Sign observed on a test battery (dispatch runner).
+ // The vendor docs do not state it.
  power: -raw.batteryPower,
+ it('reports charging at 2 kW as +2000 W', …);`,
      tests: '✓ typecheck  ✓ lint  ✓ 15 tests',
    },
    review: {
      text: 'No critical findings. The claim is cited and the behaviour is tested once.',
      minor: 'One test name could say “charging” instead of “positive”.',
      myCall: 'Agreed. I renamed it myself.',
    },
    verify: {
      checks: [
        'Read the diff against the spec',
        'Re-ran the suite locally: 15 passing',
        'Checked the citation points at its test run',
      ],
      live: 'Live check on the test battery: charge at 2.0 kW, restore, read back.',
      chart: {
        unit: 'kW, normalised',
        min: -3,
        max: 3,
        ref: { y: 2, label: 'setpoint +2.0', tone: 'volt' },
        at: (t) => (t < 70 ? ramp(t, 12, 18, 0, 2) : ramp(t, 70, 76, 2, 0)) + jitter(t, 0.06),
        events: [
          { t: 12, text: 'write: charge 2.0 kW' },
          { t: 34, text: 'observed +2.0 kW · sign correct', tone: 'ok' },
          { t: 70, text: 'restore' },
          { t: 90, text: 'read back ✓', tone: 'ok' },
        ],
      },
    },
    done: 'Charging now reads +2.0 kW on every customer’s dashboard.',
    testCount: 15,
  },
  {
    id: 'restore',
    title: 'A battery keeps charging after it should stop',
    ticket: '#157 After a forced charge ends, one battery keeps charging from the grid.',
    spec: {
      goal: 'After any forced dispatch, the battery returns to its previous mode.',
      criteria: [
        'Every restore is read back',
        'A missed restore retries once, then raises an operational error',
        'Verified on a real device',
      ],
      out: 'Changing how dispatch is scheduled.',
    },
    skills: ['oem-red-flags', 'test-once', 'oem-pr-scoping'],
    draft: {
      note: 'The device answered “OK” (200) to setMode, so the reset is done.',
      diff: `  async restore(prev) {
+   await api.setMode(prev.mode);
  }`,
      tests: '✓ typecheck  ✓ lint  ✓ 21 tests',
    },
    steer: {
      proposal: 'Treat an “OK” (200) from setMode as a finished reset.',
      challenge:
        'An “OK” means the device accepted the request, not that it carried it out. Read the mode back, retry once, and raise an error for the operations team if it is still wrong.',
      why: 'A device can accept a restore and silently skip it, and then a customer’s battery stays changed with nobody noticing.',
    },
    rework: {
      diff: `  async restore(prev) {
    await api.setMode(prev.mode);
+   if ((await api.getMode()) !== prev.mode) {
+     await retryOnce(() => api.setMode(prev.mode));
+   } // still wrong: raise an operational error
  }`,
      tests: '✓ typecheck  ✓ lint  ✓ 23 tests',
    },
    review: {
      text: 'No critical findings. Every restore is read back, and a miss is retried, then raised.',
      minor: 'The closing comment repeats what the code says.',
      myCall: 'Agreed. I deleted the comment.',
    },
    verify: {
      checks: [
        'Read the diff against the spec',
        'Re-ran the suite locally: 23 passing',
        'Checked the retry cannot write twice',
      ],
      live: 'Live check on a real battery: force a charge, restore, read back.',
      chart: {
        unit: 'kW from the grid',
        min: -1,
        max: 4,
        ref: { y: 3, label: 'forced charge 3.0', tone: 'volt' },
        at: (t) => (t < 80 ? ramp(t, 10, 16, 0, 3) : ramp(t, 80, 86, 3, 0)) + jitter(t, 0.05),
        bad: [64, 82],
        events: [
          { t: 10, text: 'write: force charge' },
          { t: 64, text: 'restore sent' },
          { t: 72, text: 'read back ✗ still charging', tone: 'crit' },
          { t: 80, text: 'retry' },
          { t: 93, text: 'read back ✓', tone: 'ok' },
        ],
      },
    },
    done: 'The new read-back caught a silent miss and put the battery back.',
    testCount: 23,
  },
  {
    id: 'rate',
    title: 'Too many calls to the manufacturer',
    ticket:
      '#163 Battery readings have gaps every few minutes. The manufacturer rejects calls with “too many requests” (HTTP 429).',
    spec: {
      goal: 'Readings at every interval, with no gaps, under the manufacturer’s call limit.',
      criteria: [
        'Calls per minute stay under the manufacturer’s published limit',
        'Firmware and capacity are read on their own schedule',
        'No 429s across a staging run',
      ],
      out: 'Changing the telemetry interval.',
    },
    skills: ['implement-metadata-poller', 'vendor-claims', 'oem-pr-scoping'],
    draft: {
      note: 'Wrapping the poll in exponential backoff.',
      diff: `  async poll(device) {
-   return api.readAll(device);
+   return withBackoff(() => api.readAll(device));
  }`,
      tests: '✓ typecheck  ✓ lint  ✓ 18 tests',
    },
    steer: {
      proposal: 'Add exponential backoff to the poller.',
      challenge:
        'Backing off and retrying hides the symptom and still makes the same number of calls. Firmware and capacity rarely change, so read them separately, once an hour.',
      why: 'That cuts the calls at the source and keeps the frequent readings quick.',
    },
    rework: {
      diff: `  async poll(device) {
-   return withBackoff(() => api.readAll(device));
+   return api.readTelemetry(device);
  }
+ async pollMetadata(device) { // hourly
+   return api.readInfo(device);
+ }`,
      tests: '✓ typecheck  ✓ lint  ✓ 20 tests',
    },
    review: {
      text: 'No critical findings. Frequent readings stay quick, and slow-changing data runs on its own schedule.',
      minor: 'The PR also renames a helper.',
      myCall: 'Agreed. I split the rename into its own PR.',
    },
    verify: {
      checks: [
        'Read the diff against the spec',
        'Re-ran the suite locally: 20 passing',
        'Checked the limit against the manufacturer’s partner portal',
      ],
      live: 'Staging run: calls per minute against the manufacturer’s limit.',
      chart: {
        unit: 'calls / min',
        min: 0,
        max: 100,
        ref: { y: 60, label: 'manufacturer limit', tone: 'heat' },
        at: (t) => ramp(t, 40, 46, 78, 31) + jitter(t * 1.6, t < 43 ? 7 : 3),
        bad: [0, 43],
        events: [
          { t: 14, text: 'before: 429 × 12', tone: 'crit' },
          { t: 42, text: 'deploy' },
          { t: 80, text: '0 throttled calls', tone: 'ok' },
        ],
      },
    },
    done: 'Readings stay under the manufacturer’s limit, with no gaps.',
    testCount: 20,
  },
];
