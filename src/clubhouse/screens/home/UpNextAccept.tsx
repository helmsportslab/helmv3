'use client';

import { Check } from 'lucide-react';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { respondToEvent } from '@/app/golf/actions/calendar-events';
import type { ChHomeEvent } from '../../data/home';
import { normalise, useAction, type ActionCopy, type ActionResult, type ServerResult } from '../../lib/use-action';
import { Icon } from '../../ui/Icon';

/**
 * NA-7 (owner pick, 3 Dec 2026; narrowed by the owner the same day: "just put accept or acknowledge"): one Accept key
 * for the event Up next is waiting on. It writes the existing `accepted` status through respondToEvent (the Hub's write,
 * src/lib/calendar/rsvp.ts), reads "Accepted" at once, and goes back to Accept if the server refuses (the toast says so,
 * CH-10001). No other answers, no deadline, no schema change. An owner exception to "Player Home stays as it shipped on
 * 28 Oct".
 *
 * Small on purpose, so any card can carry it: it takes the event and, for tests and preview, the write. The card around
 * it must not be a link (a button can't sit inside one): see UpNext.tsx.
 */
export type ChAcceptWrite = (eventId: string) => Promise<ServerResult>;

const LIVE_ACCEPT: ChAcceptWrite = (eventId) => respondToEvent(eventId, 'accepted') as Promise<ServerResult>;

/** A second tap while the write is out is refused by the gate, quietly. */
function quietBusy(result: ActionResult, copy: ActionCopy): ActionCopy {
  return !result.success && result.error === 'busy' ? { ...copy, quiet: true } : copy;
}

/** Whether a card offers Accept: the player's own answer is still due, and it is an event (a trip has none). */
export function asksToAccept(e: ChHomeEvent): boolean {
  return e.mine === 'needed' && !e.trip;
}

export function AcceptEvent({ e, onAccepted, write = LIVE_ACCEPT }: {
  e: ChHomeEvent;
  /** Told once the server has taken it (the refreshed event no longer asks, but the card keeps saying Accepted). */
  onAccepted?: () => void;
  write?: ChAcceptWrite;
}) {
  const router = useRouter();
  const [accepted, setAccepted] = useState(false);
  const save = useAction(
    'home.accept',
    async () => {
      setAccepted(true);
      // A write that throws (the connection dropped mid-save) is a failure too: useAction says so, and the key goes back
      // to Accept, as it does when the server refuses.
      let res: ServerResult;
      try {
        res = await write(e.id);
      } catch (err) {
        setAccepted(false);
        throw err;
      }
      if (normalise(res).success) {
        onAccepted?.();
        router.refresh();
      } else {
        setAccepted(false);
      }
      return res;
    },
    // The key's own change to Accepted is the confirmation, so success says nothing more.
    () => ({ done: '', failed: `Couldn’t accept ${e.title}`, code: 'CH-10001', about: `accept ${e.id}` }),
    quietBusy,
  );
  return (
    <div className="ch-hm-accept__row">
      {accepted ? (
        <span className="ch-hm-accept is-done" role="status">
          <Icon icon={Check} size={17} />
          Accepted
        </span>
      ) : (
        // An explicit name: a sr-only span's leading space is dropped, so VoiceOver read "AcceptTeam dinner".
        <button data-ctl="CTL-P002-078" type="button" className="ch-hm-accept" aria-label={`Accept ${e.title}`} disabled={save.pending} onClick={() => void save.run()}>
          Accept
        </button>
      )}
    </div>
  );
}
