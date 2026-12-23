import 'server-only';

import { createHash } from 'node:crypto';
import type { createAdminClient } from '@/lib/supabase/admin';
import type { Database } from '@/lib/types/database';
import { logServerError } from '@/lib/server-error-logger';
import { describeError } from '@/lib/utils/describe-error';
import { coachUserIdsOf } from './coachless-teams';
import { todayIsoInZone, wallClockInZone } from './timezone';

/** Where a day of rounds opens for a coach: every round the team has posted. */
export const TEAM_ROUNDS_HREF = '/golf/dashboard/rounds';

type Admin = ReturnType<typeof createAdminClient>;
type NoticeRow = Database['public']['Tables']['notifications']['Insert'];

export interface PostedRound {
  id: string;
  total_score: number | null;
  holes_played: number | null;
  course_name: string | null;
}

/** One line per coach, per team, per day: the same three always give the same id, so two rounds landing together meet in one row. */
export function postedNoticeId(userId: string, teamId: string, day: string): string {
  const b = Buffer.from(createHash('sha256').update(`golf-rounds-posted:v1\u0000${userId}\u0000${teamId}\u0000${day}`).digest().subarray(0, 16));
  b[6] = (b[6]! & 0x0f) | 0x50;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = b.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The day named, not "today": the line is still in the bell tomorrow. Only 18-hole rounds make a low; a nine would always win. */
export function postedNoticeWords(day: string, rounds: ReadonlyArray<PostedRound>, playerName: string): { title: string; body: string | null } {
  const when = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${day}T00:00:00Z`));
  const only = rounds.length === 1 ? rounds[0]! : null;
  const title = `${rounds.length} ${only ? 'round' : 'rounds'} posted ${when}`;
  if (only) {
    const holes = only.holes_played && only.holes_played !== 18 ? ` for ${only.holes_played} holes` : '';
    const where = only.course_name ? ` at ${only.course_name}` : '';
    return { title, body: only.total_score == null ? `${playerName}${where}` : `${playerName} shot ${only.total_score}${holes}${where}` };
  }
  const full = rounds.flatMap((r) => (r.holes_played === 18 && r.total_score != null ? [r.total_score] : []));
  return { title, body: full.length > 0 ? `Low ${Math.min(...full)}` : null };
}

const idsIn = (data: unknown): string[] => {
  const held = data && typeof data === 'object' && !Array.isArray(data) ? (data as Record<string, unknown>).round_ids : null;
  return Array.isArray(held) ? held.filter((id): id is string => typeof id === 'string') : [];
};

/** The team's rounds posted since midnight, plus the ones the line already names that were started on an earlier day. */
async function postedRounds(admin: Admin, teamId: string, midnight: string, known: ReadonlySet<string>) {
  const of = () => admin.from('golf_rounds').select('id, total_score, holes_played, course_name').eq('team_id', teamId).eq('status', 'completed').eq('is_test', false);
  const today = await of().gte('created_at', midnight);
  if (today.error) return { data: null, error: today.error };
  const seen = new Set(today.data.map((r) => r.id));
  const older = [...known].filter((id) => !seen.has(id));
  if (older.length === 0) return { data: today.data, error: null };
  const more = await of().in('id', older);
  if (more.error) return { data: null, error: more.error };
  return { data: [...today.data, ...more.data], error: null };
}

/**
 * A finished round, in the bell of each of its team's coaches: one line a day that counts up as rounds come in and turns
 * unread again with each. The push for a finished round is the coach's own switch and starts off, so without this a coach
 * who never opened Settings heard nothing at all. A coach in quiet mode gets no line.
 *
 * Runs after the round is saved, so a failure is logged and never reaches the player. Rounds started today are counted from
 * the table; one started on another day and finished today is counted because it is `roundId`, and stays counted because the
 * line keeps its ids.
 */
export async function recordRoundPosted(
  admin: Admin,
  args: { teamId: string; roundId: string; playerName: string; now?: Date },
): Promise<void> {
  const where = { action: 'golf.recordRoundPosted', featureArea: 'notifications' };
  const lost = (what: string, err: unknown) => logServerError(`${what}; the coaches' bell line for a posted round was not written: ${describeError(err)}`, where, 'warning');
  try {
    const now = args.now ?? new Date();
    const [team, coaches] = await Promise.all([
      admin.from('golf_teams').select('name, timezone').eq('id', args.teamId).maybeSingle(),
      coachUserIdsOf(admin, args.teamId),
    ]);
    if (team.error || !team.data) return await lost('team read failed', team.error ?? 'no such team');
    const teamName = team.data.name;
    if (coaches.error) return await lost('coach read failed', coaches.error);
    if (coaches.data.length === 0) return;

    const prefs = await admin.from('users').select('id, notification_preferences').in('id', coaches.data);
    if (prefs.error) return await lost('quiet mode read failed', prefs.error);
    const quiet = new Set(prefs.data.filter((u) => (u.notification_preferences as Record<string, unknown> | null)?.quiet_mode === true).map((u) => u.id));
    const to = coaches.data.filter((id) => !quiet.has(id));
    if (to.length === 0) return;

    const day = todayIsoInZone(team.data.timezone, now);
    const lineIds = to.map((userId) => postedNoticeId(userId, args.teamId, day));
    const lines = await admin.from('notifications').select('id, data').in('id', lineIds);
    if (lines.error) return await lost("today's line read failed", lines.error);

    const known = new Set([args.roundId, ...lines.data.flatMap((l) => idsIn(l.data))]);
    const [y, m, d] = day.split('-').map(Number);
    const midnight = wallClockInZone(new Date(y!, m! - 1, d!), '00:00', team.data.timezone).toISOString();

    // Two rounds saved at once can each count before the other shows. Every pass reads again after it writes, so whichever
    // writes last has seen both.
    let said = -1;
    for (let pass = 0; pass < 3; pass++) {
      const rounds = await postedRounds(admin, args.teamId, midnight, known);
      if (rounds.error) return await lost("today's rounds read failed", rounds.error);
      // None: a test round, or one taken back since.
      if (rounds.data.length === 0 || rounds.data.length === said) return;
      said = rounds.data.length;
      const words = postedNoticeWords(day, rounds.data, args.playerName);
      const rows: NoticeRow[] = to.map((userId, i) => ({
        id: lineIds[i]!,
        user_id: userId,
        type: 'team_join',
        title: words.title,
        body: words.body,
        action_url: said === 1 ? `${TEAM_ROUNDS_HREF}/${rounds.data[0]!.id}` : TEAM_ROUNDS_HREF,
        data: { team_id: args.teamId, team_name: teamName, rounds_posted: said, round_ids: rounds.data.map((r) => r.id) },
        read: false,
        read_at: null,
        created_at: now.toISOString(),
      }));
      // Service role: a player can't address a row to a coach (notifications_insert_own).
      const { error } = await admin.from('notifications').upsert(rows, { onConflict: 'id' });
      if (error) return await lost('write failed', error);
    }
  } catch (err) {
    await lost('unexpected failure', err);
  }
}
