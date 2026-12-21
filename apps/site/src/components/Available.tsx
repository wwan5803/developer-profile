import { availability } from '@profile/shared/availability';

type Props = { from: string; month?: 'long' | 'short' };

/**
 * "Available from 2 Jan 2027" or "Available now". The page may have been built
 * before that day, so scripts/availability.ts writes the words again in the browser.
 */
export function Available({ from, month = 'long' }: Props) {
  return (
    <span data-available-from={from} data-month={month} suppressHydrationWarning>
      {availability(from, month)}
    </span>
  );
}
