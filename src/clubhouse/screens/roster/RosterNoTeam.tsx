import type { ChNoTeamReason } from '../../data/roster-player';
import { NoTeam } from '../../ui/NoTeam';
import '../../styles/roster.css';

/**
 * roster-10: a player's sentence says why there is no team and the one thing to do about it. `settings` is Golf profile, where a
 * player joins with a code or cancels a request; an inactive player's way back is their coach, so that one has no button.
 */
const WHY: Record<ChNoTeamReason, { body: string; settings: boolean; before: boolean }> = {
  waiting: { body: 'Your request to join is waiting for the coach. Your teammates appear here once it’s approved.', settings: true, before: false },
  inactive: { body: 'Your coach has marked you inactive. Ask your coach to make you active to see your teammates again.', settings: false, before: true },
  removed: { body: 'You’re no longer on your last team’s roster. To join a team, enter its code in Golf profile.', settings: true, before: true },
  never: { body: 'Ask your coach for the team code, then enter it in Golf profile. Your teammates appear here once you’re on the team.', settings: true, before: false },
};
/** The reason didn't load: true for all four. */
const UNKNOWN = { body: 'Your teammates appear here while you’re on a team.', settings: true, before: false };

/**
 * Signed in with no active team: the whole page says so (CH-3306 for a coach, CH-3308 for a player).
 * Not `.ch-rs`: under 820px that class stays hidden until the phone view takes over, and this page has none.
 */
export function RosterNoTeam({ viewer = 'coach', reason = null }: { viewer?: 'coach' | 'player'; reason?: ChNoTeamReason | null }) {
  const why = reason ? WHY[reason] : UNKNOWN;
  return (
    // The canopy's material, as on Roster itself (P003 #1); the title is the page's h1.
    <main className="ch-rs-none" data-canopy="">
      <h1 className="ch-sr-only">Roster</h1>
      {viewer === 'player' ? (
        <NoTeam code="CH-3308" coach={false} body={why.body} action={why.settings} before={why.before} />
      ) : (
        <NoTeam code="CH-3306" coach body="Your players appear here once your team is set up." />
      )}
    </main>
  );
}
