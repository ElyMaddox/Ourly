/**
 * Realtime channel names. supabase-js hands back the already-subscribed
 * channel when a name is reused, and adding listeners to it throws. Two
 * screens can watch the same table at once (the to-do panel and the item
 * editor both watch to-do lists), so each subscription gets its own name.
 */
let next = 0;

export function channelName(base: string): string {
  next += 1;
  return `${base}-${next}`;
}
