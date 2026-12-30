/**
 * CoachHelm Ask digests: one cron tick (`/api/cron/coachhelm-ask-digest`, hourly).
 *
 * In order, each step safe to repeat:
 *   1. Collect: digests whose wording is in a batch that has ended take the model's words, line by line where they pass the check
 *      (`wording.ts`), and the real cost replaces the reservation. A batch past 25 hours (the API's limit is 24) leaves the template.
 *   2. Write: for each team (CoachHelm on, not a test team), each tournament or qualifier that finished in the last 72 hours, and each
 *      coach on the team's staff without this event's digest, one digest with the template's words. The figures are computed once per
 *      event by the route's sources (the screens' loaders), never by the model. The unique (event_kind, event_id, coach_id) key makes a
 *      re-run write nothing twice.
 *   3. Word: the day's new digests go to the model in one Message Batch, as many as the day's cap leaves room for (each reserved at
 *      `DIGEST_RESERVE_USD`). Rows are claimed (pending, reserved) by a conditional update before the batch is created, and only the
 *      rows this run claimed are sent. Over the cap, without a key, or if the batch is refused, they keep the template.
 *   4. Push: only where the team turned it on (`golf_team_coachhelm_settings.preferences.ask_digest_push === true`, off by default),
 *      and only to a coach still on that team's staff, through the app's push path, which applies the coach's own CoachHelm push
 *      setting and quiet mode. The push names the event and a count, never a player or a figure. Pushed once: `push_sent_at` is
 *      claimed conditionally before sending, so overlapping runs cannot both send. After the wording settles or two hours after it
 *      was asked for.
 *   5. Tidy: claims left pending with no batch id for two hours settle on the template; digests older than 30 days are deleted.
 *
 * Nothing is sent to a player. Logs and the run summary carry counts and error codes only: no prompt, answer, name or figure.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import type { DigestBatchClient } from './batch';
import { selectDigestLines } from './select';
import {
  claimForWording,
  claimPush,
  coachesWithDigest,
  digestsToPush,
  digestsToWord,
  insertDigests,
  pendingDigests,
  probeDigests,
  pruneDigests,
  releaseWording,
  setWordingBatch,
  spentSince,
  sweepStaleClaims,
  updateDigest,
  type DigestRow,
  type NewDigest,
  settleWithoutModel,
} from './store';
import { DIGEST_LOOKBACK_HOURS, DIGEST_MIN_LINES, type DigestEventFigures, type DigestEventKind, type DigestLine } from './types';
import { batchCostUsd, digestBatchRequest, DIGEST_RESERVE_USD, mergeWording, parseWording, type LineRefusal } from './wording';

type Sb = SupabaseClient<Database>;

export interface DigestTeam {
  id: string;
  name: string;
  timezone: string;
}

export interface DigestEventRef {
  kind: DigestEventKind;
  id: string;
  name: string;
  finishedAt: string;
}

/** What the route binds from the Clubhouse loaders (`src/clubhouse/data/ask-digest.ts`). */
export interface DigestSources {
  finishedEvents(team: DigestTeam, since: Date, now: Date): Promise<{ events: DigestEventRef[]; failed: boolean }>;
  /** Null when the event's figures could not be read: no digest is written from a read that failed. */
  figures(team: DigestTeam, event: DigestEventRef, now: Date): Promise<DigestEventFigures | null>;
}

export interface DigestPushMessage {
  title: string;
  body: string;
  url: string;
}

export interface DigestRunDeps {
  sb: Sb;
  now: Date;
  sources: DigestSources;
  /** Null: no model (no key). Every digest keeps the template's words. */
  batch: DigestBatchClient | null;
  push(userId: string, message: DigestPushMessage): Promise<void>;
  /** The most the day's wording may cost, in dollars. */
  dailyCapUsd: number;
  /**
   * Who has said yes to CoachHelm sending their data to Anthropic (App Store Guideline 5.1.2(i)): `golf_coaches.id` and
   * `golf_players.id` → a current grant. The route binds `readCoachesAiConsent` / `readPlayersAiConsent`.
   */
  consent: {
    coaches(ids: readonly string[]): Promise<Map<string, boolean>>;
    players(ids: readonly string[]): Promise<Map<string, boolean>>;
  };
  /** Logs a fault with a code, never content. */
  fault(step: string, code: string | null): Promise<void>;
}

export interface DigestRunSummary {
  set_up: boolean;
  teams: number;
  events_finished: number;
  digests_written: number;
  skipped_thin: number;
  figures_failed: number;
  batches_collected: number;
  lines_model: number;
  lines_refused: Partial<Record<LineRefusal, number>>;
  sent_to_model: number;
  /**
   * Digests settled on the template this tick because the coach, or a player a line names, has not allowed CoachHelm to use
   * Anthropic. Each digest is counted once: it is settled, never read again.
   */
  no_consent: number;
  over_cap: number;
  pushed: number;
  errors: number;
}

export const ASK_PATH = '/golf/dashboard/coachhelm?view=ask';
/** A batch's results are complete within 24 hours; past this the request is treated as lost. */
const BATCH_GIVE_UP_MS = 25 * 3600_000;
/** A push waits this long for the model's words, then goes with the template's. */
const PUSH_WAIT_MS = 2 * 3600_000;
/** Requests per batch and per tick: far above a day's events, a bound on a bad day. */
const MAX_PER_BATCH = 100;

/** A failure with a code this file chose, safe to log. */
class StepError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}

function emptySummary(): DigestRunSummary {
  return { set_up: true, teams: 0, events_finished: 0, digests_written: 0, skipped_thin: 0, figures_failed: 0, batches_collected: 0, lines_model: 0, lines_refused: {}, sent_to_model: 0, no_consent: 0, over_cap: 0, pushed: 0, errors: 0 };
}

/** The default day's ceiling for the model's wording, in dollars. */
export const DEFAULT_DAILY_CAP_USD = 1;

/**
 * `COACHHELM_ASK_DIGEST_DAILY_USD` as a number. Unset, empty, blank, negative or not a number is the default ($1); `0` is honoured and
 * turns the model's wording off (every digest keeps the template).
 */
export function parseDailyCapUsd(raw: string | undefined): number {
  const text = raw?.trim();
  if (!text) return DEFAULT_DAILY_CAP_USD;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_DAILY_CAP_USD;
}

const dayStartUtc = (now: Date) => `${now.toISOString().slice(0, 10)}T00:00:00.000Z`;

/** The push's words: the event and a count (the lines name players; a lock screen is not the place for them). */
export function digestPushMessage(eventName: string, lines: number): DigestPushMessage {
  return { title: `${eventName}: your digest`, body: `${lines} ${lines === 1 ? 'thing' : 'things'} from the event, ready in Ask.`, url: ASK_PATH };
}

async function collect(d: DigestRunDeps, s: DigestRunSummary): Promise<boolean> {
  if (!d.batch) return true;
  const pending = await pendingDigests(d.sb);
  if (!pending.ok) {
    if (pending.missing) return false;
    s.errors += 1;
    await d.fault('collect.read', pending.code);
    return true;
  }
  const byBatch = new Map<string, DigestRow[]>();
  for (const r of pending.value) if (r.wording_batch_id) byBatch.set(r.wording_batch_id, [...(byBatch.get(r.wording_batch_id) ?? []), r]);
  const settledAt = d.now.toISOString();
  for (const [batchId, rows] of byBatch) {
    try {
      const status = await d.batch.status(batchId);
      if (status !== 'ended') {
        const oldest = Math.min(...rows.map((r) => Date.parse(r.wording_requested_at ?? settledAt)));
        if (d.now.getTime() - oldest < BATCH_GIVE_UP_MS) continue;
        for (const r of rows) await updateDigest(d.sb, r.id, { wording: 'template', wording_settled_at: settledAt });
        continue;
      }
      const byId = new Map(rows.map((r) => [r.id, r]));
      const done = new Set<string>();
      for await (const res of d.batch.results(batchId)) {
        const row = byId.get(res.custom_id);
        if (!row) continue;
        done.add(row.id);
        if (res.result.type !== 'succeeded') {
          await updateDigest(d.sb, row.id, { wording: 'template', cost_usd: 0, wording_settled_at: settledAt });
          continue;
        }
        const merged = mergeWording(row.lines, parseWording(res.result.message));
        s.lines_model += merged.used;
        for (const [k, v] of Object.entries(merged.refused)) s.lines_refused[k as LineRefusal] = (s.lines_refused[k as LineRefusal] ?? 0) + (v ?? 0);
        await updateDigest(d.sb, row.id, {
          lines: merged.lines,
          wording: merged.used > 0 ? 'model' : 'template',
          cost_usd: Math.round(batchCostUsd(res.result.message.usage) * 1e6) / 1e6,
          wording_settled_at: settledAt,
        });
      }
      for (const r of rows) if (!done.has(r.id)) await updateDigest(d.sb, r.id, { wording: 'template', cost_usd: 0, wording_settled_at: settledAt });
      s.batches_collected += 1;
    } catch {
      s.errors += 1;
      await d.fault('collect.batch', 'batch_read_failed');
    }
  }
  return true;
}

async function teamsToRead(d: DigestRunDeps): Promise<{ teams: Array<DigestTeam & { push: boolean }>; error: string | null }> {
  const { data: teams, error } = await d.sb.from('golf_teams').select('id, name, is_test').eq('is_test', false).order('id', { ascending: true }).limit(1000);
  if (error) return { teams: [], error: error.code ?? 'teams' };
  const ids = (teams ?? []).map((t) => t.id);
  if (ids.length === 0) return { teams: [], error: null };
  const settings: Array<{ team_id: string; enabled: boolean; preferences: unknown }> = [];
  // The zone Settings saves; the job reads every team, so it asks for them together.
  const zones = new Map<string, string | null>();
  for (const chunk of chunkIds(ids)) {
    const { data, error: setErr } = await d.sb.from('golf_team_coachhelm_settings').select('team_id, enabled, preferences').in('team_id', chunk);
    if (setErr) return { teams: [], error: setErr.code ?? 'settings' };
    settings.push(...(data ?? []));
    const { data: saved, error: zoneErr } = await d.sb.from('golf_team_settings').select('team_id, timezone').in('team_id', chunk);
    if (zoneErr) return { teams: [], error: zoneErr.code ?? 'timezones' };
    for (const row of saved ?? []) zones.set(row.team_id, row.timezone);
  }
  const byTeam = new Map(settings.map((r) => [r.team_id, r]));
  return {
    teams: (teams ?? [])
      // CoachHelm switched off for a team (the kill switch) means no digest either.
      .filter((t) => byTeam.get(t.id)?.enabled !== false)
      .map((t) => {
        const prefs = byTeam.get(t.id)?.preferences as Record<string, unknown> | null | undefined;
        return { id: t.id, name: t.name, timezone: getValidTimezone(zones.get(t.id)), push: prefs?.ask_digest_push === true };
      }),
    error: null,
  };
}

async function write(d: DigestRunDeps, s: DigestRunSummary, teams: DigestTeam[]): Promise<boolean> {
  const since = new Date(d.now.getTime() - DIGEST_LOOKBACK_HOURS * 3600_000);
  for (const team of teams) {
    s.teams += 1;
    try {
      const found = await d.sources.finishedEvents(team, since, d.now);
      if (found.failed) {
        s.errors += 1;
        await d.fault('events', 'events_read_failed');
      }
      if (found.events.length === 0) continue;
      const { data: staff, error: staffErr } = await d.sb.from('golf_team_coach_staff').select('coach_id').eq('team_id', team.id);
      if (staffErr) throw new StepError(staffErr.code ?? 'staff');
      const coaches = [...new Set((staff ?? []).map((r) => r.coach_id).filter((c): c is string => !!c))];
      if (coaches.length === 0) continue;
      for (const ev of found.events) {
        s.events_finished += 1;
        const have = await coachesWithDigest(d.sb, ev.kind, ev.id);
        if (!have.ok) {
          if (have.missing) return false;
          throw new StepError(have.code ?? 'digest_read');
        }
        const owed = coaches.filter((c) => !have.value.has(c));
        if (owed.length === 0) continue;
        const figures = await d.sources.figures(team, ev, d.now);
        if (!figures) {
          s.figures_failed += 1;
          continue;
        }
        const lines = selectDigestLines(figures);
        if (lines.length < DIGEST_MIN_LINES) {
          s.skipped_thin += 1;
          continue;
        }
        const rows: NewDigest[] = owed.map((coach_id) => ({
          team_id: team.id,
          coach_id,
          event_kind: ev.kind,
          event_id: ev.id,
          event_name: ev.name.slice(0, 200),
          finished_at: ev.finishedAt,
          lines,
          figures: figures as unknown as Record<string, unknown>,
          wording: 'template',
          wording_batch_id: null,
          wording_requested_at: null,
          push_sent_at: null,
          cost_usd: 0,
          created_at: d.now.toISOString(),
        }));
        const inserted = await insertDigests(d.sb, rows);
        if (!inserted.ok) {
          if (inserted.missing) return false;
          throw new StepError(inserted.code ?? 'insert');
        }
        s.digests_written += inserted.value;
      }
    } catch (err) {
      s.errors += 1;
      // A code this file chose, never a message: a loader's error text could carry a name or a figure.
      await d.fault('write', err instanceof StepError ? err.code : 'unexpected');
    }
  }
  return true;
}

/**
 * The players a digest's lines name: a line about one player carries `playerId`, the qualifier's squad line carries `playerIds`.
 * Null when a line names players this cannot list (a squad line written before `playerIds` existed): such a digest is not sent.
 */
export function namedPlayers(lines: readonly DigestLine[]): string[] | null {
  const ids = new Set<string>();
  for (const l of lines) {
    if (l.playerId) ids.add(l.playerId);
    if (l.playerIds) for (const id of l.playerIds) ids.add(id);
    else if (l.kind === 'qualifier') return null;
  }
  return [...ids];
}

/**
 * The digests the model may word: the coach the digest is for has allowed CoachHelm to use Anthropic, and so has every player
 * its lines name (the rule `composeSubjectConsented` applies to every other CoachHelm request). The rest keep the template's
 * words, which never leave Helm. Null when consent could not be read.
 */
async function consentedDigests<R extends { coach_id: string; lines: unknown }>(d: DigestRunDeps, rows: readonly R[]): Promise<R[] | null> {
  const named = new Map(rows.map((r) => [r, namedPlayers((r.lines ?? []) as DigestLine[])] as const));
  const coachIds = [...new Set(rows.map((r) => r.coach_id))];
  const playerIds = [...new Set([...named.values()].flatMap((ids) => ids ?? []))];
  try {
    const [coaches, players] = await Promise.all([d.consent.coaches(coachIds), playerIds.length > 0 ? d.consent.players(playerIds) : new Map<string, boolean>()]);
    return rows.filter((r) => {
      const ids = named.get(r);
      return ids !== null && ids !== undefined && coaches.get(r.coach_id) === true && ids.every((id) => players.get(id) === true);
    });
  } catch {
    return null;
  }
}

async function word(d: DigestRunDeps, s: DigestRunSummary): Promise<void> {
  if (!d.batch) return;
  const since = new Date(d.now.getTime() - 24 * 3600_000).toISOString();
  const [rows, spent] = await Promise.all([digestsToWord(d.sb, since, MAX_PER_BATCH), spentSince(d.sb, dayStartUtc(d.now))]);
  if (!rows.ok || !spent.ok) {
    s.errors += 1;
    await d.fault('word.read', (!rows.ok ? rows.code : null) ?? (!spent.ok ? spent.code : null));
    return;
  }
  if (rows.value.length === 0) return;
  const allowed = await consentedDigests(d, rows.value);
  if (allowed === null) {
    // Consent could not be read: nothing goes to the model this tick (fail closed); the digests keep the template for now.
    s.errors += 1;
    await d.fault('word.consent', 'consent_read_failed');
    return;
  }
  const allowedIds = new Set(allowed.map((r) => r.id));
  const heldBack = rows.value.filter((r) => !allowedIds.has(r.id)).map((r) => r.id);
  // Settled on the template for good, so they are not read again next tick (and cannot crowd out digests that may be worded).
  const settled = await settleWithoutModel(d.sb, heldBack, d.now.toISOString());
  if (!settled.ok) {
    s.errors += 1;
    await d.fault('word.settle', settled.code);
  } else s.no_consent += settled.value;
  if (allowed.length === 0) return;
  // The cap is checked against what the day has spent or reserved, then the rows are claimed. Two runs that overlap can both read the
  // same spend before either claims, so a day can go over its cap by at most one tick's room: bounded, at worst one extra day's reserve
  // (cap / DIGEST_RESERVE_USD rows), and accepted rather than serialising the cron. Neither run can claim a row the other claimed.
  const room = Math.max(0, Math.floor((d.dailyCapUsd - spent.value) / DIGEST_RESERVE_USD));
  const wanted = allowed.slice(0, room);
  s.over_cap += allowed.length - wanted.length;
  if (wanted.length === 0) return;
  const at = d.now.toISOString();
  // Claimed first (pending, reserved), sent second: a digest goes to the model only from the run that claimed it.
  const claimed = await claimForWording(d.sb, wanted.map((r) => r.id), at, DIGEST_RESERVE_USD);
  if (!claimed.ok) {
    s.errors += 1;
    await d.fault('word.claim', claimed.code);
    return;
  }
  const mine = new Set(claimed.value);
  const send = wanted.filter((r) => mine.has(r.id));
  if (send.length === 0) return;
  let batchId: string;
  try {
    batchId = (await d.batch.create(send.map((r) => digestBatchRequest(r.id, { kind: r.event_kind, eventName: r.event_name }, r.lines as DigestLine[])))).id;
  } catch {
    // Refused or unreachable: the claimed rows go back to the template, unreserved, and a later tick asks again (within the day).
    s.errors += 1;
    await d.fault('word.create', 'batch_create_failed');
    const released = await releaseWording(d.sb, send.map((r) => r.id));
    if (!released.ok) await d.fault('word.release', released.code);
    return;
  }
  const marked = await setWordingBatch(d.sb, send.map((r) => r.id), batchId);
  if (!marked.ok) {
    // The batch exists but its id is not on the rows. They stay pending, so no later tick sends them again; the sweep settles them on
    // the template once they are stale (sweepStaleClaims), and their reservation stays counted.
    s.errors += 1;
    await d.fault('word.mark', marked.code);
  }
  s.sent_to_model += send.length;
}

/** A claim older than this with no batch id is a run that stopped part way (a tick takes minutes). */
const STALE_CLAIM_MS = 2 * 3600_000;
/** Digests are kept this long; the card reads the last 7 days. */
const KEEP_DAYS = 30;

async function tidy(d: DigestRunDeps, s: DigestRunSummary): Promise<void> {
  const swept = await sweepStaleClaims(d.sb, new Date(d.now.getTime() - STALE_CLAIM_MS).toISOString(), d.now.toISOString());
  if (!swept.ok) {
    s.errors += 1;
    await d.fault('tidy.sweep', swept.code);
  }
  const pruned = await pruneDigests(d.sb, new Date(d.now.getTime() - KEEP_DAYS * 24 * 3600_000).toISOString());
  if (!pruned.ok) {
    s.errors += 1;
    await d.fault('tidy.prune', pruned.code);
  }
}

async function pushOut(d: DigestRunDeps, s: DigestRunSummary, pushTeams: Set<string>): Promise<void> {
  if (pushTeams.size === 0) return;
  const since = new Date(d.now.getTime() - 24 * 3600_000).toISOString();
  const rows = await digestsToPush(d.sb, since);
  if (!rows.ok) {
    s.errors += 1;
    await d.fault('push.read', rows.code);
    return;
  }
  const waiting = rows.value.filter((r) => pushTeams.has(r.team_id) && (r.wording !== 'pending' || d.now.getTime() - Date.parse(r.wording_requested_at ?? d.now.toISOString()) >= PUSH_WAIT_MS));
  if (waiting.length === 0) return;
  // Only a coach still on that team's staff is pushed: one who left since the digest was written is not.
  const onStaff = new Set<string>();
  for (const teamId of new Set(waiting.map((r) => r.team_id))) {
    const { data: staff, error: staffErr } = await d.sb.from('golf_team_coach_staff').select('coach_id').eq('team_id', teamId);
    if (staffErr) {
      s.errors += 1;
      await d.fault('push.staff', staffErr.code ?? null);
      return;
    }
    for (const r of staff ?? []) if (r.coach_id) onStaff.add(`${teamId}:${r.coach_id}`);
  }
  const due = waiting.filter((r) => onStaff.has(`${r.team_id}:${r.coach_id}`));
  if (due.length === 0) return;
  const coachIds = [...new Set(due.map((r) => r.coach_id))];
  const userOf = new Map<string, string | null>();
  for (const chunk of chunkIds(coachIds)) {
    const { data: coaches, error } = await d.sb.from('golf_coaches').select('id, user_id').in('id', chunk);
    if (error) {
      s.errors += 1;
      await d.fault('push.coaches', error.code ?? null);
      return;
    }
    for (const c of coaches ?? []) userOf.set(c.id, c.user_id);
  }
  for (const r of due) {
    const userId = userOf.get(r.coach_id);
    // Claimed first, and only if no run has (`push_sent_at is null`): two runs that overlap send one push, and a push that fails is
    // not retried every hour (the card in Ask is the record either way).
    const claimed = await claimPush(d.sb, r.id, d.now.toISOString());
    if (!claimed.ok) {
      s.errors += 1;
      await d.fault('push.claim', claimed.code);
      continue;
    }
    if (!claimed.value || !userId) continue;
    try {
      await d.push(userId, digestPushMessage(r.event_name, Array.isArray(r.lines) ? r.lines.length : 0));
      s.pushed += 1;
    } catch {
      s.errors += 1;
      await d.fault('push.send', 'push_failed');
    }
  }
}

export async function runAskDigest(d: DigestRunDeps): Promise<DigestRunSummary> {
  const s = emptySummary();
  const probe = await probeDigests(d.sb);
  if (!probe.ok) {
    // The held migration is not applied: nothing to do, and nothing to say about it every hour.
    if (probe.missing) return { ...s, set_up: false };
    s.errors += 1;
    await d.fault('probe', probe.code);
    return s;
  }
  if (!(await collect(d, s))) return { ...s, set_up: false };
  const { teams, error } = await teamsToRead(d);
  if (error) {
    s.errors += 1;
    await d.fault('teams', error);
    return s;
  }
  if (!(await write(d, s, teams))) return { ...s, set_up: false };
  await word(d, s);
  await pushOut(d, s, new Set(teams.filter((t) => t.push).map((t) => t.id)));
  await tidy(d, s);
  return s;
}
