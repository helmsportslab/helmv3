/**
 * What to show for a failed server action. In production Next.js replaces a
 * thrown message with a long notice about Server Components and adds a digest,
 * which tells the reader nothing. An action whose message matters returns it.
 */
export function errorText(error: unknown, fallback = 'Please try again.'): string {
  return error instanceof Error && error.message && !('digest' in error) ? error.message : fallback;
}
