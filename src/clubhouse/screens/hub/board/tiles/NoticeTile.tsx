'use client';

/**
 * Announcements (RD-003, tile 5): the latest announcement, featured. Its urgency word ("High priority", "Urgent") stands in
 * for the title only when the post is high or urgent. Title in two lines at most, author and time, then the faces of who
 * acknowledged with a dashed face per player not yet, and "5 of 6 acknowledged". A player who has not acknowledged gets one
 * "Got it" button that acts in place; once it lands the button reads "Acknowledged".
 */
import { Check } from 'lucide-react';
import type { ChHubAnnouncement, ChTeamHub } from '../../../../data/hub';
import { haptic } from '../../../../lib/haptics';
import { useAction, type ServerResult } from '../../../../lib/use-action';
import { initials } from '../../../../lib/hub-tab-logic';
import { Icon } from '../../../../ui/Icon';
import { HubFigure } from '../../next/HubFigure';
import { readAgain } from '../../parts';
import { useBoardArrival } from '../arrival';
import { namesLine } from '../../detail/model';
import { noticeTitle } from '../board-model';
import { Tile, TileFailed, type OpenTile } from './Tile';

const FACES = 5;

/** The faces row: who has acknowledged (filled), then a dashed face for each player not yet. */
function AckFaces({ players, notAcked }: { players: string[]; notAcked: string[] | null | undefined }) {
  if (!notAcked) return null;
  const not = new Set(notAcked);
  const yes = players.filter((n) => !not.has(n));
  const dashed = Math.min(notAcked.length, 2);
  const shown = [...yes.slice(0, FACES - dashed).map((n) => ({ n, yes: true })), ...notAcked.slice(0, dashed).map((n) => ({ n, yes: false }))];
  return (
    <span className="ch-sl-faces" aria-hidden="true">
      {shown.map((f, i) => (
        <i key={`${f.n}-${i}`} className={f.yes ? undefined : 'is-not'}>
          {f.yes ? initials(f.n) : ''}
        </i>
      ))}
    </span>
  );
}

export function NoticeTile({
  anns,
  error,
  featured,
  role,
  players,
  covered,
  open,
  isAcked,
  ackPending,
  onAck,
  onCompose,
  onFocusPost,
}: {
  anns: ChHubAnnouncement[];
  error: boolean;
  featured: ChHubAnnouncement | null;
  role: ChTeamHub['role'];
  players: string[];
  covered: boolean;
  open: OpenTile;
  isAcked: (a: ChHubAnnouncement) => boolean;
  ackPending: (a: ChHubAnnouncement) => boolean;
  onAck: (a: ChHubAnnouncement) => Promise<ServerResult>;
  onCompose?: () => void;
  /** Announcements opens on the post the tile shows, which can be an earlier one still waiting on this player. */
  onFocusPost?: (id: string) => void;
}) {
  const coach = role === 'coach';
  const { first } = useBoardArrival();
  // The same write and the same words as the workspace's Got it: a refusal says so (CH-10002), a pending one says so (CH-10409).
  const save = useAction('hub.acknowledge', onAck, (post: ChHubAnnouncement) => ({ done: '', failed: `Couldn’t acknowledge “${post.title}”`, code: 'CH-10002' }), readAgain);
  if (error) {
    return (
      <Tile index={4} tab="ann" title="Announcements" open={open} className="is-failed">
        <TileFailed what="announcements" code="CH-10206" covered={covered} />
      </Tile>
    );
  }
  if (!featured || !anns.length) {
    return (
      <Tile index={4} tab="ann" title="Announcements" open={open} className="is-empty">
        <div className="ch-sl-empty is-left">
          <b>Nothing posted yet</b>
          {coach ? <span>Pin pairings, tee times and changes here.</span> : null}
          {coach && onCompose ? (
            <button data-ctl="CTL-P010-107" type="button" className="ch-sl-btn" data-slips-act onClick={onCompose}>
              Post
            </button>
          ) : null}
        </div>
      </Tile>
    );
  }
  const a = featured;
  const acked = isAcked(a);
  // A Got it this visit adds the viewer's own tick to the loaded count (the page's read follows).
  const mine = !coach && acked && !a.acked ? 1 : 0;
  const title = noticeTitle(a);
  return (
    <Tile index={4} tab="ann" title={title} open={(tab, el) => { onFocusPost?.(a.id); open(tab, el); }} className="ch-sl-notice" label={`${title}: ${a.title}`}>
      <p className="ch-sl-notice__title">{a.title}</p>
      <p className="ch-sl-notice__by">{[a.by, a.when].filter(Boolean).join(' · ')}</p>
      {a.body ? <p className="ch-hd-excerpt">{a.body}</p> : null}
      {/* The totals are a coach's (a player's read has none: both are zero), so a player's tile never says "0 of 0 acknowledged". */}
      {a.needAck && a.recipients > 0 ? (
        <div className="ch-sl-notice__ack">
          {coach ? <AckFaces players={players} notAcked={a.notAcked} /> : null}
          <span className="ch-sl-notice__n ch-num">
            <HubFigure value={a.ackCount + mine} slips={{ tile: 4, first }} /> of {a.recipients} acknowledged
          </span>
          {coach ? (
            <span className="ch-sl-meter" aria-hidden="true">
              <i style={{ width: `${Math.min(1, a.ackCount / a.recipients) * 100}%` }} />
            </span>
          ) : null}
          {coach && a.notAcked?.length ? <span className="ch-hd-still">{`Still to sign: ${namesLine(a.notAcked)}`}</span> : null}
        </div>
      ) : null}
      {!coach && a.needAck ? (
        <>
          <button data-ctl="CTL-P010-108"
            type="button"
            className={'ch-sl-btn' + (acked && !ackPending(a) ? ' is-done' : '')}
            data-slips-act
            disabled={acked || ackPending(a)}
            aria-busy={ackPending(a)}
            onClick={() => {
              haptic('select');
              void save.run(a);
            }}
          >
            {acked && !ackPending(a) ? <Icon icon={Check} size={16} /> : null}
            {acked && !ackPending(a) ? 'Acknowledged' : 'Got it'}
          </button>
          {ackPending(a) ? (
            <span className="ch-hb-saving" role="status" data-ch-code="CH-10409">
              Acknowledging {a.title}…
            </span>
          ) : null}
        </>
      ) : null}
    </Tile>
  );
}
