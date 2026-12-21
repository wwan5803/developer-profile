// The few parts of Node that the tests, the size script and the Vite configs use.
// Only tsconfig.node.json includes this file, so src/ still can't use Node.

declare const process: { env: Record<string, string | undefined>; exitCode?: number };

declare module 'node:test' {
  export default function test(name: string, fn: () => void): void;
}

declare module 'node:assert/strict' {
  function assert(value: unknown, message?: string): asserts value;
  namespace assert {
    function equal(actual: unknown, expected: unknown, message?: string): void;
    function deepEqual(actual: unknown, expected: unknown, message?: string): void;
    function match(text: string, pattern: RegExp, message?: string): void;
    function doesNotMatch(text: string, pattern: RegExp, message?: string): void;
  }
  export default assert;
}

declare module 'node:fs' {
  export function mkdirSync(path: string, options: { recursive: true }): void;
  export function readFileSync(path: string | URL): Uint8Array;
  export function readFileSync(path: string | URL, encoding: 'utf8'): string;
  export function writeFileSync(path: string, text: string): void;
}

declare module 'node:url' {
  export function fileURLToPath(url: URL): string;
}

declare module 'node:zlib' {
  export function gzipSync(data: Uint8Array): Uint8Array;
}
