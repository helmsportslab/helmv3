/**
 * v3 Qualifying — player-facing selection-outcome notify (W32 follow-up).
 *
 * confirmSelection's only effects used to be silent from a player's point of
 * view: it upserts golf_qualifier_selections rows a player CAN read (RLS
 * grants qualifier_selections_player_read) but nothing ever surfaced them,
 * and it pushes a travel-brief chat message into the COACH's own private
 * CoachHelm conversation only (chat-push.ts). No player was ever told
 * whether they made the travel squad.
 *
 * This fans out email + push to every candidate once the roster commits,
 * reusing the existing notify helpers (sendEmailNotification /
 * sendPushNotification) — never a raw insert — so stored notification
 * preferences are respected exactly like every other golf notification.
 * Best-effort: a failure here must never fail confirmSelection.
 *
 * Three outcomes, not two: an entrant who never posted a score was never
 * ranked, so telling them 'not_selected' claims a comparison that did not
 * happen (8 of 14 entrants on the two live qualifiers with selections). They
 * get a distinct 'not_scored' notice. When nobody was selected at all there is
 * no result to announce and nobody is notified. Every notice also writes an
 * in-app `notifications` row carrying the outcome — the bell entry and the
 * receipt that lets a send be audited.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { sendEmailNotification } from '@/lib/notifications/email';
import { sendPushNotification, type PushResult } from '@/lib/notifications/push';
import { recordInAppNotification, recordInAppNotificationOnce } from '@/lib/notifications/in-app';
import type { QualifyingWorkspace, SelectionCandidate } from './types';
import { allSettledReported } from '@/lib/settled-failures';
import { createAdminClient } from '@/lib/supabase/admin';
import { describeError } from '@/lib/utils/describe-error';

type Sb = SupabaseClient<Database>;

export type SelectionOutcome = 'selected' | 'not_selected' | 'not_scored';

/** An entrant with no posted score was never ranked against anyone. */
export function selectionOutcomeFor(
  candidate: Pick<SelectionCandidate, 'total_score' | 'rounds_completed'>,
  selected: boolean,
): SelectionOutcome {
  if (selected) return 'selected';
  if (candidate.total_score === null || candidate.rounds_completed === 0) return 'not_scored';
  return 'not_selected';
}

export function selectionOutcomeCopy(
  outcome: SelectionOutcome,
  qualifierName: string,
): { title: string; body: string } {
  switch (outcome) {
    case 'selected':
      return { title: 'You made the travel squad', body: `${qualifierName}: you were selected.` };
    case 'not_selected':
      return { title: 'Qualifier results posted', body: `${qualifierName}: you were not selected this time.` };
    case 'not_scored':
      return {
        title: 'No qualifier score recorded',
        body: `${qualifierName}: no score was recorded for you, so you were not ranked. Check with your coach.`,
      };
  }
}

/**
 * Notify every candidate in the workspace of the just-committed selection
 * outcome. Call this AFTER confirmSelection's top_score upsert + state flip
 * have both succeeded, so the re-read below reflects what was actually
 * written (the `workspace` argument is the PRE-confirm snapshot and does not
 * yet carry the freshly-inserted top_score rows).
 */
export async function notifyPlayersOfSelectionOutcome(
  supabase: Sb,
  workspace: QualifyingWorkspace,
): Promise<void> {
  // A player out of the field (withdrew, disqualified, left the team) was never in the running: no outcome to tell.
  const candidates = workspace.candidates.filter((c) => !c.out);
  const playerIds = candidates.map((c) => c.player_id);
  if (playerIds.length === 0) return;

  // Re-read the committed rows so "selected" reflects what confirmSelection
  // just wrote, not the pre-confirm workspace snapshot this function was
  // handed (coach-pick rows can predate confirmation; top_score rows do not).
  // Every read below throws on failure (qualifiers audit 2026-12-02, P1 2): a
  // failed read used to return quietly, and the coach was told everyone knew.
  const { data: finalSelections, error: selectionsError } = await supabase
    .from('golf_qualifier_selections')
    .select('player_id')
    .eq('qualifier_id', workspace.qualifier_id);
  if (selectionsError) throw new Error(`selections read: ${describeError(selectionsError)}`);
  const selectedPlayerIds = new Set((finalSelections ?? []).map((s) => s.player_id));
  // Called after a confirm that wrote a squad, so an empty read is a read that
  // saw nothing, not a result: nobody is told, and the coach hears so.
  if (selectedPlayerIds.size === 0) throw new Error('selections read back empty after confirm');

  const userIdByPlayer = await readPlayerUsers(supabase, playerIds);
  const playerRows = [...userIdByPlayer].map(([id, user_id]) => ({ id, user_id }));

  // SERVICE-ROLE, not the caller's client. `public.users` only allows
  // `users_select_own` and `admin_read_all`, so a coach reading a player's row
  // gets nothing and the player is never told. Same fix as announcements.ts.
  // Not a privilege widening: the candidates belong to a qualifier whose team the
  // caller was verified to staff before confirmSelection ran.
  const { data: userRows, error: userRowsError } = await createAdminClient()
    .from('users')
    .select('id, email')
    // `user_id` is nullable once an account is deleted and the player's history
    // is preserved (20260819200000). A null is not a recipient — drop it so the
    // rest of the batch still gets notified, matching the three fan-outs in
    // golf.ts that already do this. NOT NULL in production today, so this
    // removes nothing yet: that is what lets it ship before the migration.
    .in('id', playerRows.map((p) => p.user_id).filter((id): id is string => Boolean(id)));
  // Thrown so confirmSelection tells the coach (Q-116) instead of reporting everyone told.
  if (userRowsError) throw new Error(`recipient read: ${describeError(userRowsError)}`);
  if (!userRows?.length) throw new Error('recipient read: no accounts for the entrants');

  const emailByUser = new Map(userRows.map((u) => [u.id, u.email]));


  await Promise.allSettled(
    candidates.map(async (c) => {
      const userId = userIdByPlayer.get(c.player_id);
      if (!userId) return;
      const email = emailByUser.get(userId);
      const outcome = selectionOutcomeFor(c, selectedPlayerIds.has(c.player_id));
      const copy = selectionOutcomeCopy(outcome, workspace.name);
      const data = {
        qualifierName: workspace.name,
        qualifierId: workspace.qualifier_id,
        outcome,
        title: copy.title,
        body: copy.body,
      };

      // Reasons reported, not swallowed — see INC-2026-08-27. A failed send
      // here previously left no trace anywhere the Bridge could see.
      await allSettledReported(
        [
          email
            ? sendEmailNotification('qualifier_updated', userId, email, data)
            : Promise.resolve({ success: true }),
          sendPushNotification('qualifier_updated', userId, data),
          recordInAppNotification({
            userIds: [userId],
            type: 'event_reminder',
            title: copy.title,
            body: copy.body,
            actionUrl: `/golf/dashboard/qualifiers/${workspace.qualifier_id}`,
            data: {
              kind: 'qualifier_selection',
              qualifier_id: workspace.qualifier_id,
              qualifier_outcome: outcome,
            },
            context: 'coachhelm.qualifying.notifyPlayers',
          }),
        ],
        { action: 'coachhelm.qualifying.notifyPlayers', featureArea: 'qualifiers', label: outcome },
      );
    }),
  );
}

/**
 * The account behind each player, through the caller's client (the coach staffs the team). Throws on a failed read or
 * when none of them reads back: "nobody was told" must never pass as "everyone was told".
 */
async function readPlayerUsers(supabase: Sb, playerIds: readonly string[]): Promise<Map<string, string | null>> {
  const { data, error } = await supabase.from('golf_players').select('id, user_id').in('id', [...playerIds]);
  if (error) throw new Error(`players read: ${describeError(error)}`);
  if (!data?.length) throw new Error('players read: none of the entrants read back');
  return new Map(data.map((p) => [p.id, p.user_id]));
}

/**
 * A short notice to some players of a qualifier: push and the bell (no email: these follow a coach's action on the squad).
 * Resolves whether every player was told. Told means reached on at least one channel: the bell row was written, or a push
 * reached a device. A player with no account, or reached on neither, makes it false, so the coach is asked to tell them.
 * Throws when the players can't be read, or none of them has an account.
 */
async function noticeToPlayers(
  supabase: Sb,
  args: { qualifierId: string; qualifierName: string; playerIds: readonly string[]; title: string; body: string; kind: string; action: string },
): Promise<boolean> {
  if (!args.playerIds.length) return true;
  const users = await readPlayerUsers(supabase, args.playerIds);
  const userIds = [...new Set([...users.values()].filter((id): id is string => Boolean(id)))];
  if (!userIds.length) throw new Error('players read: no accounts for these players');
  const data = { qualifierName: args.qualifierName, qualifierId: args.qualifierId, title: args.title, body: args.body };
  const [bell, ...pushes] = await allSettledReported(
    [
      recordInAppNotification({
        userIds,
        type: 'event_reminder',
        title: args.title,
        body: args.body,
        actionUrl: `/golf/dashboard/qualifiers/${args.qualifierId}`,
        data: { kind: args.kind, qualifier_id: args.qualifierId },
        context: args.action,
      }),
      ...userIds.map((userId) => sendPushNotification('qualifier_updated', userId, data)),
    ],
    { action: args.action, featureArea: 'qualifiers', label: args.kind },
  );
  const bellWritten = bell?.status === 'fulfilled' && bell.value === true;
  // `delivered`, never `success`: an opted-out user, one with no device and a queued push all report success (push.ts).
  const pushed = new Set(userIds.filter((_, i) => { const r = pushes[i]; return r?.status === 'fulfilled' && ((r.value as PushResult | undefined)?.delivered ?? 0) > 0; }));
  return args.playerIds.every((playerId) => {
    const userId = users.get(playerId);
    return !!userId && (bellWritten || pushed.has(userId));
  });
}

/**
 * Reopen squad (qualifiers audit 2026-12-02): the players who were on the confirmed squad are told it is being looked at
 * again, before anything changes for them. The confirm that follows tells everyone the outcome as usual. Resolves false
 * when any of them was not reached, and throws when they could not be read, so the coach is told either way.
 */
export async function notifySquadReopened(supabase: Sb, args: { qualifierId: string; qualifierName: string; playerIds: readonly string[] }): Promise<boolean> {
  return noticeToPlayers(supabase, {
    ...args,
    title: 'Your coach is reviewing the squad',
    body: `${args.qualifierName}: the squad is being looked at again. You will hear when it is confirmed.`,
    kind: 'qualifier_squad_reopened',
    action: 'coachhelm.qualifying.notifyReopened',
  });
}

/**
 * Q1: the player whose qualifier score a coach corrected is told, with the round. False when they were not reached; throws
 * when they can't be read or have no account.
 *
 * The bell row is written first, under `once.key`. Whichever send writes it also pushes; one that finds it there does
 * nothing. If it can't be written, a first send pushes anyway and a `repeat` (stored by an earlier send) doesn't. So the
 * bell is never doubled, and a push is only when a first send pushed without its bell and a later one then writes it.
 */
export async function notifyScoreCorrected(
  supabase: Sb,
  args: {
    qualifierId: string;
    qualifierName: string;
    playerId: string;
    roundNumber: number;
    total: number;
    once: { key: ReadonlyArray<string | number | null>; repeat: boolean };
  },
): Promise<boolean> {
  const userId = (await readPlayerUsers(supabase, [args.playerId])).get(args.playerId);
  if (!userId) throw new Error('players read: no account for this player');
  const title = 'Your qualifier score was corrected';
  const body = `${args.qualifierName}: your coach set round ${args.roundNumber} to ${args.total}. Open the qualifier to see why.`;
  const kind = 'qualifier_score_corrected';
  const action = 'coachhelm.qualifying.notifyCorrected';
  const [bell] = await allSettledReported(
    [
      recordInAppNotificationOnce({
        userId,
        key: args.once.key,
        type: 'event_reminder',
        title,
        body,
        actionUrl: `/golf/dashboard/qualifiers/${args.qualifierId}`,
        data: { kind, qualifier_id: args.qualifierId },
        context: action,
      }),
    ],
    { action, featureArea: 'qualifiers', label: kind },
  );
  const row = bell?.status === 'fulfilled' ? bell.value : 'failed';
  if (row === 'already') return true;
  if (args.once.repeat && row === 'failed') return false;
  const [push] = await allSettledReported(
    [sendPushNotification('qualifier_updated', userId, { qualifierName: args.qualifierName, qualifierId: args.qualifierId, title, body })],
    { action, featureArea: 'qualifiers', label: kind },
  );
  // `delivered`, never `success`, as in noticeToPlayers.
  return row === 'written' || (push?.status === 'fulfilled' && ((push.value as PushResult | undefined)?.delivered ?? 0) > 0);
}
