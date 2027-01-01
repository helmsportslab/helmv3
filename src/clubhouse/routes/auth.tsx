import 'server-only';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { loadWelcome } from '../data/welcome';
import { CoachPending } from '../screens/auth/CoachPending';
import { ConfirmEmail } from '../screens/auth/ConfirmEmail';
import { DemoEntry } from '../screens/auth/DemoEntry';
import { JoinInvalid, JoinTeam, JoinUnchecked, type JoinTeamData } from '../screens/auth/JoinTeam';
import type { PreviewStaffInviteResult } from '@/app/golf/actions/teams';
import { StaffInvite } from '../screens/auth/StaffInvite';
import { ResetPassword } from '../screens/auth/ResetPassword';
import { SignedInReset } from '../screens/auth/SignedInReset';
import { createClient } from '@/lib/supabase/server';
import { getUserResilient } from '@/lib/auth/resilient-get-user';
import { SignIn } from '../screens/auth/SignIn';
import { loadArrival } from '../data/arrival';
import { Welcome } from '../screens/auth/Welcome';
import { ChPhoneHintProvider } from '../lib/use-phone';
import { clockHint, phoneHint } from '../lib/phone-hint';
import { ChClockProvider } from '../lib/use-clock';
import { SplashHide } from '../shell/SplashHide';

/**
 * Every signed-out entry below mounts SplashHide after its screen: in the app, the launch splash comes down once that
 * screen has painted and never before 2s from launch (owner, 2026-12-13). Welcome is after sign in, so it has none.
 *
 * /golf/login in Clubhouse. The form is in the server HTML: the URL is read in the browser (`useQueryParam`), so nothing
 * here waits on a Suspense boundary. Nothing here reads the request either (no cookie, no header): an async route
 * that read the phone hint made the segment dynamic, so a tap on Log in painted the nearest loading boundary,
 * `golf/loading.tsx`'s dashboard skeleton, before the sign in (owner, 2026-10-14: "not smooth"). The hint is not
 * needed here: the only reader is the course's crop, which draws after hydration, when the real width is known.
 * The provider stays so the layout cookie is written for the dashboard after sign in.
 */
export function ClubhouseSignInRoute() {
  return (
    <ChPhoneHintProvider phone={false}>
      <SignIn />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/**
 * /golf/forgot-password for a signed-in visitor (CH-15920; the layout sends a signed-out one to the sign-in panel's
 * reset form). Their own address is filled in; a read that finds none leaves the field empty to type.
 */
export async function ClubhouseSignedInResetRoute() {
  const { user } = await getUserResilient(await createClient());
  return (
    <ChPhoneHintProvider phone={false}>
      <SignedInReset email={user?.email ?? ''} />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

export async function WelcomeLoader() {
  // Not awaited: the greeting never waits for the calendar or the rounds. They stream into their places (Arrival).
  const arrival = loadArrival();
  const [load, phone, clock] = await Promise.all([loadWelcome(), phoneHint(), clockHint()]);
  // CH-15903: a session the auth server has ruled invalid goes back to sign in, as the current page does.
  if (load.kind === 'signedOut') redirect('/golf/login');
  return (
    <ChPhoneHintProvider phone={phone}>
      <ChClockProvider clock={clock}>
        <Welcome data={load.data} arrival={arrival} />
      </ChClockProvider>
    </ChPhoneHintProvider>
  );
}

/**
 * /golf/welcome in Clubhouse: the greeting. The frame and the course (`WelcomeStage`) are the segment's layout
 * (app/golf/(auth)/welcome/layout.tsx), up straight away and mounted once, while the identity and updates are read
 * here and stream in over a course that has already started moving.
 */
export function ClubhouseWelcomeRoute() {
  // Synchronous, as the sign-in route is (F25): awaiting the phone hint here held the whole route, so the step from
  // sign-in showed /golf's dashboard skeleton first (audit A-02). The hint is read beside the identity, inside the
  // Suspense boundary, and only Welcome (which forks on it) is given it; the stage doesn't read it.
  return (
    <Suspense fallback={null}>
      <WelcomeLoader />
    </Suspense>
  );
}

/**
 * /golf/reset-password in Clubhouse: the page the reset email's button opens. Like the sign-in route it reads nothing
 * from the request: the link's token is read in the browser, once, where the check also runs.
 */
export function ClubhouseResetPasswordRoute() {
  return (
    <ChPhoneHintProvider phone={false}>
      <ResetPassword />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/** /golf/confirm-email in Clubhouse: where the email-change link lands. The answer is read in the browser, so it stays static. */
export function ClubhouseConfirmEmailRoute() {
  return (
    <ChPhoneHintProvider phone={false}>
      <ConfirmEmail />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/** /golf/join/[code] in Clubhouse: the page has already resolved the code, the player and every redirect; this draws the answer. */
export function ClubhouseJoinTeamRoute({ code, playerId, playerName, playerYear, email, team, currentTeam }: { code: string; playerId: string; playerName: string; playerYear: string; email: string | null; team: JoinTeamData['team']; currentTeam: string | null }) {
  return (
    <ChPhoneHintProvider phone={false}>
      <JoinTeam data={{ code, team, currentTeam, player: { name: playerName, year: playerYear, email } }} playerId={playerId} />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/** A code that names no team. */
export function ClubhouseJoinInvalidRoute() {
  return (
    <ChPhoneHintProvider phone={false}>
      <JoinInvalid />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/** A code that could not be checked (the code lookup failed, or the auth server could not be reached): never drawn as a code that names no team. */
export function ClubhouseJoinUncheckedRoute() {
  return (
    <ChPhoneHintProvider phone={false}>
      <JoinUnchecked />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/** /golf/staff/join/[token] in Clubhouse: the page has already described the invitation (`previewStaffInvite`); this draws it. */
export function ClubhouseStaffInviteRoute({ token, preview }: { token: string; preview: PreviewStaffInviteResult }) {
  return (
    <ChPhoneHintProvider phone={false}>
      <StaffInvite token={token} preview={preview} />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/** /golf/coach/pending in Clubhouse: the page has already read who is waiting and for whom (and redirected anyone who should not be here). */
export function ClubhouseCoachPendingRoute({ programName, since = null, failed = false }: { programName: string | null; since?: string | null; failed?: boolean }) {
  return (
    <ChPhoneHintProvider phone={false}>
      <CoachPending programName={programName} since={since} failed={failed} />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}

/** /golf/demo in Clubhouse. Like sign in it reads nothing from the request; the URL's own parameters are read in the browser. */
export function ClubhouseDemoRoute() {
  return (
    <ChPhoneHintProvider phone={false}>
      <DemoEntry />
      <SplashHide />
    </ChPhoneHintProvider>
  );
}
