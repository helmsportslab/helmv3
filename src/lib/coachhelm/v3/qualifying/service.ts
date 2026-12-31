/**
 * v3 Qualifying-workspace service (W29).
 *
 * Centralizes the mutations the selection workspace makes: state
 * transitions, coach-pick set/clear, and final confirmSelection commit.
 *
 * The service trusts its Supabase client — auth + team-coach guards
 * happen in the server-action wrapper. RLS at the DB enforces the
 * team boundary regardless.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import {
  canTransition,
  canConfirmSelection,
  pickableCount,
} from './state-machine';
import { loadQualifyingWorkspace } from './loader';
import type { QualifierSelectionState } from './types';
import { tiePlaceReason } from './tie-reason';
import { composeTravelBrief } from './travel-brief';
import { pushTravelBriefToChat } from './chat-push';
import { notifyPlayersOfSelectionOutcome, notifySquadReopened } from './player-notify';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { exemptAtClose, exemptPickReason, readQualifierExemptions } from '@/lib/golf/qualifier-exemptions';
import { entryOutOf, readEntrantNames, readScoreCorrections, stillMember } from '@/lib/golf/qualifier-adjustments';

/** The refusal when the squad is confirmed: it is frozen until the coach reopens it (qualifiers audit 2026-12-02, P1 1). */
export const SQUAD_FROZEN = 'the squad is confirmed: reopen the squad first';

type Sb = SupabaseClient<Database>;

export type ServiceResult<T = void> =
  | { ok: true; data: T }
  | { ok: false; error: string };

/**
 * Move the qualifier's selection_state forward by exactly one step.
 * Rejects skip/reverse transitions.
 */
/**
 * The selection row is written in two statements. Held migration 20260929200000 grants `authenticated` SELECT
 * on golf_qualifier_selections' columns except coach_reasoning, and an upsert that carries coach_reasoning
 * reads it (`ON CONFLICT DO UPDATE SET coach_reasoning = excluded.coach_reasoning`), which Postgres then
 * refuses ("permission denied for table"): checked 2026-10-18 on the local stack with that grant. An upsert of
 * the granted columns plus a plain UPDATE of the reason pass with and without that migration. The UPDATE is
 * keyed by the primary key, so a retry after a failure in between repeats both steps to the same end state.
 */
async function writeSelections(
  supabase: Sb,
  rows: Array<{ qualifier_id: string; player_id: string; selection_type: 'coach_pick' | 'top_score'; coach_reasoning: string | null; selected_by_user_id: string | null; selected_at: string }>,
): Promise<{ error: { message: string } | null }> {
  if (rows.length === 0) return { error: null };
  const granted = rows.map(({ coach_reasoning: _reason, ...rest }) => rest);
  const { error: upsertError } = await supabase
    .from('golf_qualifier_selections')
    .upsert(granted, { onConflict: 'qualifier_id,player_id' });
  if (upsertError) return { error: upsertError };
  // One UPDATE per distinct reason (in practice one: a coach's pick, or null for places on score).
  const byReason = new Map<string | null, string[]>();
  for (const r of rows) byReason.set(r.coach_reasoning, [...(byReason.get(r.coach_reasoning) ?? []), r.player_id]);
  const qualifierId = rows[0]!.qualifier_id;
  for (const [reason, playerIds] of byReason) {
    const { error } = await supabase
      .from('golf_qualifier_selections')
      .update({ coach_reasoning: reason })
      .eq('qualifier_id', qualifierId)
      .in('player_id', playerIds);
    if (error) return { error };
  }
  return { error: null };
}

export async function transitionSelectionState(
  supabase: Sb,
  qualifier_id: string,
  target: QualifierSelectionState,
  /** Who closes: the exempt players' picks (F-06) are written in their name. Left out, none are placed. */
  user_id?: string,
): Promise<ServiceResult<{ exempt_not_placed: number | null }>> {
  const { data: cur, error: readErr } = await supabase
    .from('golf_qualifiers')
    .select('selection_state')
    .eq('id', qualifier_id)
    .maybeSingle();
  if (readErr || !cur) return { ok: false, error: 'qualifier not found' };

  if (!canTransition(cur.selection_state as QualifierSelectionState, target)) {
    return { ok: false, error: `illegal transition ${cur.selection_state} → ${target}` };
  }
  // 'selected' means a squad was written and the players told: only
  // confirmSelection reaches it. A bare step left qualifiers 'selected'
  // with no selection rows.
  if (target === 'selected') {
    return { ok: false, error: `illegal transition ${cur.selection_state} → selected: confirm the squad instead` };
  }

  // Compare-and-set on the state read above, so two coaches stepping at
  // once can't both pass the check.
  const { data: moved, error: writeErr } = await supabase
    .from('golf_qualifiers')
    .update({ selection_state: target })
    .eq('id', qualifier_id)
    .eq('selection_state', cur.selection_state)
    .select('id');
  if (writeErr) return { ok: false, error: writeErr.message };
  if (!moved?.length) return { ok: false, error: `illegal transition: the state moved on from ${cur.selection_state}` };

  return { ok: true, data: { exempt_not_placed: target === 'closed' && user_id ? await placeExemptPlayers(supabase, qualifier_id, user_id) : 0 } };
}

/**
 * F-06 (owner, 16 Nov 2026: "Exempt before, from coach picks"): when selection closes, each player the coach exempted
 * before the qualifier, and still entered, becomes one of its coach's picks with the reason. Best effort: the close has
 * happened, and a pick that didn't write is still the coach's to make (setCoachPick waives Q-115 for an exempt player).
 * A pick already there for the player is left as it is; never more picks than the qualifier has.
 *
 * Returns how many exempt players in the field are left without a pick, so the coach is told: those past the picks there
 * are, or all of them when the write failed. Null when it couldn't be read who is exempt or who already holds a pick.
 */
async function placeExemptPlayers(supabase: Sb, qualifier_id: string, user_id: string): Promise<number | null> {
  let waiting: number | null = null;
  try {
    const read = await readQualifierExemptions(supabase, qualifier_id);
    if (read.error) throw new Error(read.error.message);
    if (!read.exemptions.length) return 0;
    const [{ data: q, error: qErr }, { data: entries, error: eErr }, { data: picks, error: pErr }, names] = await Promise.all([
      supabase.from('golf_qualifiers').select('selection_slots_coach_pick').eq('id', qualifier_id).maybeSingle(),
      supabase.from('golf_qualifier_entries').select('player_id, status').eq('qualifier_id', qualifier_id),
      supabase.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', qualifier_id).eq('selection_type', 'coach_pick'),
      readEntrantNames(supabase, [qualifier_id]),
    ]);
    if (qErr || eErr || pErr || names.error || !q) throw new Error(describeError(qErr ?? eErr ?? pErr ?? names.error ?? 'qualifier not found'));
    // Q10: a player who withdrew or was disqualified is never a pick, exempt or not. Nor is one who has left the team,
    // whom the board shows out of the field too (Q11).
    const left = new Set(names.rows.filter((n) => !stillMember(n)).map((n) => n.player_id));
    const entered = new Set((entries ?? []).filter((e) => !entryOutOf(e.status) && !left.has(e.player_id)).map((e) => e.player_id));
    const picked = new Set((picks ?? []).map((p) => p.player_id));
    const now = new Date().toISOString();
    const due = exemptAtClose(read.exemptions, { entered, picked, slots: q.selection_slots_coach_pick });
    waiting = due.placed.length + due.over.length;
    const rows = due.placed.map((e) => ({
      qualifier_id,
      player_id: e.playerId,
      selection_type: 'coach_pick' as const,
      coach_reasoning: exemptPickReason(e.reason),
      selected_by_user_id: user_id,
      selected_at: now,
    }));
    const { error } = await writeSelections(supabase, rows);
    if (error) throw new Error(error.message);
    return due.over.length;
  } catch (e) {
    await logServerError(`qualifying: exempt players not placed at close: ${describeError(e)}`, { action: 'qualifying.placeExempt', featureArea: 'qualifiers' }, 'warning');
    return waiting;
  }
}

/**
 * Upsert a coach-pick selection. reasoning is required (UI enforces but
 * we double-check). Replaces any existing pick for the player.
 *
 * Allowed only while selection is closed. Once the squad is confirmed it is frozen (qualifiers audit 2026-12-02, P1 1:
 * a pick changed after confirm reached players without a word); the coach reopens the squad to change it.
 */
export async function setCoachPick(
  supabase: Sb,
  args: {
    qualifier_id: string;
    player_id: string;
    reasoning: string;
    user_id: string;
  },
): Promise<ServiceResult> {
  const reasoning = args.reasoning.trim();
  if (reasoning.length === 0) {
    return { ok: false, error: 'reasoning required for coach-pick' };
  }

  const { data: q } = await supabase
    .from('golf_qualifiers')
    .select('selection_state, selection_slots_coach_pick')
    .eq('id', args.qualifier_id)
    .maybeSingle();
  if (!q) return { ok: false, error: 'qualifier not found' };
  if (q.selection_state === 'selected') return { ok: false, error: SQUAD_FROZEN };
  if (q.selection_state !== 'closed') {
    return { ok: false, error: `coach picks locked in state ${q.selection_state}` };
  }

  // A pick is a place in this qualifier's squad, so it goes to one of its
  // entrants; the action's roster check alone let a team player who never
  // entered take a place. Fails closed like the ceiling read below.
  const { data: entry, error: entryError } = await supabase
    .from('golf_qualifier_entries')
    .select('player_id, status')
    .eq('qualifier_id', args.qualifier_id)
    .eq('player_id', args.player_id)
    .maybeSingle();
  if (entryError) {
    return { ok: false, error: 'could not verify the player is entered; please try again' };
  }
  if (!entry) return { ok: false, error: 'player is not entered in this qualifier' };
  // Q10: a player who withdrew or was disqualified is out of the field, so never a pick.
  if (entryOutOf(entry.status)) return { ok: false, error: 'player is out of the field (withdrew or disqualified)' };

  // Q-115 (owner, 2026-10-01): a pick goes to a player with a scored round, as the Clubhouse pick sheet offers it.
  // The same round set the board and the workspace rank from: completed, not a test, with a total.
  const { count: scored, error: scoredError } = await supabase
    .from('golf_rounds')
    .select('id', { count: 'exact', head: true })
    .eq('qualifier_id', args.qualifier_id)
    .eq('player_id', args.player_id)
    .eq('status', 'completed')
    .eq('is_test', false)
    .not('total_score', 'is', null);
  if (scoredError) {
    return { ok: false, error: 'could not verify the player has a scored round; please try again' };
  }
  // Q1: a round a coach entered by correction is a scored round too (the board counts it).
  let corrected = false;
  if (!scored) {
    const fixes = await readScoreCorrections(supabase, [args.qualifier_id]);
    if (fixes.error) return { ok: false, error: 'could not verify the player has a scored round; please try again' };
    corrected = fixes.rows.some((r) => r.player_id === args.player_id);
  }
  if (!scored && !corrected) {
    // F-06: a player the coach exempted before the qualifier takes a pick without playing (owner, 16 Nov 2026).
    const exempt = await readQualifierExemptions(supabase, args.qualifier_id);
    if (exempt.error) return { ok: false, error: 'could not verify the player has a scored round; please try again' };
    if (!exempt.exemptions.some((e) => e.playerId === args.player_id)) return { ok: false, error: 'player has no scored round in this qualifier' };
  }

  // Enforce the slot ceiling before inserting another coach_pick.
  const { data: existing, error: existingError } = await supabase
    .from('golf_qualifier_selections')
    .select('player_id')
    .eq('qualifier_id', args.qualifier_id)
    .eq('selection_type', 'coach_pick');

  // The `error` is READ, and this guard fails CLOSED. Discarded, a failed read
  // produced a null list, so `already` was false and the count read 0 — the
  // ceiling check then passed unconditionally and the upsert below added a
  // coach pick beyond the configured slots. The comment above says this exists
  // to "enforce the slot ceiling"; a ceiling that a dropped connection lifts is
  // not one.
  //
  // An empty list from a SUCCESSFUL read still means no picks yet, and still
  // allows the first one.
  if (existingError) {
    return { ok: false, error: 'could not verify remaining coach-pick slots; please try again' };
  }

  const already = (existing ?? []).some((s) => s.player_id === args.player_id);
  if (!already && (existing?.length ?? 0) >= q.selection_slots_coach_pick) {
    return { ok: false, error: `all ${q.selection_slots_coach_pick} coach-pick slots filled` };
  }

  const { error } = await writeSelections(supabase, [
    {
      qualifier_id: args.qualifier_id,
      player_id: args.player_id,
      selection_type: 'coach_pick',
      coach_reasoning: reasoning,
      selected_by_user_id: args.user_id,
      selected_at: new Date().toISOString(),
    },
  ]);
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

/**
 * Q-114: give one of the places at a tied cut to a level player (a top_score
 * selection before confirm), or take it back. Only while selection is closed,
 * only for a player tied at the cut, and never more than the places the tie
 * leaves. The player is level on score, so why is asked but never required: given, it is kept with the place through
 * confirm; left out, a reason already there stays. A reason only ever goes on a place the player holds: when another
 * coach has taken it back, saving one is refused and never gives the place again.
 */
export async function chooseTiePlace(
  supabase: Sb,
  args: { qualifier_id: string; player_id: string; user_id: string; give: boolean; reason?: string },
): Promise<ServiceResult> {
  const workspace = await loadQualifyingWorkspace(supabase, args.qualifier_id);
  if (!workspace) return { ok: false, error: 'workspace not loadable' };
  if (workspace.selection_state !== 'closed') {
    return { ok: false, error: `places at the cut locked in state ${workspace.selection_state}` };
  }
  const tie = workspace.tie_at_cut;
  const cand = workspace.candidates.find((c) => c.player_id === args.player_id);
  if (!tie || !cand?.tied_at_cut) return { ok: false, error: 'player is not tied at the cut' };

  if (args.give) {
    if (args.reason !== undefined) return writeTieReason(supabase, { ...args, reason: args.reason, held: cand.is_top_score_slot });
    if (cand.is_top_score_slot) return { ok: true, data: undefined };
    if (tie.chosen >= tie.places) return { ok: false, error: `all ${tie.places} places at the cut are chosen` };
    const { error } = await writeSelections(supabase, [
      {
        qualifier_id: args.qualifier_id,
        player_id: args.player_id,
        selection_type: 'top_score',
        coach_reasoning: null,
        selected_by_user_id: args.user_id,
        selected_at: new Date().toISOString(),
      },
    ]);
    if (error) return { ok: false, error: error.message };
    return { ok: true, data: undefined };
  }

  const { error } = await supabase
    .from('golf_qualifier_selections')
    .delete()
    .eq('qualifier_id', args.qualifier_id)
    .eq('player_id', args.player_id)
    .eq('selection_type', 'top_score');
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

/** The reason on a place already given: an UPDATE of the row there is, so a place taken back since it was read stays taken back. */
async function writeTieReason(
  supabase: Sb,
  args: { qualifier_id: string; player_id: string; reason: string; held: boolean },
): Promise<ServiceResult> {
  const gone = { ok: false as const, error: 'the place at the cut is no longer theirs' };
  if (!args.held) return gone;
  const { data, error } = await supabase
    .from('golf_qualifier_selections')
    .update({ coach_reasoning: args.reason.trim() || null })
    .eq('qualifier_id', args.qualifier_id)
    .eq('player_id', args.player_id)
    .eq('selection_type', 'top_score')
    .select('player_id');
  if (error) return { ok: false, error: error.message };
  return data?.length ? { ok: true, data: undefined } : gone;
}

/**
 * Remove a coach-pick. Only works on coach_pick rows; top_score rows
 * are auto-managed by confirmSelection and never deleted via this path.
 */
export async function removeCoachPick(
  supabase: Sb,
  qualifier_id: string,
  player_id: string,
): Promise<ServiceResult> {
  // Frozen once confirmed, like setCoachPick (qualifiers audit 2026-12-02, P1 1): removing a pick then took a player off
  // a squad they had been told they were on.
  const { data: q, error: readErr } = await supabase.from('golf_qualifiers').select('selection_state').eq('id', qualifier_id).maybeSingle();
  if (readErr || !q) return { ok: false, error: 'qualifier not found' };
  if (q.selection_state === 'selected') return { ok: false, error: SQUAD_FROZEN };
  if (q.selection_state !== 'closed') return { ok: false, error: `coach picks locked in state ${q.selection_state}` };
  const { error } = await supabase
    .from('golf_qualifier_selections')
    .delete()
    .eq('qualifier_id', qualifier_id)
    .eq('player_id', player_id)
    .eq('selection_type', 'coach_pick');
  if (error) return { ok: false, error: error.message };
  return { ok: true, data: undefined };
}

/**
 * Finalize the selection: insert top_score rows for the auto-locked
 * top-N players + flip state to 'selected'. Coach-pick rows are
 * expected to already exist (gated by canConfirmSelection).
 *
 * After commit, pushes a travel brief into the primary coach's chat (W32).
 *
 * `opts.briefClient` is the client that brief is written with (default: the
 * caller's). The primary coach's CoachHelm chat is theirs alone
 * (chat_conversations_coach_only / chat_messages_coach_only: coach_id =
 * current_coach_id()), so when an ASSISTANT confirms, their session is
 * refused and the brief was lost (P009). The server action passes the
 * service-role client, having already verified the caller staffs the
 * qualifier's team. It is a factory so a missing service key fails inside the
 * best-effort block below, never the confirmation.
 *
 * The places on score go by the one order the loader decides (ranking.ts
 * rankStandings); no caller chooses it, so Clubhouse and Fairway confirm the
 * same squad their boards showed above the line.
 */
export async function confirmSelection(
  supabase: Sb,
  args: { qualifier_id: string; user_id: string; expected_squad?: readonly string[]; allow_outstanding?: boolean },
  opts: { briefClient?: () => Sb } = {},
): Promise<ServiceResult<{ notified: boolean }>> {
  const workspace = await loadQualifyingWorkspace(supabase, args.qualifier_id);
  if (!workspace) return { ok: false, error: 'workspace not loadable' };

  // Q7 (qualifiers audit 2026-12-02, P1 3): with rounds still owed the squad is chosen on part of the field's golf. The
  // coach is asked first; a confirm that says so goes ahead.
  const owed = workspace.rounds_owed ?? 0;
  if (owed > 0 && !args.allow_outstanding && workspace.selection_state === 'closed') {
    return { ok: false, error: `cannot confirm: rounds outstanding (${owed})` };
  }

  const coachPickSelections = workspace.candidates
    .map((c) => c.selection)
    .filter((s): s is NonNullable<typeof s> => s !== null && s.selection_type === 'coach_pick');

  if (
    !canConfirmSelection({
      state: workspace.selection_state,
      slots_coach_pick: workspace.selection_slots_coach_pick,
      coach_pick_selections: coachPickSelections.map((s) => ({ reasoning: s.coach_reasoning })),
      available_for_pick: pickableCount(workspace.candidates),
    })
  ) {
    return {
      ok: false,
      error: 'cannot confirm: state must be closed, all coach picks chosen with reasoning',
    };
  }

  // Q-114: level players at the last place on score wait for the coach, never name order.
  const tie = workspace.tie_at_cut;
  if (tie && tie.chosen !== tie.places) {
    return {
      ok: false,
      error: `cannot confirm: tie at the cut, choose ${tie.places} of the level players (${tie.chosen} chosen)`,
    };
  }

  // The places on score are the loader's (shared order, picks excluded).
  // A coach's pick is never rewritten as top_score: the upsert below would
  // replace the pick and drop its reasoning.
  const topScoreRows = workspace.candidates
    .filter((c) => c.is_top_score_slot && c.leaderboard_rank !== null && c.selection?.selection_type !== 'coach_pick')
    .map((c) => ({
      qualifier_id: workspace.qualifier_id,
      player_id: c.player_id,
      selection_type: 'top_score' as const,
      // Why a level player got the place (Q-114) stays with it; every other place on score has no reason.
      coach_reasoning: tiePlaceReason(c, workspace.candidates),
      selected_by_user_id: args.user_id,
      selected_at: new Date().toISOString(),
    }));

  // A confirmation with nobody on it flips the qualifier to 'selected' while
  // selecting no one (2 of 4 live 'selected' qualifiers had zero rows).
  if (topScoreRows.length + coachPickSelections.length === 0) {
    return {
      ok: false,
      error: 'cannot confirm: no entrant has a qualifying score and no coach pick was made',
    };
  }

  // The squad the coach was shown, when the surface sends it: a round signed since the page loaded can change who is on
  // score, and the confirm (and every player's notice) would then go to a squad nobody saw (audit 2026-10-31).
  if (args.expected_squad) {
    const now = new Set([...topScoreRows.map((r) => r.player_id), ...workspace.candidates.filter((c) => c.selection?.selection_type === 'coach_pick').map((c) => c.player_id)]);
    const shown = new Set(args.expected_squad);
    if (now.size !== shown.size || [...now].some((id) => !shown.has(id))) {
      return { ok: false, error: 'cannot confirm: standings changed since this page loaded' };
    }
  }

  // Compare-and-set FIRST (qualifiers audit 2026-12-02, P2 11): only the confirmation that moves 'closed' to 'selected'
  // writes the squad, briefs the coach and tells the players. Rows written before it let a losing concurrent confirm,
  // ranked on a later read, leave its places beside the winner's. A player reads the squad only once it is 'selected'.
  const { data: flipped, error: stateErr } = await supabase
    .from('golf_qualifiers')
    .update({ selection_state: 'selected' })
    .eq('id', args.qualifier_id)
    .eq('selection_state', 'closed')
    .select('id');
  if (stateErr) return { ok: false, error: stateErr.message };
  if (!flipped?.length) return { ok: false, error: 'illegal transition: the squad was already confirmed' };

  // The squad's rows. Should either write fail the state goes back to 'closed', so the coach confirms again rather than
  // players reading a squad half written.
  const squadWrite = await writeSquadRows(supabase, workspace.qualifier_id, topScoreRows);
  if (squadWrite) {
    const { error: backErr } = await supabase
      .from('golf_qualifiers')
      .update({ selection_state: 'closed' })
      .eq('id', args.qualifier_id)
      .eq('selection_state', 'selected');
    if (backErr) {
      await logServerError(`qualifying: confirm rolled back state not restored: ${describeError(backErr)}`, { action: 'v3.qualifying.confirmSelection', featureArea: 'qualifiers' });
    }
    return { ok: false, error: squadWrite };
  }

  // Re-read after the writes: `workspace` is the pre-confirm snapshot and
  // carries no top_score rows yet, so a brief composed from it listed no
  // auto-qualified players on every first confirmation. Falls back to the
  // snapshot if the re-read fails (the brief is best-effort either way).
  const committed = (await loadQualifyingWorkspace(supabase, args.qualifier_id).catch(() => null)) ?? workspace;

  // W32: push travel brief to coach chat (best-effort — never blocks selection).
  try {
    const brief = composeTravelBrief(committed);
    // The primary-coach lookup uses the same client as the write: an
    // assistant's session may not see the primary's staff row, and a null
    // there skipped the brief without a word.
    const briefClient = opts.briefClient ? opts.briefClient() : supabase;
    const { data: staff, error: staffErr } = await briefClient
      .from('golf_team_coach_staff')
      .select('coach_id')
      .eq('team_id', workspace.team_id)
      .eq('is_primary', true)
      .limit(1)
      .maybeSingle();
    if (staffErr) throw new Error(`primary coach lookup: ${describeError(staffErr)}`);
    if (staff) {
      await pushTravelBriefToChat(briefClient, staff.coach_id, brief);
    }
  } catch (err) {
    await logServerError(
      `travel-brief push failed for qualifier ${args.qualifier_id}: ${describeError(err)}`,
      { action: 'v3.qualifying.confirmSelection.travelBrief' },
    );
  }

  // Players never learned the outcome before this — only the coach's own
  // chat got the travel brief. Best-effort, same reasoning as above: never
  // let a notify failure undo a selection that already committed.
  // Q-116: the coach is told when it fails, rather than a toast claiming everyone was told.
  let notified = true;
  try {
    await notifyPlayersOfSelectionOutcome(supabase, committed);
  } catch (err) {
    notified = false;
    await logServerError(
      `player selection-outcome notify failed for qualifier ${args.qualifier_id}: ${describeError(err)}`,
      { action: 'v3.qualifying.confirmSelection.notifyPlayers' },
    );
  }

  return { ok: true, data: { notified } };
}

/** The places on score, written; any earlier place on score no longer above the line removed. Null, or what failed. */
async function writeSquadRows(
  supabase: Sb,
  qualifier_id: string,
  topScoreRows: Parameters<typeof writeSelections>[1],
): Promise<string | null> {
  if (topScoreRows.length > 0) {
    const { error: insErr } = await writeSelections(supabase, topScoreRows);
    if (insErr) return insErr.message;
  }
  // A place on score given earlier (a tie place) to a player no longer above the line stays a selection otherwise, and
  // the squad comes out one over its size. Only top_score rows go; a coach's pick is never touched here.
  const keep = topScoreRows.map((r) => r.player_id);
  let del = supabase.from('golf_qualifier_selections').delete().eq('qualifier_id', qualifier_id).eq('selection_type', 'top_score');
  if (keep.length) del = del.not('player_id', 'in', `(${keep.join(',')})`);
  const { error: delErr } = await del;
  return delErr ? delErr.message : null;
}

/**
 * Reopen squad (qualifiers audit 2026-12-02): a confirmed squad goes back to 'closed', so the coach can change the
 * picks and the places at a tie and confirm again. Compare-and-set like every step. The players who were on it are told
 * it is being reviewed (the confirm that follows tells everyone the outcome); `notified` false when that failed. The
 * rows stay: a player reads them only while 'selected', and the next confirm rewrites the places on score.
 */
export async function reopenSelection(supabase: Sb, args: { qualifier_id: string }): Promise<ServiceResult<{ notified: boolean }>> {
  const { data: q, error: readErr } = await supabase.from('golf_qualifiers').select('name, selection_state').eq('id', args.qualifier_id).maybeSingle();
  if (readErr || !q) return { ok: false, error: 'qualifier not found' };
  if (q.selection_state !== 'selected') return { ok: false, error: `illegal transition ${q.selection_state} → closed: only a confirmed squad reopens` };
  const { data: squad, error: squadErr } = await supabase.from('golf_qualifier_selections').select('player_id').eq('qualifier_id', args.qualifier_id);
  if (squadErr) return { ok: false, error: 'could not read the squad; please try again' };
  const { data: moved, error: writeErr } = await supabase
    .from('golf_qualifiers')
    .update({ selection_state: 'closed' })
    .eq('id', args.qualifier_id)
    .eq('selection_state', 'selected')
    .select('id');
  if (writeErr) return { ok: false, error: writeErr.message };
  if (!moved?.length) return { ok: false, error: 'illegal transition: the squad was already reopened' };
  let notified: boolean;
  try {
    notified = await notifySquadReopened(supabase, { qualifierId: args.qualifier_id, qualifierName: q.name, playerIds: (squad ?? []).map((r) => r.player_id) });
    if (!notified) {
      await logServerError(`qualifying: reopen notice reached not every player for qualifier ${args.qualifier_id}`, {
        action: 'v3.qualifying.reopenSelection.notifyPlayers',
        featureArea: 'qualifiers',
      });
    }
  } catch (err) {
    notified = false;
    await logServerError(`qualifying: reopen notice failed for qualifier ${args.qualifier_id}: ${describeError(err)}`, {
      action: 'v3.qualifying.reopenSelection.notifyPlayers',
      featureArea: 'qualifiers',
    });
  }
  return { ok: true, data: { notified } };
}
