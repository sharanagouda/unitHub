/** "Good morning"/"Good afternoon"/"Good evening" from the local hour
 *  (0-23) — a plain function over the hour rather than reading the clock
 *  itself, so it's trivial to test every boundary directly. */
export function greeting(hour: number): string {
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
