import { NoTeam } from '../../ui/NoTeam';

/**
 * Signed in, but on no team: the whole page says so (CH-7308). `left` is a player a coach took off a team or marked
 * inactive (MSG-C20): the page says that is why the chats are gone, by the team's name when the notice has it.
 */
export function MessagesNoTeam({ coach, left = null }: { coach: boolean; left?: { teamName: string | null } | null }) {
  const body = left
    ? `You’re no longer on ${left.teamName ?? 'this team'}, so its messages are closed for you. Messages open again when you’re on a team roster.`
    : 'Messages open once you’re on a team roster, with your coaches and teammates.';
  return (
      <main className="ch-ms ch-ms--first" data-canopy="" data-ch-ms-v2="on">
        <MessagesHead />
        <div className="ch-msv-noteam">
          <NoTeam code="CH-7308" coach={coach} before={!!left} body={body} />
        </div>
      </main>
    );
}

/**
 * The page's framed head over a whole-page empty (states audit c4, c9): on desktop the first-run and no-team pages open
 * under the same head as every other page, not on a bare canvas. The phone's bar carries the title, so the head is not
 * drawn there (messages.css).
 */
export function MessagesHead({ brief }: { brief?: string }) {
  return (
    <header className="ch-ms-head" data-canopy-head="tight">
      <h1>Messages</h1>
      {brief && <p>{brief}</p>}
    </header>
  );
}
