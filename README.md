# Wesley Wang: interactive CV

An interactive CV for Wesley Wang, Senior / Lead Software Engineer. It is a static site built with Vite, vanilla TypeScript and Three.js, with no framework and one runtime dependency (`three`).

## Concept: "Live Grid"

Wesley builds the software that connects home batteries, inverters and solar to an energy retailer, so the site is drawn as a living energy network. The hero is a WebGL field of device nodes joined by power lines, with pulses of light flowing into retailer hubs. The pointer acts as a source of charge, and a click sends a ripple across the grid. Each CV section is a subsystem on that grid:

| # | Section | What it shows |
| --- | --- | --- |
| 01 | Impact | Headline numbers as instrument gauges |
| 02 | Career | A pinned "transmission line" timeline on wide screens, and expandable roles elsewhere |
| 03 | Case studies | Design-doc style dossiers in a dialog, with architecture diagrams and decision records |
| 04 | Stack | A force-graph of skills grouped into subsystems, plus an accessible list |
| 05 | Philosophy | Engineering principles and how Wesley leads teams |
| 06 | Contact | Email, profile links, and a print-to-PDF CV |

## Run it

Requires Node 20.19+ or 22.12+ (the versions Vite 8 supports).

```sh
npm install
npm run dev        # dev server with hot reload, http://localhost:5173
npm run build      # type-check, then build to dist/
npm run preview    # serve dist/ locally, http://localhost:4173
npm run typecheck  # tsc --noEmit only
```

## Edit the content

All content lives in one typed file: [`src/data/profile.ts`](src/data/profile.ts). Its shape is defined in [`src/data/types.ts`](src/data/types.ts), so `npm run typecheck` catches a missing or misspelled field. The file holds the identity, the impact metrics, the experience, the case studies (with their diagrams and decisions), the skills and the philosophy.

- **Placeholders.** An experience entry, metric or case study marked `placeholder: true` is shown with a visible tag, such as "Dates TBC", "TBC" or "Draft — details TBC". When the details are confirmed, update the entry and delete the flag, and the tag disappears.
- **Animated numbers.** Metric values such as `40%`, `6` or `99%+` count up when they scroll into view, and always end on the exact text in `profile.ts`.
- **PDF CV.** The contact section's "Print / save as PDF" button prints the page with a dedicated print stylesheet. The printout is a clean, black-on-white CV that drops the WebGL hero, the navigation and the full case dossiers. To offer a designed PDF as well, put it in `public/` (for example `public/Wesley-Wang-CV.pdf`) and add a link in `profile.ts`. The commented `identity.links` entry shows how.
- **Text safety.** Section modules escape every profile string, so plain text is all you need. Do not write HTML in `profile.ts`.

## Architecture

[`ARCHITECTURE.md`](ARCHITECTURE.md) covers the design tokens, file ownership, module contracts and budgets. In short:

- `index.html` is the shell, with one `<section data-section="…">` per CV section.
- `src/main.ts` mounts the hero copy and the HUD, then every section module (`src/sections/*`). Each section module exports `mount(root, profile)` and imports its own stylesheet from `src/styles/sections/`.
- `src/motion/*` drives behaviour through data attributes: `data-reveal`, `data-counter`, `data-scramble`, `data-magnetic`, `data-tilt`, smooth anchors, the scroll-progress bar and the custom cursor.
- `src/scene/*` is the WebGL hero. It is loaded with a dynamic `import()` after the content renders. If WebGL is unavailable, the hero falls back to a static CSS gradient.
- `src/perf/*` provides the quality tiers, one shared `requestAnimationFrame` loop and one shared `IntersectionObserver`.
- `src/styles/tokens.css`, `base.css` and `sections.css` hold the design system and the shared primitives.

## Performance and accessibility

- **One frame loop.** Every animation registers with `src/perf/loop.ts`, which stops calling `requestAnimationFrame` when nothing is animating or when the tab is hidden. The hero renders only while it is on screen. The timeline runs only while you scroll. The skills graph settles and sleeps a few seconds after it comes into view. Parked anywhere below the hero, the page makes no animation-frame callbacks.
- **Small first load.** About 41 KB of gzipped JS loads before Three.js, against a 60 KB budget. Three.js and the scene (about 136 KB gzip) load lazily, after first paint.
- **Quality tiers.** `getQuality()` picks `high`, `medium` or `low` from device memory, CPU cores, screen size, pointer type and Save-Data. The tier sets the hero's node count, its pixel-ratio cap (2, 1.5 or 1) and its antialiasing and glow pass. To force a tier, add `?q=high`, `?q=medium` or `?q=low` to the URL.
- **Reduced motion.** With `prefers-reduced-motion: reduce`, all content is visible immediately and nothing loops. Counters and the name scramble show their final text, and the hero renders a single static frame on demand.
- **Accessibility.** The page has a skip link and a visible focus style on every control. It uses semantic headings (one `h1`, labelled `h2` sections) and a modal case-study dialog that traps focus, closes on Esc and returns focus to its opener. Deep links such as `#case-<id>` open a case directly.

## Deploy

`npm run build` writes a fully static site to `dist/`. The Vite config uses `base: './'`, so the build works from a domain root or from any sub-path without changes.

- **GitHub Pages.** Publish `dist/`, for example with the `actions/upload-pages-artifact` and `actions/deploy-pages` actions after `npm ci && npm run build`. A project page such as `https://<user>.github.io/<repo>/` works as is, because asset paths are relative.
- **Netlify.** Set the build command to `npm run build` and the publish directory to `dist`.
- **Vercel.** Choose the Vite framework preset. It uses `npm run build` and the `dist` output directory.

The page loads its fonts from Google Fonts. To serve the fonts yourself, replace the `<link>` tags in `index.html`.
