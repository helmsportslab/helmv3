'use client';

import { CalendarPlus } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { addPlayerToComingEvents, newPlayerEvents } from '@/app/golf/actions/new-player-events';
import { chReport } from '../../lib/track';
import { plural, pluralWord } from '../../lib/plural';
import { useAction, type ActionCopy } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';

/** The link in the "New Player Joined" notice (teams.ts): the roster asks about that player's coming events. */
export const NEW_PLAYER_PARAM = 'newPlayer';
const ASK = 'ch:new-player-events';

/** A player just came onto the roster by the coach's own tap (Approve): ask about their coming events. */
export function askNewPlayerEvents(playerId: string) {
  window.dispatchEvent(new CustomEvent<string>(ASK, { detail: playerId }));
}

type Question = { playerId: string; firstName: string; count: number };

const copy = (q: Question): ActionCopy => ({
  done: `${q.firstName} added to ${plural(q.count, 'coming event')}`,
  failed: `Couldn’t add ${q.firstName} to your events`,
  hint: 'Nothing was changed. Try again.',
  code: 'CH-3012',
});

/**
 * CH-3503 (calendar-11): "Add Sam to 14 coming events?", asked once when a player joins. Events invite the players who
 * were on the team when the coach made them, so someone who joins later is on none. Nothing is added until the coach taps
 * Add all, and nothing is sent to the player then either. With no such event there is no question.
 *
 * Mounted beside the roster (routes/roster.tsx). It opens from the notice's link (`?newPlayer=`), dropped from the address
 * so a reload or Back doesn't ask again, and from `askNewPlayerEvents`. Several players are asked about one at a time.
 */
export function NewPlayerEvents() {
  const [waiting, setWaiting] = useState<string[]>([]);
  const [question, setQuestion] = useState<Question | null>(null);
  const [open, setOpen] = useState(false);
  const asked = useRef(new Set<string>());
  const add = useAction('roster.addNewPlayerEvents', (q: Question) => addPlayerToComingEvents(q.playerId), copy);

  const ask = useCallback((id: string) => {
    if (asked.current.has(id)) return;
    asked.current.add(id);
    setWaiting((ids) => [...ids, id]);
  }, []);
  // Read through the router, so a notice opened while the roster is already on screen asks too.
  const linked = useSearchParams().get(NEW_PLAYER_PARAM);
  useEffect(() => {
    if (!linked) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(NEW_PLAYER_PARAM);
    window.history.replaceState(window.history.state, '', url.pathname + url.search);
    ask(linked);
  }, [ask, linked]);
  useEffect(() => {
    const onAsk = (e: Event) => ask((e as CustomEvent<string>).detail);
    window.addEventListener(ASK, onAsk);
    return () => window.removeEventListener(ASK, onAsk);
  }, [ask]);

  const next = waiting[0];
  useEffect(() => {
    if (!next || open) return;
    let left = false;
    const done = () => setWaiting((ids) => ids.filter((id) => id !== next));
    newPlayerEvents(next)
      .then((res) => {
        if (left) return;
        if (res.success && res.data.count > 0) {
          setQuestion({ playerId: next, ...res.data });
          setOpen(true);
        }
        done();
      })
      .catch((err: unknown) => {
        // An offer that couldn't be worked out is not made; the roster itself is fine, so nothing is said over it.
        chReport(err, { surface: 'roster', action: 'roster.newPlayerEvents' });
        if (!left) done();
      });
    return () => {
      left = true;
    };
  }, [next, open]);

  const close = useCallback(() => setOpen(false), []);
  const name = question?.firstName ?? '';
  const count = question?.count ?? 0;
  return (
    <Modal
      code="CH-3503"
      open={open}
      onClose={add.pending ? () => {} : close}
      width={460}
      icon={CalendarPlus}
      title={`Add ${name} to ${plural(count, 'coming event')}?`}
      description={`Most of your team is already on ${pluralWord(count, 'it', 'them')}. ${name} joined after you made ${pluralWord(count, 'it', 'them')}.`}
      footer={
        <>
          <Button data-ctl="CTL-P003-065" variant="ghost" disabled={add.pending} onClick={close}>
            Not now
          </Button>
          <Button
            data-ctl="CTL-P003-066"
            variant="primary"
            busy={add.pending}
            onClick={() => {
              if (question) void add.run(question).then((res) => res.success && close());
            }}
          >
            {add.pending ? 'Adding…' : count === 1 ? 'Add' : 'Add all'}
          </Button>
        </>
      }
    >
      <p className="ch-rs-remove">Practices, meetings and other team events that haven’t started. {name} sees them on their calendar, and isn’t sent a message.</p>
    </Modal>
  );
}
