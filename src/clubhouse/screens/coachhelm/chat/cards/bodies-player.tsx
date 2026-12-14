'use client';

import { valueOf, restOf } from './facts';
import { Body, Diff, Thing, tense } from './kit';
import type { BodyProps } from './bodies-schedule';

/**
 * A player's own cards (their Ask may act for them, behind their own Confirm; owner, 11 Dec 2026). The plan
 * (`src/lib/coachhelm/v3/chat/tasks/player-tasks.ts`) says who sees the answer (their coaches) and what Undo does; these
 * bodies draw the thing the player is answering and their answer, and the shared frame (`Body`) draws that line, the Undo
 * window and Details. Nothing here is sent to a teammate.
 */

/** "Going (was Maybe)", as the plan writes a changed reply. */
const CHANGED = /^(.*) \(was (.*)\)$/;

// ---------------------------------------------------------------------------------------------------------------------
// P1. A reply to an event
// ---------------------------------------------------------------------------------------------------------------------

export function ReplyBody(props: BodyProps) {
  const { proposal: p, phase } = props;
  const reply = valueOf(p, 'Your reply') ?? '';
  const changed = CHANGED.exec(reply);
  const lede = p.visible_note ?? 'Your coaches see your reply.';
  const when = valueOf(p, 'When');
  return (
    <Body label={lede} card={props} rows={restOf(p, ['Event', 'When', 'Your reply', 'Who sees it'])}>
      <Thing title={valueOf(p, 'Event') ?? p.summary} lines={[when && <span className="ch-num">{when}</span>]} />
      {changed ? (
        <Diff now={changed[2]!} after={changed[1]!} />
      ) : (
        <p className="ch-akc-subject">{tense(phase, { will: `Your reply: ${reply}`, did: `You replied: ${reply}`, not: 'Not sent. You have not replied.' })}</p>
      )}
    </Body>
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// P2. Acknowledging an announcement
// ---------------------------------------------------------------------------------------------------------------------

export function AckBody(props: BodyProps) {
  const { proposal: p, phase } = props;
  const lede = p.visible_note ?? 'Your coaches see that you acknowledged it.';
  return (
    <Body label={lede} card={props} rows={restOf(p, ['Announcement', 'Posted', 'Who sees it'])}>
      <Thing title={valueOf(p, 'Announcement') ?? p.summary} meta={[valueOf(p, 'Posted') && `Posted ${valueOf(p, 'Posted')}`]} />
      <p className="ch-akc-subject">{tense(phase, { will: 'You have read it and will act on it.', did: 'Acknowledged.', not: 'Not acknowledged.' })}</p>
    </Body>
  );
}
