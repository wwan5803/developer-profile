# Wesley Wang: interactive CV

An interactive CV for Wesley Wang, Senior / Lead Software Engineer. It is a static site: the CV pages are built with Astro, React islands and Tailwind CSS, and the game with Vite, vanilla TypeScript and Three.js.

## Concept: "Live Grid"

Wesley builds the software that connects home batteries, inverters and solar to an energy retailer, so the site is drawn as a living energy network. The hero is a WebGL field of device nodes joined by power lines, with pulses of light flowing into retailer hubs. The pointer acts as a source of charge, and a click sends a ripple across the grid. Each CV section is a subsystem on that grid:

| #   | Section      | What it shows                                                                                                                                                                                                                              |
| --- | ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 01  | Impact       | Headline numbers as instrument gauges                                                                                                                                                                                                      |
| 02  | Career       | A pinned "transmission line" timeline on wide screens, and expandable roles elsewhere                                                                                                                                                      |
| 03  | How I build  | The hero's "See how I build" target: an illustrative walkthrough of one example change delivered with AI agents, showing which steps Wesley owns (spec, harness, steering, verification, sign-off) and which the agents do (build, review) |
| 04  | Case studies | Design-doc style dossiers in a dialog, with architecture diagrams and decision records                                                                                                                                                     |
| 05  | Stack        | A force-graph of skills grouped into subsystems, plus an accessible list                                                                                                                                                                   |
| 06  | Philosophy   | Engineering principles and how Wesley leads teams                                                                                                                                                                                          |
| 07  | Contact      | Email, profile links, and a print-to-PDF CV                                                                                                                                                                                                |

## Run it

Requires Node 22.18+ or 24+, which run the TypeScript tests without a flag.

```sh
npm install
npm run dev:site   # the site (/ and /cv/) with hot reload, http://localhost:4321
npm run dev:game   # the game with hot reload, http://localhost:5173/game/
npm run build      # type-check, then build the site and the game into one dist/
npm run preview    # serve dist/ at the base path the build used, http://localhost:4173
npm run typecheck  # type-check both apps (the site with astro check, so .astro files too), the shared package, the tests and the build configs
npm run format     # format every file with Prettier
npm run lint       # ESLint
npm run knip       # unused files, exports and dependencies
```

The game's dev server passes every path outside `/game/` to the site's dev server, so run both to follow the links back to the CV.

The repo is an npm workspace: `apps/site` builds `/` and `/cv/`, `apps/game` builds `/game/`, and `packages/shared` (`@profile/shared`) holds the content and helpers that both use. [`ARCHITECTURE.md`](ARCHITECTURE.md#workspaces) explains who owns what.

## Testing

```sh
npx playwright install chromium   # once, to download the test browser
npm run check      # format, lint and knip checks, the build, then the three checks below
npm test           # content rules
npm run test:e2e   # browser tests on the build in dist/
npm run test:size  # JavaScript size budgets for the build in dist/
```

- **Content rules** (`tests/content.test.ts`): links, case study ids, diagrams, decisions and role dates are consistent, availability changes at midnight in Melbourne, `/cv/` holds every role and escapes its text, and the game still finds the profile text it searches for.
- **Browser tests** (`tests/site.spec.ts`): the three pages load without errors, all seven sections render, a section whose script fails still shows its content, the case dialog opens and closes, nothing overflows at three widths, `/cv/` prints on two A4 pages, without JavaScript `/cv/` shows every role and `/` shows its message, axe finds no serious accessibility problems, and the game flies itself to the results. They need no network: a local font with the same width as Inter stands in for Google Fonts.
- **Size budgets** (`scripts/size.ts`): the limits are in [`ARCHITECTURE.md`](ARCHITECTURE.md#budgets).

The suite does not cover Safari, Firefox, real phones, frame rate or how the pages look, so check those by hand.

## Edit the content

All content lives in one typed file: [`packages/shared/src/profile.ts`](packages/shared/src/profile.ts). Its shape is defined in [`packages/shared/src/types.ts`](packages/shared/src/types.ts), so `npm run typecheck` catches a missing or misspelled field. The file holds the identity, the impact metrics, the experience, the case studies (with their diagrams and decisions), the skills and the philosophy.

- **Placeholders.** An experience entry, metric or case study marked `placeholder: true` is shown with a visible tag, such as "Dates TBC", "TBC" or "Draft — details TBC". When the details are confirmed, update the entry and delete the flag, and the tag disappears.
- **Animated numbers.** Metric values such as `40%`, `6` or `99%+` count up when they scroll into view, and always end on the exact text in `profile.ts`.
- **Availability.** `identity.availableFrom` holds the first available day as `YYYY-MM-DD`. `packages/shared/src/availability.ts` turns it into "Available from 2 January 2027" before that day in Melbourne and "Available now" from that day on, and every page uses it. The static meta descriptions and `apps/site/public/og.png` leave the date out, so they can't go stale. `/cv/` is written at build time, and its script refreshes the wording in the browser.
- **Plain CV and PDF.** `/cv/` is a single-column, two-page A4 CV. `apps/site/src/components/Cv.tsx` renders it from `profile.ts` to static HTML at build time. The built HTML holds the full text under standard headings, so applicant tracking systems can parse it without running JavaScript. Its "Download PDF" button prints it, and `/cv/?print` opens the print dialog straight away; the hero and the contact section link there. The interactive page keeps its own print stylesheet for anyone who presses Ctrl+P.
- **Link previews.** `public/og.png` is the 1200×630 card that LinkedIn, Slack and email clients show for a shared link, and `/` carries schema.org `Person` data for search. Preview crawlers need an absolute image URL, so build with `SITE_URL=https://your-domain/ npm run build`. Without it the pages keep a relative path, which most crawlers ignore. `SITE_URL` is also the site address printed on `/cv/`; without it, those links are relative and say "Interactive CV" instead. The card's text is baked into the image, so regenerate it when the hero receipts change.
- **Text safety.** Astro and React escape every profile string, and the game escapes it with `esc()`, so plain text is all you need. Do not write HTML in `profile.ts`.

## Deploy

[`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) runs `npm run check` on every pull request and every push to `main`. When the checks pass on `main`, it publishes that same build to GitHub Pages. Hosting is free and served from GitHub's CDN.

To move to a custom domain:

1. At the domain's DNS provider, add a `CNAME` record for `www` that points to `wwan5803.github.io`, and four `A` records for the apex (`@`): `185.199.108.153`, `185.199.109.153`, `185.199.110.153` and `185.199.111.153`.
2. In the repository's Settings → Pages, enter the domain and, once the certificate is issued, tick "Enforce HTTPS".
3. In Settings → Secrets and variables → Actions → Variables, set `SITE_URL` to `https://your-domain/`, then re-run the deploy workflow.

## Architecture

[`ARCHITECTURE.md`](ARCHITECTURE.md) covers the workspaces, the site and its React islands, the game's stage contract, the shared package, the budgets, and how to add a section or a game stage. In short:

- Both site pages render to HTML at build time. Three React islands hydrate in the browser: the header nav, the build walkthrough and the case study diagrams. Small vanilla scripts wire up the rest.
- `src/motion/` (in `apps/site`) drives effects through data attributes, and reveals and the progress bar are CSS scroll-driven animations.
- The WebGL hero loads with `import()` once the browser is idle, and falls back to a static CSS gradient without WebGL.
- `@profile/shared` holds the content, the design tokens and the Tailwind theme that both apps build on.

## Performance and accessibility

- **One frame loop.** Every animation registers with `packages/shared/src/loop.ts`, which stops calling `requestAnimationFrame` when nothing is animating or when the tab is hidden. A callback that throws is logged and removed, and the others keep running. The hero renders only while it is on screen. The timeline runs only while you scroll. The skills graph settles and sleeps a few seconds after it comes into view. Parked anywhere below the hero, the page makes no animation-frame callbacks.
- **Small first load.** About 13 KB of gzipped JS runs eagerly, against a 60 KB budget. React (about 69 KB gzip) loads when the first island hydrates, at idle. Three.js (about 129 KB gzip) loads lazily, after first paint.
- **Quality tiers.** `getQuality()` picks `high`, `medium` or `low` from device memory, CPU cores, screen size, pointer type and Save-Data. The tier sets the hero's node count, its pixel-ratio cap (2, 1.5 or 1) and its antialiasing and glow pass. To force a tier, add `?q=high`, `?q=medium` or `?q=low` to the URL.
- **Reduced motion.** With `prefers-reduced-motion: reduce`, all content is visible immediately and nothing loops. Counters and the name scramble show their final text, and the hero renders a single static frame on demand.
- **No JavaScript.** `/cv/` shows the full CV, without the "Download PDF" button, which needs a script. `/` shows every section as plain HTML, with a one-line `<noscript>` notice that the 3D scene, the walkthrough and the game need JavaScript.
- **Accessibility.** The page has a skip link and a visible focus style on every control. It uses semantic headings (one `h1`, labelled `h2` sections) and a modal case-study dialog that traps focus, closes on Esc and returns focus to its opener. Deep links such as `#case-<id>` open a case directly.

## Game: Overdrive

`/game/` is a second page: a 90-second cinematic flight through Wesley's career. The player steers a pulse of energy through six worlds, one per role, and collects the real stack items from `profile.ts` on the way. The run auto-advances, and hits only cost "uptime" (from 100% down to a floor of 80%), so nobody can lose or get stuck. The results screen introduces Wesley (name, title, location and availability from `profile.ts`), lists the skills collected (pickups, plus gates labelled with a stack item), the six roles with a highlight each, and links back to the case studies, the timeline and the contact section. The CV links to it from the "Play" pill in the HUD and from the contact section.

- **Controls.** The pointer steers on desktop. On touch screens, drag anywhere. Arrow keys and WASD also steer. `Enter` or `Space` launches, `N` skips to the next world, `Esc` skips to the results, `P` pauses and `M` toggles sound. "Autopilot" on the title screen flies the run for you, which helps when presenting on a projector: each world steers it to the next pickup, ring or gate and around the hazards, so a hands-off run finishes near 100% uptime with most of the stack collected. With `prefers-reduced-motion: reduce`, the game starts in "Story mode": autopilot on, the slowest speed and the calmest camera.
- **Comfort mode.** It is on by default, and a toggle on the title screen turns it off; the choice is stored in `localStorage` under `overdrive.comfort`. It exists to prevent motion sickness. The camera never rolls, follows the player only about 30% sideways with strong damping, and moves without turning, so the horizon stays level and still. The FOV is constant and nothing shakes the camera: a hit tints the screen edges instead. The cruise speed is about 21 units a second in every world, transitions fade through the next world's fog instead of warping, and speed streaks are fewer, dimmer and kept out of the near field and the middle of the screen. Flashes, bursts and the finale's bloom swell are capped and eased over at least 250 ms. A faint fixed frame and horizon ticks give the eye a still reference. With comfort mode off, the camera still banks at most about 2 degrees and the FOV moves at most 3 degrees.
- **Legibility and targets.** Pickup and gate labels are pills on a dark plate, placed above and beside the player, with at most three on screen at once. The HUD, toasts and title cards sit on dark plates too, so text stays at AA contrast over the brightest worlds. Each title card has a legend that shows what to touch (a volt diamond in a ring) and what to avoid (a heat block with chevrons). In every world, things to touch are volt with a ring and reticle, hazards are heat with warning chevrons, and decoration is muted. In-world labels are drawn after bloom without tone mapping, so they stay sharp.
- **Code.** The game lives in `apps/game/`. Its `index.html` holds the static title, HUD and overlay markup, so the title paints before any script runs. `src/main.ts` wires those screens to the engine in `src/engine/`. The engine, three.js and the stages load in parallel while the title shows. Each world is a module in `src/stages/` that implements the `Stage` interface in `src/contract.ts`. Each world's metadata (year, world name, verb, instruction, duration, fog, bloom and legend) lives in `src/stages/meta.ts`, so the HUD, title cards, progress bar and results always match the real stage. `src/stages/index.ts` loads the six in order and falls back to a placeholder stage (`_stub.ts`) for any module that is missing or fails to load. Shared stage code lives in `src/stages/kit/`, including the autopilot planner (`pilot.ts`) that scores candidate positions against a stage's goals and hazards. Stages put in-world text on `OVERLAY_LAYER`, so the engine draws it after bloom, and read `ctx.comfort` to tone down their own effects.
- **Performance.** The engine uses the shared frame loop and allocates nothing per frame. Bloom (`UnrealBloomPass`) is a separate chunk that loads on the `high` and `medium` tiers only. Every world is authored for the no-bloom look, and bloom only adds glow: its strength is the engine's base times the world's `meta.bloom`, cross-faded between worlds, and its high pass drops any NaN or infinite pixel so one bad fragment can't black out the frame. An adaptive governor drops bloom, then pixel ratio, if frames average more than 20 ms for 2 seconds. The pixel ratio is capped at 2, 1.5 or 1 by tier.
- **Debug flags.** `?debug=1` shows fps, frame time, draw calls and the tier. `?fast=1` shortens every world to a quarter of its length. `?q=low|medium|high` forces a tier, `?nobloom` turns bloom off, `?reduced=1` forces Story mode and `?comfort=0` (or `?comfort=1`) overrides comfort mode for one visit without storing it.
- **Best score.** The best score and its uptime are stored in `localStorage` under `overdrive.best`.

## Other hosts

`npm run build` writes a fully static site to `dist/`: the site first, then the game into `dist/game/`. Build with `SITE_URL` set to the final address, so the site's asset URLs start with its path.

- **Netlify.** Set the build command to `npm run build` and the publish directory to `dist`.
- **Vercel.** Choose the Vite framework preset. It uses `npm run build` and the `dist` output directory.

The pages load their fonts from Google Fonts. To serve the fonts yourself, replace the `<link>` tags in `apps/site/src/components/Head.astro` and `apps/game/index.html`.
