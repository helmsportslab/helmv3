import { redirect } from 'next/navigation';
import { ClubhouseCoachPendingRoute } from '@/clubhouse/routes/auth';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';

export const metadata = {
  title: 'Waiting for approval',
};

/**
 * Where an assistant coach lands after signing up with the team code.
 *
 * The account is real and signed in — what it does not have is a
 * golf_team_coach_staff row, which is the entirety of team access (see
 * createPendingAssistantCoach in src/app/golf/actions/teams.ts). So this page
 * has to be a genuine destination rather than a redirect target, or the new
 * assistant bounces between an empty dashboard and onboarding that would mint
 * a duplicate program.
 *
 * It self-clears: once the head coach approves, the staff row exists and the
 * visit redirects straight through to the dashboard.
 */
export default async function CoachPendingPage() {
  const supabase = await createClient();
  // Bind `error`. supabase-js resolves an auth failure as { data: null, error }
  // rather than throwing, so an unbound read makes an OUTAGE indistinguishable
  // from a signed-out visitor — the assistant coach is bounced to /login with no
  // signal anywhere that auth was down. Redirecting is still the right response
  // (fail closed), but it must be a decision, not an accident.
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError) {
    await logServerError(
      `[coach/pending] auth read failed: ${describeError(authError)}`,
      { action: 'golf.coachPending', featureArea: 'auth' },
      'warning',
    );
  }
  if (!user) redirect('/golf/login');

  // Who is this? Read with the caller's own session: RLS lets a user read their
  // own golf_coaches and golf_players rows (user_id = auth.uid()), so this needs
  // no service role. The admin client stays for the team and program reads below.
  const [{ data: coach, error: coachError }, { data: player, error: playerError }] = await Promise.all([
    supabase.from('golf_coaches').select('id, organization_id, created_at').eq('user_id', user.id).maybeSingle(),
    supabase.from('golf_players').select('id, onboarding_completed').eq('user_id', user.id).maybeSingle(),
  ]);
  // A failed read is not evidence of who this is: the page says it couldn't check, with Try again (CH-15292), rather
  // than bouncing a real pending coach away or telling someone the head coach still has to approve them.
  if (coachError) {
    await logServerError(
      `[coach/pending] coach read failed: ${describeError(coachError)}`,
      { action: 'golf.coachPending', featureArea: 'teams' },
      'warning',
    );
    return <ClubhouseCoachPendingRoute programName={null} failed />;
  }

  // GAP-R-13: someone with no coach row never asked to join a team as a coach,
  // so "Waiting for approval" is not theirs. A player who hasn't finished
  // onboarding goes back to it; anyone else goes to the dashboard, which routes
  // them on. Only an answer of "no row" moves them.
  if (!coach) {
    redirect(!playerError && player && !player.onboarding_completed ? '/golf/player' : '/golf/dashboard');
  }

  const admin = createAdminClient();

  // Approved already? The staff row is the signal, so this reads the same
  // table the RLS helpers do rather than a second notion of "approved".
  if (coach.id) {
    const { data: staffRow, error: staffError } = await admin
      .from('golf_team_coach_staff')
      .select('id')
      .eq('coach_id', coach.id)
      .limit(1)
      .maybeSingle();
    // This one matters most on the page. A failed read leaves staffRow null,
    // which is indistinguishable from "not approved yet" — so an assistant who
    // HAS been approved sat on the waiting screen. It is logged loudly and the
    // page says it couldn't check, with Try again (CH-15292), never the waiting
    // copy.
    if (staffError) {
      await logServerError(
        `[coach/pending] staff-row read failed; showing that approval couldn't be checked: ${describeError(staffError)}`,
        { action: 'golf.coachPending', featureArea: 'teams' },
        'error',
      );
      return <ClubhouseCoachPendingRoute programName={null} failed />;
    }
    if (staffRow) redirect('/golf/dashboard');
  }

  let programName: string | null = null;
  if (coach.organization_id) {
    const { data: org, error: orgError } = await admin
      .from('organizations')
      .select('name')
      .eq('id', coach.organization_id)
      .maybeSingle();
    if (orgError) {
      await logServerError(
        `[coach/pending] organization read failed: ${describeError(orgError)}`,
        { action: 'golf.coachPending', featureArea: 'teams' },
        'warning',
      );
    }
    // Falls back to generic copy when the name is genuinely absent OR the read
    // failed — but the failure is now logged rather than silently cosmetic.
    programName = org?.name ?? null;
  }

  // Every read and redirect above decides; this draws the answer.
  return <ClubhouseCoachPendingRoute programName={programName} since={coach.created_at} />;
}
