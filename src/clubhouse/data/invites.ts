import 'server-only';

import { readPlayerPrivateFields } from '@/lib/golf/player-private-fields';
import { normalizeInviteEmail } from '@/lib/golf/invite-emails';
import { fromUntyped } from '@/lib/supabase/untyped';
import type { createClient } from '@/lib/supabase/server';
import { formatWith } from '../lib/dates';
import { chLogServer } from '../lib/track-server';

/** "That table is not there": the held invites migration has not been applied yet. */
const TABLE_MISSING = new Set(['42P01', 'PGRST205']);

/** Someone the coach emailed an invite to who is not on the team yet (roster-23). */
export interface ChWaitingInvite {
  email: string;
  /** "Sent today" or "Sent Dec 12", in the team's zone. */
  sent: string;
  /** It can go again. The mail service takes one invite an address a day (UTC), so not on the day it went. */
  resend: boolean;
}

/**
 * The invites still waiting: every address the team emailed, less the players already on it, newest first. Matched on the
 * team's own players only, so it never says whether an address has an account. When the team's addresses can't be read,
 * nothing is listed rather than someone who has already joined.
 */
export async function loadWaitingInvites(
  supabase: Awaited<ReturnType<typeof createClient>>,
  input: { teamId: string; playerIds: readonly string[]; now: Date; tz: string },
): Promise<ChWaitingInvite[]> {
  const { data, error } = await fromUntyped(supabase, 'golf_player_invites').select('email, sent_at').eq('team_id', input.teamId).order('sent_at', { ascending: false });
  if (error) {
    if (!TABLE_MISSING.has(String(error.code))) chLogServer('roster', 'invites', error, 'teams');
    return [];
  }
  const rows = (data ?? []) as Array<{ email: string; sent_at: string }>;
  if (!rows.length) return [];
  const own = await readPlayerPrivateFields(supabase, input.playerIds);
  if (own.error) {
    chLogServer('roster', 'invites', own.error, 'teams');
    return [];
  }
  const joined = new Set([...own.data.values()].flatMap((p) => (p.email ? [normalizeInviteEmail(p.email)] : [])));
  const day = (d: Date) => formatWith(d, { timeZone: input.tz, month: 'short', day: 'numeric' });
  const today = day(input.now);
  return rows
    .filter((r) => !joined.has(r.email))
    .map((r) => {
      const on = day(new Date(r.sent_at));
      return { email: r.email, sent: on === today ? 'Sent today' : `Sent ${on}`, resend: r.sent_at.slice(0, 10) < input.now.toISOString().slice(0, 10) };
    });
}
