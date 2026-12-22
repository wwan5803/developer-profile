type FrameCb = (t: number, dt: number) => void;

const callbacks = new Set<FrameCb>();
let raf = 0;
let last = 0;

function tick(t: number) {
  // Clamp dt so a long pause doesn't make animations jump.
  const dt = Math.min((t - last) / 1000, 1 / 20);
  last = t;
  for (const cb of callbacks) {
    // One broken animation must not stop the others, so it is dropped.
    try {
      cb(t / 1000, dt);
    } catch (err) {
      callbacks.delete(cb);
      console.error('Frame callback removed after an error', err);
    }
  }
  raf = callbacks.size && !document.hidden ? requestAnimationFrame(tick) : 0;
}

function start() {
  if (!raf && callbacks.size && !document.hidden) {
    last = performance.now();
    raf = requestAnimationFrame(tick);
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    cancelAnimationFrame(raf);
    raf = 0;
  } else start();
});

/** Registers a per-frame callback on the shared loop. Returns an unsubscribe function. */
export function addFrame(cb: FrameCb): () => void {
  callbacks.add(cb);
  start();
  return () => {
    callbacks.delete(cb);
  };
}

/** Returns a function that runs `cb` on the next frame, once, however often it is called before then. */
export function onNextFrame(cb: () => void): () => void {
  let off: (() => void) | null = null;
  return () => {
    off ??= addFrame(() => {
      off!();
      off = null;
      cb();
    });
  };
}
