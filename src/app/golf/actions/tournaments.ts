'use server';

import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { createClient } from '@/lib/supabase/server';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError, logServerEvent } from '@/lib/server-error-logger';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { getGolfDashboardRole } from '@/lib/auth/get-golf-dashboard-role';
import { describeError } from '@/lib/utils/describe-error';
import { isUuid } from '@/lib/utils/uuid';
import { TOUR_REFUSAL_COPY, tourRefusalOf, type TourRefusalCode } from '@/lib/golf/tournament-refusals';
import { isMissingSchemaError } from '@/lib/coachhelm/v3/verdicts/schema-missing';
import { resolveCoachActiveTeamForRequest } from '@/lib/golf/dashboard-request-cache';
import { anyObjectionableLanguage } from '@/lib/moderation/word-filter';
import { tourTable, type TourPlayerRoundRow } from '@/lib/golf/tournaments-tables';
import { lineupAudience, publishedSeats, type LineupPublished, type LineupSeat } from '@/lib/golf/lineup-audience';
import { fanOutTournamentLineup } from '@/lib/golf/tournament-fanout';
import type { ActionResult } from './golf-action-shared';

/**
 * P016 Tournaments server actions. The writes are held migration 20261024100200's RPCs (SECURITY INVOKER, so the
 * 100100 policies decide every row) plus four plain writes the policies already allow a coach (link a round, enter a
 * score, dismiss a link candidate, save the review). Every action:
 *   - is coach only (the player's writes, a reflection or a link of their own round, are held file 4's);
 *   - returns `{ success: false, error, code }` on a refusal, where `code` is a `TourRefusalCode`
 *     (`src/lib/golf/tournament-refusals.ts`: stale, round_order, round_started, not_set_up, …) and `error` its copy;
 *   - tells a player only on publish: an immediate publish of the lineup notifies every active player on the event's own team,
 *     and publishing again notifies only the players whose place changed (bell and push, `lineup-audience.ts`,
 *     `tournament-fanout.ts`); nothing else sends anything.
 */

const ROUTE = '/golf/dashboard/tournaments';
// The repo's id check (any well-formed uuid), not zod's version-strict one: seeded and demo ids are not all v4.
const uuid = z.string().refine((v) => isUuid(v), 'not an id');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const instant = z.string().datetime({ offset: true });

type Coach = { supabase: Awaited<ReturnType<typeof createClient>>; teamId: string };

function refuse<T>(code: TourRefusalCode): ActionResult<T> {
  return { success: false, error: TOUR_REFUSAL_COPY[code], code };
}

/** A database refusal: its code, and a report only for what is not an expected refusal. */
async function refused<T>(action: string, error: { code?: string | null; message?: string | null }): Promise<ActionResult<T>> {
  const code = tourRefusalOf(error);
  if (code === 'not_set_up') {
    await logServerEvent(`[tournaments] ${action}: the held Tournaments migrations are not applied`, { action, featureArea: 'calendar_events' });
  } else if (code === 'failed') {
    await logServerError(`[tournaments] ${action} failed: ${describeError(error)}`, { action, featureArea: 'calendar_events', errorCode: error.code ?? undefined });
  }
  return refuse(code);
}

/** The gate, the role and the team, before any read or write. */
async function asCoach<T, R extends { success: boolean } = ActionResult<T>>(run: (c: Coach) => Promise<R>): Promise<R | ActionResult<T>> {
  // An export is callable without its route: the role is checked here too, and RLS admits only a coach of the team.
  const role = await getGolfDashboardRole();
  if (role !== 'coach') return refuse('not_coach');
  const session = await getGolfSessionProfile();
  if (!session) return refuse('not_signed_in');
  if (!session.coach) return refuse('not_coach');
  const team = await resolveCoachActiveTeamForRequest(session.coach.organization_id ?? null, session.coach.id);
  if (team.status !== 'ok') return team.status === 'failed' ? refuse('failed') : refuse('not_coach');
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return refuse('not_signed_in');
  return run({ supabase, teamId: team.teamId });
}

async function rpc<T>(c: Coach, action: string, fn: string, args: Record<string, unknown>, map: (data: unknown) => T): Promise<ActionResult<T>> {
  const { data, error } = await c.supabase.rpc(fn as never, args as never);
  if (error) return refused(action, error);
  revalidatePath(ROUTE, 'layout');
  return { success: true, data: map(data) };
}

// ── Inputs ──────────────────────────────────────────────────────────────────────────────────────────────────────

const roundInput = z.object({
  /** The saved round this is (its calendar event). An edit finds it by this, so a new date or order never moves its scores. */
  id: uuid.optional(),
  date: day,
  courseId: uuid.nullable().optional(),
  teeId: uuid.nullable().optional(),
  startType: z.enum(['tee_times', 'shotgun', 'two_tees']).optional(),
  firstTeeAt: instant.nullable().optional(),
});

const eventInput = z.object({
  name: z.string().trim().min(1).max(120),
  startDate: day,
  endDate: day,
  courseId: uuid.nullable().optional(),
  format: z.enum(['5c4', '6c5', '6c4', 'custom', 'match', 'medal_match', 'individual']).optional(),
  playersPerTeam: z.number().int().min(1).max(9).optional(),
  counting: z.number().int().min(1).max(9).optional(),
  holesPerRound: z.union([z.literal(9), z.literal(18)]).optional(),
  kind: z.enum(['regular', 'conference', 'ncaa_regional', 'ncaa_championship', 'exhibition']).optional(),
  tiebreak: z.enum(['ties_stand', 'ncaa', 'playoff', 'card_playoff']).optional(),
  fieldSize: z.number().int().min(1).max(40).nullable().optional(),
  line: z.object({ kind: z.enum(['advance', 'cut', 'match_play']), places: z.number().int().min(1).max(40) }).nullable().optional(),
  substitutions: z.boolean().optional(),
  lockMinutes: z.number().int().min(0).max(1440).optional(),
  resultsUrl: z.string().url().startsWith('https://').nullable().optional(),
  host: z.string().max(120).nullable().optional(),
  rounds: z.array(roundInput).min(1).max(6),
});
export type TourEventInput = z.infer<typeof eventInput>;

const createInput = eventInput.extend({
  fromEventId: uuid.nullable().optional(),
  fieldTeams: z.array(z.object({ name: z.string().trim().min(1).max(80), sameDivision: z.boolean().optional(), bTeam: z.boolean().optional() })).max(40).optional(),
  adviceGivers: z.array(uuid).max(4).optional(),
});
export type TourCreateInput = z.infer<typeof createInput>;

/** The RPC payload (snake case, as 100200 reads it); only the keys the input set, so an edit leaves the rest alone. */
function payloadOf(i: Partial<TourEventInput>): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  const set = (k: string, v: unknown) => {
    if (v !== undefined) p[k] = v;
  };
  set('name', i.name);
  set('start_date', i.startDate);
  set('end_date', i.endDate);
  set('course_id', i.courseId);
  set('format', i.format);
  set('players_per_team', i.playersPerTeam);
  set('counting', i.counting);
  set('holes_per_round', i.holesPerRound);
  set('event_kind', i.kind);
  set('tiebreak', i.tiebreak);
  set('field_size', i.fieldSize);
  if (i.line !== undefined) {
    p.line_kind = i.line?.kind ?? null;
    p.line_value = i.line?.places ?? null;
  }
  set('substitutions', i.substitutions);
  set('lock_minutes', i.lockMinutes);
  set('results_url', i.resultsUrl);
  set('host', i.host);
  if (i.rounds) p.rounds = i.rounds.map((r) => ({ ...(r.id ? { id: r.id } : {}), date: r.date, course_id: r.courseId ?? null, tee_id: r.teeId ?? null, start_type: r.startType ?? 'tee_times', first_tee_at: r.firstTeeAt ?? null }));
  return p;
}

// ── The RPC actions ─────────────────────────────────────────────────────────────────────────────────────────────

async function createTournamentImpl(input: TourCreateInput): Promise<ActionResult<{ id: string }>> {
  const parsed = createInput.safeParse(input);
  if (!parsed.success) return refuse('invalid');
  const i = parsed.data;
  if (anyObjectionableLanguage([i.name, i.host, ...(i.fieldTeams ?? []).map((t) => t.name)])) return refuse('language');
  return asCoach((c) =>
    rpc(
      c,
      'createTournament',
      'golf_tournament_create',
      {
        p_payload: {
          ...payloadOf(i),
          team_id: c.teamId,
          from_event_id: i.fromEventId ?? null,
          field_teams: (i.fieldTeams ?? []).map((f) => ({ name: f.name, same_division: f.sameDivision ?? true, is_b_team: f.bTeam ?? false })),
          advice_givers: i.adviceGivers ?? [],
        },
      },
      (d) => ({ id: String(d) }),
    ),
  );
}

async function updateTournamentImpl(id: string, input: Partial<TourEventInput>, version: number): Promise<ActionResult<{ version: number }>> {
  const parsed = eventInput.partial().safeParse(input);
  if (!uuid.safeParse(id).success || !parsed.success || !Number.isInteger(version)) return refuse('invalid');
  if (anyObjectionableLanguage([parsed.data.name, parsed.data.host])) return refuse('language');
  return asCoach((c) => rpc(c, 'updateTournament', 'golf_tournament_update', { p_id: id, p_payload: payloadOf(parsed.data), p_version: version }, (d) => ({ version: Number(d) })));
}

async function deleteTournamentImpl(id: string, unlink = false): Promise<ActionResult<null>> {
  if (!uuid.safeParse(id).success) return refuse('invalid');
  return asCoach((c) => rpc(c, 'deleteTournament', 'golf_tournament_delete', { p_id: id, p_unlink: unlink === true }, () => null));
}

const entriesInput = z
  .array(
    z.object({
      playerId: uuid,
      role: z.enum(['lineup', 'alternate', 'individual']),
      slot: z.number().int().min(1).max(9).nullable().optional(),
      reasoning: z.string().max(500).optional(),
      // F-05: 'B' for a B-team player (an individual with a spot, or the B alternate). Left out, the entry is the A squad.
      squad: z.enum(['A', 'B']).optional(),
    }),
  )
  .max(20)
  .refine((es) => es.every((e) => e.squad !== 'B' || e.role !== 'lineup'), 'a B-team player is never in the lineup');
export type TourEntriesInput = z.infer<typeof entriesInput>;

/** The squad column (held migration 20261116091000), read as RLS answers: false while it is missing. */
async function hasSquad(c: Coach, id: string): Promise<boolean | 'failed'> {
  const { error } = await tourTable(c.supabase, 'golf_tournament_entries').select('squad' as never).eq('tournament_id', id).limit(1);
  if (!error) return true;
  return isMissingSchemaError(error) ? false : 'failed';
}

async function setTournamentEntriesImpl(id: string, entries: TourEntriesInput, version: number | null): Promise<ActionResult<{ version: number }>> {
  const parsed = entriesInput.safeParse(entries);
  if (!uuid.safeParse(id).success || !parsed.success) return refuse('invalid');
  const anyB = parsed.data.some((e) => e.squad === 'B');
  const rows = parsed.data.map((e) => {
    const b = e.squad === 'B';
    // An A entry keeps a spot only in the lineup; a B player keeps their spot as their order on the B team.
    const slot = e.role === 'lineup' || (b && e.role === 'individual') ? (e.slot ?? null) : null;
    return { player_id: e.playerId, role: e.role, slot, ...(b ? { squad: 'B' } : {}), ...(e.reasoning !== undefined ? { reasoning: e.reasoning } : {}) };
  });
  return asCoach(async (c) => {
    // Before the held migration the old function ignores "squad" and would save a B player as an A individual: refuse.
    if (anyB) {
      const has = await hasSquad(c, id);
      if (has === 'failed') return refuse('failed');
      if (!has) return refuse('b_team_unavailable');
    }
    return rpc(c, 'setTournamentEntries', 'golf_tournament_set_entries', { p_id: id, p_entries: rows, p_version: version }, (d) => ({ version: Number(d) }));
  });
}

async function lockTournamentLineupImpl(id: string): Promise<ActionResult<{ lockedAt: string }>> {
  if (!uuid.safeParse(id).success) return refuse('invalid');
  return asCoach((c) => rpc(c, 'lockTournamentLineup', 'golf_tournament_lock_lineup', { p_id: id }, (d) => ({ lockedAt: String(d) })));
}

async function substituteTournamentPlayerImpl(roundEventId: string, outId: string, inId: string): Promise<ActionResult<null>> {
  if (![roundEventId, outId, inId].every((x) => uuid.safeParse(x).success)) return refuse('invalid');
  return asCoach((c) => rpc(c, 'substituteTournamentPlayer', 'golf_tournament_substitute', { p_round_event_id: roundEventId, p_out: outId, p_in: inId }, () => null));
}

const roundStatus = z.enum(['live', 'suspended_weather', 'suspended_other', 'final', 'cancelled']);
export type TourRoundStatusInput = z.infer<typeof roundStatus>;

async function setTournamentRoundStatusImpl(roundEventId: string, status: TourRoundStatusInput, reason: string | null = null): Promise<ActionResult<null>> {
  if (!uuid.safeParse(roundEventId).success || !roundStatus.safeParse(status).success || (reason != null && reason.length > 280)) return refuse('invalid');
  if (anyObjectionableLanguage([reason])) return refuse('language');
  return asCoach((c) => rpc(c, 'setTournamentRoundStatus', 'golf_tournament_set_round_status', { p_round_event_id: roundEventId, p_status: status, p_reason: reason }, () => null));
}

async function markTournamentImpl(id: string, state: 'official' | 'reopened', reason: string | null = null): Promise<ActionResult<null>> {
  if (!uuid.safeParse(id).success || (state !== 'official' && state !== 'reopened') || (reason != null && reason.length > 280)) return refuse('invalid');
  if (anyObjectionableLanguage([reason])) return refuse('language');
  return asCoach((c) => rpc(c, 'markTournament', 'golf_tournament_mark', { p_id: id, p_state: state, p_reason: reason }, () => null));
}

/** Who the publish told, so the page and CoachHelm's receipt say what is true: nobody when no place changed. */
export type LineupTold = 'team' | 'changed' | 'unchanged' | 'later';
/** `version`: the event's version just before and just after the publish, null when it couldn't be read. */
export type TourPublished = { publishedAt: string; told: LineupTold; version: { was: number; now: number } | null };
/** Read before the publish: with any of it missing the lineup is not published, so pressing again still tells everyone it should. */
interface LineupReaders {
  /** Each active player's sign-in id (null with no account). A test player is left out, as on the roster CoachHelm's card counts. */
  accounts: Map<string, string | null>;
  /** The lineup about to be published. */
  seats: LineupSeat[];
}

async function publishTournamentLineupImpl(id: string, at: string | null = null): Promise<ActionResult<TourPublished>> {
  if (!uuid.safeParse(id).success || (at != null && !instant.safeParse(at).success)) return refuse('invalid');
  return asCoach(async (c) => {
    const before = await tourTable(c.supabase, 'golf_tournaments').select('team_id, name, lineup_published_at, lineup_published_entries, version').eq('id', id).maybeSingle();
    if (before.error) return refused('publishTournamentLineup', before.error);
    if (!before.data) return refuse('not_found');
    const prior = before.data as { team_id: string; name: string; version?: number } & LineupPublished;
    // A scheduled reveal (a time later than now) tells nobody now: the players can't see it yet.
    const readers = at == null || Date.parse(at) <= Date.now() ? await lineupReaders(c, id, prior.team_id) : null;
    if (readers && !readers.success) return readers;
    // The RPC refuses `not_coach` unless this person coaches the event's own team, so nobody is told before that check passes.
    const res = await rpc(c, 'publishTournamentLineup', 'golf_tournament_publish', { p_id: id, p_at: at }, (d) => ({ publishedAt: String(d) }));
    if (!res.success) return res;
    const version = await versionLeft(c, id, prior.version);
    const told = readers?.data ? await tellLineup(c, id, prior, readers.data) : 'later';
    return { success: true, data: { ...res.data, told, version } };
  });
}

/** Publishing raises the version too: the open lineup takes it, or its next save would read as someone else's change. */
async function versionLeft(c: Coach, id: string, was: number | undefined): Promise<TourPublished['version']> {
  if (was == null) return null;
  const after = await tourTable(c.supabase, 'golf_tournaments').select('version').eq('id', id).maybeSingle();
  const now = (after.data as { version?: number } | null)?.version;
  return after.error || now == null ? null : { was, now };
}

/**
 * The event's own team, never the team the coach has open: a page left open can belong to their other one. Everyone active
 * on it, on the lineup or left off it: a player left off otherwise hears nothing and has to guess (TRN-C38).
 */
async function lineupReaders(c: Coach, id: string, teamId: string): Promise<ActionResult<LineupReaders>> {
  const [members, entries] = await Promise.all([
    c.supabase.from('golf_team_members').select('player_id').eq('team_id', teamId).eq('status', 'active'),
    tourTable(c.supabase, 'golf_tournament_entries').select('player_id, role, slot').eq('tournament_id', id),
  ]);
  const unread = members.error ?? entries.error;
  if (unread) return rosterUnread(unread);
  const playerIds = (members.data ?? []).map((m) => m.player_id).filter((p): p is string => !!p);
  const accounts = new Map<string, string | null>();
  if (playerIds.length) {
    const players = await c.supabase.from('golf_players').select('id, user_id, is_test').in('id', playerIds);
    if (players.error) return rosterUnread(players.error);
    for (const p of players.data ?? []) if (p.is_test !== true) accounts.set(p.id, p.user_id);
  }
  return { success: true, data: { accounts, seats: (entries.data ?? []) as LineupSeat[] } };
}

/** Nothing was published, in words that say why ("It didn’t save" would be about the lineup, which did). */
async function rosterUnread(error: Parameters<typeof refused>[1]): Promise<ActionResult<LineupReaders>> {
  const res = await refused<LineupReaders>('publishTournamentLineup', error);
  return res.success ? res : { ...res, error: 'The roster couldn’t be read. Try again.' };
}

async function tellLineup(c: Coach, id: string, prior: { name: string } & LineupPublished, readers: LineupReaders): Promise<LineupTold> {
  const { first, changed } = lineupAudience(prior, await publishedNow(c, id, prior, readers.seats));
  if (changed?.length === 0) return 'unchanged';
  const userIds = [...readers.accounts].filter(([player]) => !changed || changed.includes(player)).map(([, user]) => user).filter((u): u is string => !!u);
  after(() => fanOutTournamentLineup(id, [...new Set(userIds)], prior.name, first));
  return changed ? 'changed' : 'team';
}

/** The lineup the publish itself stored, so an edit saved in between counts as it was published. If that can't be read, the one read just before. */
async function publishedNow(c: Coach, id: string, prior: LineupPublished, seats: LineupSeat[]): Promise<LineupSeat[]> {
  if (!lineupAudience(prior, seats).changed) return seats;
  const now = await tourTable(c.supabase, 'golf_tournaments').select('lineup_published_entries').eq('id', id).maybeSingle();
  if (now.error) await logServerError(`[tournaments] publish notice: published lineup read failed: ${describeError(now.error)}`, { action: 'publishTournamentLineup', featureArea: 'calendar_events' }, 'warning');
  return publishedSeats((now.data as LineupPublished | null)?.lineup_published_entries) ?? seats;
}

// ── Plain writes the 100100 policies allow a coach ──────────────────────────────────────────────────────────────

/**
 * A score belongs to a player who plays the round: in the round's lineup snapshot once it is locked, else in the
 * entries (lineup or individual, never the alternate). The event's team math reads exactly that set, so a row for
 * anyone else would be saved and never shown: refused as not_in_lineup instead.
 */
async function playsRound(c: Coach, action: string, roundEventId: string, playerId: string): Promise<ActionResult<null> | null> {
  const round = await tourTable(c.supabase, 'golf_tournament_rounds').select('tournament_id').eq('round_event_id', roundEventId).maybeSingle();
  if (round.error) return refused(action, round.error);
  if (!round.data) return refuse('not_found');
  const [snap, entries] = await Promise.all([
    tourTable(c.supabase, 'golf_tournament_round_lineups').select('player_id, role').eq('round_event_id', roundEventId),
    tourTable(c.supabase, 'golf_tournament_entries').select('player_id, role').eq('tournament_id', (round.data as { tournament_id: string }).tournament_id),
  ]);
  if (snap.error) return refused(action, snap.error);
  if (entries.error) return refused(action, entries.error);
  const rows = ((snap.data as Array<{ player_id: string; role: string }> | null)?.length ? snap.data : entries.data) as Array<{ player_id: string; role: string }> | null;
  return (rows ?? []).some((r) => r.player_id === playerId && r.role !== 'alternate') ? null : refuse('not_in_lineup');
}

/** What a player's score row holds now, for the coach to compare with what their screen showed. */
export type TourScoreNow = { total: number | null; status: 'ok' | 'wd' | 'dq' | 'dq_pending'; roundId: string | null };
/** A score write that was refused because something is already there carries it (`now`), so the screen can ask. */
export type TourScoreResult = ActionResult<null> | { success: false; error: string; code: 'score_changed' | 'score_linked' | 'score_exists'; now: TourScoreNow };

const scoreRefusal = (code: 'score_changed' | 'score_linked' | 'score_exists', now: TourScoreNow): TourScoreResult => ({ success: false, error: TOUR_REFUSAL_COPY[code], code, now });

/** The player's saved row for the round, or null; a linked round's total is its own card's. */
async function scoreNow(c: Coach, roundEventId: string, playerId: string): Promise<{ row: TourScoreNow | null } | { error: { code?: string | null; message?: string | null } }> {
  const saved = await tourTable(c.supabase, 'golf_tournament_player_rounds').select('round_id, entered_total, status').eq('round_event_id', roundEventId).eq('player_id', playerId).maybeSingle();
  if (saved.error) return { error: saved.error };
  if (!saved.data) return { row: null };
  const r = saved.data as { round_id: string | null; entered_total: number | null; status: TourScoreNow['status'] };
  if (!r.round_id) return { row: { total: r.entered_total, status: r.status, roundId: null } };
  const card = await c.supabase.from('golf_rounds').select('total_score, status').eq('id', r.round_id).maybeSingle();
  if (card.error) return { error: card.error };
  return { row: { total: card.data?.status === 'completed' ? card.data.total_score : null, status: r.status, roundId: r.round_id } };
}

/**
 * Writes only the given columns onto the player's row, and only while it still holds what was read: a save that landed
 * in between is never written over (the answer is that newer score instead). Null when it saved.
 */
async function writeScoreRow(
  c: Coach,
  action: string,
  key: { roundEventId: string; playerId: string },
  was: TourScoreNow | null,
  patch: Partial<TourPlayerRoundRow & { updated_by: string | null }>,
): Promise<TourScoreResult | null> {
  if (was) {
    let q = tourTable(c.supabase, 'golf_tournament_player_rounds').update(patch).eq('round_event_id', key.roundEventId).eq('player_id', key.playerId).eq('status', was.status);
    q = was.roundId ? q.eq('round_id', was.roundId) : q.is('round_id', null);
    if (!was.roundId) q = was.total != null ? q.eq('entered_total', was.total) : q.is('entered_total', null);
    const { data, error } = await q.select('player_id');
    if (error) return refused(action, error);
    if (data?.length) return null;
  } else {
    const { error } = await tourTable(c.supabase, 'golf_tournament_player_rounds').insert({ round_event_id: key.roundEventId, team_id: c.teamId, player_id: key.playerId, ...patch });
    if (!error) return null;
    if (error.code !== '23505') return refused(action, error);
  }
  return movedOn(c, action, key);
}

/** The refusal for a row that changed between the read and the write: what it says now. */
async function movedOn(c: Coach, action: string, key: { roundEventId: string; playerId: string }): Promise<TourScoreResult> {
  const now = await scoreNow(c, key.roundEventId, key.playerId);
  if ('error' in now) return refused(action, now.error);
  return scoreRefusal('score_changed', now.row ?? { total: null, status: 'ok', roundId: null });
}

/** Takes the player's row off, on the same terms as `writeScoreRow`: only while it still holds what was read. */
async function clearScoreRow(c: Coach, action: string, key: { roundEventId: string; playerId: string }, was: TourScoreNow | null): Promise<TourScoreResult | null> {
  if (!was) return null;
  let q = tourTable(c.supabase, 'golf_tournament_player_rounds').delete().eq('round_event_id', key.roundEventId).eq('player_id', key.playerId).eq('status', was.status);
  q = was.roundId ? q.eq('round_id', was.roundId) : q.is('round_id', null);
  if (!was.roundId) q = was.total != null ? q.eq('entered_total', was.total) : q.is('entered_total', null);
  const { data, error } = await q.select('player_id');
  if (error) return refused(action, error);
  return data?.length ? null : movedOn(c, action, key);
}

/**
 * Links a player's GolfHelm round to a tournament round (the golf_rounds row itself is never changed, D-82). A score
 * already there is never written over unasked: it comes back as `score_exists` with what is saved, and `replace` is the
 * coach's yes. A nine-hole round never fills an 18-hole round, or the other way round.
 */
async function linkTournamentRoundImpl(roundEventId: string, playerId: string, roundId: string, replace = false): Promise<TourScoreResult> {
  if (![roundEventId, playerId, roundId].every((x) => uuid.safeParse(x).success) || typeof replace !== 'boolean') return refuse('invalid');
  return asCoach<null, TourScoreResult>(async (c) => {
    const plays = await playsRound(c, 'linkTournamentRound', roundEventId, playerId);
    if (plays) return plays;
    // The GolfHelm round must be this player's own (audit 2026-12-01 bug 11).
    const owner = await c.supabase.from('golf_rounds').select('player_id, holes_played').eq('id', roundId).maybeSingle();
    if (owner.error) return refused('linkTournamentRound', owner.error);
    if (!owner.data) return refuse('not_found');
    if (owner.data.player_id !== playerId) return refuse('not_their_round');
    const length = await roundLength(c, roundEventId);
    if (length === 'failed') return refuse('failed');
    // Only a card of plainly the other length: a withdrawal's 12 holes still belong to an 18-hole round.
    const holes = owner.data.holes_played;
    if (holes != null && (length === 9 ? holes > 9 : holes === 9)) return refuse('wrong_holes');
    const now = await scoreNow(c, roundEventId, playerId);
    if ('error' in now) return refused('linkTournamentRound', now.error);
    const other = now.row && now.row.roundId !== roundId && (now.row.roundId != null || now.row.total != null);
    if (other && !replace) return scoreRefusal('score_exists', now.row!);
    const failed = await writeScoreRow(c, 'linkTournamentRound', { roundEventId, playerId }, now.row, { round_id: roundId, entered_total: null, entered_front: null, entered_back: null, link_source: 'coach' });
    if (failed) return failed;
    revalidatePath(ROUTE, 'layout');
    return { success: true, data: null };
  });
}

/** How many holes a tournament round is played over. */
async function roundLength(c: Coach, roundEventId: string): Promise<9 | 18 | 'failed'> {
  const round = await tourTable(c.supabase, 'golf_tournament_rounds').select('tournament_id').eq('round_event_id', roundEventId).maybeSingle();
  if (round.error || !round.data) return 'failed';
  const tour = await tourTable(c.supabase, 'golf_tournaments').select('holes_per_round').eq('id', (round.data as { tournament_id: string }).tournament_id).maybeSingle();
  if (tour.error || !tour.data) return 'failed';
  return (tour.data as { holes_per_round: number }).holes_per_round === 9 ? 9 : 18;
}

const scoreInput = z.object({
  total: z.number().int().min(20).max(200).nullable().optional(),
  front: z.number().int().min(10).max(100).nullable().optional(),
  back: z.number().int().min(10).max(100).nullable().optional(),
  status: z.enum(['ok', 'wd', 'dq', 'dq_pending']).optional(),
  wdAfterHole: z.number().int().min(0).max(18).nullable().optional(),
  note: z.string().max(280).nullable().optional(),
});
export type TourScoreInput = z.infer<typeof scoreInput>;

const scoreOptions = z.object({
  /** What the coach's sheet showed when it opened (null: no score yet). A row that says otherwise now is refused. */
  seen: z.object({ total: z.number().int().nullable(), status: z.enum(['ok', 'wd', 'dq', 'dq_pending']), roundId: uuid.nullable() }).nullable().optional(),
  /** The coach's yes to a typed total in place of the linked GolfHelm round. */
  replaceLinked: z.boolean().optional(),
  /** Takes the score, its link and its note off the round. The GolfHelm round itself is kept. */
  clear: z.boolean().optional(),
  /** With `clear`: leaves the note as it is (taking back a link, which never wrote one). */
  keepNote: z.boolean().optional(),
});
export type TourScoreOptions = z.infer<typeof scoreOptions>;

/** A row that holds nothing reads the same as no row. */
const sameScore = (a: TourScoreNow | null, b: TourScoreNow | null) => (a?.total ?? null) === (b?.total ?? null) && (a?.status ?? 'ok') === (b?.status ?? 'ok') && (a?.roundId ?? null) === (b?.roundId ?? null);

/**
 * Enters, corrects or clears a player's score for a round. Only the fields given are written: a status or a note alone
 * leaves the total, the nines and the linked GolfHelm round as they are. A typed total over a linked round takes its
 * place only on `replaceLinked` (one source, D-82).
 */
async function enterTournamentScoreImpl(roundEventId: string, playerId: string, score: TourScoreInput, options: TourScoreOptions = {}): Promise<TourScoreResult> {
  const parsed = scoreInput.safeParse(score);
  const opts = scoreOptions.safeParse(options);
  if (![roundEventId, playerId].every((x) => uuid.safeParse(x).success) || !parsed.success || !opts.success) return refuse('invalid');
  const s = parsed.data;
  if (anyObjectionableLanguage([s.note])) return refuse('language');
  const { seen, replaceLinked, clear, keepNote } = opts.data;
  return asCoach<null, TourScoreResult>(async (c) => {
    const plays = await playsRound(c, 'enterTournamentScore', roundEventId, playerId);
    if (plays) return plays;
    const now = await scoreNow(c, roundEventId, playerId);
    if ('error' in now) return refused('enterTournamentScore', now.error);
    // A linked card's own total moves as it is played: only a different source or status is someone else's change.
    if (seen !== undefined && !sameScore(now.row?.roundId ? { ...now.row, total: null } : now.row, seen?.roundId ? { ...seen, total: null } : seen)) {
      return scoreRefusal('score_changed', now.row ?? { total: null, status: 'ok', roundId: null });
    }
    const figures = [s.total, s.front, s.back].some((n) => n != null);
    if (now.row?.roundId && figures && !clear && !replaceLinked) return scoreRefusal('score_linked', now.row);
    // The link goes only for a total: nines alone would leave the player with no score.
    if (now.row?.roundId && figures && !clear && s.total == null) return refuse('invalid');
    const {
      data: { user },
    } = await c.supabase.auth.getUser();
    const by = user?.id ?? null;
    if (clear) {
      const failed = await clearScoreRow(c, 'enterTournamentScore', { roundEventId, playerId }, now.row);
      if (failed) return failed;
    } else {
      const patch: Partial<TourPlayerRoundRow & { updated_by: string | null }> = {
        ...(s.total !== undefined ? { entered_total: s.total } : {}),
        ...(s.front !== undefined ? { entered_front: s.front } : {}),
        ...(s.back !== undefined ? { entered_back: s.back } : {}),
        ...(s.status !== undefined ? { status: s.status } : {}),
        ...(s.wdAfterHole !== undefined ? { wd_after_hole: s.wdAfterHole } : {}),
        ...(now.row?.roundId && figures ? { round_id: null, link_source: null } : {}),
      };
      if (Object.keys(patch).length) {
        const failed = await writeScoreRow(c, 'enterTournamentScore', { roundEventId, playerId }, now.row, { ...patch, updated_by: by });
        if (failed) return failed;
      }
    }
    // The reason (a WD or DQ note) is coach-only: its own table, never the row teammates can read (audit bug 6).
    // Left out (undefined), the note stays as it is; null or blank clears it, and so does clearing the score.
    const typed = clear ? (keepNote ? undefined : null) : s.note;
    const note = typed?.trim() || null;
    const noteWrite = typed === undefined
      ? { error: null }
      : note
      ? await tourTable(c.supabase, 'golf_tournament_score_notes').upsert({ round_event_id: roundEventId, team_id: c.teamId, player_id: playerId, note, updated_by: by }, { onConflict: 'round_event_id,player_id' })
      : await tourTable(c.supabase, 'golf_tournament_score_notes').delete().eq('round_event_id', roundEventId).eq('player_id', playerId);
    if (noteWrite.error) return refused('enterTournamentScore', noteWrite.error);
    revalidatePath(ROUTE, 'layout');
    return { success: true, data: null };
  });
}

/** "Not a tournament round": the link inbox stops offering it (remembered per team). */
async function dismissTournamentLinkImpl(roundId: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(roundId).success) return refuse('invalid');
  return asCoach(async (c) => {
    const {
      data: { user },
    } = await c.supabase.auth.getUser();
    const { error } = await tourTable(c.supabase, 'golf_tournament_link_dismissals').upsert(
      { team_id: c.teamId, round_id: roundId, dismissed_by: user?.id ?? null },
      { onConflict: 'team_id,round_id', ignoreDuplicates: true },
    );
    if (error) return refused('dismissTournamentLink', error);
    revalidatePath(`${ROUTE}/links`);
    return { success: true, data: null };
  });
}

/**
 * The way back from "Not a tournament round": the team's own dismissal of that round is taken off, so the link inbox offers
 * it again. Nothing of the player's round is touched, and a round nobody dismissed is left as it is.
 */
async function restoreTournamentLinkImpl(roundId: string): Promise<ActionResult<null>> {
  if (!uuid.safeParse(roundId).success) return refuse('invalid');
  return asCoach(async (c) => {
    const { error } = await tourTable(c.supabase, 'golf_tournament_link_dismissals').delete().eq('team_id', c.teamId).eq('round_id', roundId);
    if (error) return refused('restoreTournamentLink', error);
    revalidatePath(`${ROUTE}/links`);
    return { success: true, data: null };
  });
}

const reviewInput = z.object({ observation: z.string().max(4000).nullable(), hypothesis: z.string().max(4000).nullable() });
export type TourReviewInput = z.infer<typeof reviewInput>;

/** The coach-only review (D-85): never readable by a player. */
async function saveTournamentReviewImpl(id: string, review: TourReviewInput): Promise<ActionResult<null>> {
  const parsed = reviewInput.safeParse(review);
  if (!uuid.safeParse(id).success || !parsed.success) return refuse('invalid');
  if (anyObjectionableLanguage([parsed.data.observation, parsed.data.hypothesis])) return refuse('language');
  return asCoach(async (c) => {
    const {
      data: { user },
    } = await c.supabase.auth.getUser();
    const { error } = await tourTable(c.supabase, 'golf_tournament_reviews').upsert(
      { tournament_id: id, team_id: c.teamId, observation: parsed.data.observation, hypothesis: parsed.data.hypothesis, updated_by: user?.id ?? null },
      { onConflict: 'tournament_id' },
    );
    if (error) return refused('saveTournamentReview', error);
    revalidatePath(ROUTE, 'layout');
    return { success: true, data: null };
  });
}

const fieldInput = z.object({
  /** Our own row: the host's place for us (our totals come from our own scores). */
  us: z.object({ place: z.number().int().min(1).max(40).nullable(), tied: z.boolean() }),
  teams: z
    .array(
      z.object({
        id: uuid.nullable(),
        name: z.string().trim().min(1).max(80),
        /** Team total per round, by round number order; null for a round not entered. */
        rounds: z.array(z.number().int().min(60).max(800).nullable()).max(6),
        place: z.number().int().min(1).max(40).nullable(),
        tied: z.boolean(),
      }),
    )
    .max(40),
});
export type TourFieldInput = z.infer<typeof fieldInput>;

/**
 * "Add the field" (audit 2026-12-01 bug 3, T9): the other teams, their round totals and the host's places, typed by the
 * coach when there is no results file. The list sent is the whole field: an opponent left out is removed with its totals.
 * Refused once the results are official.
 */
async function saveTournamentFieldImpl(id: string, field: TourFieldInput): Promise<ActionResult<null>> {
  const parsed = fieldInput.safeParse(field);
  if (!uuid.safeParse(id).success || !parsed.success) return refuse('invalid');
  const f = parsed.data;
  return asCoach(async (c) => {
    const tour = await tourTable(c.supabase, 'golf_tournaments').select('team_id, official_at, rounds_count').eq('id', id).maybeSingle();
    if (tour.error) return refused('saveTournamentField', tour.error);
    const t = tour.data as { team_id: string; official_at: string | null; rounds_count: number } | null;
    if (!t || t.team_id !== c.teamId) return refuse('not_found');
    if (t.official_at) return refuse('official');
    if (f.teams.some((x) => x.rounds.length > t.rounds_count)) return refuse('invalid');
    const existing = await tourTable(c.supabase, 'golf_tournament_field_teams').select('id, name, is_us').eq('tournament_id', id);
    if (existing.error) return refused('saveTournamentField', existing.error);
    const rows = (existing.data as Array<{ id: string; name: string; is_us: boolean }> | null) ?? [];
    // Players see these names. The whole field is sent on every save, so only a new or changed name is checked: one that
    // is already there (from a results file, say) doesn't stop a place or a total from being saved.
    const named = new Map(rows.map((r) => [r.id, r.name]));
    if (anyObjectionableLanguage(f.teams.filter((x) => x.id == null || named.get(x.id) !== x.name).map((x) => x.name))) return refuse('language');
    const us = rows.find((r) => r.is_us);
    const theirs = new Set(rows.filter((r) => !r.is_us).map((r) => r.id));
    if (f.teams.some((x) => x.id != null && !theirs.has(x.id))) return refuse('not_found');

    if (us) {
      const u = await tourTable(c.supabase, 'golf_tournament_field_teams').update({ final_place: f.us.place, final_place_tied: f.us.place != null && f.us.tied }).eq('id', us.id);
      if (u.error) return refused('saveTournamentField', u.error);
    }
    const keep = new Set(f.teams.map((x) => x.id).filter((x): x is string => !!x));
    const gone = [...theirs].filter((x) => !keep.has(x));
    if (gone.length) {
      const d = await tourTable(c.supabase, 'golf_tournament_field_teams').delete().in('id', gone);
      if (d.error) return refused('saveTournamentField', d.error);
    }
    for (const x of f.teams) {
      const values = { name: x.name, final_place: x.place, final_place_tied: x.place != null && x.tied };
      let teamRowId = x.id;
      if (teamRowId) {
        const u = await tourTable(c.supabase, 'golf_tournament_field_teams').update(values).eq('id', teamRowId);
        if (u.error) return refused('saveTournamentField', u.error);
      } else {
        const ins = await tourTable(c.supabase, 'golf_tournament_field_teams').insert({ ...values, tournament_id: id, team_id: c.teamId, is_us: false }).select('id').single();
        if (ins.error || !ins.data) return refused('saveTournamentField', ins.error ?? {});
        teamRowId = (ins.data as { id: string }).id;
      }
      const totals = x.rounds.map((total, i) => ({ field_team_id: teamRowId!, team_id: c.teamId, round_number: i + 1, total }));
      const set = totals.filter((r) => r.total != null);
      const cleared = totals.filter((r) => r.total == null).map((r) => r.round_number);
      if (set.length) {
        const w = await tourTable(c.supabase, 'golf_tournament_field_scores').upsert(set, { onConflict: 'field_team_id,round_number' });
        if (w.error) return refused('saveTournamentField', w.error);
      }
      const beyond = Array.from({ length: t.rounds_count }, (_, i) => i + 1).filter((n) => n > x.rounds.length);
      if (cleared.length || beyond.length) {
        const d = await tourTable(c.supabase, 'golf_tournament_field_scores').delete().eq('field_team_id', teamRowId!).in('round_number', [...cleared, ...beyond]);
        if (d.error) return refused('saveTournamentField', d.error);
      }
    }
    revalidatePath(ROUTE, 'layout');
    return { success: true, data: null };
  });
}

// ── Exports (each observed; refusals are expected answers, so only thrown errors and `failed` are reported) ────

const observedCreate = withAdminObserved('createTournament', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, createTournamentImpl);
export async function createTournament(input: TourCreateInput) {
  return observedCreate(input);
}
const observedUpdate = withAdminObserved('updateTournament', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, updateTournamentImpl);
export async function updateTournament(id: string, input: Partial<TourEventInput>, version: number) {
  return observedUpdate(id, input, version);
}
const observedDelete = withAdminObserved('deleteTournament', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, deleteTournamentImpl);
export async function deleteTournament(id: string, unlink = false) {
  return observedDelete(id, unlink);
}
const observedEntries = withAdminObserved('setTournamentEntries', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, setTournamentEntriesImpl);
export async function setTournamentEntries(id: string, entries: TourEntriesInput, version: number | null) {
  return observedEntries(id, entries, version);
}
const observedLock = withAdminObserved('lockTournamentLineup', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, lockTournamentLineupImpl);
export async function lockTournamentLineup(id: string) {
  return observedLock(id);
}
const observedSubstitute = withAdminObserved('substituteTournamentPlayer', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, substituteTournamentPlayerImpl);
export async function substituteTournamentPlayer(roundEventId: string, outId: string, inId: string) {
  return observedSubstitute(roundEventId, outId, inId);
}
const observedRoundStatus = withAdminObserved('setTournamentRoundStatus', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, setTournamentRoundStatusImpl);
export async function setTournamentRoundStatus(roundEventId: string, status: TourRoundStatusInput, reason: string | null = null) {
  return observedRoundStatus(roundEventId, status, reason);
}
const observedMark = withAdminObserved('markTournament', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, markTournamentImpl);
export async function markTournament(id: string, state: 'official' | 'reopened', reason: string | null = null) {
  return observedMark(id, state, reason);
}
const observedPublish = withAdminObserved('publishTournamentLineup', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, publishTournamentLineupImpl);
export async function publishTournamentLineup(id: string, at: string | null = null) {
  return observedPublish(id, at);
}
const observedLink = withAdminObserved('linkTournamentRound', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, linkTournamentRoundImpl);
export async function linkTournamentRound(roundEventId: string, playerId: string, roundId: string, replace = false) {
  return observedLink(roundEventId, playerId, roundId, replace);
}
const observedScore = withAdminObserved('enterTournamentScore', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, enterTournamentScoreImpl);
export async function enterTournamentScore(roundEventId: string, playerId: string, score: TourScoreInput, options: TourScoreOptions = {}) {
  return observedScore(roundEventId, playerId, score, options);
}
const observedDismiss = withAdminObserved('dismissTournamentLink', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, dismissTournamentLinkImpl);
export async function dismissTournamentLink(roundId: string) {
  return observedDismiss(roundId);
}
const observedRestoreLink = withAdminObserved('restoreTournamentLink', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, restoreTournamentLinkImpl);
export async function restoreTournamentLink(roundId: string) {
  return observedRestoreLink(roundId);
}
const observedReview = withAdminObserved('saveTournamentReview', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, saveTournamentReviewImpl);
export async function saveTournamentReview(id: string, review: TourReviewInput) {
  return observedReview(id, review);
}
const observedField = withAdminObserved('saveTournamentField', { sport: 'golf', feature: 'calendar_events', demoSafe: true, observeSoftFailures: false }, saveTournamentFieldImpl);
export async function saveTournamentField(id: string, field: TourFieldInput) {
  return observedField(id, field);
}
