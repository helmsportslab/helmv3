import { groupLabel } from '@/lib/golf/group-label';
import { planTimeOf } from './practice-plan-time';
import 'server-only';
import { after } from 'next/server';
import { revalidatePath } from 'next/cache';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/lib/types/database';
import { activeBody, arriveAt, changeLines, diffVersions, parsePlanBody, pathFor, republishLine, validatePlan, type PlanBodyV2, type PlanDiff } from '@/lib/coachhelm/v3/practice-plan/model';
import { practiceTables } from '@/lib/golf/practice-db';
import { fanOutPracticePlan, type PracticeNotice } from '@/lib/golf/practice-fanout';
import { readLiveVersion } from '@/lib/golf/practice-live-version';
import { isPracticeMissing, practiceErrorOf } from '@/lib/golf/practice-errors';
import { getValidTimezone } from '@/lib/calendar/timezone';
import { logServerError } from '@/lib/server-error-logger';

type Sb = SupabaseClient<Database>;

/**
 * The publish itself, shared by the coach's Publish (`publishPracticePlan`) and the scheduled publish cron (RULES F6), so both
 * read the same saved draft, run the same `validatePlan`, write through the same database function and tell players the same way.
 * The two differ only in `rpc`: the action calls `golf_practice_plan_publish` as the signed-in coach, the cron calls
 * `golf_practice_plan_publish_scheduled` as service role, which publishes as the coach who set the time.
 */
export type PublishRpc = (args: { p_plan_id: string; p_expected_version: number; p_changes: string[]; p_notified: boolean }) => Promise<{ data: unknown; error: { code?: string; message: string } | null }>;

export interface PublishInput {
  planId: string;
  expectedVersion: number;
  /** `defer` is the Undo path: the fan-out waits for the caller. Republish with only wording changes sends nothing. */
  notify: 'now' | 'defer' | 'none';
}

export type PublishOutcome =
  | { success: true; version: number; /** How many people this publish told: 0 when it told nobody. */ recipients: number; documentId: string | null; firstPublish: boolean; day: string | null }
  | {
      success: false;
      error: string;
      code: string;
      stale?: boolean;
      unavailable?: boolean;
      /** The plan has problems `validatePlan` holds a publish for: a retry won't change that. */
      invalid?: boolean;
      /** The database's refusal token (`practice_plan_forbidden`, `practice_plan_event_cancelled`, ...), when it gave one. */
      token?: string | null;
      /** The practice's weekday in the team's zone ("Wednesday"), when the practice was read. */
      day?: string | null;
    };

const when = (iso: string, zone: string, opts: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('en-US', { ...opts, timeZone: zone }).format(new Date(iso));

interface Recipient {
  user_id: string;
  role?: string;
  /** On a player's row from the database function; a coach's has none. */
  player_id?: string;
}

/** Each recipient's player id, null for a coach. A row without one is looked up; a lookup that fails reads as null. */
async function playerIds(sb: Sb, recipients: readonly Recipient[]): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>(recipients.map((r) => [r.user_id, r.player_id ?? null]));
  const unknown = recipients.filter((r) => !r.player_id && r.role !== 'coach').map((r) => r.user_id);
  if (!unknown.length) return out;
  const { data, error } = await sb.from('golf_players').select('id, user_id').in('user_id', unknown);
  for (const p of error ? [] : (data ?? [])) if (p.user_id) out.set(p.user_id, p.id);
  return out;
}

/** One notice for everyone who gets the same words. */
function groupNotices(title: string, lines: ReadonlyArray<{ userId: string; line: string }>): PracticeNotice[] {
  const byLine = new Map<string, string[]>();
  for (const l of lines) byLine.set(l.line, [...(byLine.get(l.line) ?? []), l.userId]);
  return [...byLine].map(([line, ids]) => ({ userIds: ids, title, body: line }));
}

/** A republish tells each player their own change, and a player whose plan is the same nothing (PRAC-C1). */
async function changeNotices(sb: Sb, diff: PlanDiff, recipients: readonly Recipient[], title: string): Promise<PracticeNotice[]> {
  const players = await playerIds(sb, recipients);
  return groupNotices(title, recipients.flatMap((r) => {
    const line = republishLine(diff, players.get(r.user_id) ?? null);
    return line ? [{ userId: r.user_id, line }] : [];
  }));
}

/** A first publish tells each player their own first stop (S-PLY.notify); a coach, or a player with no group, gets the plan's line. */
async function firstStopNotices(sb: Sb, body: PlanBodyV2, recipients: Recipient[], eventStart: Date, title: string, time: string): Promise<PracticeNotice[]> {
  const fallback = `${time} · Open the plan to see where you start`;
  // Without the players nobody can be told their own start; everyone still gets the plan's general notice.
  const players = await playerIds(sb, recipients);
  return groupNotices(title, recipients.map((r) => {
    const playerId = players.get(r.user_id);
    const first = playerId ? pathFor(body, playerId, eventStart)[0] : undefined;
    const group = playerId ? body.groups.find((g) => g.players.includes(playerId)) : undefined;
    const line = first ? `${time} · You start on ${first.place}${group ? ` with ${groupLabel(group.name)}` : ''}` : fallback;
    return { userId: r.user_id, line };
  }));
}

/** The team's zone from golf_team_settings, as Clubhouse's loadTeamZone reads it (actions may not import Clubhouse data). */
export async function practiceTeamZone(sb: Sb, teamId: string): Promise<string> {
  const { data, error } = await sb.from('golf_team_settings').select('timezone').eq('team_id', teamId).maybeSingle();
  if (error) await logServerError(`publishPracticePlan zone: ${error.message}`, { action: 'practice.publish', errorCode: 'CH-17002' }, 'warning');
  return getValidTimezone((data as { timezone?: string | null } | null)?.timezone ?? null);
}

type PublishFailure = Extract<PublishOutcome, { success: false }>;

/** The practice a plan publishes for: its time, the team's zone, and the weekday the notices say. */
interface PublishPractice {
  event: { start_time: string; end_time: string | null; team_id: string } | null;
  zone: string;
  eventStart: Date;
  day: string | null;
}

/** Reads the practice and holds `body` to it: what a publish checks before it writes, and what a rain switch checks before it turns the plan over. */
export async function checkForPublish(sb: Sb, plan: { id: string; event_id: string | null }, body: PlanBodyV2): Promise<({ ok: true } & PublishPractice) | { ok: false; failure: PublishFailure }> {
  const db = practiceTables(sb);
  const { data: eventRow, error: eventError } = plan.event_id ? await sb.from('golf_events').select('start_time, end_time, team_id').eq('id', plan.event_id).maybeSingle() : { data: null, error: null };
  // O-2: the plan's own time when it has one, for the time check, the What changed lines and the notices' time. Read
  // from the plan row: the scheduled publish runs on the service role, which golf_practice_plan_windows answers nothing
  // for (it has no auth.uid()). A database without the columns (before 20261217200000) has no own time.
  const { data: ownRow, error: ownError } = await db.from('golf_practice_plans').select('starts_at, ends_at').eq('id', plan.id).maybeSingle();
  if (ownError && !isPracticeMissing(ownError.code)) return { ok: false, failure: { success: false, error: 'Couldn’t publish the plan. Nothing was sent.', code: 'CH-17002' } };
  const own = !ownError && ownRow?.starts_at ? { start: ownRow.starts_at, end: ownRow.ends_at ?? null } : undefined;
  const event = eventRow ? { ...eventRow, ...planTimeOf(eventRow, own) } : null;
  // Without the practice there is no start to time the notices and the What changed lines from: nothing is published on a guess.
  if (eventError) return { ok: false, failure: { success: false, error: 'Couldn’t publish the plan. Nothing was sent.', code: 'CH-17002' } };
  // The team's clock is the settings zone every Practice loader reads (loadTeamZone): golf_teams.timezone is never written, so
  // every team published as New York and a Pacific 3 PM practice went out as 6:00 PM (audit 1 Dec 2026, P1).
  const zone = event ? await practiceTeamZone(sb, event.team_id) : getValidTimezone(null);
  const eventStart = event ? new Date(event.start_time) : new Date();
  const day = event ? when(event.start_time, zone, { weekday: 'long' }) : null;
  const check = validatePlan(body, { eventStart, eventEnd: event?.end_time ? new Date(event.end_time) : undefined, zone });
  if (check.errors.length) return { ok: false, failure: { success: false, error: check.errors.length === 1 ? check.errors[0]!.message : `Fix ${check.errors.length} problems to publish.`, code: check.errors.some((e) => e.code === 'CH-17116') ? 'CH-17116' : 'CH-17115', invalid: true, day } };
  return { ok: true, event, zone, eventStart, day };
}

export async function runPracticePublish(sb: Sb, input: PublishInput, rpc: PublishRpc): Promise<PublishOutcome> {
  const db = practiceTables(sb);
  const { data: plan, error: readError } = await db.from('golf_practice_plans').select('id, title, body, event_id, version, published_version, active_variant').eq('id', input.planId).maybeSingle();
  if (readError) return { success: false, error: 'Couldn’t publish the plan.', code: 'CH-17002', unavailable: isPracticeMissing(readError.code) };
  if (!plan) return { success: false, error: 'That plan is gone.', code: 'CH-17002' };
  const draft = parsePlanBody(plan.body);
  if (!draft) return { success: false, error: 'This plan was saved in a newer form.', code: 'CH-17201', invalid: true };
  // The layout that is on is the one the database freezes, so it is the one checked, compared and told about (PRAC-C12).
  const body = activeBody(draft, plan.active_variant);
  const check = await checkForPublish(sb, plan, body);
  if (!check.ok) return check.failure;
  const { event, zone, eventStart, day } = check;

  let changes: ReturnType<typeof diffVersions> | null = null;
  if (plan.published_version != null) {
    // No earlier version to read means no "what changed" line, and the publish still stands.
    const { body: prev } = await readLiveVersion(db, plan.id, plan.published_version, body);
    if (prev) changes = diffVersions(prev, body, eventStart, zone);
  }
  const notified = input.notify !== 'none' && (!changes || changes.affected.length > 0);
  const { data, error } = await rpc({ p_plan_id: input.planId, p_expected_version: input.expectedVersion, p_changes: changes ? changeLines(changes) : [], p_notified: notified });
  if (error) {
    const m = practiceErrorOf(error.message);
    const token = /practice_plan_[a-z_]+/.exec(error.message)?.[0] ?? null;
    return { success: false, error: m.token ? m.message : plan.published_version == null ? 'Couldn’t publish the plan. Nothing was sent.' : 'Couldn’t republish.', code: m.token ? m.code : plan.published_version == null ? 'CH-17002' : 'CH-17003', stale: token === 'practice_plan_stale', unavailable: isPracticeMissing(error.code), token, day };
  }
  const row = (Array.isArray(data) ? data[0] : data) as { published_version: number; document_id: string | null; first_publish: boolean; recipients: Recipient[] | null } | null;
  if (!row) return { success: false, error: 'Couldn’t publish the plan.', code: 'CH-17002', day };
  const recipients = row.recipients ?? [];
  let told = 0;
  if (input.notify === 'now' && notified && recipients.length) {
    const time = when(event?.start_time ?? new Date().toISOString(), zone, { hour: 'numeric', minute: '2-digit' });
    const word = when(event?.start_time ?? new Date().toISOString(), zone, { weekday: 'long' });
    let notices: PracticeNotice[];
    const arrive = arriveAt(body, eventStart);
    const clock = arrive ? `${time}, be there at ${when(arrive.toISOString(), zone, { hour: 'numeric', minute: '2-digit' })}` : time;
    if (row.first_publish) notices = await firstStopNotices(sb, body, recipients, eventStart, `Practice plan for ${word}`, clock);
    else if (changes) notices = await changeNotices(sb, changes, recipients, `${word}’s plan changed`);
    else notices = [{ userIds: recipients.map((r) => r.user_id), title: `${word}’s plan changed`, body: 'Open the plan to see what changed' }];
    told = notices.reduce((n, x) => n + x.userIds.length, 0);
    if (told) after(() => fanOutPracticePlan(plan.id, row.published_version, row.first_publish ? 'published' : 'updated', notices));
  }
  // Every page that shows the plan (EAR-C73): Home, Team Hub, Practice, the plan's own page and the Calendar.
  for (const path of ['/golf/dashboard', '/golf/dashboard/team-hub', '/golf/dashboard/practice', `/golf/dashboard/practice/plan/${plan.id}`, '/golf/dashboard/calendar']) revalidatePath(path);
  return { success: true, version: row.published_version, recipients: told, documentId: row.document_id, firstPublish: row.first_publish, day };
}
