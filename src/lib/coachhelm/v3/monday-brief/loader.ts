/**
 * Reads what one team's Monday brief is computed from (task chs-28): the
 * active roster and names, the visible v3 reads, the roster's countable
 * completed rounds and the team pattern from Slice 7b's computation over the current reads. Read only.
 *
 * Fail closed: any read that fails answers null (the view says it did not
 * load; the cron sends nothing for that team), and nothing here throws.
 */
import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import { isCountableRound } from '@/lib/golf/round-countable';
import { applyInsightVisibility } from '@/lib/coachhelm/v3/insight-visibility';
import { computeTeamPatterns, TEAM_PATTERN_MIN_ROUNDS, type TeamPatternResult } from '@/lib/coachhelm/v3/team-pattern/pattern';
import { logServerEvent } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { isMissingTableError } from '@/lib/coachhelm/v3/corrections/types';
import { isSnoozeHeld, snoozeRoundsSince, type SnoozeRoundRow } from '@/lib/coachhelm/v3/corrections/snooze';
import { computeMondayBrief, dayOfIso, type MondayBrief, type MondayBriefRead, type MondayBriefRound } from './brief';

const READ_COLUMNS = 'id, player_id, category, insight_type, title, evidence, metadata, created_at, signature, lifecycle_state, priority';

interface RoundRow {
  id: string;
  player_id: string;
  round_date: string | null;
  total_score: number | null;
  front_nine: number | null;
  back_nine: number | null;
  holes_played: number | null;
  total_putts: number | null;
  created_at: string | null;
}

const NO_NAME = 'Player';

async function note(what: string, err: unknown): Promise<void> {
  try {
    await logServerEvent(`coachhelm monday brief: ${what} did not read: ${describeError(err)}`, { action: 'coachhelm.monday-brief' }, 'warning');
  } catch {
    // Logging is best effort; the brief still answers null.
  }
}

/**
 * Reads are scoped to this team (or to no team, the rows written before team
 * scoping): a player on two teams must not carry team B's reads into team A's
 * brief, which the cron reads with the admin client.
 */
async function loadReads(supabase: SupabaseClient, teamId: string, ids: string[]): Promise<MondayBriefRead[] | null> {
  const out: MondayBriefRead[] = [];
  for (const chunk of chunkIds(ids)) {
    const res = await fetchAllRowsResult<MondayBriefRead>((from, to) =>
      applyInsightVisibility(supabase.from('golf_coach_insights').select(READ_COLUMNS).in('player_id', chunk).or(`team_id.eq.${teamId},team_id.is.null`).not('evidence', 'is', null))
        .order('id', { ascending: true })
        .range(from, to),
    );
    if (res.error) {
      await note('reads', res.error.message);
      return null;
    }
    out.push(...(res.data ?? []));
  }
  return out;
}

async function loadRounds(supabase: SupabaseClient, ids: string[]): Promise<{ rounds: MondayBriefRound[]; raw: Array<SnoozeRoundRow & { player_id: string }> } | null> {
  const out: MondayBriefRound[] = [];
  const raw: Array<SnoozeRoundRow & { player_id: string }> = [];
  for (const chunk of chunkIds(ids)) {
    const res = await fetchAllRowsResult<RoundRow>((from, to) =>
      supabase
        .from('golf_rounds')
        .select('id, player_id, round_date, created_at, total_score, front_nine, back_nine, holes_played, total_putts')
        .in('player_id', chunk)
        .eq('is_test', false)
        .eq('status', 'completed')
        .order('id', { ascending: true })
        .range(from, to),
    );
    if (res.error) {
      await note('rounds', res.error.message);
      return null;
    }
    for (const r of res.data ?? []) {
      const day = dayOfIso(r.round_date);
      if (day && isCountableRound(r)) out.push({ player_id: r.player_id, day });
      raw.push(r);
    }
  }
  return { rounds: out, raw };
}

/**
 * Reads a coach held back with Show later and whose hold is still in force (fewer than `SNOOZE_CHECKPOINTS` rounds posted since the
 * answer): the read page says "Held back for now", so the brief and its email must not bring the read back. The newest coach answer on a
 * read is the one that counts. The table's migration may be held: a missing table is no holds. Null when the read failed (fail closed).
 */
async function loadHeldReadIds(supabase: SupabaseClient, reads: MondayBriefRead[], raw: Array<SnoozeRoundRow & { player_id: string }>): Promise<Set<string> | null> {
  const held = new Set<string>();
  const playerOf = new Map(reads.map((r) => [r.id, r.player_id]));
  const ordered = [...raw].sort((a, b) => (b.round_date ?? '').localeCompare(a.round_date ?? '') || (b.created_at ?? '').localeCompare(a.created_at ?? ''));
  for (const chunk of chunkIds(reads.map((r) => r.id))) {
    const res = await fetchAllRowsResult<{ id: string; insight_id: string; kind: string; checkpoint_round_id: string | null; created_at: string }>((from, to) =>
      supabase
        .from('golf_coachhelm_corrections')
        .select('id, insight_id, kind, checkpoint_round_id, created_at')
        .in('insight_id', chunk)
        .eq('author_role', 'coach')
        .order('created_at', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to),
    );
    if (res.error) {
      if (isMissingTableError(res.error)) return held;
      await note('corrections', res.error.message);
      return null;
    }
    const seen = new Set<string>();
    for (const c of res.data ?? []) {
      if (seen.has(c.insight_id)) continue;
      seen.add(c.insight_id);
      if (c.kind !== 'snooze') continue;
      const since = snoozeRoundsSince(c.checkpoint_round_id, c.created_at, ordered.filter((r) => r.player_id === playerOf.get(c.insight_id)));
      if (isSnoozeHeld(since)) held.add(c.insight_id);
    }
  }
  return held;
}

/** What a team's brief is computed from: the roster, the visible reads, the countable rounds and (flag on) the team patterns. */
export interface BriefInputs {
  roster: Array<{ id: string; name: string }>;
  reads: MondayBriefRead[];
  rounds: MondayBriefRound[];
  /** Players with at least `TEAM_PATTERN_MIN_ROUNDS` countable rounds. */
  eligible: Set<string>;
  /** Every team pattern over the current reads; null when the roster is empty. */
  patterns: TeamPatternResult | null;
  /** The team's time zone, so the brief's week is the team's week (DF-P-10). The default zone when the setting is unset or unread. */
  tz: string;
}

/** The team's time zone. A failed read falls back to the default zone and is noted; it does not fail the brief. */
async function loadZone(supabase: SupabaseClient, teamId: string): Promise<string> {
  const res = await supabase.from('golf_team_settings').select('timezone').eq('team_id', teamId).maybeSingle();
  if (res.error) await note('timezone', res.error.message);
  return getValidTimezone((res.data as { timezone?: string | null } | null)?.timezone ?? null);
}

/** The inputs of one team's brief at `now`, or null when a read failed. Read only; never throws. */
export async function loadBriefInputs(supabase: SupabaseClient, teamId: string, now: Date = new Date()): Promise<BriefInputs | null> {
  try {
    const members = await supabase.from('golf_team_members').select('player_id').eq('team_id', teamId).eq('status', 'active');
    if (members.error) {
      await note('roster', members.error.message);
      return null;
    }
    const memberIds = ((members.data ?? []) as Array<{ player_id: string }>).map((m) => m.player_id);
    const roster: Array<{ id: string; name: string }> = [];
    for (const chunk of chunkIds(memberIds)) {
      const people = await supabase.from('golf_players').select('id, first_name, last_name').in('id', chunk);
      if (people.error) {
        await note('names', people.error.message);
        return null;
      }
      for (const p of (people.data ?? []) as Array<{ id: string; first_name: string | null; last_name: string | null }>) {
        roster.push({ id: p.id, name: [p.first_name, p.last_name].filter(Boolean).join(' ').trim() || NO_NAME });
      }
    }
    const ids = roster.map((p) => p.id);
    const zone = loadZone(supabase, teamId);
    const [loadedReads, loadedRounds] = ids.length ? await Promise.all([loadReads(supabase, teamId, ids), loadRounds(supabase, ids)]) : [[], { rounds: [], raw: [] }];
    const tz = await zone;
    if (!loadedReads || !loadedRounds) return null;
    const rounds = loadedRounds.rounds;
    const held = loadedReads.length ? await loadHeldReadIds(supabase, loadedReads, loadedRounds.raw) : new Set<string>();
    if (!held) return null;
    const reads = held.size ? loadedReads.filter((r) => !held.has(r.id)) : loadedReads;

    const perPlayer = new Map<string, number>();
    for (const r of rounds) perPlayer.set(r.player_id, (perPlayer.get(r.player_id) ?? 0) + 1);
    const eligible = new Set([...perPlayer].filter(([, n]) => n >= TEAM_PATTERN_MIN_ROUNDS).map(([id]) => id));

    let patterns: TeamPatternResult | null = null;
    if (ids.length > 0) {
      // The pattern counts current reads only, as the coach board does: a read with a newer countable round than its last refresh is out.
      const newest = new Map<string, string>();
      for (const r of rounds) if (r.day > (newest.get(r.player_id) ?? '')) newest.set(r.player_id, r.day);
      const current = reads.filter((r) => {
        const fresh = dayOfIso((r.metadata as Record<string, unknown> | null)?.last_refreshed_at);
        const latest = newest.get(r.player_id);
        return !!fresh && (!latest || latest <= fresh);
      });
      patterns = computeTeamPatterns({
        teamId,
        reads: current.map((r) => ({ id: r.id, player_id: r.player_id, insight_type: r.insight_type ?? '', evidence: r.evidence })),
        rosterTotal: roster.length,
        eligiblePlayerIds: eligible,
        now,
      });
    }
    return { roster, reads, rounds, eligible, patterns, tz };
  } catch (err) {
    await note('brief', err);
    return null;
  }
}

/** One team's brief at `now`, or null when a read failed. `monday`: {@link MondayBriefInput.monday}. */
export async function loadMondayBrief(supabase: SupabaseClient, teamId: string, now: Date = new Date(), monday?: string): Promise<MondayBrief | null> {
  const inputs = await loadBriefInputs(supabase, teamId, now);
  if (!inputs) return null;
  try {
    const { roster, reads, rounds, eligible, patterns, tz } = inputs;
    return computeMondayBrief({ teamId, roster, reads, rounds, teamPattern: patterns?.patterns[0] ?? null, withEnoughRounds: eligible.size, now, tz, monday });
  } catch (err) {
    await note('brief', err);
    return null;
  }
}
