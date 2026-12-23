'use client';

import { Users } from 'lucide-react';
import { useId, useMemo, useState, type FormEvent } from 'react';
import type { ChHubTrip, ChTeamHub } from '../../data/hub';
import { tripWindow } from '../../data/hub-shape';
import { normalise, useAction } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { Modal } from '../../ui/Modal';
import { TravelerChoice } from './sheets';
import { ClassClashes, useClassCheck } from './TravelerClasses';
import { TRAVELERS_NOT_YET, type ChHubWrites } from './writes';

/**
 * Who is on one trip (the coach's): the whole team or chosen players, with the same class check Plan a trip runs. It
 * changes the trip's own list only; the calendar event keeps its invitees. A save that fails keeps what was chosen.
 */
export function TripTravelersSheet({
  trip,
  onClose,
  teamId,
  players,
  playersError,
  write,
  readClasses,
  onDone,
}: {
  /** The trip whose travelers are being chosen; null while the sheet is closed. */
  trip: ChHubTrip | null;
  onClose: () => void;
  teamId: string;
  players: ChTeamHub['players'];
  playersError: boolean;
  write: NonNullable<ChHubWrites['setTripTravelers']>;
  readClasses: ChHubWrites['travelerClasses'];
  /** After the list is saved: the page reads again. */
  onDone: () => void;
}) {
  const id = useId();
  // Keep the last trip while the sheet closes, so it doesn't change shape on the way out.
  const [last, setLast] = useState<ChHubTrip | null>(trip);
  const [whole, setWhole] = useState(trip?.wholeTeam ?? false);
  const [picked, setPicked] = useState<string[]>(trip?.wholeTeam ? [] : (trip?.travelerIds ?? []));
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(trip != null);
  if ((trip != null) !== wasOpen || (trip && trip !== last)) {
    setWasOpen(trip != null);
    if (trip) {
      setLast(trip);
      setWhole(trip.wholeTeam ?? false);
      setPicked(trip.wholeTeam ? [] : (trip.travelerIds ?? []));
      setTried(false);
    }
  }
  const t = trip ?? last;
  const names = useMemo(() => new Map(players.map((p) => [p.id, p.name])), [players]);
  const chosen = useMemo(() => picked.filter((x) => names.has(x)), [picked, names]);
  const span = trip && !whole ? tripWindow({ departDate: trip.departDate ?? '', departTime: trip.departTime ?? '', returnDate: trip.returnDate ?? '', returnTime: trip.returnTime ?? '' }, null) : null;
  const classCheck = useClassCheck(readClasses, teamId, chosen, span);

  // What follows a landed save is inside the action, so the toast's Retry does it too.
  const save = useAction(
    'hub.tripTravelers',
    async (i: { tripId: string; name: string; wholeTeam: boolean; playerIds: string[] }) => {
      const res = normalise(await write(i.tripId, { wholeTeam: i.wholeTeam, playerIds: i.playerIds }));
      if (!res.success) return res;
      if (res.data?.kept === false) return { success: false, error: TRAVELERS_NOT_YET };
      onClose();
      onDone();
      return { success: true };
    },
    (i) => ({ done: `${i.name} travelers updated`, failed: `Couldn’t update who’s on ${i.name}`, hint: 'Your choices are still here.', code: 'CH-10015' }),
  );

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!t) return;
    if (!whole && chosen.length === 0) {
      setTried(true);
      document.querySelector<HTMLElement>(`[id="${id}-players"] button`)?.focus();
      return;
    }
    void save.run({ tripId: t.id, name: t.name, wholeTeam: whole, playerIds: whole ? [] : chosen });
  };

  // Who was chosen when the sheet opened: the same people in another order is no change.
  const was = t?.wholeTeam ? [] : (t?.travelerIds ?? []);
  const dirty = whole !== (t?.wholeTeam ?? false) || (!whole && (picked.length !== was.length || picked.some((x) => !was.includes(x))));
  const guard = useDiscardGuard({ open: trip != null, dirty, busy: save.pending, onClose });

  return (
    <>
    <Modal
      open={guard.formOpen}
      onClose={guard.requestClose}
      busy={save.pending}
      icon={Users}
      title="Edit travelers"
      description={t ? `${t.name}${t.dates ? ` · ${t.dates}` : ''}` : undefined}
      footer={
        <>
          <Button data-ctl="CTL-P010-102" variant="ghost" onClick={guard.requestClose} disabled={save.pending}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P010-103" variant="primary" busy={save.pending} feel={null} onClick={() => submit()}>
            {save.pending ? 'Saving…' : 'Save travelers'}
          </Button>
        </>
      }
    >
      <form className="ch-hb-form" onSubmit={submit} noValidate>
        <TravelerChoice id={id} whole={whole} onWhole={setWhole} players={players} error={playersError} picked={picked} onChange={setPicked} tried={tried} />
        {t?.eventId ? <span className="ch-field__help">This changes the trip only. Its calendar event keeps its own invitees.</span> : null}
        {!whole && <ClassClashes check={classCheck.check} names={names} onRetry={classCheck.retry} />}
      </form>
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}
