const TIME_ZONE = 'Australia/Melbourne';

/**
 * Words for an ISO start date (YYYY-MM-DD): "Available from 2 January 2027"
 * before that day in Melbourne, and "Available now" from that day on.
 */
export function availability(from: string, month: 'long' | 'short' = 'long', now = new Date()): string {
  // The Swedish locale writes dates as YYYY-MM-DD, so they compare as text.
  const today = now.toLocaleDateString('sv-SE', { timeZone: TIME_ZONE });
  if (today >= from) return 'Available now';
  const day = new Date(`${from}T00:00:00Z`).toLocaleDateString('en-AU', {
    day: 'numeric',
    month,
    year: 'numeric',
    timeZone: 'UTC',
  });
  return `Available from ${day}`;
}
