/**
 * The answer a round write gives when nobody is signed in any more (RND-C10). It is not a failure of the save: the round
 * is on this phone, and every resend gets the same answer until the player signs in, so it is told apart from the rest.
 * An auth check that failed in transit answers 'retry' instead (`savePartialRound`), so this one always means signed out.
 */
const SIGNED_OUT = 'you must be signed in';

export function isSignedOutError(message: string | null | undefined): boolean {
  return (message ?? '').toLowerCase().startsWith(SIGNED_OUT);
}
