# Architecture

An interactive CV for Wesley, shipped as a static site. `npm run build` writes everything to one `dist/` folder:

- `/` and `/cv/` come from the site: Astro pages, a few React islands and Tailwind CSS.
- `/game/` comes from the game: Vite, vanilla TypeScript and three.js.

## Workspaces

The repo is an npm workspace. Each app has its own `package.json`, build config and tsconfig, so one app can change its stack without touching the other.

| Workspace                             | Owns                                                                                                                        |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `apps/site` (`@profile/site`)         | `/` and `/cv/`. Builds first, into `dist/`.                                                                                 |
| `apps/game` (`@profile/game`)         | `/game/`. Builds second, into `dist/game/`.                                                                                 |
| `packages/shared` (`@profile/shared`) | The profile content and its types, design tokens, the Tailwind theme, helpers and build settings that both apps use.        |
| Root                                  | Tests (`tests/`), the size check (`scripts/size.ts`), the Playwright config, the preview server and the lint/format config. |

The apps import the shared package as TypeScript source, such as `@profile/shared/profile`, so it has no build step.

## Site (`apps/site`)

Both pages render to HTML at build time. JavaScript only adds behaviour, so the content reads fine without it.

- `src/pages/index.astro` renders the hero and then one component per section, in the order of `src/data/sections.ts`. That list also numbers the sections and builds the header nav.
- `src/pages/cv.astro` renders `src/components/Cv.tsx` to static HTML, with no React in the browser. `src/scripts/cv.ts` runs the print button and `?print`.
- `src/layouts/Layout.astro` is the shell of `/`: the head, skip link, no-JS message, header and progress bar, and `src/scripts/main.ts`.
- `src/components/<section>/` holds each section: an `.astro` component, plus any script or stylesheet it needs. Shared class names for cards, chips and buttons live in `src/components/primitives.ts`, and their styles in `src/styles/sections.css`.

### React islands

React runs in the browser only where a component keeps changing state as the user interacts with it:

| Island                         | Hydrates         | Why it is React                                              |
| ------------------------------ | ---------------- | ------------------------------------------------------------ |
| `build/Walkthrough.tsx`        | `client:visible` | A timed, scripted walkthrough with several controls.         |
| `cases/Diagram.tsx` (per case) | `client:visible` | Hover, pin and trace states across many SVG nodes and edges. |

Every other component is Astro or React rendered at build time only. Both islands hydrate only once they scroll into view, so a visit that never reaches them never loads React.

### Small vanilla scripts

Behaviour that only wires up existing markup stays in plain TypeScript, loaded by an Astro `<script>`: the header nav that marks the current section (`HudNav.astro`), the case study dialog (`cases/dialog.ts`), the pinned timeline (`timeline/live.ts`), the skills board on a canvas (`skills/board.ts`, loaded with `import()`), the leadership tabs and the email copy button. `src/scripts/availability.ts` refreshes the start-date wording, because a page may have been built before that date.

### Motion

- `src/motion/` drives effects through data attributes: `data-counter`, `data-scramble`, `data-magnetic`, `data-tilt`, smooth anchors and the custom cursor. `initMotion()` in `src/motion/index.ts` starts them. With reduced motion, only what shows final content runs.
- Reveal-on-scroll (`data-reveal`) and the progress bar are CSS scroll-driven animations in `src/styles/site.css`. Browsers without them show the content statically.
- `src/scene/` is the WebGL hero. `src/scripts/hero.ts` loads it with `import()` once the browser is idle. Without WebGL the hero shows a static CSS gradient.
- Every animation uses the one frame loop in `@profile/shared/loop`, which stops when nothing animates or the tab is hidden. `src/perf/visibility.ts` shares one `IntersectionObserver`.

### Styles

Each app imports Tailwind's theme and utilities, without preflight, then the shared tokens and theme. The site's layers are `theme, base, components, utilities`. The shared primitives sit in `components`, so utilities override them. Section stylesheets (`src/styles/sections/*.css`, `cases/cases.css`) are unlayered and hold what utilities would make unreadable, such as pseudo-element art, keyframes and print rules. A utility needs `!` only to beat one of those unlayered rules, an inline style or another utility.

## Game (`apps/game`)

- `index.html` holds the title, HUD and overlay markup, so the title paints before any script runs. `src/main.ts` wires those screens to the engine in `src/engine/`.
- Each world is a module in `src/stages/` that implements the `Stage` interface in `src/contract.ts`. Stages import only from the contract, `three`, `@profile/shared` and the shared stage files: `kit/`, `meta.ts` and `_lookups.ts`.
- `src/stages/meta.ts` holds each stage's metadata (year, world, verb, duration, fog, bloom, legend), in career order. The HUD, title cards and results read it, without loading any stage.
- `src/stages/index.ts` loads the stages with `import.meta.glob` and swaps in the placeholder from `_stub.ts` for any stage that is missing or fails to load.
- `src/stages/kit/` is shared stage code: maths, textures and disposal (`core.ts`), markers and label pills (`markers.ts`), gate rings (`rings.ts`), sparks (`sparks.ts`) and the autopilot planner (`pilot.ts`).
- `src/stages/_lookups.ts` lists what the stages search the profile for. A content test checks that each search still finds its text.

## Shared package (`packages/shared`)

- `src/profile.ts` and `src/types.ts`: all the content, typed.
- `src/tokens.css`: every colour, font, size, radius and duration, as CSS custom properties. Canvas and three.js code read them at runtime too.
- `src/theme.css`: the Tailwind theme. `@theme inline reference` maps utilities straight onto the tokens (`text-volt` is `color: var(--volt)`) and stops Tailwind writing variables of its own. Radius utilities are `rounded-xs`, `rounded-sm`, `rounded-md`, `rounded-lg` and `rounded-pill`. Spacing uses the token names, such as `gap-xs` or `p-l`.
- `src/loop.ts`, `src/quality.ts`, `src/random.ts`, `src/availability.ts`, `src/dom.ts`: the frame loop, quality tiers and reduced motion, the seeded PRNG, the start-date wording, and small DOM helpers.
- `vite.ts`: `SITE_URL`, `BASE_PATH` and the rule that puts three.js in its own chunk.

## Base path and SITE_URL

Set `SITE_URL` (for example `https://wesley.dev/` or `https://user.github.io/repo/`) when building for a deploy. It gives link previews an absolute image URL, and its path becomes `BASE_PATH`, which the site's asset URLs start with. Without it the base path is `/` and preview links stay relative. The game's asset URLs are relative, so it works under any base path.

The root `vite.config.ts` serves `dist/` at `BASE_PATH`, for `npm run preview` and for the Playwright tests.

## Budgets

`npm run test:size` checks the build against these limits, in gzipped bytes:

- JavaScript that every visit to `/` runs eagerly (module scripts, their static imports and inline scripts): under 60 KB.
- The React runtime, loaded by the first island: under 75 KB.
- The three.js chunk, loaded lazily: under 160 KB.

It reads the scripts from `dist/index.html` and follows their static imports through the built chunks, which it parses with `es-module-lexer`.

Other targets, checked by hand: 60 fps on a mid-range laptop, no layout shift, Lighthouse Performance ≥ 90 and Accessibility ≥ 95.

## Tooling and tests

`npm run check` runs everything CI runs, in order: Prettier, ESLint, knip, the type-checked build, the content tests, the Playwright tests and the size check.

- **Prettier** formats the code and sorts Tailwind classes. Run `npm run format` before committing.
- **ESLint** uses the recommended rules for JavaScript, TypeScript, Astro and React hooks. It has no style rules.
- **knip** reports unused files, exports and dependencies across all workspaces.
- **Content tests** (`tests/content.test.ts`, `node:test`) check links, ids, dates, availability, the plain CV and the game's profile searches.
- **Browser tests** (`tests/site.spec.ts`, Playwright) run against `dist/` with software WebGL and no network.

TypeScript is pinned to 6.0, because typescript-eslint does not support TypeScript 7 yet.

## How to add a section

1. Add an entry to `SECTIONS` in `apps/site/src/data/sections.ts`.
2. Create `apps/site/src/components/<name>/<Name>.astro`. Render `<section class="section">` with the entry's `id`, and its `key` as `data-section`. Start it with `<SectionHead>`.
3. Add the component to the map in `apps/site/src/pages/index.astro`.
4. Style it with utilities and the primitives. Put anything else in an unlayered stylesheet that the component imports.
5. Use a React island only for rich interactive state. For anything else, use a small `<script>`.

## How to add a game stage

1. Add the stage's metadata to `STAGE_META` in `apps/game/src/stages/meta.ts`. Its `roleId` must match a role in `profile.ts`.
2. Create `apps/game/src/stages/<id>.ts`, with a default export that implements `Stage` and reads its `meta` from `STAGE_META`. The registry finds it by file name.
3. Build objects in `enter()`, under `ctx.root`. Move them in `update()` without allocating, and dispose of them in `exit()`.
4. Use the kit for markers, rings, labels and autopilot, and read `ctx.comfort` to tone down effects.
