// Fails when the JavaScript that / loads goes over its budget. Run it after a build.
// apps/site/vite.config.ts writes the chunk graph, so no hashed file name is written here.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';

interface Chunk {
  file: string;
  name: string;
  imports: string[];
  dynamicImports: string[];
}

const root = new URL('../', import.meta.url);
const chunks: Chunk[] = JSON.parse(readFileSync(new URL('node_modules/.cache/chunks.json', root), 'utf8'));
const byName = (name: string) => {
  const chunk = chunks.find((c) => c.name === name);
  if (!chunk) throw new Error(`The build has no "${name}" chunk. Run "npm run build" first.`);
  return chunk.file;
};
const three = byName('three');

/** A file and everything it imports statically. */
function withImports(file: string, seen = new Set<string>()): Set<string> {
  if (!seen.has(file)) {
    seen.add(file);
    for (const next of chunks.find((c) => c.file === file)?.imports ?? []) withImports(next, seen);
  }
  return seen;
}

// The entry, then each lazy chunk it leads to, except those that need Three.js.
const first = withImports(byName('main'));
for (const file of first) {
  for (const lazy of chunks.find((c) => c.file === file)?.dynamicImports ?? []) {
    const files = withImports(lazy);
    if (!files.has(three)) files.forEach((f) => first.add(f));
  }
}

function check(label: string, files: Iterable<string>, budget: number) {
  let bytes = 0;
  for (const file of files) bytes += gzipSync(readFileSync(new URL(`dist/${file}`, root))).length;
  const size = `${label}: ${(bytes / 1000).toFixed(1)} KB gzipped, budget ${budget} KB`;
  if (bytes <= budget * 1000) return console.log(size);
  console.error(`Over budget. ${size}`);
  process.exitCode = 1;
}

check(`JavaScript before Three.js (${first.size} files)`, first, 60);
check('Three.js', [three], 160);
