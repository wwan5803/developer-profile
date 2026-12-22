// Fails when the JavaScript that / loads goes over its budgets. Run it after a build.
// It reads the scripts and islands from dist/index.html, and follows each file's
// static imports by parsing the built chunks with es-module-lexer.
import { readdirSync, readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { init, parse } from 'es-module-lexer';

await init();
const dist = new URL('../dist/', import.meta.url);
const html = readFileSync(new URL('index.html', dist), 'utf8');
/** A URL in the page, such as /my-repo/_astro/x.js, as a path inside dist/. */
const fileOf = (url: string) => url.slice(url.indexOf('_astro/'));
const attrs = (pattern: RegExp) => [...html.matchAll(pattern)].map((m) => fileOf(m[1]));

/** Files and everything they import statically. */
function withImports(files: Iterable<string>, seen = new Set<string>()): Set<string> {
  for (const file of files) {
    if (seen.has(file)) continue;
    seen.add(file);
    const url = new URL(file, dist);
    // Static imports and re-exports only: import() loads later, so it doesn't count.
    const [imports] = parse(readFileSync(url, 'utf8'));
    withImports(
      imports.flatMap((i) =>
        i.type === 'static' || i.type === 'reexport-star'
          ? [new URL(i.specifier, url).href.slice(dist.href.length)]
          : [],
      ),
      seen,
    );
  }
  return seen;
}

const gzip = (text: string | Uint8Array) =>
  gzipSync(typeof text === 'string' ? new TextEncoder().encode(text) : text).length;

function check(label: string, files: Iterable<string>, budget: number, inline = '') {
  const list = [...files];
  if (!list.length) throw new Error(`The build has no ${label}. Run "npm run build" first.`);
  let bytes = inline ? gzip(inline) : 0;
  for (const file of list) bytes += gzip(readFileSync(new URL(file, dist)));
  const size = `${label} (${list.length} files${inline ? ' + inline scripts' : ''}): ${(bytes / 1000).toFixed(1)} KB gzipped, budget ${budget} KB`;
  if (bytes <= budget * 1000) return console.log(size);
  console.error(`Over budget. ${size}`);
  process.exitCode = 1;
}

// (a) What every visit runs: the page's module scripts with their static imports,
// plus inline scripts such as Astro's island loader. Islands and import() load later.
const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/ld\+json)[^>]*>([\s\S]*?)<\/script>/g)]
  .map((m) => m[1])
  .join('');
check('Eager JavaScript', withImports(attrs(/<script[^>]*type="module"[^>]*src="([^"]+)"/g)), 60, inline);

// (b) React, loaded by the first island that hydrates: the renderer and what it imports.
check('React runtime', withImports(new Set(attrs(/renderer-url="([^"]+)"/g))), 75);

// (c) three.js, loaded when the hero starts.
check(
  'Three.js',
  readdirSync(new URL('_astro/', dist))
    .filter((f) => /^three\.[\w-]+\.js$/.test(f))
    .map((f) => `_astro/${f}`),
  160,
);
