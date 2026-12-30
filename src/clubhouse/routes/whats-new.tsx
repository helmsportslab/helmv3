import 'server-only';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { loadWhatsNew } from '../data/whats-new';
import { loadOpenReads } from '../data/whats-new-reads';
import { WhatsNew } from '../screens/whats-new/WhatsNew';

/**
 * /golf/dashboard/whats-new in Clubhouse, for coaches: the team's CoachHelm activity of the past seven days. The team is
 * the coach's own (the action resolves it), never one named in the address. A player's address opens Home
 * (the page's layout redirects them).
 */
export async function ClubhouseWhatsNewRoute() {
  const session = await getGolfSessionProfile();
  if (!session?.coach) return null;
  const data = await loadWhatsNew(session.coach);
  const news = data.days.flatMap((d) => d.items.flatMap((i) => (i.insightId && !i.offTeam ? [{ playerId: i.playerId, insightId: i.insightId }] : [])));
  // Which read each insight row opens takes a list a player, so the week is drawn without waiting for it (it never rejects).
  return <WhatsNew data={data} reads={loadOpenReads(session.coach.id, news)} />;
}
