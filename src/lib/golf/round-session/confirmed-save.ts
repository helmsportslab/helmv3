import type { PartialRoundData } from '@/app/golf/actions/round-partial';

/**
 * What the server last said it holds of this round (EAR-C38).
 *
 * Hiding the page sends the whole round, so a locked phone never loses a shot. Sent on every tab switch it is mostly the
 * same round again. This remembers the last round the server confirmed, and the hide skips its send only when that is
 * exactly the round on screen. Anything less than sure sends: a save still out, a save whose answer was lost, or a lock
 * send nobody has seen land.
 */
export interface ConfirmedSave {
  /** A save is going out. Until it lands nothing is confirmed, since it may or may not be on the server. */
  started: (data: PartialRoundData) => number;
  /** The server took the save `started` returned `ticket` for. Counts only while it is the last one sent. */
  landed: (ticket: number) => void;
  /** A lock send went out. `onlyUnread`: no earlier write is still unread, so a moved round can only mean this one. */
  beaconed: (data: PartialRoundData, onlyUnread: boolean) => void;
  /** The server's round moved after a write this phone couldn't read the answer to. */
  unreadLanded: () => void;
  /** Whether the server is known to hold exactly this round. */
  holds: (data: PartialRoundData) => boolean;
}

/** The round as one string. The lock token isn't part of the round, and holes opened again always send. */
function signature({ expectedUpdatedAt: _token, reopenedHoles: _reopened, ...round }: PartialRoundData): string {
  return JSON.stringify(Object.entries(round).sort(([a], [b]) => (a < b ? -1 : 1)).filter(([, value]) => value !== undefined));
}

export function createConfirmedSave(): ConfirmedSave {
  let ticket = 0;
  let sent: string | null = null;
  let unread: string | null = null;
  let confirmed: string | null = null;
  const send = (data: PartialRoundData) => {
    ticket += 1;
    sent = signature(data);
    unread = null;
    confirmed = null;
    return ticket;
  };
  return {
    started: send,
    landed(of) {
      if (of === ticket) confirmed = sent;
    },
    beaconed(data, onlyUnread) {
      send(data);
      unread = onlyUnread ? sent : null;
    },
    unreadLanded() {
      if (unread !== null) confirmed = unread;
      unread = null;
    },
    holds: (data) => confirmed !== null && !data.reopenedHoles?.length && confirmed === signature(data),
  };
}
