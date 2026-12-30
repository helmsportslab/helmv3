/**
 * v3 Qualifying-workspace loader (W29).
 *
 * Fetch the qualifier row + entries + selections + its completed rounds, then
 * project into the SelectionCandidate shape the workspace UI renders.
 *
 * Leaderboard ranking is computed here, once, with the one standings order
 * (ranking.ts rankStandings: a card a round short below every full card, then
 * to par, strokes, more rounds, name), so the rank survives a mid-tournament
 * re-load even before all rounds are posted.
 *
 * There is one order and the caller does not choose it (owner, 2026-10-28:
 * "the server decides qualifier tie order once"). Clubhouse's and Fairway's
 * workspaces, the tie choice and Confirm squad all read the candidates in the
 * order returned here, with explicit rank and position, so the squad
 * confirmed is the one every board showed above the line.
 */

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import {
  type QualifierSelection,
  type QualifierSelectionState,
  type QualifyingWorkspace,
  type SelectionCandidate,
  type TieAtCut,
} from './types';
import { canConfirmSelection, pickableCount } from './state-machine';
import { countedRoundIndexes, rankStandings, roundHoles, roundsOwed, slottedRounds, standingsFinal, usualRoundHoles, type QualifierTieRule } from './ranking';
import { readQualifierRules } from '@/lib/golf/qualifier-rules';
import { applyScoreCorrections, entryOutOf, readEntrantNames, readScoreCorrections, stillMember, type EntryOut } from '@/lib/golf/qualifier-adjustments';
import { readQualifierSelectionReasons } from '@/lib/golf/qualifier-selection-reasons';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';

type Sb = SupabaseClient<Database>;

/**
 * Load the workspace for one qualifier. Returns null when the qualifier
 * doesn't exist, when the caller lacks RLS access to it, OR when any of its
 * reads failed (the qualifier, the picks, their reasons, the rounds): callers
 * treat null as "not loadable", never as an empty workspace.
 */
export async function loadQualifyingWorkspace(
  supabase: Sb,
  qualifier_id: string,
): Promise<QualifyingWorkspace | null> {
  const { data: q, error: qErr } = await supabase
    .from('golf_qualifiers')
    .select(`
      id,
      team_id,
      name,
      start_date,
      end_date,
      status,
      selection_state,
      selection_slots_total,
      selection_slots_coach_pick,
      target_tournament_id,
      num_rounds,
      entries:golf_qualifier_entries(
        player_id,
        status,
        player:golf_players(id, first_name, last_name)
      )
    `)
    .eq('id', qualifier_id)
    .maybeSingle();

  if (qErr || !q) return null;

  // The pick reasoning comes through the coach-gated reader (D-35), not the column.
  // The qualifier's tie rule (F-04) decides who is level at the cut, so a failed read is a failed load; a table that
  // isn't there yet (migration held) reads as the rule every qualifier had before it.
  // Entrants the roster read can't name (inactive, or left the team: the embed above comes back empty for them) are named
  // by the staff-scoped read (Q11). Before its migration is applied they are left out, as they always were.
  const unnamed = (q.entries ?? []).filter((e) => e && !(e.player && typeof e.player === 'object' && 'first_name' in e.player)).map((e) => e.player_id as string);
  const [selsRes, reasonsRes, roundsRes, rulesRes, namesRes, fixesRes] = await Promise.all([
    supabase
      .from('golf_qualifier_selections')
      .select('qualifier_id, player_id, selection_type, selected_at, selected_by_user_id')
      .eq('qualifier_id', qualifier_id),
    readQualifierSelectionReasons(supabase, qualifier_id),
    // Ranked from the rounds, as the leaderboard is, not from the entry's stored aggregate: that aggregate is only
    // rewritten by some write paths and was found stale on a live qualifier (3 rounds played, 2 stored; swap audit
    // §11). Same round set as the Clubhouse board: completed, not a test, with a total.
    fetchAllRowsResult<{ qualifier_id: string | null; player_id: string; qualifier_round_number: number | null; total_score: number | null; score_to_par: number | null; holes_played: number | null }>((from, to) =>
      supabase
        .from('golf_rounds')
        .select('qualifier_id, player_id, qualifier_round_number, total_score, score_to_par, holes_played')
        .eq('qualifier_id', qualifier_id)
        .eq('status', 'completed')
        .eq('is_test', false)
        .order('id', { ascending: true })
        .range(from, to),
    ),
    readQualifierRules(supabase, qualifier_id),
    unnamed.length ? readEntrantNames(supabase, [qualifier_id]) : Promise.resolve({ rows: [], missing: false, error: null }),
    // A coach's corrections (Q1) lay over the rounds; none before the migration is applied.
    readScoreCorrections(supabase, [qualifier_id]),
  ]);
  // A failed read is a failed load, never a workspace that looks decided on less than it knows. This loader feeds the writes
  // (chooseTiePlace counts `tie.chosen` from it; confirm builds the squad and the picks from it), so a failed selections read
  // that came back as "nobody is selected" would pass the "never more than the places" guard and let a place be given twice,
  // or confirm would rewrite a coach's pick as a top-score place. A failed reasons read would show picks without their notes
  // and refuse a confirm that is allowed. A failed rounds read would be a board of unscored players.
  if (selsRes.error || reasonsRes.error || roundsRes.error || rulesRes.error || namesRes.error || fixesRes.error) return null;
  const sels = selsRes.data;
  const reasons = reasonsRes.reasons;
  // The board's rules (screens/qualifiers/model.ts buildBoard): a round needs a total and a to-par, and a second
  // round in the same qualifier round counts once.
  // F-06: a qualifier counting each player's best N sums only those, picked by the same helper as the board.
  // One round a qualifier round, and a round with no stored number only in a free slot (Q16): the board's rule, `slottedRounds`.
  const rounds = applyScoreCorrections(roundsRes.data ?? [], fixesRes.rows, (c) => ({
    qualifier_id: c.qualifier_id,
    player_id: c.player_id,
    qualifier_round_number: c.round_number,
    total_score: c.total_score,
    score_to_par: c.score_to_par,
    holes_played: null,
  }));
  const roundsOf = new Map<string, typeof rounds>();
  for (const r of rounds) roundsOf.set(r.player_id, [...(roundsOf.get(r.player_id) ?? []), r]);
  const byPlayer = new Map<string, { n: number; total: number; toPar: number; counted: number; holes: number; bySlot: Array<number | null>; scores: Array<{ toPar: number; total: number; holes: number }> }>();
  for (const [playerId, list] of roundsOf) {
    const slots = slottedRounds(
      list.map((r) => ({ number: r.qualifier_round_number, total: r.total_score, toPar: r.score_to_par })),
      q.num_rounds,
    );
    if (!slots.length) continue;
    const agg = { n: 0, total: 0, toPar: 0, counted: 0, holes: 0, bySlot: [] as Array<number | null>, scores: [] as Array<{ toPar: number; total: number; holes: number }> };
    for (const { index, slot } of slots) {
      const r = list[index]!;
      while (agg.bySlot.length < slot) agg.bySlot.push(null);
      agg.bySlot[slot - 1] = r.total_score;
      agg.n += 1;
      agg.scores.push({ toPar: r.score_to_par as number, total: r.total_score as number, holes: roundHoles(r.holes_played) });
    }
    byPlayer.set(playerId, agg);
  }
  // An entrant the roster can't name takes the staff read's name: still on the team, they are in the field (inactive); gone
  // from it, they are out of it ("Left team", Q11). Without that read they are left out.
  const named = new Map(namesRes.rows.filter((n) => n.player_id).map((n) => [n.player_id, n]));
  const entries = (q.entries ?? []).filter((e) => e && ((e.player && typeof e.player === 'object' && 'first_name' in e.player) || named.has(e.player_id as string)));
  const outOf = (e: (typeof entries)[number]): EntryOut | null => {
    const staff = named.get(e.player_id as string);
    return entryOutOf((e as { status?: string | null }).status) ?? (staff && !stillMember(staff) ? 'left' : null);
  };
  // The length most rounds of the players still in have, as the board reads it: best N counts those first.
  const usual = usualRoundHoles(entries.flatMap((e) => (outOf(e) ? [] : (byPlayer.get(e.player_id as string)?.scores ?? []).map((s) => s.holes))));
  for (const agg of byPlayer.values()) {
    const keep = countedRoundIndexes(agg.scores, rulesRes.rules.countBest, usual);
    agg.counted = keep.length;
    agg.total = keep.reduce((s, i) => s + agg.scores[i]!.total, 0);
    agg.toPar = keep.reduce((s, i) => s + agg.scores[i]!.toPar, 0);
    agg.holes = keep.reduce((s, i) => s + agg.scores[i]!.holes, 0);
  }

  const selByPlayer = new Map<string, QualifierSelection>();
  for (const s of (sels ?? []) as Array<Omit<QualifierSelection, 'coach_reasoning'>>) {
    selByPlayer.set(s.player_id, { ...s, coach_reasoning: reasons.get(s.player_id) ?? null });
  }

  // Project entries → candidates.
  const rawCandidates = entries.map((e) => {
    const staff = named.get(e.player_id as string);
    const player = (staff ? { first_name: staff.first_name ?? '', last_name: staff.last_name ?? '' } : e.player) as { first_name: string; last_name: string };
    const agg = byPlayer.get(e.player_id as string);
    const out = outOf(e);
    return {
      player_id: e.player_id as string,
      player_first_name: player.first_name,
      player_last_name: player.last_name,
      ...(out ? { out } : {}),
      ...(staff && stillMember(staff) ? { inactive: true } : {}),
      rounds_completed: agg?.n ?? 0,
      ...(agg && agg.counted < agg.n ? { rounds_counted: agg.counted } : {}),
      ...(agg && agg.holes !== agg.counted * 18 ? { holes_counted: agg.holes } : {}),
      total_score: agg ? agg.total : null,
      total_to_par: agg ? agg.toPar : null,
      rounds_by_slot: agg?.bySlot ?? [],
    };
  });

  // Rank with the one order. Unposted (no scored round) or out of the field → rank null. Final once the qualifier is
  // completed or selection is closed (Q3): the squad confirmed is ranked as the board shows it then.
  const ranked = rankCandidates(rawCandidates, rulesRes.rules.tieRule, standingsFinal(q.status, q.selection_state));

  const top_n = Math.max(0, q.selection_slots_total - q.selection_slots_coach_pick);
  const candidates = assignScoreSlots(ranked, selByPlayer, top_n);
  const tie_at_cut = tieAtCut(candidates, top_n);

  const coachPickSelections = Array.from(selByPlayer.values()).filter(
    (s) => s.selection_type === 'coach_pick',
  );

  const coach_picks_complete = canConfirmSelection({
    state: q.selection_state as QualifierSelectionState,
    slots_coach_pick: q.selection_slots_coach_pick,
    coach_pick_selections: coachPickSelections.map((s) => ({
      reasoning: s.coach_reasoning,
    })),
    available_for_pick: pickableCount(candidates),
  });

  return {
    qualifier_id: q.id,
    team_id: q.team_id,
    name: q.name,
    start_date: q.start_date,
    end_date: q.end_date,
    status: q.status ?? 'upcoming',
    selection_state: q.selection_state as QualifierSelectionState,
    selection_slots_total: q.selection_slots_total,
    selection_slots_coach_pick: q.selection_slots_coach_pick,
    target_tournament_id: q.target_tournament_id,
    candidates,
    coach_picks_complete,
    tie_at_cut,
    tie_rule: rulesRes.rules.tieRule,
    ...(typeof q.num_rounds === 'number'
      ? {
          num_rounds: q.num_rounds,
          // Q4/Q7: what the field still owes, best N when it counts; a player out of the field owes none.
          rounds_owed: candidates.reduce((s, c) => s + roundsOwed(c.rounds_completed, q.num_rounds, rulesRes.rules.countBest, !!c.out), 0),
        }
      : {}),
  };
}

/**
 * The places on score are the first top_n ranked players who are not a
 * coach's pick: a pick who climbs into the top places keeps the pick
 * (confirm never overwrites it), and the next ranked player takes the
 * place on score, so the squad stays slots_total.
 *
 * Q-114 (owner, 2026-10-01): when the last place on score and the next player
 * are level (to par and strokes), name order no longer decides. Everyone level
 * with them is `tied_at_cut`; the players clearly above keep their places, and
 * the places left go only to tied players the coach has chosen (a top_score
 * selection written before confirm, see service.ts chooseTiePlace).
 *
 * `ranked` is rankCandidates' output, in the one order. Players are level
 * when they share a position, which the order gives only inside one group
 * (full cards, or short ones), as the board's tie at the cut is.
 */
export function assignScoreSlots(
  ranked: RankOutput[],
  selByPlayer: Map<string, QualifierSelection>,
  top_n: number,
): SelectionCandidate[] {
  const scored = ranked.filter((r) => r.leaderboard_rank !== null);
  const level = (a: RankOutput, b: RankOutput) => a.leaderboard_position === b.leaderboard_position;
  const eligible = scored.filter((r) => selByPlayer.get(r.player_id)?.selection_type !== 'coach_pick');
  const tied = new Set<string>();
  let tiePlaces = 0;
  if (top_n > 0 && eligible.length > top_n && level(eligible[top_n - 1]!, eligible[top_n]!)) {
    const cut = eligible[top_n - 1]!;
    for (const r of eligible) if (level(r, cut)) tied.add(r.player_id);
    tiePlaces = top_n - eligible.slice(0, top_n).filter((r) => !tied.has(r.player_id)).length;
  }
  let onScore = 0;
  let chosen = 0;
  return ranked.map((r) => {
    const selection = selByPlayer.get(r.player_id) ?? null;
    if (tied.has(r.player_id)) {
      const given = selection?.selection_type === 'top_score' && chosen < tiePlaces;
      if (given) chosen++;
      return { ...r, selection, is_top_score_slot: given, tied_at_cut: true };
    }
    const is_top_score_slot =
      r.leaderboard_rank !== null && selection?.selection_type !== 'coach_pick' && onScore < top_n - tiePlaces;
    if (is_top_score_slot) onScore++;
    return { ...r, selection, is_top_score_slot };
  });
}

/** The tie at the cut, if any: the places the tied players share and how many the coach has given. */
export function tieAtCut(candidates: SelectionCandidate[], top_n: number): TieAtCut | null {
  const tied = candidates.filter((c) => c.tied_at_cut);
  if (!tied.length) return null;
  const clear = candidates.filter((c) => c.is_top_score_slot && !c.tied_at_cut).length;
  return { places: Math.max(0, top_n - clear), chosen: tied.filter((c) => c.is_top_score_slot).length };
}

/** Whose place on score changes the moment selection closes, by player. */
export interface PlacesAtClose {
  gain: string[];
  lose: string[];
  /** On score now, level at the last place then: the coach chooses who keeps it. */
  tie: string[];
}

/**
 * Closing selection re-ranks the field: during play cards are compared like with like, and once closed a card a round
 * short goes below every full card (Q3). So a place on score can change hands with no golf played. This is that change,
 * worked out before the coach confirms the step, with the same order the close uses. `exempt` are the players who become
 * coach's picks as it closes (F-06): theirs is not a place lost, and the place on score they leave goes to the next player.
 */
export function placesAtClose(candidates: SelectionCandidate[], opts: { tieRule: QualifierTieRule; top_n: number; exempt: ReadonlySet<string> }): PlacesAtClose {
  const picks = new Map<string, QualifierSelection>();
  for (const c of candidates) {
    if (c.selection?.selection_type === 'coach_pick') picks.set(c.player_id, c.selection);
    else if (opts.exempt.has(c.player_id)) {
      picks.set(c.player_id, { qualifier_id: '', player_id: c.player_id, selection_type: 'coach_pick', coach_reasoning: null, selected_at: '', selected_by_user_id: null });
    }
  }
  const now = new Set(candidates.filter((c) => c.is_top_score_slot).map((c) => c.player_id));
  const then = assignScoreSlots(rankCandidates(candidates, opts.tieRule, true), picks, opts.top_n);
  const out: PlacesAtClose = { gain: [], lose: [], tie: [] };
  for (const c of then) {
    if (c.is_top_score_slot && !now.has(c.player_id)) out.gain.push(c.player_id);
    else if (now.has(c.player_id) && c.tied_at_cut) out.tie.push(c.player_id);
    else if (now.has(c.player_id) && !c.is_top_score_slot && !picks.has(c.player_id)) out.lose.push(c.player_id);
  }
  return out;
}

interface RankInput {
  player_id: string;
  player_first_name: string;
  player_last_name: string;
  /** Out of the field (WD, DQ, left the team): never ranked, never a place. */
  out?: EntryOut;
  inactive?: boolean;
  rounds_completed: number;
  /** F-06: the rounds summed when the qualifier counts each player's best N and this player has more in. */
  rounds_counted?: number;
  /** The holes in the rounds counted, when one of them was not 18. */
  holes_counted?: number;
  total_score: number | null;
  total_to_par: number | null;
  /** Strokes by qualifier round (index 0 for round 1), for the tie rule's countback (F-04). */
  rounds_by_slot?: Array<number | null>;
}

interface RankOutput extends RankInput {
  leaderboard_rank: number | null;
  leaderboard_position: number | null;
  leaderboard_tied: boolean;
}

/**
 * Exported for tests. A player is ranked only with a scored round: a
 * stored aggregate of 0 rounds (written as 0/0/0 by older code) is no
 * score, not an even-par round. The order is the one order
 * (ranking.ts rankStandings, the function the Clubhouse board and Fairway's
 * leaderboard place with): a card with fewer rounds than the most any ranked
 * player has goes below every full card. Scored players come first, in that
 * order, with rank and position; the unscored follow in input order.
 */
export function rankCandidates(input: RankInput[], tieRule: QualifierTieRule = 'coach', final = true): RankOutput[] {
  const scored = (c: RankInput) => !c.out && c.rounds_completed > 0 && c.total_to_par !== null && c.total_score !== null;
  const placed = rankStandings(
    input.filter(scored),
    (c) => ({
      toPar: c.total_to_par as number,
      total: c.total_score as number,
      played: c.rounds_counted ?? c.rounds_completed,
      ...(c.holes_counted != null ? { holes: c.holes_counted } : {}),
      name: `${c.player_first_name ?? ''} ${c.player_last_name ?? ''}`.trim(),
      rounds: c.rounds_by_slot,
    }),
    tieRule,
    final,
  );
  const ranked: RankOutput[] = placed.map((p) => ({
    ...p.item,
    leaderboard_rank: p.rank,
    leaderboard_position: p.position,
    leaderboard_tied: p.tied,
  }));
  // The unscored in the field, then everyone out of it (WD, DQ, left the team), each in input order.
  for (const c of [...input.filter((x) => !x.out), ...input.filter((x) => x.out)]) {
    if (!scored(c)) ranked.push({ ...c, leaderboard_rank: null, leaderboard_position: null, leaderboard_tied: false });
  }
  return ranked;
}
