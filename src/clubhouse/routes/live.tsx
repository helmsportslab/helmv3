import 'server-only';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { loadEventScope, loadLiveRounds, loadScopeName } from '../data/live-rounds';
import { scopeFromParams, type LiveScope } from '../live/scope';
import { LiveDenied, LiveNoTeam, LiveView } from '../screens/live/LiveView';
import { resolveClubhouseTeam } from './team';
import '../styles/live.css';

/**
 * /golf/dashboard/live in Clubhouse, for coaches: every player who is out right now. The team is the coach's own
 * (resolveClubhouseTeam), never one named in the address. The query narrows the list (`?event=`, `?qualifier=`,
 * `?session=`, `?player=`, `?type=`); a value that is not a plain id is dropped. A player's address opens Home (the
 * layout redirects them). Server data first: the client polls after paint.
 */
export async function ClubhouseLiveRoute({ params }: { params: Record<string, string | string[] | undefined> }) {
  const session = await getGolfSessionProfile();
  if (!session?.coach) return null;
  const team = await resolveClubhouseTeam(session);
  // No active team for this coach: the one "not on a team" state, as every other screen draws it (GAP-S-12); a team
  // that is not a coach's to read is the restricted state with the way Home (CH-16609), never an empty list.
  if (!team) return <LiveNoTeam />;
  if (team.role !== 'coach') return <LiveDenied />;
  let scope: LiveScope | undefined = scopeFromParams(params);
  if (scope.eventId) {
    const resolved = await loadEventScope({ teamId: team.teamId, eventId: scope.eventId });
    scope = resolved ? { ...scope, ...resolved } : { ...scope, eventId: undefined };
  }
  // A narrowed page says what it is narrowed to: the player or the qualifier by name, else the event's own title.
  const [snapshot, name] = await Promise.all([
    loadLiveRounds({ teamId: team.teamId, viewer: { role: 'coach', playerId: null }, scope }),
    loadScopeName({ teamId: team.teamId, scope }),
  ]);
  if (scope.playerId || scope.qualifierId) scope = { ...scope, label: name };
  return <LiveView initial={snapshot} scope={scope} />;
}
