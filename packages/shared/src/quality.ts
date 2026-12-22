export type Quality = 'high' | 'medium' | 'low';

export const prefersReducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;

let cached: Quality | null = null;

/** Picks a rendering tier from cheap device signals. Override with ?q=high|medium|low. */
export function getQuality(): Quality {
  if (cached) return cached;
  const forced = new URLSearchParams(location.search).get('q');
  if (forced === 'high' || forced === 'medium' || forced === 'low') return (cached = forced);

  const nav = navigator as Navigator & { deviceMemory?: number; connection?: { saveData?: boolean } };
  const mem = nav.deviceMemory ?? 8;
  const cores = nav.hardwareConcurrency ?? 8;
  const small = Math.min(screen.width, screen.height) < 500;
  const coarse = matchMedia('(pointer: coarse)').matches;

  let score = 0;
  if (mem >= 8) score += 2;
  else if (mem >= 4) score += 1;
  if (cores >= 8) score += 2;
  else if (cores >= 4) score += 1;
  if (!small) score += 1;
  if (!coarse) score += 1;
  if (nav.connection?.saveData) score -= 3;

  cached = score >= 5 ? 'high' : score >= 3 ? 'medium' : 'low';
  return cached;
}
