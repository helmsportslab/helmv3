'use server';

import { after } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { removeFilesAfterDelete } from '@/lib/golf/after-message-delete';
import { withAdminObserved } from '@/lib/admin/observed-action';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { sendOpsAlert } from '@/lib/admin/digest/transport';
import { BLOCKS_TABLE, GOLF_REPORT_NOTE_MAX, GOLF_REPORT_REASONS, REPORTS_TABLE, isSafetySchemaMissing, loose, type GolfReportReason } from '@/lib/golf/user-blocks';

/**
 * Report, block and coach removal for GolfHelm team messages (App Store Guideline 1.2). Each write is refused for the
 * shared demo account (`demoSafe`), as every demo write is; the database refuses a report on the demo team as well.
 *
 * Every answer is `{ success: true, … }` or `{ success: false, error }` with a sentence the person can read; nothing
 * here throws to the client. Until migration 20261216120000_golf_ugc_reports_blocks is applied the reads answer "none"
 * and the writes say the feature is not available yet (`unavailable: true`).
 *
 * NOTE: no `export type { … }` from this module ('use server' registers every exported name as an action). The shapes
 * below are declarations, which are erased.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOT_YET = 'Reporting and blocking aren’t available yet.';

export type GolfSafetyFailure = { success: false; error: string; unavailable?: boolean };

export interface GolfMessageSafety {
  success: true;
  /** False until the migration is applied: the screens then offer no Report or Block. */
  available: boolean;
  /** People the viewer blocked: their messages are hidden from the viewer. */
  blockedUserIds: string[];
  /** Messages the viewer reported: hidden from the viewer from the moment they report. */
  reportedMessageIds: string[];
}

export interface GolfBlockedPerson {
  userId: string;
  name: string;
  blockedAt: string;
}

async function signedIn() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  return { supabase, user };
}

/** A database refusal worded for the person: the function's own sentences pass through; anything else is generic. */
function refusalOf(error: { code?: string | null; message?: string | null }, fallback: string): string {
  const own = error.message ?? '';
  if (error.code === '22023' || error.code === 'P0002') return own.endsWith('.') ? own : `${own}.`;
  if (error.code === '42501' && /shared demo team/i.test(own)) return 'This is a shared read-only demo, so changes aren’t saved.';
  if (error.code === '42501' && /Only a coach/i.test(own)) return 'Only a coach of this team can remove messages.';
  return fallback;
}

// ── Reads ────────────────────────────────────────────────────────────────────

/** The viewer's blocks and reports. A list that can't be read is a failure, never an empty list: the screen would show what they hid. */
async function getGolfMessageSafetyImpl(): Promise<GolfMessageSafety | GolfSafetyFailure> {
  const { supabase, user } = await signedIn();
  if (!user) return { success: false, error: 'Sign in again, then retry.' };
  const [blocks, reports] = await Promise.all([
    loose(supabase).from(BLOCKS_TABLE).select('blocked_id').eq('blocker_id', user.id),
    loose(supabase).from(REPORTS_TABLE).select('message_id').eq('reporter_id', user.id).not('message_id', 'is', null),
  ]);
  if (isSafetySchemaMissing(blocks.error) || isSafetySchemaMissing(reports.error)) {
    return { success: true, available: false, blockedUserIds: [], reportedMessageIds: [] };
  }
  if (blocks.error || reports.error) {
    await logServerError(`[messageSafety] read failed: ${describeError(blocks.error ?? reports.error)}`, { action: 'golf.getGolfMessageSafety', featureArea: 'messaging' });
    return { success: false, error: 'Couldn’t load the people you blocked.' };
  }
  return {
    success: true,
    available: true,
    blockedUserIds: ((blocks.data ?? []) as { blocked_id: string }[]).map((r) => r.blocked_id),
    reportedMessageIds: ((reports.data ?? []) as { message_id: string }[]).map((r) => r.message_id),
  };
}

async function listBlockedGolfUsersImpl(): Promise<{ success: true; people: GolfBlockedPerson[]; available: boolean } | GolfSafetyFailure> {
  const { supabase, user } = await signedIn();
  if (!user) return { success: false, error: 'Sign in again, then retry.' };
  // golf_blocked_people: the caller's own blocks, each with whether the two still share a conversation.
  const { data, error } = await loose(supabase).rpc('golf_blocked_people');
  if (isSafetySchemaMissing(error)) return { success: true, people: [], available: false };
  if (error) {
    await logServerError(`[listBlockedGolfUsers] ${describeError(error)}`, { action: 'golf.listBlockedGolfUsers', featureArea: 'messaging' });
    return { success: false, error: 'Couldn’t load the people you blocked.' };
  }
  const rows = (data ?? []) as { blocked_id: string; created_at: string; shares_conversation: boolean }[];
  if (rows.length === 0) return { success: true, people: [], available: true };
  // Names only for blocked people the caller still shares a conversation with (the same test golf_block_user made): the
  // service role reads the two name columns for exactly those ids, so a block row can never be used to look up a
  // stranger's name. Anyone else is listed as "Former member" and can still be unblocked.
  const ids = rows.filter((r) => r.shares_conversation).map((r) => r.blocked_id);
  const admin = createAdminClient();
  const [coaches, players] = ids.length === 0 ? [{ data: [] }, { data: [] }] : await Promise.all([
    admin.from('golf_coaches').select('user_id, full_name').in('user_id', ids),
    admin.from('golf_players').select('user_id, first_name, last_name').in('user_id', ids),
  ]);
  const names = new Map<string, string>();
  for (const p of players.data ?? []) if (p.user_id) names.set(p.user_id, [p.first_name, p.last_name].filter(Boolean).join(' ').trim());
  for (const c of coaches.data ?? []) if (c.user_id && c.full_name?.trim()) names.set(c.user_id, c.full_name.trim());
  return {
    success: true,
    available: true,
    people: rows.map((r) => ({ userId: r.blocked_id, name: names.get(r.blocked_id) || 'Former member', blockedAt: r.created_at })),
  };
}

// ── Writes ───────────────────────────────────────────────────────────────────

async function reportGolfMessageImpl(messageId: string, reason: GolfReportReason, note?: string | null): Promise<{ success: true; reportId: string } | GolfSafetyFailure> {
  if (typeof messageId !== 'string' || !UUID.test(messageId)) return { success: false, error: 'That message can’t be reported.' };
  if (!GOLF_REPORT_REASONS.includes(reason)) return { success: false, error: 'Choose a reason for the report.' };
  const text = typeof note === 'string' ? note.trim() : '';
  if (text.length > GOLF_REPORT_NOTE_MAX) return { success: false, error: `The note is too long (${GOLF_REPORT_NOTE_MAX} characters at most).` };
  const { supabase, user } = await signedIn();
  if (!user) return { success: false, error: 'Sign in again, then retry.' };

  const { data, error } = await loose(supabase).rpc('golf_report_message', { p_message_id: messageId, p_reason: reason, p_note: text || null });
  if (error) {
    if (isSafetySchemaMissing(error)) return { success: false, error: NOT_YET, unavailable: true };
    // golf_report_message caps a reporter at 20 reports an hour.
    if (error.code === '54000') return { success: false, error: 'You’ve sent a lot of reports this hour. Try again later, or email admin@helmsportslabs.com.' };
    const message = refusalOf(error, 'Couldn’t send the report.');
    if (message === 'Couldn’t send the report.') {
      await logServerError(`[reportGolfMessage] ${describeError(error)}`, { action: 'golf.reportGolfMessage', featureArea: 'messaging', metadata: { code: error.code } });
    }
    return { success: false, error: message };
  }
  const reportId = typeof data === 'string' ? data : '';
  // Ops hears at once, after the answer has gone back: the report number, the reason and the team, nothing a person
  // wrote (the security review's rule for ops mail, 2026-11-11). The message itself is read in /admin/reports.
  if (reportId) after(() => alertOps(reportId, reason));
  return { success: true, reportId };
}

async function alertOps(reportId: string, reason: GolfReportReason): Promise<void> {
  try {
    const admin = createAdminClient();
    const { data, error: teamError } = await loose(admin).from(REPORTS_TABLE).select('team_id, golf_teams(name)').eq('id', reportId).maybeSingle();
    // The team name only decorates the alert: a failed read still sends it, as "a team".
    if (teamError) await logServerError(`[reportGolfMessage] alert team read failed: ${describeError(teamError)}`, { action: 'golf.reportGolfMessage.alert', featureArea: 'messaging' });
    const team = (data as { golf_teams?: { name?: string | null } | null } | null)?.golf_teams?.name ?? 'a team';
    const vercelEnv = process.env.VERCEL_ENV ?? null;
    const prefix = vercelEnv === 'production' ? '' : `[${vercelEnv ?? process.env.NODE_ENV ?? 'development'}] `;
    const sent = await sendOpsAlert({
      subject: `${prefix}Message reported (${reason}) · ${team}`,
      text: [
        `A message in ${team} was reported for ${reason}.`,
        `Report ${reportId}.`,
        '',
        'Review it within 24 hours (the terms promise it): https://helmsportslabs.com/admin/reports',
      ].join('\n'),
    });
    if (!sent.sent && !sent.skipped) {
      await logServerError('[reportGolfMessage] ops alert refused', { action: 'golf.reportGolfMessage.alert', featureArea: 'messaging' });
    }
  } catch (err) {
    await logServerError(`[reportGolfMessage] ops alert threw: ${describeError(err)}`, { action: 'golf.reportGolfMessage.alert', featureArea: 'messaging' });
  }
}

async function blockGolfUserImpl(userId: string): Promise<{ success: true } | GolfSafetyFailure> {
  if (typeof userId !== 'string' || !UUID.test(userId)) return { success: false, error: 'That person can’t be blocked.' };
  const { supabase, user } = await signedIn();
  if (!user) return { success: false, error: 'Sign in again, then retry.' };
  if (userId === user.id) return { success: false, error: 'You can’t block yourself.' };

  // golf_block_user checks, in the database, that the two share a conversation (that is everyone a block can hide, and
  // it keeps the action from being a way to test arbitrary account ids); a second block of the same person is a no-op.
  const { error } = await loose(supabase).rpc('golf_block_user', { p_blocked: userId });
  if (error) {
    if (isSafetySchemaMissing(error)) return { success: false, error: NOT_YET, unavailable: true };
    if (error.code === 'P0002') return { success: false, error: 'You can only block someone you’re in a conversation with.' };
    if (error.code === '22023') return { success: false, error: 'You can’t block yourself.' };
    await logServerError(`[blockGolfUser] ${describeError(error)}`, { action: 'golf.blockGolfUser', featureArea: 'messaging', metadata: { code: error.code } });
    return { success: false, error: 'Couldn’t block this person.' };
  }
  return { success: true };
}

async function unblockGolfUserImpl(userId: string): Promise<{ success: true } | GolfSafetyFailure> {
  if (typeof userId !== 'string' || !UUID.test(userId)) return { success: false, error: 'That person can’t be unblocked.' };
  const { supabase, user } = await signedIn();
  if (!user) return { success: false, error: 'Sign in again, then retry.' };
  const { error } = await loose(supabase).from(BLOCKS_TABLE).delete().eq('blocker_id', user.id).eq('blocked_id', userId);
  if (error) {
    if (isSafetySchemaMissing(error)) return { success: false, error: NOT_YET, unavailable: true };
    await logServerError(`[unblockGolfUser] ${describeError(error)}`, { action: 'golf.unblockGolfUser', featureArea: 'messaging', metadata: { code: error.code } });
    return { success: false, error: 'Couldn’t unblock this person.' };
  }
  return { success: true };
}

async function moderateDeleteGolfMessageImpl(messageId: string): Promise<{ success: true } | GolfSafetyFailure> {
  if (typeof messageId !== 'string' || !UUID.test(messageId)) return { success: false, error: 'That message can’t be removed.' };
  const { supabase, user } = await signedIn();
  if (!user) return { success: false, error: 'Sign in again, then retry.' };
  const { error } = await loose(supabase).rpc('golf_moderate_delete_message', { p_message_id: messageId });
  if (error) {
    if (isSafetySchemaMissing(error)) return { success: false, error: 'Removing messages isn’t available yet.', unavailable: true };
    const message = refusalOf(error, 'Couldn’t remove the message.');
    if (message === 'Couldn’t remove the message.') {
      await logServerError(`[moderateDeleteGolfMessage] ${describeError(error)}`, { action: 'golf.moderateDeleteGolfMessage', featureArea: 'messaging', metadata: { code: error.code } });
    }
    return { success: false, error: message };
  }
  removeFilesAfterDelete(messageId);
  return { success: true };
}

const observedGetSafety = withAdminObserved('getGolfMessageSafety', { sport: 'golf', feature: 'messaging' }, getGolfMessageSafetyImpl);
const observedListBlocked = withAdminObserved('listBlockedGolfUsers', { sport: 'golf', feature: 'messaging' }, listBlockedGolfUsersImpl);
const observedReport = withAdminObserved('reportGolfMessage', { sport: 'golf', feature: 'messaging', demoSafe: true }, reportGolfMessageImpl);
const observedBlock = withAdminObserved('blockGolfUser', { sport: 'golf', feature: 'messaging', demoSafe: true }, blockGolfUserImpl);
const observedUnblock = withAdminObserved('unblockGolfUser', { sport: 'golf', feature: 'messaging', demoSafe: true }, unblockGolfUserImpl);
const observedModerate = withAdminObserved('moderateDeleteGolfMessage', { sport: 'golf', feature: 'messaging', demoSafe: true }, moderateDeleteGolfMessageImpl);

/** Demo refusals come back as an answer, not a throw: the screens show the sentence. */
async function answerDemo<R>(run: () => Promise<R>): Promise<R | GolfSafetyFailure> {
  try {
    return await run();
  } catch (err) {
    if (err && typeof err === 'object' && (err as { code?: unknown }).code === 'GOLF_DEMO_READ_ONLY') {
      return { success: false, error: (err as Error).message };
    }
    throw err;
  }
}

/** Who the viewer blocked and which messages they reported, for hiding them (Messages). */
export async function getGolfMessageSafety(): Promise<GolfMessageSafety | GolfSafetyFailure> {
  return observedGetSafety();
}

/** Settings › Blocked people. */
export async function listBlockedGolfUsers() {
  return observedListBlocked();
}

/** Report someone else's message; it is hidden from the reporter at once (the screen) and from then on (the read above). */
export async function reportGolfMessage(messageId: string, reason: GolfReportReason, note?: string | null) {
  return answerDemo(() => observedReport(messageId, reason, note));
}

export async function blockGolfUser(userId: string) {
  return answerDemo(() => observedBlock(userId));
}

export async function unblockGolfUser(userId: string) {
  return answerDemo(() => observedUnblock(userId));
}

/** A coach removes a message in their team's conversation (soft delete, as the sender's own). */
export async function moderateDeleteGolfMessage(messageId: string) {
  return answerDemo(() => observedModerate(messageId));
}
