import 'server-only';
import { recordInAppNotification } from '@/lib/notifications/in-app';
import { sendBulkPushNotification } from '@/lib/notifications/push';
import { logServerError } from '@/lib/server-error-logger';

/**
 * P016 Tournaments: tells players that the lineup was published or changed (audit 2026-12-01 bug 4, T3): the
 * whole team the first time, then only those whose place changed (`lineup-audience.ts`).
 * Bell and push, the practice-plan fan-out's pattern (`practice-fanout.ts`). The words name the event only, never another
 * player (players may be minors). A failure is logged and never undoes the publish; `after()` doesn't retry.
 */
/** The notice's words: one place, so CoachHelm's publish card shows exactly what players get before the coach confirms. A player
 *  left off reads them too, so they never promise a spot. */
export function tournamentLineupNotice(eventName: string, first: boolean): { title: string; body: string } {
  return first
    ? { title: `Lineup posted: ${eventName}`, body: 'See if you’re in.' }
    : { title: `Lineup changed: ${eventName}`, body: 'Your coach changed the lineup. See if you’re in.' };
}

export async function fanOutTournamentLineup(tournamentId: string, userIds: readonly string[], eventName: string, first: boolean): Promise<void> {
  const ids = [...new Set(userIds.filter(Boolean))];
  if (!ids.length) return;
  // Straight to the event: the page that shows the spot, not the list it is on (TRN-C38).
  const url = `/golf/dashboard/tournaments/${encodeURIComponent(tournamentId)}`;
  const { title, body } = tournamentLineupNotice(eventName, first);
  try {
    await recordInAppNotification({ userIds: ids, type: 'event_reminder', title, body, actionUrl: url, data: { kind: 'tournament_lineup', tournament_id: tournamentId, action: first ? 'published' : 'updated' }, context: 'tournament_lineup' });
    const { failed } = await sendBulkPushNotification('tournament_lineup', ids, { title, body, url });
    if (failed) await logServerError(`tournament lineup push: ${failed} failed`, { action: 'tournaments.fanout', featureArea: 'calendar_events' }, 'warning');
  } catch (err) {
    await logServerError(`tournament lineup fan-out failed: ${err instanceof Error ? err.message : 'unknown'}`, { action: 'tournaments.fanout', featureArea: 'calendar_events' }, 'warning');
  }
}
