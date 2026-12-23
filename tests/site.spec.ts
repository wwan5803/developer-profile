// Browser checks on the built site, served by `vite preview` (see playwright.config.ts).
// Pages open relative to the base URL ('./cv/'), so the site can live under a sub-path.
import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { profile } from '@profile/shared/profile';
import { SECTIONS as ALL_SECTIONS } from '../apps/site/src/data/sections.ts';

// Stands in for Google Fonts, so no test needs the network. Arial and Liberation
// Sans share their widths, and at 107% they set the CV's text as wide as Inter
// does. Page counts and overflow are then the same on every machine.
const font = (family: string, local: string[], adjust: number) =>
  `@font-face { font-family: '${family}'; font-weight: 100 900; size-adjust: ${adjust}%; src: ${local.map((f) => `local('${f}')`).join()} }`;
const FONTS = [
  font('Inter', ['Arial', 'Liberation Sans'], 107),
  font('Space Grotesk', ['Arial', 'Liberation Sans'], 107),
  font('JetBrains Mono', ['Courier New', 'Liberation Mono'], 100),
].join('\n');

/** Every test fails on a console error or an uncaught exception, unless it empties `problems`. */
const test = base.extend<{ problems: string[] }>({
  problems: [
    async ({ page }, use) => {
      const problems: string[] = [];
      page.on('pageerror', (e) => problems.push(e.stack ?? e.message));
      page.on('console', (m) => {
        // The game survives a broken world or missing WebGL with only an [overdrive] warning.
        if (m.type() === 'error' || m.text().startsWith('[overdrive]')) problems.push(m.text());
      });
      await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (route) =>
        route.request().url().startsWith('https://fonts.googleapis.com/')
          ? route.fulfill({ contentType: 'text/css', body: FONTS })
          : route.abort(),
      );
      await use(problems);
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

const SECTIONS = ALL_SECTIONS.map((s) => s.id);
const PAGES = ['/', '/cv/', '/game/'];

/** Opens a page in its lightest graphics tier, unless told otherwise, and waits until its scripts have set it up. */
async function open(page: Page, path: string, query = '?q=low') {
  await page.goto(`.${path}`.replace(/(?=#|$)/, query));
  if (!path.startsWith('/cv/')) await expect(page.locator('html')).toHaveClass(/is-ready/);
}

/** Pixels of content past the right edge. The body is the width left beside the space kept for a scrollbar. */
const sidewaysOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.body.clientWidth);

for (const path of PAGES) {
  test(`${path} loads with one h1 and no errors`, async ({ page }) => {
    await open(page, path, '');
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.locator('h1')).toBeVisible();
    // The hero's WebGL scene starts last, so wait for it before counting errors.
    if (path === '/') await page.waitForFunction(() => '__hero' in window);
  });

  test(`${path} has no serious accessibility problems`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await open(page, path);
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations.filter((v) => v.impact === 'serious' || v.impact === 'critical');
    expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([]);
  });
}

test('all seven sections have a heading and text, and the header marks the current one', async ({ page }) => {
  await open(page, '/');
  for (const id of SECTIONS) {
    const section = page.locator(`#${id}`);
    await section.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
    await expect(section.locator(`h2#${id}-title`)).toBeVisible();
    await expect(section).not.toContainText('failed to load');
    expect((await section.innerText()).length).toBeGreaterThan(200);
    await expect(page.locator('[data-nav][aria-current="true"]')).toHaveAttribute('data-nav', id);
  }
});

test('each timeline station is named by its visible text', async ({ page }) => {
  // The stations exist only on a wide screen with motion on, so the axe checks above never see them.
  await open(page, '/');
  const stations = page.locator('.timeline__stop');
  await expect(stations).toHaveCount(profile.roles.length);
  for (const station of await stations.all()) {
    const visible = (await station.textContent())!.replace(/\s+/g, ' ').trim();
    expect(visible).not.toBe('');
    expect(await station.getAttribute('aria-label')).toContain(visible);
  }
});

test('when a section script fails to load, its server-rendered content still shows, and the rest still work', async ({
  page,
  context,
  problems,
}) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.route('**/_astro/Philosophy.astro_*.js', (route) => route.abort());
  await open(page, '/');
  const philosophy = page.locator('#philosophy');
  await philosophy.evaluate((el) => el.scrollIntoView({ behavior: 'instant' }));
  await expect(philosophy.locator('h2#philosophy-title')).toBeVisible();
  await expect(philosophy.getByRole('tab', { selected: true })).toHaveText(new RegExp(profile.leadership[0].title));
  await expect(page.getByRole('tabpanel', { name: profile.leadership[0].title })).toBeVisible();
  await philosophy.getByRole('tab').nth(1).click(); // The tabs stay on the first one without their script.
  await expect(philosophy.getByRole('tab').nth(1)).toHaveAttribute('aria-selected', 'false');
  for (const id of SECTIONS) {
    await expect(page.locator(`h2#${id}-title`)).not.toHaveText('This section failed to load');
  }
  // Another section's script still runs.
  await page.locator('#contact').getByRole('button', { name: profile.identity.email }).click();
  await expect(page.locator('#contact').getByRole('status')).toHaveText(
    `Copied ${profile.identity.email} to the clipboard`,
  );
  expect(problems.join('\n')).toContain('Failed to load resource');
  problems.length = 0;
});

test('the leadership tabs follow the arrow keys, and the email copies', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page, '/');
  const tabs = page.getByRole('tablist', { name: 'Leadership practices' }).getByRole('tab');
  await tabs.first().click();
  await page.keyboard.press('ArrowDown');
  await expect(tabs.nth(1)).toBeFocused();
  await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tabpanel', { name: profile.leadership[1].title })).toBeVisible();
  await page.keyboard.press('End');
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');

  await page.locator('#contact').getByRole('button', { name: profile.identity.email }).click();
  await expect(page.locator('#contact').getByRole('status')).toHaveText(
    `Copied ${profile.identity.email} to the clipboard`,
  );
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(profile.identity.email);
});

test('a case study link opens its dialog, and Escape closes it', async ({ page }) => {
  await open(page, '/#case-conductor-v2');
  const dialog = page.getByRole('dialog', { name: 'Conductor V2' });
  const html = page.locator('html');
  await expect(dialog).toBeVisible();
  // The page behind the dialog stays put until the closing animation ends.
  await expect(html).toHaveCSS('overflow', 'hidden');
  const frames = await dialog.evaluateHandle((d) => {
    const seen: string[] = [];
    const sample = () => {
      if (!d.hasAttribute('open')) return;
      seen.push(`${d.classList.contains('is-closing')}:${getComputedStyle(document.documentElement).overflow}`);
      requestAnimationFrame(sample);
    };
    sample();
    return seen;
  });
  // Chromium only lets the page animate an Escape close after a user gesture.
  await page.locator('#case-conductor-v2-title').click();
  await page.keyboard.press('Escape');
  await expect(dialog).toBeHidden();
  const seen = await frames.jsonValue();
  expect(seen).toContain('true:hidden');
  expect(seen.filter((f) => !f.endsWith(':hidden'))).toEqual([]);
  await expect(html).not.toHaveCSS('overflow', 'hidden');
  await expect(page.locator('#case-conductor-v2-row')).toBeFocused();
});

test('find-in-page can reach a case study, and opens it in the dialog', async ({ page }) => {
  // Hidden until found keeps a dossier in the layout tree, so find-in-page can match it.
  await open(page, '/');
  const store = page.locator('[data-store="conductor-v2"]');
  await expect(store).not.toHaveCSS('display', 'none');
  // Headless Chromium has no find bar, so send the event a match would fire.
  await store.dispatchEvent('beforematch');
  await expect(page.getByRole('dialog', { name: 'Conductor V2' })).toBeVisible();
  await expect(store).toHaveAttribute('hidden', 'until-found');
});

test('a skill group chip isolates its group, and a list item shows its tooltip', async ({ page }) => {
  await open(page, '/#stack');
  const stack = page.locator('#stack');
  const [first, second] = profile.skills;
  await stack.getByRole('button', { name: first.name, exact: true }).click();
  await expect(stack.getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'false');
  await expect(stack.getByRole('button', { name: first.name, exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(stack.getByRole('region', { name: second.name })).toHaveAttribute('data-dim');
  await stack.getByRole('listitem').filter({ hasText: first.skills[0].name }).first().hover();
  await expect(stack.locator('[data-tip]')).toHaveAttribute('data-on');
  await expect(stack.locator('[data-tip-name]')).toHaveText(first.skills[0].name);
});

test('the build walkthrough plays a ticket, and Next ticket moves to the next one', async ({ page }) => {
  // With reduced motion a run lands on its last step at once.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await open(page, '/#build');
  const build = page.locator('#build');
  const tickets = build.locator('[data-quirk]');
  await expect(tickets.first()).toHaveAttribute('aria-pressed', 'true');
  await expect(build.locator('[aria-live="polite"]')).toHaveText(/^Shipped\./);
  await build.getByRole('button', { name: 'Next ticket' }).click();
  await expect(tickets.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await expect(tickets.nth(1)).toBeFocused();
  await expect(build.getByRole('log')).toContainText('#157');
});

test('a dossier switches decision records by keyboard, and its diagram pins and traces', async ({ page }) => {
  await open(page, '/#case-conductor-v2');
  const dialog = page.getByRole('dialog', { name: 'Conductor V2' });
  const tabs = dialog.getByRole('tab');
  await tabs.first().click();
  await page.keyboard.press('End');
  await expect(tabs.last()).toBeFocused();
  await expect(tabs.last()).toHaveAttribute('aria-selected', 'true');
  await expect(dialog.getByRole('tabpanel')).toHaveAttribute(
    'aria-labelledby',
    (await tabs.last().getAttribute('id'))!,
  );

  const node = dialog.getByRole('button', { name: /^Conductor UI/ });
  // The diagram hydrates once it scrolls into view, so a click may land before it is listening.
  await expect(async () => {
    await node.click();
    await expect(node).toHaveAttribute('aria-pressed', 'true', { timeout: 1000 });
  }).toPass();
  // The first Escape clears the pin, and the dialog stays open.
  await page.keyboard.press('Escape');
  await expect(node).toHaveAttribute('aria-pressed', 'false');
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Trace the flow' }).click();
  await expect(dialog.getByText(/^Step 1 of \d+:/)).toBeAttached();
});

test('a narrow diagram scrolls as a named region, and stops once the window is wide', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 800 });
  await open(page, '/#case-conductor-v2--architecture');
  const dialog = page.getByRole('dialog', { name: 'Conductor V2' });
  const region = dialog.getByRole('region', { name: /scrolls horizontally/ });
  await expect(region).toBeVisible();
  await expect(dialog.getByText('Swipe to explore the diagram')).toBeVisible();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(region).toHaveCount(0);
  await expect(dialog.getByText('Swipe to explore the diagram')).toBeHidden();
});

for (const width of [320, 768, 1280]) {
  test(`nothing is cut off at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await open(page, '/cv/');
    expect(await sidewaysOverflow(page)).toBe(0);
    await open(page, '/');
    expect(await sidewaysOverflow(page)).toBe(0);

    const items = page.locator('[data-hud-item], [data-nav]').filter({ visible: true });
    const status = width < 480 ? 0 : 1; // Phones leave the availability light out.
    await expect(items).toHaveCount(SECTIONS.length + 2 + status);
    const cutOff = await items.evaluateAll((els) =>
      els
        .filter((el) => {
          // The text must fit its own item, and the item must fit the bar or the list that clips it.
          const range = document.createRange();
          range.selectNodeContents(el);
          const [text, item, box] = [range, el, el.closest('ol, [data-hud]')!].map((x) => x.getBoundingClientRect());
          return (
            text.left < item.left - 1 ||
            text.right > item.right + 1 ||
            item.left < box.left - 1 ||
            item.right > box.right + 1
          );
        })
        .map((el) => el.outerHTML),
    );
    expect(cutOff).toEqual([]);
  });
}

test('/ prints the impact meters in full before they scroll into view', async ({ page }) => {
  await open(page, '/');
  const tick = page.locator('#impact [data-lit]').first();
  await expect(tick).toHaveCSS('opacity', '0.12');
  await page.emulateMedia({ media: 'print' });
  await expect(tick).toHaveCSS('opacity', '1');
});

test('/cv/ prints on two A4 pages', async ({ page }) => {
  await open(page, '/cv/');
  const pdf: string = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
  const sizes = [...pdf.matchAll(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/g)].map(
    (m) => `${Math.round(+m[1])}x${Math.round(+m[2])}`,
  );
  expect(sizes).toEqual(['595x842', '595x842']); // A4 in points

  // Which heading lands at a page's foot changes with the text, so check the rules that keep it with what follows.
  await page.emulateMedia({ media: 'print' });
  for (const heading of await page.locator('[data-cv] h2, [data-cv-role-head]').all())
    await expect(heading).toHaveCSS('break-after', 'avoid');
  for (const point of await page.locator('[data-cv-role] li').all())
    await expect(point).toHaveCSS('break-inside', 'avoid');
});

test.describe('without JavaScript', () => {
  test.use({ javaScriptEnabled: false });

  test('/cv/ shows every role', async ({ page }) => {
    await page.goto('./cv/');
    for (const role of profile.roles) {
      await expect(page.getByRole('heading', { name: `${role.title} · ${role.company}`, exact: true })).toBeVisible();
    }
  });

  test('/ shows every section and a short notice', async ({ page }) => {
    await page.goto('./');
    const notice = page.locator('[data-noscript]'); // Playwright's text and role locators skip <noscript>.
    await expect(notice).toBeVisible();
    expect(await notice.innerText()).toContain('JavaScript is off');
    await expect(page.getByRole('heading', { level: 1, name: profile.identity.name })).toBeVisible();
    for (const role of profile.roles) {
      await expect(page.getByText(role.company.split(' · ')[0]!).first()).toBeAttached();
    }
    await expect(page.locator(`a[href="mailto:${profile.identity.email}"]`).first()).toBeAttached();
  });
});

test('the game flies itself to the results', async ({ page }) => {
  // Slow frames slow the game down, so a small window and a long limit suit a runner without a GPU.
  test.setTimeout(600_000);
  await page.setViewportSize({ width: 640, height: 400 });
  await open(page, '/game/', '?fast=1&q=low');
  const autopilot = page.getByRole('button', { name: 'Autopilot' });
  await autopilot.click();
  await expect(autopilot).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Launch' }).click();
  await expect(page.getByRole('heading', { name: 'Career run complete' })).toBeVisible({ timeout: 540_000 });
});

test('every link in the hero takes a click, over the grid that takes the clicks around it', async ({ page }) => {
  await open(page, '/');
  const links = page.locator('[data-section="hero"] a');
  const count = await links.count();
  expect(count).toBeGreaterThan(0);
  for (let i = 0; i < count; i++) {
    const link = links.nth(i);
    if (!(await link.isVisible())) continue;
    await link.scrollIntoViewIfNeeded();
    // Asks the page what is under the link's centre, as a click would. Not a trial
    // click: that waits for a new frame, and on a runner without a GPU the grid's
    // WebGL can hold frames back for longer than the click's timeout.
    const target = await link.evaluate((a) => {
      const r = a.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return a.contains(hit) ? 'link' : (hit?.outerHTML.slice(0, 80) ?? 'nothing');
    });
    expect(target, `${await link.getAttribute('href')} gets the click`).toBe('link');
  }
});
