/** True for a mouse or trackpad: the only case that gets pointer-driven effects. */
export const finePointer = (): boolean => matchMedia('(hover:hover) and (pointer:fine)').matches;

/** Frame-rate independent lerp factor: `rate` is the fraction covered per 1/60 s. */
export const damp = (rate: number, dt: number) => 1 - Math.pow(1 - rate, dt * 60);
