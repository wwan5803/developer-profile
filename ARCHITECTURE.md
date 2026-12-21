# Architecture

An interactive CV for Wesley. The site (`/` and `/cv/`) is built with Astro, React islands and Tailwind CSS; the game (`/game/`) with Vite, vanilla TypeScript and Three.js. It ships as a static site, so `npm run build` writes everything to `dist/`. Both site pages render to HTML at build time; the sections of `/` are moving from browser-rendered modules to build-time components (see `apps/site/MIGRATION.md`).

## Layout

The repo is an npm workspace with two apps and one shared package. Each app has its own `package.json`, Vite config and tsconfig, so each can change its stack without touching the other.

- `apps/site` builds `/` and `/cv/`.
- `apps/game` builds `/game/`.
- `packages/shared` (`@profile/shared`) holds what both apps use: the profile content and its types, the frame loop, the quality tiers, the DOM and availability helpers, the design tokens and the shared Vite plugin. The apps import its TypeScript source directly, such as `@profile/shared/profile`, so it has no build step.

`npm run build` type-checks everything, builds the site into `dist/`, then builds the game into `dist/game/`. Tests, the size script and the Playwright config stay at the root and run against that one `dist/`.

## Concept: "Live Grid"

The site is a living energy network. Wesley builds the software that connects home batteries, inverters and solar to an energy retailer (Amber Electric), so the visual metaphor is energy flowing through a grid of devices. The hero is a WebGL field of nodes joined by power lines, with pulses of light travelling between them. The pointer acts as a source of charge. Each section of the CV is a "subsystem" on that grid.

## Design tokens (packages/shared/src/tokens.css)

- Background: near-black blue `--bg: #05070d`, raised surfaces `--surface: #0b1020`, lines `--line: rgba(140,170,255,.12)`.
- Energy accent (primary): electric lime `--volt: #c6ff3d`.
- Secondary accent: cyan `--flow: #3de0ff`.
- Warm alert accent, used sparingly: `--heat: #ff7a45`.
- Text: `--ink: #e8ecf7`, muted `--ink-dim: #8a93ad`.
- Type: display "Space Grotesk", body "Inter", mono "JetBrains Mono". Self-host them or load from Google Fonts with `display=swap`, and set fallbacks.
- Fluid type scale, using `clamp()`, in `--step--1` to `--step-6`.

## File ownership (agents must only write their own files)

| Area | Files |
| --- | --- |
| Shared | `packages/shared/*`: `profile.ts` and `types.ts` (the content), `loop.ts`, `quality.ts`, `dom.ts`, `availability.ts`, `tokens.css` and `vite.ts` (the `site-url` plugin and the three.js chunk rule) |
| Content | `packages/shared/src/profile.ts`, `apps/site/src/data/sections.ts` (the section list), `apps/site/src/data/walkthrough.ts` (the "How I build" example tickets) |
| Design system | `packages/shared/src/tokens.css`, `src/styles/base.css` (also styles HUD, boot screen, progress bar, skip link, hero layout), `src/styles/sections.css` (shared section primitives: `.section`, `.section__head`, `.eyebrow`, `.section__title`, `.card`, `.chip`, `.btn`) |
| Hero WebGL | `src/scene/*` |
| Sections | `src/sections/<name>.ts` plus that section's own stylesheet `src/styles/sections/<name>.css`, which the module imports itself |
| Motion | `src/motion/*` |
| Performance | `packages/shared/src/loop.ts`, `packages/shared/src/quality.ts`, `src/perf/visibility.ts` |
| Plain CV | `src/pages/cv.astro`, `src/components/Cv.tsx`, `src/styles/cv.css`, `src/scripts/cv.ts` |
| Shell | `src/pages/index.astro`, `src/layouts/Layout.astro`, `src/components/{Head,Hud,HudNav,Hero}.*`, `src/scripts/*`, `src/styles/site.css` (coordinator) |
| Game | `apps/game/*` |

Paths that start with `src/` are inside `apps/site/`.

## Contracts

Paths in this section are inside `apps/site/`, unless they name a package.

Each section module exports one function:

```ts
export function mount(root: HTMLElement, profile: Profile): void;
```

`root` is the `<section data-section="…">` element that `src/pages/index.astro` renders. The module renders into it. Sections live for the whole page, so there is no cleanup. `src/data/sections.ts` lists the sections in order (id, module key, nav label, eyebrow label): `index.astro`, the header nav and the section numbers all read it, so adding a section starts there. `src/scripts/legacy-sections.ts` loads each section separately: if one fails, it logs the error and fills that section with a message, a reload link and a link to the plain CV. The other sections, the motion layer and the hero still start. Sections must:

- Render semantic, accessible HTML that still reads well with JS animations off and with `prefers-reduced-motion: reduce`.
- Use class names prefixed by the section name, such as `.timeline__item`. Put the styles in `src/styles/sections/<name>.css` and import it at the top of the module. Use the design tokens (CSS custom properties) and the shared primitives instead of hard-coding colours or sizes.
- Start each section with the shared heading: `<SectionHead>` in `src/components/SectionHead.tsx`, or `head(key, title, lede)` in `src/sections/shared.ts` for legacy modules, which writes `<header class="section__head"><p class="eyebrow"><span>0N</span> Label</p><h2 class="section__title" id="<id>-title">…</h2><p class="section__lede">…</p></header>`. Count-up numbers take their attributes from `counterAttrs()` in the same file, and tab lists use `wireTabs()` from `src/ui/tabs.ts`.
- Mark animatable elements with `data-reveal` (fade/rise on enter), `data-reveal="stagger"` on a parent (children animate in sequence), or `data-counter` on number elements. The motion layer drives these, so sections must not run their own IntersectionObservers for basic reveals.
- Escape any profile text that is inserted as HTML with `esc()` from `@profile/shared/dom`.

The plain CV is one React component, `src/components/Cv.tsx` (`<Cv profile siteUrl? />`), which `src/pages/cv.astro` renders to static HTML with no React in the browser. `src/scripts/cv.ts` refreshes the availability wording, because the page may have been built before the start date, and runs the print button and `?print`. Reveal-on-scroll and the progress bar are CSS scroll-driven animations in `src/styles/site.css`; browsers without them show content statically.

Performance helpers:

- `@profile/shared/quality` exports `getQuality(): 'high' | 'medium' | 'low'` (based on GPU, `deviceMemory`, cores, screen size and save-data) and `prefersReducedMotion(): boolean`.
- `@profile/shared/loop` exports a single shared `requestAnimationFrame` scheduler: `addFrame(cb: (t: number, dt: number) => void): () => void`. It pauses when the tab is hidden. A callback that throws is logged and removed, and the others keep running. Every animation must use it instead of calling rAF itself. `onNextFrame(cb)` wraps it for work that should run at most once per frame, such as a render on resize.
- `src/perf/visibility.ts` exports `whenVisible(el, onEnter, onLeave)` built on one shared IntersectionObserver.

The hero scene (`src/scene/index.ts`) exports `createHero(canvas: HTMLCanvasElement, opts: { quality; reducedMotion }): { setScroll(p: number): void; pulse(x: number, y: number): void }`. Three.js is loaded with a dynamic `import()` so first paint does not wait on it. The scene must fall back to a static CSS gradient when WebGL is unavailable.

## Budgets

- JavaScript every visit to `/` runs eagerly (module scripts, their static imports and inline scripts, but not islands or `import()`): under 60 KB gzip. React runtime, loaded by the first island: under 75 KB gzip. Three.js chunk: under 160 KB gzip, lazy loaded. `npm run test:size` enforces all three, using `dist/index.html` and the chunk graph that `apps/site/astro.config.ts` saves outside `dist/`.
- 60 fps on a mid-range laptop. On `low`, the hero renders at a reduced pixel ratio (≤1) with fewer nodes. The render loop stops when the hero is offscreen or the tab is hidden.
- No layout shift. Reserve space for every section.
- Lighthouse targets: Performance ≥ 90, Accessibility ≥ 95. No check enforces these, because scores vary between runs.
