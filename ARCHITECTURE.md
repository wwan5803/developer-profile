# Architecture

An interactive CV for Wesley built with Vite, vanilla TypeScript and Three.js. It ships as a static site, so `npm run build` writes everything to `dist/`.

## Concept: "Live Grid"

The site is a living energy network. Wesley builds the software that connects home batteries, inverters and solar to an energy retailer (Amber Electric), so the visual metaphor is energy flowing through a grid of devices. The hero is a WebGL field of nodes joined by power lines, with pulses of light travelling between them. The pointer acts as a source of charge. Each section of the CV is a "subsystem" on that grid.

## Design tokens (src/styles/tokens.css)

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
| Content | `src/data/profile.ts` |
| Design system | `src/styles/tokens.css`, `src/styles/base.css` (also styles HUD, boot screen, progress bar, skip link, hero layout), `src/styles/sections.css` (shared section primitives: `.section`, `.section__head`, `.eyebrow`, `.section__title`, `.card`, `.chip`, `.btn`) |
| Hero WebGL | `src/scene/*` |
| Sections | `src/sections/<name>.ts` plus that section's own stylesheet `src/styles/sections/<name>.css`, which the module imports itself |
| Motion | `src/motion/*` |
| Performance | `src/perf/*` |
| Shell | `index.html`, `src/main.ts`, `src/ui/*` (coordinator) |

## Contracts

Each section module exports one function:

```ts
export function mount(root: HTMLElement, profile: Profile): void | (() => void);
```

`root` is the `<section data-section="…">` element in `index.html`. The module renders into it and may return a cleanup function. Sections must:

- Render semantic, accessible HTML that still reads well with JS animations off and with `prefers-reduced-motion: reduce`.
- Use class names prefixed by the section name, such as `.timeline__item`. Put the styles in `src/styles/sections/<name>.css` and import it at the top of the module. Use the design tokens (CSS custom properties) and the shared primitives instead of hard-coding colours or sizes.
- Start each section with the shared heading pattern: `<header class="section__head"><p class="eyebrow"><span>0N</span> Label</p><h2 class="section__title" id="<id>-title">…</h2><p class="section__lede">…</p></header>`.
- Mark animatable elements with `data-reveal` (fade/rise on enter), `data-reveal="stagger"` on a parent (children animate in sequence), or `data-counter` on number elements. The motion layer drives these, so sections must not run their own IntersectionObservers for basic reveals.
- Escape any profile text that is inserted as HTML with `esc()` from `src/ui/dom.ts`.

Performance helpers in `src/perf/`:

- `quality.ts` exports `getQuality(): 'high' | 'medium' | 'low'` (based on GPU, `deviceMemory`, cores, screen size and save-data) and `prefersReducedMotion(): boolean`.
- `loop.ts` exports a single shared `requestAnimationFrame` scheduler: `addFrame(cb: (t: number, dt: number) => void): () => void`. It pauses when the tab is hidden. Every animation must use it instead of calling rAF itself.
- `visibility.ts` exports `whenVisible(el, onEnter, onLeave)` built on one shared IntersectionObserver.

The hero scene (`src/scene/index.ts`) exports `createHero(canvas: HTMLCanvasElement, opts: { quality; reducedMotion }): { dispose(): void; setScroll(p: number): void; pulse(x: number, y: number): void }`. Three.js is loaded with a dynamic `import()` so first paint does not wait on it. The scene must fall back to a static CSS gradient when WebGL is unavailable.

## Budgets

- First load JS before Three.js: under 60 KB gzip. Three.js chunk: under 160 KB gzip, lazy loaded.
- 60 fps on a mid-range laptop. On `low`, the hero renders at a reduced pixel ratio (≤1) with fewer nodes. The render loop stops when the hero is offscreen or the tab is hidden.
- No layout shift. Reserve space for every section.
- Lighthouse targets: Performance ≥ 90, Accessibility ≥ 95.
