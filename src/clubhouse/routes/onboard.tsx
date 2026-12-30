import 'server-only';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { loadPlayerOnboard } from '../data/onboard';
import { Onboard } from '../screens/onboard/Onboard';
import { CODE_MIN, cleanCode, resumeStep } from '../screens/onboard/logic';
import { GateFailed } from '../screens/auth/GateLoading';

/** /golf/signup in Clubhouse: the intro, the code, and the questions before the account. */
export function ClubhouseSignupRoute() {
  return <Onboard start="intro" />;
}

/**
 * /golf/player in Clubhouse: a new player's questions after the account
 * ("Your game", the photo, the member card). The team code rides in on
 * ?joinCode=, as it does today; the server reads it here so the team is named from the first question.
 */
export async function ClubhousePlayerOnboardRoute({ searchParams }: { searchParams?: Promise<{ joinCode?: string | string[] }> } = {}) {
  const joinCode = (await searchParams)?.joinCode;
  const load = await loadPlayerOnboard(Array.isArray(joinCode) ? joinCode[0] : joinCode);
  if (load.kind === 'signedOut') {
    // The invitation survives the trip to sign in: the same returnTo the invite page uses.
    const code = cleanCode(Array.isArray(joinCode) ? (joinCode[0] ?? '') : (joinCode ?? ''));
    redirect(code.length >= CODE_MIN ? `/golf/login?returnTo=${encodeURIComponent(`/golf/join/${code}`)}` : '/golf/login');
  }
  // The save that finishes a player draws this page again in its own answer. What is on screen then is the "You’re on the
  // roster" card, so it stays (same screen, same place) and its button goes to the dashboard: neither sending them on nor
  // a failed read may take it away.
  if ((load.kind === 'onboarded' || load.kind === 'failed') && (await headers()).has('next-action')) return <Onboard start="done" />;
  // A failed read is said, with Try again (GAP-S-04): never the blank player form for someone who may be a coach or onboarded.
  if (load.kind === 'failed') return <GateFailed label="Your game" title="Your game" />;
  if (load.kind === 'coach' || load.kind === 'onboarded') redirect('/golf/dashboard');
  // Picks up at the first question the account does not already answer (name, class), so a resumed sign-in is never a dead end.
  return <Onboard start={resumeStep(load.seed)} seed={load.seed} />;
}
