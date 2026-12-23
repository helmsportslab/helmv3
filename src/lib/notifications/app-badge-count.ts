/**
 * The number on the app's icon (item 18): unread chat messages plus the bell's number, which leaves chat rows out. Sent
 * with every push, so the icon is right before the app is opened; the app sets it again on open and as things are read.
 *
 * Read with the service role for one person. Messages across all of their teams count, where the in-app badge of a coach
 * of two teams counts the team on screen. `null` when anything couldn't be read: the push then carries no number and the
 * icon keeps the one it had.
 */
import 'server-only';
import type { createAdminClient } from '@/lib/supabase/admin';
import { bellCalendarUnread, countsAsUnread } from '@/lib/golf/bell-unread';
import { countUnreadMessages, readViewerParticipants } from '@/lib/golf/unread-message-count';
import { describeError } from '@/lib/utils/describe-error';
import { logServerError } from '@/lib/server-error-logger';

type Admin = ReturnType<typeof createAdminClient>;

/** A push waits this long for its number and no longer. */
const WAIT_MS = 2500;

async function read(admin: Admin, userId: string): Promise<number | null> {
  const participants = await readViewerParticipants(admin, userId);
  if (participants.error || !participants.data) return null;
  // Each in its own async call, so a read that throws rejects there and never leaves another read's failure unheard.
  const [messages, bell, calendar] = await Promise.all([
    (async () => countUnreadMessages(admin, userId, participants.data!))(),
    (async () => admin.from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', userId).is('read_at', null).or(countsAsUnread()))(),
    (async () => bellCalendarUnread(admin, userId))(),
  ]);
  if (messages === null || bell.error || calendar.error) return null;
  return messages + (bell.count ?? 0) + (calendar.count ?? 0);
}

export async function appBadgeCount(admin: Admin, userId: string): Promise<number | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      read(admin, userId),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), WAIT_MS);
      }),
    ]);
  } catch (err) {
    await logServerError(`[push] app badge count failed: ${describeError(err)}`, { action: 'push.appBadgeCount', featureArea: 'notifications', userId }, 'warning');
    return null;
  } finally {
    clearTimeout(timer);
  }
}
