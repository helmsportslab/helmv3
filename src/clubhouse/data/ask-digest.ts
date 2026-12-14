import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import type { DigestEventRef, DigestSources, DigestTeam } from '@/lib/coachhelm/v3/ask-digest/run';
import type { DigestEventFigures, DigestLine, DigestPlayer, DigestWindowFigures } from '@/lib/coachhelm/v3/ask-digest/types';
import { DIGEST_TABLE, isDigestTableMissing } from '@/lib/coachhelm/v3/ask-digest/store';
import type { PlayerFigures } from '@/lib/coachhelm/v3/chat/read-tools';
import { isTourSchemaMissing } from '@/lib/golf/tournament-refusals';
import { formatWith } from '../lib/dates';
import { chLogServer } from '../lib/track-server';
import { localDay, type ChAskDigest } from './coachhelm-chat-shape';
import { figuresOfWindow, filterForFigureWindow, playerFiguresOver, playerWindow, teamFiguresOver } from './player-figures';
import { isEnteredRound, loadQualifierDetail } from './qualifiers';
import { holeRounds } from './round-scope';
import { groupByPlayer, seasonStartDate, type ChRound } from './season';
import { loadRoundCache, loadSgRounds } from './stats-common';
import { loadTournamentDesk, type TourCtx } from './tournaments';
import type { ChTourDeskData } from '../screens/tournaments/types';

/**
 * CoachHelm Ask digests, the Clubhouse side (P013).
 *
 * `askDigestSources`: what the digest cron (`/api/cron/coachhelm-ask-digest`) reads, through the screens' own loaders so a digest's
 * figure is the number the screen prints (one number, one source):
 *   - a tournament's rounds, its round of the event and its swing hole: the Tournaments desk (`loadTournamentDesk`), finished when the
 *     desk calls the event complete;
 *   - a qualifier's board, its squad and places: the Qualifiers detail (`loadQualifierDetail`), finished when the coach completed it;
 *   - each player's scoring and strokes gained, over the event's rounds and over the season: Stats' calculation (`figuresOfWindow`,
 *     `playerFiguresOver`, `teamFiguresOver`) over one read of the players' rounds (`loadSgRounds`), Ask's `get_player_metrics` path.
 * The cron runs without a session, so it hands in the service-role client; every loader here takes the client it is given.
 *
 * `loadAskDigestCard`: the coach's newest digest for Ask's home, read with the coach's own session (row-level security: their rows only).
 */

type Supabase = SupabaseClient<Database>;

const SURFACE = 'ask.digest';
/** A qualifier completed recently but played long ago (an edit to an old one) is not news. */
const QUALIFIER_PLAYED_WITHIN_DAYS = 10;

function windowFigures(f: PlayerFigures | undefined): DigestWindowFigures {
  return {
    rounds: f?.rounds ?? 0,
    scoring: f?.scoring_average ?? null,
    sg: f?.sg_total ?? null,
    sgRounds: f?.sg_rounds ?? 0,
    legs: f?.legs ?? { tee: null, approach: null, around: null, putting: null },
  };
}

const firstOf = (name: string) => name.trim().split(/\s+/)[0] || name;

const dayMinus = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) - days * 86_400_000).toISOString().slice(0, 10);

/**
 * Each player's figures over the event's own rounds and over the season, and the players pooled. Null when the rounds or their stats rows
 * could not be read: no digest is written from a failed read.
 */
async function eventFigures(
  sb: Supabase,
  team: DigestTeam,
  eventStart: string,
  roundIds: Map<string, Set<string>>,
  names: Map<string, string>,
  now: Date,
): Promise<{ players: DigestPlayer[]; team: DigestEventFigures['team'] } | null> {
  const playerIds = [...roundIds.keys()];
  if (playerIds.length === 0) return { players: [], team: { event: null, season: null, players: 0 } };
  const start = seasonStartDate(now, team.timezone);
  const since = eventStart < start ? eventStart : start;
  // Team-scoped: this read is the service role's, so RLS does not keep another team's rounds out.
  const loaded = await loadSgRounds(sb, playerIds, { surface: SURFACE, since, teamId: team.id });
  if (loaded.error) return null;
  const byPlayer = groupByPlayer(loaded.rounds);
  const season = filterForFigureWindow('season');
  const eventRounds = new Map<string, ChRound[]>(playerIds.map((id) => [id, (byPlayer.get(id) ?? []).filter((r) => roundIds.get(id)!.has(r.id))]));
  const cacheIds = new Set<string>();
  for (const id of playerIds) {
    for (const r of holeRounds(playerWindow(byPlayer.get(id) ?? [], season, start))) cacheIds.add(r.id);
    for (const r of holeRounds(eventRounds.get(id) ?? [])) cacheIds.add(r.id);
  }
  const cache = await loadRoundCache(sb, [...cacheIds], SURFACE);
  if (cache.error) return null;
  const players: DigestPlayer[] = playerIds.map((id) => {
    const name = names.get(id) ?? 'A player';
    return {
      id,
      name,
      first: firstOf(name),
      event: windowFigures(figuresOfWindow(eventRounds.get(id) ?? [], cache.byRound)),
      season: windowFigures(playerFiguresOver(byPlayer.get(id) ?? [], season, start, cache.byRound)),
    };
  });
  const pooled = figuresOfWindow([...eventRounds.values()].flat(), cache.byRound);
  const seasonTeam = playerIds.length >= 2 ? teamFiguresOver(loaded.rounds, playerIds, season, start, cache.byRound) : null;
  return { players, team: { event: pooled.scoring_average, season: seasonTeam?.scoring_average ?? null, players: playerIds.length } };
}

/** The digest cron's sources, over the client it is given (the service role's, in the cron). */
export function askDigestSources(sb: Supabase): DigestSources {
  // A desk read once per event per run: finding an event finished and computing its figures read the same desk.
  const desks = new Map<string, ChTourDeskData | null>();
  const ctxOf = (team: DigestTeam, now: Date): TourCtx => ({ supabase: sb, teamId: team.id, role: 'coach', playerId: null, now: now.toISOString() });
  const desk = async (team: DigestTeam, id: string, now: Date): Promise<ChTourDeskData | null> => {
    if (!desks.has(id)) {
      const load = await loadTournamentDesk(ctxOf(team, now), id);
      desks.set(id, load.kind === 'ready' ? load.data : null);
    }
    return desks.get(id) ?? null;
  };

  return {
    async finishedEvents(team, since, now) {
      const events: DigestEventRef[] = [];
      let failed = false;
      const today = localDay(now.toISOString(), team.timezone);
      const sinceDay = localDay(since.toISOString(), team.timezone);

      const tours = await sb
        .from('golf_tournaments')
        .select('id, name, start_date, end_date, official_at')
        .eq('team_id', team.id)
        .lte('start_date', today)
        .or(`end_date.gte.${sinceDay},official_at.gte.${since.toISOString()}`)
        .limit(50);
      if (tours.error) {
        // Tournaments not set up on this database is no events, not a failure.
        if (!isTourSchemaMissing(tours.error)) {
          failed = true;
          chLogServer(SURFACE, 'tournaments', tours.error, 'coachhelm');
        }
      } else {
        for (const t of tours.data ?? []) {
          if (t.end_date > today) continue;
          const d = await desk(team, t.id, now);
          if (!d || d.event.status !== 'complete' || d.event.cancelled) continue;
          // Made official, or the end of its last day; never later than now.
          const endOfDay = Date.parse(`${t.end_date}T23:59:59Z`);
          const at = new Date(Math.min(t.official_at ? Date.parse(t.official_at) : endOfDay, now.getTime()));
          if (at < since) continue;
          events.push({ kind: 'tournament', id: t.id, name: t.name, finishedAt: at.toISOString() });
        }
      }

      const quals = await sb
        .from('golf_qualifiers')
        .select('id, name, start_date, end_date, updated_at')
        .eq('team_id', team.id)
        .eq('status', 'completed')
        .eq('is_test', false)
        .gte('updated_at', since.toISOString())
        .limit(50);
      if (quals.error) {
        failed = true;
        chLogServer(SURFACE, 'qualifiers', quals.error, 'coachhelm');
      } else {
        const played = dayMinus(sinceDay, QUALIFIER_PLAYED_WITHIN_DAYS);
        for (const q of quals.data ?? []) {
          if ((q.end_date ?? q.start_date) < played || !q.updated_at) continue;
          events.push({ kind: 'qualifier', id: q.id, name: q.name, finishedAt: q.updated_at });
        }
      }
      return { events, failed };
    },

    async figures(team, event, now) {
      if (event.kind === 'tournament') {
        const d = await desk(team, event.id, now);
        if (!d) return null;
        const ev = d.event;
        const cancelled = new Set(ev.rounds.filter((r) => r.cancelled).map((r) => r.roundEventId));
        const counted = ev.playerRounds.filter((r) => r.total != null && r.status === 'ok' && !cancelled.has(r.roundEventId));
        const names = new Map(d.players.map((p) => [p.id, p.name]));
        const roundIds = new Map<string, Set<string>>();
        for (const r of counted) if (r.roundId) roundIds.set(r.playerId, (roundIds.get(r.playerId) ?? new Set()).add(r.roundId));
        const stats = await eventFigures(sb, team, ev.startDate, roundIds, names, now);
        if (!stats) return null;
        const best = counted
          .filter((r) => r.toPar != null)
          .sort((a, b) => a.toPar! - b.toPar! || a.total! - b.total! || a.roundNumber - b.roundNumber)[0];
        const bestName = best ? (names.get(best.playerId) ?? 'A player') : null;
        return {
          kind: 'tournament',
          eventId: event.id,
          eventName: event.name,
          finishedAt: event.finishedAt,
          players: stats.players,
          team: stats.team,
          bestRound: best && bestName ? { playerId: best.playerId, name: bestName, first: firstOf(bestName), round: best.roundNumber, total: best.total!, toPar: best.toPar! } : null,
          swingHole: d.story?.swingHole ? { hole: d.story.swingHole.n, toPar: d.story.swingHole.toPar } : null,
          qualifier: null,
        };
      }

      const detail = await loadQualifierDetail({ role: 'coach', teamId: team.id, playerId: null, qualifierId: event.id }, sb);
      // The scorecards and courses stream after the board; the digest reads the board only. The promise never rejects.
      void detail?.secondary;
      if (!detail?.board) return null;
      const rows = detail.board.rows;
      const names = new Map(rows.map((r) => [r.playerId, r.name]));
      const roundIds = new Map<string, Set<string>>();
      for (const r of rows) {
        const ids = r.rounds.filter((x) => x.total != null && !isEnteredRound(x.id)).map((x) => x.id);
        if (ids.length) roundIds.set(r.playerId, new Set(ids));
      }
      const stats = await eventFigures(sb, team, detail.startDate, roundIds, names, now);
      if (!stats) return null;
      const best = rows
        .flatMap((r) => r.rounds.filter((x) => x.total != null && x.toPar != null).map((x) => ({ r, x })))
        .sort((a, b) => a.x.toPar! - b.x.toPar! || a.x.total! - b.x.total! || a.x.number - b.x.number)[0];
      const top = detail.board.topScore;
      const inside = rows.filter((r) => r.position != null && r.position <= top);
      const lastIn = inside[inside.length - 1];
      const out = rows.find((r) => r.position != null && r.position > top);
      const sameCount = (a: typeof rows[number], b: typeof rows[number]) => (a.counting ?? a.played) === (b.counting ?? b.played);
      const gap = lastIn && out && lastIn.total != null && out.total != null && sameCount(lastIn, out) ? out.total - lastIn.total : null;
      return {
        kind: 'qualifier',
        eventId: event.id,
        eventName: event.name,
        finishedAt: event.finishedAt,
        players: stats.players,
        team: stats.team,
        bestRound: best ? { playerId: best.r.playerId, name: best.r.name, first: firstOf(best.r.name), round: best.x.number, total: best.x.total!, toPar: best.x.toPar! } : null,
        swingHole: null,
        qualifier: {
          confirmed: detail.selectionState === 'selected',
          topScore: top,
          picks: detail.picks,
          inside: inside.map((r) => ({ playerId: r.playerId, first: firstOf(r.name) })),
          bubble: out && gap != null && gap > 0 ? { playerId: out.playerId, name: out.name, first: firstOf(out.name), strokes: gap } : null,
        },
      };
    },
  };
}

/** "Sun, Dec 7" in the team's zone. */
function finishedLabel(iso: string, timeZone: string): string {
  return formatWith(new Date(iso), { weekday: 'short', month: 'short', day: 'numeric', timeZone });
}

/** How long a digest stays at the top of Ask. */
const CARD_DAYS = 7;

/**
 * The coach's newest digest, finished in the last week. Null when there is none, when the table is not set up yet (the held migration),
 * or when the read failed (logged; the rest of Ask is unaffected).
 */
export async function loadAskDigestCard(sb: Supabase, coachId: string, teamId: string, timezone: string, now = new Date()): Promise<ChAskDigest | null> {
  const since = new Date(now.getTime() - CARD_DAYS * 86_400_000).toISOString();
  const { data, error } = await (sb as unknown as SupabaseClient)
    .from(DIGEST_TABLE)
    .select('id, event_kind, event_name, finished_at, lines')
    .eq('coach_id', coachId)
    // The team in view: a coach on two staffs sees the digest of the team they are looking at.
    .eq('team_id', teamId)
    .gte('finished_at', since)
    .order('finished_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) {
    if (!isDigestTableMissing(error)) chLogServer('coachhelm.ask', 'digest', error, 'coachhelm');
    return null;
  }
  const row = data as { id: string; event_kind: 'tournament' | 'qualifier'; event_name: string; finished_at: string; lines: unknown } | null;
  if (!row || !Array.isArray(row.lines)) return null;
  const lines = (row.lines as DigestLine[])
    .filter((l) => l && typeof l.id === 'string' && typeof l.text === 'string' && typeof l.question === 'string')
    .map((l) => ({ id: l.id, text: l.text, question: l.question }));
  if (lines.length === 0) return null;
  return { id: row.id, eventKind: row.event_kind, eventName: row.event_name, finishedLabel: finishedLabel(row.finished_at, timezone), lines };
}
