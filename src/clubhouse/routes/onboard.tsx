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
  // A failed read is said, with Try again (GAP-S-04): never the blank player form for someone who may be a coach or onboarded.
  if (load.kind === 'failed') return <GateFailed label="Your game" title="Your game" />;
  if (load.kind === 'coach') redirect('/golf/dashboard');
  if (load.kind === 'onboarded') {
    // The save that finishes a player draws this page again in its own answer. Sending them on there would take away the
    // "You’re on the roster" card as it appears, so the card stays and its button goes to the dashboard.
    if ((await headers()).has('next-action')) return <Onboard start="done" />;
    redirect('/golf/dashboard');
  }
  // Picks up at the first question the account does not already answer (name, class), so a resumed sign-in is never a dead end.
  return <Onboard start={resumeStep(load.seed)} seed={load.seed} />;
}
