// Helpers the static markup and the board share.

/** Groups alternate between the two accents, as a CSS colour. */
export const tone = (group: number): string => (group % 2 === 0 ? 'var(--volt)' : 'var(--flow)');

export const yearsText = (y?: number): string => (y ? `${y} yr${y === 1 ? '' : 's'}` : '');
