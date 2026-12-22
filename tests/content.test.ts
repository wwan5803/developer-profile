// Content rules: checks on profile.ts and the pure helpers, run by Node itself.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { availability } from '@profile/shared/availability';
import { esc } from '@profile/shared/dom';
import { profile } from '@profile/shared/profile';
import type { Profile } from '@profile/shared/types';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { runnerImport } from 'vite';
import { AMBER, CONDUCTOR, CRASH_FREE_METRIC, HIGHLIGHTS } from '../apps/game/src/stages/_lookups.ts';
import { SECTIONS } from '../apps/site/src/data/sections.ts';

const source = (path: string) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const site = fileURLToPath(new URL('../apps/site/', import.meta.url));

// Node can't load .tsx, so Vite loads the CV component, as it does in the build.
const { module: cvModule } = await runnerImport<typeof import('../apps/site/src/components/Cv.tsx')>(
  `${site}src/components/Cv.tsx`,
  {
    configFile: false,
    root: site,
    logLevel: 'silent',
  },
);
/** The plain CV's HTML, as the build writes it into /cv/. */
const renderCv = (p: Profile, siteUrl?: string) =>
  renderToStaticMarkup(createElement(cvModule.Cv, { profile: p, siteUrl }));
const caseIds = profile.caseStudies.map((c) => c.id);

/** A copy of the profile with every string passed through `fn`. */
const mapText = (fn: (key: string, text: string) => string): Profile =>
  JSON.parse(JSON.stringify(profile), (key, value) => (typeof value === 'string' ? fn(key, value) : value));

test('every case study id and in-page link points to something that exists', () => {
  const sectionIds = [
    ...[...source('apps/site/src/components/Hero.astro').matchAll(/<section[^>]*\sid="([^"]+)"/g)].map((m) => m[1]),
    ...SECTIONS.map((s) => s.id),
  ];
  const targets = [...sectionIds, ...caseIds.map((id) => `case-${id}`)].map((id) => `#${id}`);
  const hrefs: string[] = [];
  mapText((key, text) => {
    if (key === 'href' && text.startsWith('#')) hrefs.push(text);
    return text;
  });
  assert(hrefs.length > 0, 'found no in-page links to check');
  for (const href of hrefs) assert(targets.includes(href), `${href} points to nothing`);

  assert.equal(new Set(caseIds).size, caseIds.length, 'two case studies share an id');
  for (const role of profile.roles) {
    for (const id of role.caseStudies ?? [])
      assert(caseIds.includes(id), `${role.id} names the missing case study ${id}`);
  }
});

test('diagrams and decisions are consistent', () => {
  for (const { id, diagram, decisions } of profile.caseStudies) {
    const nodes = diagram.nodes.map((n) => n.id);
    assert.equal(new Set(nodes).size, nodes.length, `${id}: two diagram nodes share an id`);
    for (const { from, to } of diagram.edges) {
      assert(nodes.includes(from) && nodes.includes(to), `${id}: the edge ${from} → ${to} has a missing end`);
    }
    for (const d of decisions) assert(d.options.includes(d.chosen), `${id}: "${d.chosen}" is not one of its options`);
  }
});

test('role dates are valid, newest first, with at most one current role', () => {
  for (const { id, start, end } of profile.roles) {
    for (const date of [start, end ?? start]) assert.match(date, /^\d{4}-(0[1-9]|1[0-2])$/, id);
    assert(end === null || end >= start, `${id} ends before it starts`);
  }
  const starts = profile.roles.map((r) => r.start);
  assert.deepEqual(starts, [...starts].sort().reverse(), 'roles are not newest first');
  assert(profile.roles.filter((r) => r.end === null).length <= 1, 'more than one current role');
});

test('availability changes at midnight in Melbourne, whatever the time zone of the machine', () => {
  const machineZone = process.env.TZ;
  try {
    for (const zone of ['UTC', 'Australia/Melbourne', 'Pacific/Kiritimati', 'America/Los_Angeles']) {
      process.env.TZ = zone;
      // Melbourne is 11 hours ahead of UTC in January and 10 in August.
      for (const [from, midnight, long, short] of [
        ['2027-01-02', '2027-01-01T13:00:00Z', '2 January 2027', '2 Jan 2027'],
        ['2027-08-05', '2027-08-04T14:00:00Z', '5 August 2027', '5 Aug 2027'],
      ]) {
        const start = new Date(midnight);
        const justBefore = new Date(start.getTime() - 1);
        assert.equal(availability(from, 'long', justBefore), `Available from ${long}`, zone);
        assert.equal(availability(from, 'short', justBefore), `Available from ${short}`, zone);
        assert.equal(availability(from, 'long', start), 'Available now', zone);
        assert.equal(availability(from, 'short', start), 'Available now', zone);
      }
    }
  } finally {
    if (machineZone === undefined) delete process.env.TZ;
    else process.env.TZ = machineZone;
  }
});

test('the plain CV includes every role and escapes profile text', () => {
  const cv = renderCv(profile);
  for (const role of profile.roles) {
    assert(cv.includes(`${esc(role.title)}</span> · ${esc(role.company)}`), `${role.id} is missing`);
  }
  // Markup in every field except the dates, which the template parses.
  const hostile = renderCv(
    mapText((key, text) => (['start', 'end', 'availableFrom'].includes(key) ? text : `${text}<x y="1">`)),
  );
  assert(hostile.includes('&lt;x y=&quot;1&quot;&gt;'));
  assert.doesNotMatch(hostile, /<x|y="1"/);
});

test('the plain CV links to the site URL when it has one, and relatively when not', () => {
  const absolute = renderCv(profile, 'https://example.com/');
  assert(absolute.includes('href="https://example.com/"') && absolute.includes('href="https://example.com/#work"'));
  assert(!absolute.includes('href="../'));
  const relative = renderCv(profile);
  assert(relative.includes('href="../"') && relative.includes('href="../#work"'));
});

test('every profile search in the game still finds its text', () => {
  for (const [roleId, patterns] of Object.entries(HIGHLIGHTS)) {
    const highlights = profile.roles.find((r) => r.id === roleId)?.highlights ?? [];
    for (const [name, pattern] of Object.entries(patterns)) {
      assert(
        highlights.some((h) => pattern.test(h)),
        `no ${roleId} highlight matches "${name}" ${pattern}`,
      );
    }
  }
  assert(
    profile.metrics.some((m) => CRASH_FREE_METRIC.test(m.label)),
    'no crash-free metric',
  );
  const conductor = profile.caseStudies.find((c) => c.id === CONDUCTOR.id);
  assert(
    conductor?.outcomes.some((o) => CONDUCTOR.outcome.test(o.label)),
    'no operator time outcome',
  );
  const amber = profile.caseStudies.find((c) => c.id === AMBER.id);
  assert(
    amber?.diagram.nodes.some((n) => n.id === AMBER.hub),
    'no hub node',
  );
  assert(
    profile.roles.some((r) => r.id === 'everest-amber' && AMBER.company.test(r.company)),
    'no hub company',
  );
});

test('no page has a hard-coded availability date', () => {
  for (const page of [
    'apps/site/src/layouts/Layout.astro',
    'apps/site/src/components/Head.astro',
    'apps/site/src/pages/cv.astro',
    'apps/game/index.html',
  ]) {
    assert.doesNotMatch(
      source(page),
      /\bavailab|\b20\d\d-\d\d-\d\d|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]* 20\d\d/i,
      `${page}: use availability() instead`,
    );
  }
});
