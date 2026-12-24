'use server';

import { randomInt } from 'crypto';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { schoolHasGolfCoach } from '@/lib/golf/coachless-teams';
import { z } from 'zod';
import { formatSafeErrorResponse } from '@/lib/validation/server-action-validator';
import { revalidatePath } from 'next/cache';
import { logServerError } from '@/lib/server-error-logger';
import { processGolfTeamInvitation } from '@/app/golf/actions/teams';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { describeError } from '@/lib/utils/describe-error';
import { getValidTimezone } from '@/lib/calendar/timezone';
import type { Database } from '@/lib/types/database';
import { resolveGolfCoachEntry } from '@/lib/golf/coach-entry-path';

// ============================================================================
// VALIDATION SCHEMAS
// ============================================================================

const coachOnboardingSchema = z.object({
  // Organization
  orgName: z.string().min(1, 'Organization name is required').max(200),
  division: z.string().max(50).optional(),
  conference: z.string().max(100).optional(),
  city: z.string().max(100).optional(),
  state: z.string().max(2).optional(),
  // Team
  teamName: z.string().max(200).optional(),
  season: z.string().max(20).optional(),
  gender: z.enum(['mens', 'womens']).optional().default('mens'),
  /** The team's timezone. An older app sends none, and the team reads as Eastern until its coach picks one. */
  timezone: z.string().max(64).optional(),
  // Profile
  fullName: z.string().trim().min(1, 'Full name is required').max(200),
  title: z.string().max(100).optional(),
  email: z.string().email().max(255).optional().or(z.literal('')),
  phone: z.string().max(30).optional(),
  avatarUrl: z.string().url().max(2048).optional().or(z.literal('')),
});

const playerOnboardingSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(100),
  lastName: z.string().trim().min(1, 'Last name is required').max(100),
  email: z.string().email().max(255).optional().or(z.literal('')),
  phone: z.string().max(30).optional(),
  gradYear: z.number().int().min(2020).max(2040).optional(),
  handicap: z.number().min(-10).max(54).optional(),
  hometown: z.string().max(100).optional(),
  state: z.string().max(2).optional(),
  gpa: z.number().min(0).max(5).optional(),
  avatarUrl: z.string().url().max(2048).optional().or(z.literal('')),
});

export type CoachOnboardingInput = z.infer<typeof coachOnboardingSchema>;
export type PlayerOnboardingInput = z.infer<typeof playerOnboardingSchema>;

// ============================================================================
// COACH ONBOARDING ACTION
// ============================================================================

/**
 * Complete coach onboarding with atomic-like cleanup on failure
 * Creates: organization -> team -> coach record
 * Cleans up partial data if any step fails
 */
/**
 * Remove what a sign-up made before one of its steps failed, newest first. Only ever pass ids the same call has created.
 *
 * As the service role: until the staff row exists the read rule hides the new team from its own coach, so a delete as the
 * coach matched no row and gave no error, and the half-made team and school stayed behind.
 */
async function undoSignUp(made: { teamId?: string | null; coachId?: string | null; orgId?: string | null }) {
  const action = { action: 'onboarding.completeCoachOnboarding' };
  try {
    const admin = createAdminClient();
    const steps = [
      ['team', made.teamId, () => admin.from('golf_teams').delete().eq('id', made.teamId!)],
      ['coach', made.coachId, () => admin.from('golf_coaches').delete().eq('id', made.coachId!)],
      ['school', made.orgId, () => admin.from('organizations').delete().eq('id', made.orgId!)],
    ] as const;
    for (const [what, id, remove] of steps) {
      if (!id) continue;
      const { error } = await remove();
      if (error) await logServerError(`[Onboarding] could not remove the half-made ${what} ${id}: ${describeError(error)}`, action);
    }
  } catch (error) {
    await logServerError(`[Onboarding] could not undo a failed sign-up: ${describeError(error)}`, action);
  }
}

async function completeCoachOnboardingImpl(input: CoachOnboardingInput) {
  const supabase = await createClient();

  // Track created resources for cleanup
  let createdOrgId: string | null = null;
  let createdCoachId: string | null = null;
  let createdTeamId: string | null = null;

  try {
    // Validate input server-side
    const validatedData = coachOnboardingSchema.parse(input);

    // Get current user - try multiple times with delay for session propagation
    let user = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        user = data.user;
        break;
      }
      // Wait 500ms between attempts for session to propagate
      if (attempt < 4) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    if (!user) {
      await logServerError('[Onboarding] No authenticated user after 5 attempts', { action: 'onboarding.completeCoachOnboarding' });
      return { success: false, error: 'Session not found. Please try logging in again, or check if email confirmation is required in Supabase settings.' };
    }

    // THE CHOKEPOINT. Everything below creates a NEW organization, a NEW team,
    // and makes this user their head coach — and the coach save further down
    // overwrites `organization_id`, which is the entire link between a person
    // and their program. Run by an assistant coach, that detaches them from the
    // program that invited them and stands up a phantom duplicate of it
    // (UNCW 2026-08-18, Shenandoah 2026-08-19).
    //
    // Five separate entry points decide who gets shown this form, and they were
    // all fixed — but "five places I found" is not the same as "every place
    // there is", and RLS will not catch a sixth: `golf_coaches_update_own` has
    // no WITH CHECK, and `organizations_insert_coaches` only tests
    // `users.role = 'coach'`. So the guard belongs HERE, once, where the damage
    // is actually done.
    //
    // Deliberately the SAME function the routers call. If routing would not
    // send you to this page, this action will not run for you, and the two
    // cannot drift into disagreeing about who belongs here.
    const entry = await resolveGolfCoachEntry(user.id);
    if (entry.path !== '/golf/coach') {
      await logServerError(
        `[Onboarding] refused new-program onboarding for user ${user.id}: belongs at ${entry.path} (${entry.reason})`,
        { action: 'onboarding.completeCoachOnboarding' },
        'warning',
      );
      return {
        success: false,
        error:
          entry.path === '/golf/coach/pending'
            ? "You've already asked to join a program — your head coach just needs to approve you. You don't need to set up a new one."
            : "You're already part of a program, so there's nothing to set up here.",
        redirectTo: entry.path,
      };
    }

    // The server made this account a coach at sign-up, after its code or invite was checked. This reads that and never
    // writes it: the browser asking to finish coach setup is not a reason to become a coach.
    const { data: account, error: accountError } = await supabase
      .from('users')
      .select('role')
      .eq('id', user.id)
      .maybeSingle();
    if (accountError) {
      await logServerError(`[Onboarding] role check failed: ${describeError(accountError)}`, { action: 'onboarding.completeCoachOnboarding' });
      return { success: false, error: 'Could not verify your account. Please try again.' };
    }
    if (account?.role !== 'coach') {
      await logServerError('[Onboarding] refused new-program setup: the account is not a coach', { action: 'onboarding.completeCoachOnboarding' }, 'warning');
      return {
        success: false,
        error: 'This account isn’t set up for a coach. If you signed up as a coach, email admin@helmsportslabs.com and we’ll fix it.',
      };
    }

    // Step 1: Create organization
    // Note: golf_coaches.organization_id FK to golf_organizations was dropped in production.
    // All existing data references the shared 'organizations' table.
    // Trim the name so whitespace variants ("University of Lynchburg " vs
    // "University of Lynchburg") can't create duplicate-school org rows. The DB
    // unique index organizations_normalized_name_uidx is the hard backstop.
    const orgName = validatedData.orgName.trim();
    const { data: org, error: orgError } = await supabase
      .from('organizations')
      .insert({
        name: orgName,
        type: 'college',
        division: validatedData.division || null,
        conference: validatedData.conference || null,
        location_city: validatedData.city || null,
        location_state: validatedData.state || null,
      })
      .select('id')
      .single();

    if (orgError || !org) {
      // 23505 = unique violation on organizations_normalized_name_uidx: a school
      // with this name already exists. Don't silently create a duplicate org —
      // direct the coach to be added to the existing program instead.
      if ((orgError as { code?: string } | null)?.code === '23505') {
        await logServerError(`[Onboarding] Duplicate organization name rejected: "${orgName}"`, { action: 'onboarding.completeCoachOnboarding' });
        // THIS MESSAGE STRANDED PEOPLE. It used to read "Ask your program's head
        // coach to add you to the team", which named an action that did not
        // exist — there is no add-a-coach control, and the person reading it had
        // already been handed the only thing that works: the team code. Two
        // accounts died here on 2026-08-19/20 (Guilford, Shenandoah), each left
        // with an auth login and no profile, unable to sign up again (email
        // taken) or sign in (routed straight back to this same form).
        //
        // The branch already knows the program exists, so the honest answer is
        // the one that works: go back and enter the team code, which now joins
        // this program as an assistant coach outright. Anyone already stuck
        // reaches the fix by re-running signup with the code.
        //
        // Unless there is nobody left to ask: every coach of that school's golf teams has gone (an only coach can delete
        // their account), or it has no golf team. Then we tell ourselves, and say so. A failed check gives the usual answer.
        const staffed = await schoolHasGolfCoach(createAdminClient(), orgName);
        if (staffed.error) {
          await logServerError(`[Onboarding] Could not check for a coach at an existing school: ${describeError(staffed.error)}`, { action: 'onboarding.completeCoachOnboarding', userId: user.id });
        } else if (!staffed.data) {
          await logServerError(
            `[Onboarding] A coach asked to take over a school with no golf coach on Helm: "${orgName}". Check who they are, then add them to its team.`,
            { action: 'onboarding.coachTakeoverRequest', userId: user.id },
          );
          return {
            success: false,
            error: `${orgName} is already set up on Helm, but no golf coach is there now. We’ve been told you’d like to take it over. Email admin@helmsportslabs.com from your school address and we’ll add you.`,
          };
        }
        return {
          success: false,
          // A roster code no longer makes a coach (players only, 2026-09-30); the way in for staff is the head coach's
          // staff invite, which attaches this signed-in account to the existing program.
          error: `${orgName} is already set up on Helm, so there's nothing to create. Ask your head coach for a staff invite link and open it while signed in. It adds you to the program as an assistant coach.`,
        };
      }
      await logServerError(`[Onboarding] Organization creation failed: ${describeError(orgError)}`, { action: 'onboarding.completeCoachOnboarding' });
      return { success: false, error: 'Failed to create organization. Please try again.' };
    }

    createdOrgId = org.id;

    // Step 2: Create coach record first (team needs created_by reference)
    const coachData = {
      user_id: user.id,
      organization_id: org.id,
      full_name: validatedData.fullName,
      title: validatedData.title || null,
      email: validatedData.email || null,
      phone: validatedData.phone || null,
      avatar_url: validatedData.avatarUrl || null,
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    };

    // Update the row this account already has, or insert its first one. Never upsert here.
    //
    // This was an upsert, which reads each column back through EXCLUDED, so Postgres asks for SELECT on all of them. The
    // 20261112090000 migration took SELECT on `email` and `phone` away from signed-in accounts, so every new head coach
    // stopped at "Failed to create coach profile" (42501). A plain INSERT and a plain UPDATE read neither column.
    //
    // Both writes are kept because `golf_coaches` has UNIQUE (user_id) (#1250): with an INSERT alone, a coach whose row
    // exists but who never finished setup fails on every attempt and can never leave this screen.
    //
    // The first row is added by the server, for the coach checked above and the school this call just made, so the
    // database can stop taking coach rows from signed-in accounts.
    // The `error` is READ, and this one REFUSES. This value decides whether the
    // rollback paths below may DELETE the coach row (`createdCoachId`). A
    // discarded error made a failed read look like "no pre-existing coach", so
    // the code would believe it had created a profile it had not — and a later
    // failure would then delete a coach's REAL profile. That is precisely the
    // data loss the comment above warns about, reached by a dropped connection
    // rather than by logic.
    //
    // `.maybeSingle()` reports a genuine "no coach yet" as
    // { data: null, error: null }, so first-time onboarding is unaffected.
    const { data: preExistingCoach, error: preExistingCoachError } = await supabase
      .from('golf_coaches')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (preExistingCoachError) {
      await logServerError(
        `[Onboarding] pre-existing coach check failed for user ${user.id}; refusing rather than risk deleting a real coach profile on rollback: ${describeError(preExistingCoachError)}`,
        { action: 'onboarding.completeCoachOnboarding' },
      );
      await undoSignUp({ orgId: createdOrgId });
      return { success: false, error: 'Could not verify your account. Please try again.' };
    }

    const updateOwnCoach = () => supabase
      .from('golf_coaches')
      .update(coachData)
      .eq('user_id', user.id)
      .select('id')
      .single();

    let hadCoachRow = !!preExistingCoach;
    let { data: coach, error: coachError } = hadCoachRow
      ? await updateOwnCoach()
      : await createAdminClient().from('golf_coaches').insert(coachData).select('id').single();

    // A second tab or a retry can save the row between the check above and the insert. That row is this account's own,
    // so finish it the same way as any row that was already there.
    if (!hadCoachRow && coachError?.code === '23505') {
      hadCoachRow = true;
      ({ data: coach, error: coachError } = await updateOwnCoach());
    }

    if (coachError || !coach) {
      await logServerError(`[Onboarding] Coach creation failed: ${describeError(coachError)}`, { action: 'onboarding.completeCoachOnboarding' });
      await undoSignUp({ orgId: createdOrgId });
      return { success: false, error: 'Failed to create coach profile. Please try again.' };
    }

    // Only ever roll back a coach row THIS call created. `coach.id` can be a
    // row that already existed, and the rollback paths below delete by that id —
    // deleting a pre-existing coach profile because a later step failed would
    // turn a recoverable error into data loss.
    createdCoachId = hadCoachRow ? null : coach.id;

    // Step 3: Create team (now we have coach.id for created_by)
    const joinCode = generateJoinCode();
    // INSERT without RETURNING, then read back with admin.
    //
    // `.select()` after `.insert()` is a RETURNING clause, and RETURNING is
    // filtered by the SELECT policy. `golf_teams_select` gates on
    // `is_golf_team_coach(id)`, which requires the golf_team_coach_staff row
    // created in Step 4 below — so at THIS point the coach cannot read the team
    // they are creating, and the statement fails 42501. The write itself is
    // fine; only the read-back is impossible. Scoped to the unique join code.
    const { error: teamError } = await supabase
      .from('golf_teams')
      .insert({
        organization_id: org.id,
        name: validatedData.teamName || `${orgName} Golf`,
        season: validatedData.season || getCurrentSeason(),
        join_code: joinCode,
        created_by: coach.id,
        gender: validatedData.gender,
      });

    const team = teamError
      ? null
      : (
          await createAdminClient()
            .from('golf_teams')
            .select('id')
            .eq('join_code', joinCode)
            .maybeSingle()
        ).data ?? null;

    if (teamError || !team) {
      await logServerError(`[Onboarding] Team creation failed: ${describeError(teamError)}`, { action: 'onboarding.completeCoachOnboarding' });
      // #1250 — createdCoachId is only set for a row THIS call created; `coach.id` may be a
      // pre-existing profile that the write above updated.
      await undoSignUp({ coachId: createdCoachId, orgId: createdOrgId });
      return { success: false, error: 'Failed to create team. Please try again.' };
    }

    createdTeamId = team.id;

    // Step 4: Add coach to team staff (required for RLS policies).
    // The new `golf_team_coach_staff_insert` policy (PR #16) requires the caller
    // to already be a primary coach on the team, which the bootstrap coach
    // obviously isn't yet. Use the admin client for this single bootstrap row;
    // the user is already authenticated server-side and we just created the
    // coach + team records they own.
    const admin = createAdminClient();
    const { error: staffError } = await admin
      .from('golf_team_coach_staff')
      .insert({
        team_id: team.id,
        coach_id: coach.id,
        role: 'head_coach',
        is_primary: true,
      });

    if (staffError) {
      await logServerError(`[Onboarding] Team staff assignment failed: ${describeError(staffError)}`, { action: 'onboarding.completeCoachOnboarding' });
      // #1250 — createdCoachId is only set for a row THIS call created; `coach.id` may be a
      // pre-existing profile that the write above updated.
      await undoSignUp({ teamId: createdTeamId, coachId: createdCoachId, orgId: createdOrgId });
      return { success: false, error: 'Failed to assign coach to team. Please try again.' };
    }

    // The zone every event, reminder and "today" of the team is read in. A program that starts in the wrong one shows every
    // time wrong, so a zone that can't be saved stops the sign-up like any other step.
    // A name this server doesn't know is left out: a new spelling on the phone must not stop a sign-up.
    if (validatedData.timezone && getValidTimezone(validatedData.timezone) === validatedData.timezone) {
      const { error: zoneError } = await admin
        .from('golf_team_settings')
        .upsert({ team_id: team.id, timezone: validatedData.timezone }, { onConflict: 'team_id' });
      if (zoneError) {
        await logServerError(`[Onboarding] Team timezone save failed: ${describeError(zoneError)}`, { action: 'onboarding.completeCoachOnboarding' });
        await undoSignUp({ teamId: createdTeamId, coachId: createdCoachId, orgId: createdOrgId });
        return { success: false, error: 'Couldn’t save your team’s timezone. Please try again.' };
      }
    }

    revalidatePath('/golf/dashboard');

    return {
      success: true,
      data: {
        organizationId: org.id,
        teamId: team.id,
        joinCode,
      }
    };

  } catch (error) {
    // Cleanup any partially created resources (in reverse order of creation).
    // The inner error handlers already roll back when a known step fails; this
    // outer guard covers a throw between steps (e.g. the staff insert) so we
    // never leak an orphan team/coach/org on an unexpected mid-flow error.
    await undoSignUp({ teamId: createdTeamId, coachId: createdCoachId, orgId: createdOrgId });

    await logServerError(`[Onboarding] Unexpected error: ${describeError(error)}`, { action: 'onboarding.completeCoachOnboarding' });
    return formatSafeErrorResponse(error);
  }
}

const observedCompleteCoachOnboarding = withAdminObserved(
  'completeCoachOnboarding',
  { sport: 'golf', feature: 'auth_onboarding' },
  completeCoachOnboardingImpl,
);

export async function completeCoachOnboarding(input: CoachOnboardingInput) {
  return observedCompleteCoachOnboarding(input);
}

// ============================================================================
// ENSURE PLAYER RECORD EXISTS (called early in onboarding)
// ============================================================================

/**
 * Ensure a golf_players record exists for the current user.
 * Called on onboarding page load so the record is created even if the user
 * abandons onboarding before clicking "Go to Dashboard".
 * Sets onboarding_completed = false — the final step flips it to true.
 */
async function ensurePlayerRecordImpl() {
  const supabase = await createClient();

  try {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return { success: false, error: 'Not authenticated' };
    }

    // Check if record already exists
    const { data: existing } = await supabase
      .from('golf_players')
      .select('id, onboarding_completed')
      .eq('user_id', user.id)
      .maybeSingle();

    if (existing) {
      // Record exists — return it
      return { success: true, playerId: existing.id, onboardingCompleted: existing.onboarding_completed };
    }

    // Guard: never mint an empty golf_players row for a coach. This action runs
    // on /golf/player load for ANY authenticated user; a coach who lands here
    // (mis-routed link, role-switch) would otherwise get a stray player record
    // and a player upsert below that clobbers their 'coach' role to 'player'.
    const { data: coachRecord } = await supabase
      .from('golf_coaches')
      .select('id')
      .eq('user_id', user.id)
      .maybeSingle();

    if (coachRecord) {
      return { success: false, error: 'Account is a coach; no player record created.' };
    }

    // Ensure users table record exists
    await supabase
      .from('users')
      .upsert({
        id: user.id,
        email: user.email || '',
        role: 'player',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, {
        onConflict: 'id',
        ignoreDuplicates: true,
      });

    // Create minimal golf_players record with onboarding_completed = false
    const firstName = user.user_metadata?.first_name?.trim() || '';
    const lastName = user.user_metadata?.last_name?.trim() || '';

    const { data: player, error: insertError } = await supabase
      .from('golf_players')
      .insert({
        user_id: user.id,
        first_name: firstName,
        last_name: lastName,
        email: user.email || null,
        onboarding_completed: false,
      })
      .select('id')
      .single();

    if (insertError) {
      await logServerError(`[ensurePlayerRecord] Insert failed: ${describeError(insertError)}`, { action: 'onboarding.ensurePlayerRecord' });
      return { success: false, error: insertError.message };
    }

    revalidatePath('/golf/player');
    return { success: true, playerId: player.id, onboardingCompleted: false };
  } catch (error) {
    await logServerError(`[ensurePlayerRecord] Error: ${describeError(error)}`, { action: 'onboarding.ensurePlayerRecord' });
    return { success: false, error: 'Failed to ensure player record' };
  }
}

const observedEnsurePlayerRecord = withAdminObserved(
  'ensurePlayerRecord',
  { sport: 'golf', feature: 'auth_onboarding' },
  ensurePlayerRecordImpl,
);

export async function ensurePlayerRecord() {
  return observedEnsurePlayerRecord();
}

// ============================================================================
// PLAYER ONBOARDING ACTION
// ============================================================================

/**
 * Complete player onboarding
 * Creates or updates player record, optionally auto-joins a team via joinCode
 */
async function completePlayerOnboardingImpl(input: PlayerOnboardingInput, joinCode?: string) {
  const supabase = await createClient();

  try {
    // Validate input server-side
    const validatedData = playerOnboardingSchema.parse(input);

    // Get current user - try multiple times with delay for session propagation
    let user = null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const { data } = await supabase.auth.getUser();
      if (data.user) {
        user = data.user;
        break;
      }
      // Wait 500ms between attempts for session to propagate
      if (attempt < 4) {
        await new Promise(resolve => setTimeout(resolve, 500));
      }
    }

    if (!user) {
      await logServerError('[Onboarding] No authenticated user after 5 attempts', { action: 'onboarding.completePlayerOnboarding' });
      return { success: false, error: 'Session not found. Please try logging in again, or check if email confirmation is required in Supabase settings.' };
    }

    // Who this account already is, read before anything is written (GAP-S-04). A read that failed is not "a new
    // player": the old shape discarded the error, so a blip read as no player row and the insert below ran for someone
    // who has one. An onboarded coach never gets a player profile here, and an onboarded player's profile is not
    // rewritten by a second submit (a retry after a lost response finishes as it did the first time).
    const [{ data: existingPlayer, error: playerReadError }, { data: existingCoach, error: coachReadError }] = await Promise.all([
      supabase.from('golf_players').select('id, onboarding_completed').eq('user_id', user.id).maybeSingle(),
      supabase.from('golf_coaches').select('id, onboarding_completed').eq('user_id', user.id).maybeSingle(),
    ]);
    if (playerReadError || coachReadError) {
      await logServerError(`[Onboarding] Account read failed: ${describeError(playerReadError ?? coachReadError)}`, { action: 'onboarding.completePlayerOnboarding' });
      return { success: false, error: 'We couldn’t check your account just now. Nothing was changed. Try again.' };
    }
    if (existingCoach?.onboarding_completed) {
      await logServerError('[Onboarding] Refused: a coach account submitted player onboarding', { action: 'onboarding.completePlayerOnboarding' }, 'warning');
      return { success: false, error: 'This account is set up as a coach, so it can’t become a player here.' };
    }
    // A coach account part way through its own setup (a coach row not finished yet, or a coach login with no row at
    // all, such as one made from a staff code) must not turn into a player by opening a player's invite link. Only a
    // first player profile is refused: an account that already has one keeps working as it did.
    const declaredCoach = (user.user_metadata as { role?: unknown } | null)?.role === 'coach';
    if (!existingPlayer && (existingCoach || declaredCoach)) {
      await logServerError('[Onboarding] Refused: a coach account started player onboarding', { action: 'onboarding.completePlayerOnboarding' }, 'warning');
      return { success: false, error: 'This account was made for a coach, so it can’t join a team as a player. Ask your head coach for a staff invite link instead.' };
    }

    // Ensure users table record exists with correct role
    const { error: usersError } = await supabase
      .from('users')
      .upsert({
        id: user.id,
        email: user.email || '',
        role: 'player',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }, {
        onConflict: 'id',
        ignoreDuplicates: true,
      });

    if (usersError) {
      await logServerError(`[Onboarding] Users upsert warning: ${describeError(usersError)}`, { action: 'onboarding.completePlayerOnboarding' });
    }

    // A PARTIAL update must not write NULL over what it was not given.
    //
    // This built the full column set and coerced every absent optional field to
    // `null`, then applied the whole object as an UPDATE. The onboarding page
    // never sends email or phone (player/page.tsx:167 sends eight fields, not
    // these two), and both are `.optional()` in the schema — so completing
    // onboarding DESTROYED the address ensurePlayerRecord had written from the
    // auth account minutes earlier. Measured in production: 22 of 22 August
    // signups had golf_players.email = NULL, against 10 of 10 populated in
    // April. Every coach's roster (roster.ts selects `email`) rendered a blank
    // contact column for the entire current cohort — UNC Wilmington and both
    // Shenandoah squads.
    //
    // Absent optional fields are now OMITTED from the write. Onboarding is a
    // one-shot completion, not a profile editor, so it has no legitimate reason
    // to clear a field it never asked about.
    // Typed as the table's own Update shape rather than Record<string, unknown>,
    // so a column name that does not exist is a compile error here.
    type GolfPlayerWrite = Database['public']['Tables']['golf_players']['Update'];

    const playerData: GolfPlayerWrite = {
      first_name: validatedData.firstName,
      last_name: validatedData.lastName,
      onboarding_completed: true,
      updated_at: new Date().toISOString(),
    };

    // The signed-in account's address is the authoritative one, and the form
    // does not collect it — so fall back to it rather than leaving the column
    // empty. Without this a brand-new player is uncontactable by their coach.
    const email = validatedData.email || user.email;
    if (email) playerData.email = email;
    if (validatedData.phone) playerData.phone = validatedData.phone;
    if (validatedData.gradYear !== undefined) playerData.graduation_year = validatedData.gradYear;
    // The index is the number every screen shows; a bare `handicap` of 0 reads as "none", so a scratch player needs it here.
    if (validatedData.handicap !== undefined) {
      playerData.handicap = validatedData.handicap;
      playerData.handicap_index = validatedData.handicap;
    }
    if (validatedData.hometown) playerData.hometown = validatedData.hometown;
    if (validatedData.state) playerData.state = validatedData.state;
    if (validatedData.gpa !== undefined) playerData.gpa = validatedData.gpa;
    if (validatedData.avatarUrl) playerData.avatar_url = validatedData.avatarUrl;

    let playerId = existingPlayer?.id ?? null;

    // An onboarded player is neither updated nor inserted: a second submit rewrites nothing, and a join code still lands
    // them on the team below.
    if (existingPlayer && !existingPlayer.onboarding_completed) {
      const { error } = await supabase
        .from('golf_players')
        .update(playerData)
        .eq('id', existingPlayer.id);

      if (error) {
        await logServerError(`[Onboarding] Player update failed: ${describeError(error)}`, { action: 'onboarding.completePlayerOnboarding' });
        return { success: false, error: 'Failed to update player profile. Please try again.' };
      }
    } else if (!existingPlayer) {
      const { data: created, error } = await supabase
        .from('golf_players')
        .insert({
          user_id: user.id,
          ...playerData,
        })
        .select('id')
        .single();

      if (error) {
        await logServerError(`[Onboarding] Player creation failed: ${describeError(error)}`, { action: 'onboarding.completePlayerOnboarding' });
        return { success: false, error: 'Failed to create player profile. Please try again.' };
      }
      playerId = created?.id ?? null;
    }

    // Coach-invited players arrive with the team join code in tow (carried
    // through the invite link → signup gate → onboarding). Auto-add them to
    // that team here so the invite actually lands them on the roster.
    // Best-effort: a bad/expired code or an "already on a team" conflict never
    // blocks onboarding — the player still completes setup and reaches the
    // dashboard, where they can join from the invite link as a fallback.
    let joinedTeam = false;
    // The server's own reason, so the finish screen can say what to do (another team, a code that no longer matches).
    let joinError: string | null = null;
    if (joinCode?.trim() && playerId) {
      try {
        const joinResult = await processGolfTeamInvitation(joinCode.trim(), playerId);
        joinedTeam = joinResult.success === true;
        if (!joinedTeam) {
          joinError = joinResult.error ?? null;
          await logServerError(`[Onboarding] Auto-join skipped (${joinResult.error ?? 'unknown'}) for a code of ${joinCode.trim().length} characters`, { action: 'onboarding.completePlayerOnboarding' });
        }
      } catch (thrown) {
        joinError = 'Failed to join team. Please try again.';
        await logServerError(`[Onboarding] Auto-join threw: ${describeError(thrown)}`, { action: 'onboarding.completePlayerOnboarding' });
      }
    }

    revalidatePath('/golf/dashboard');

    return {
      success: true,
      joinedTeam,
      joinError,
    };

  } catch (error) {
    await logServerError(`[Onboarding] Unexpected error: ${describeError(error)}`, { action: 'onboarding.completePlayerOnboarding' });
    return formatSafeErrorResponse(error);
  }
}

const observedCompletePlayerOnboarding = withAdminObserved(
  'completePlayerOnboarding',
  { sport: 'golf', feature: 'auth_onboarding' },
  completePlayerOnboardingImpl,
);

export async function completePlayerOnboarding(input: PlayerOnboardingInput, joinCode?: string) {
  return observedCompletePlayerOnboarding(input, joinCode);
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

/**
 * Generate a random 6-character alphanumeric join code
 */
function generateJoinCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Removed I,O,0,1 for clarity
  let code = '';
  for (let i = 0; i < 8; i++) {
    code += chars.charAt(randomInt(chars.length));
  }
  return code;
}

/**
 * Get current season string (e.g., "2024-25")
 */
function getCurrentSeason(): string {
  const now = new Date();
  const year = now.getFullYear();
  const month = now.getMonth();
  // Academic year starts in August
  if (month >= 7) {
    return `${year}-${(year + 1).toString().slice(2)}`;
  }
  return `${year - 1}-${year.toString().slice(2)}`;
}
