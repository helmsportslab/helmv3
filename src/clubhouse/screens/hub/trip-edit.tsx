'use client';

import { Segmented } from '../../ui/Segmented';
import { Pencil } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { ChHubTrip } from '../../data/hub';
import { Button } from '../../ui/Button';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { Modal } from '../../ui/Modal';
import { Switch } from '../../ui/Switch';
import { normalise, useAction } from '../../lib/use-action';
import { Field, TRANSPORTS } from './sheets';
import { changedDetails, detailsOf, HotelDetails, PackDetails } from './trip-details';
import type { ChHubWrites, ChTripDetails, ChTripEdit, ChTripInput } from './writes';
import { Input, Textarea } from '../../ui/Input';

type Draft = Omit<ChTripEdit, 'id' | 'details'>;

const asTransport = (t: string | null): ChTripInput['transport'] | null => TRANSPORTS.find(([k]) => k === t)?.[0] ?? null;

/** The trip as the page has it. */
const draftOf = (t: ChHubTrip | null): Draft => ({
  name: t?.name ?? '',
  destination: t?.destination ?? '',
  transport: asTransport(t?.transport ?? null),
  departDate: t?.departDate ?? '',
  departTime: t?.departTime ?? '',
  from: t?.from ?? '',
  returnDate: t?.returnDate ?? '',
  returnTime: t?.returnTime ?? '',
  hotel: t?.hotel ?? '',
  notes: t?.notes ?? '',
});

/**
 * Edit a trip (the coach's): the same fields as Plan a trip, over the trip as saved, dates and times included, so a
 * wrong day or hour can be fixed. Who travels comes from the trip's calendar event and is changed in Calendar, not here.
 * A save that fails keeps what was typed; the sheet closes only when the save lands.
 */
export function TripEditSheet({
  trip,
  onClose,
  write,
  onDone,
}: {
  /** The trip being edited; null while the sheet is closed. */
  trip: ChHubTrip | null;
  onClose: () => void;
  write: ChHubWrites['editTrip'];
  /** After a trip is saved: the page reads again. */
  onDone: () => void;
}) {
  const id = useId();
  const open = trip != null;
  // Keep the last trip while the sheet closes, so it doesn't change shape on the way out.
  const [last, setLast] = useState<ChHubTrip | null>(trip);
  const [v, setV] = useState<Draft>(() => draftOf(trip));
  const [more, setMore] = useState<ChTripDetails>(() => detailsOf(trip));
  const [tried, setTried] = useState(false);
  const [tell, setTell] = useState(true);
  if (trip && trip !== last) {
    setLast(trip);
    setV(draftOf(trip));
    setMore(detailsOf(trip));
    setTried(false);
    setTell(true);
  }
  const t = trip ?? last;

  const set = (k: keyof Draft) => (e: { target: { value: string } }) => { const value = e.target.value; setV((cur) => ({ ...cur, [k]: value })); };
  const onMore = (k: keyof ChTripDetails, value: string) => setMore((cur) => ({ ...cur, [k]: value }));
  const changed = changedDetails(more, detailsOf(t));
  const errs = {
    name: tried && v.name.trim().length < 3 ? 'Name the trip, at least three characters.' : null,
    destination: tried && !v.destination.trim() ? 'Where is the team going?' : null,
    departDate: tried && !v.departDate ? 'Pick the day the team leaves.' : null,
    returnDate: tried && v.returnDate && v.departDate && v.returnDate < v.departDate ? 'The return can’t be before the departure.' : null,
  };
  const invalid = v.name.trim().length < 3 || !v.destination.trim() || !v.departDate || (!!v.returnDate && v.returnDate < v.departDate);

  // What follows a landed save (the close and the page's re-read) is inside the action, so the toast's Retry does it too.
  const save = useAction(
    'hub.editTrip',
    async ({ tell: tellThem, ...input }: ChTripEdit & { tell: boolean }) => {
      const res = await write(input, tellThem);
      if (normalise(res).success) {
        onClose();
        onDone();
      }
      return res;
    },
    (input) => ({ done: `${input.name} updated`, failed: `Couldn’t update ${input.name || 'the trip'}`, hint: 'What you entered is still here.', code: 'CH-10013' }),
  );

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!t) return;
    setTried(true);
    if (invalid) {
      // The refusal is said beside the field (role=alert) and focus moves to the first one, as Add a class does.
      const first = v.name.trim().length < 3 ? 'name' : !v.destination.trim() ? 'destination' : !v.departDate ? 'departDate' : 'returnDate';
      document.getElementById(`${id}-${first}`)?.focus();
      return;
    }
    void save.run({ id: t.id, ...v, ...(changed && { details: changed }), tell: tell && t.upcoming });
  };

  // A date or a time opens its picker (the type wins); the text ones take the text keyboard. Return saves the trip
  // (the hidden submit button), so the key reads Done.
  const input = (
    k: 'name' | 'destination' | 'departDate' | 'departTime' | 'from' | 'returnDate' | 'returnTime' | 'hotel',
    label: string,
    type = 'text',
    err?: string | null,
    code?: string,
    extra?: { optional?: boolean; min?: string },
  ) => (
    <Field label={label} id={`${id}-${k}`} error={err} errorCode={code} optional={extra?.optional}>
      <Input
        kind="text"
        enterKeyHint="done"
        id={`${id}-${k}`}
        className="ch-input"
        type={type}
        value={v[k]}
        min={extra?.min || undefined}
        onChange={set(k)}
        aria-invalid={!!err}
        aria-describedby={err ? `${id}-${k}-err` : undefined}
      />
    </Field>
  );

  const guard = useDiscardGuard({
    open,
    dirty: !!changed || JSON.stringify(v) !== JSON.stringify(draftOf(t)),
    busy: save.pending,
    // The same trip opened again keeps this form, so what was let go is put back to the trip as saved.
    onClose: () => {
      setV(draftOf(t));
      setMore(detailsOf(t));
      setTried(false);
      onClose();
    },
  });

  return (
    <>
    <Modal
      open={guard.formOpen}
      onClose={guard.requestClose}
      busy={save.pending}
      icon={Pencil}
      title="Edit trip"
      description={t ? `${t.name}${t.dates ? ` · ${t.dates}` : ''}` : undefined}
      footer={
        <>
          <Button data-ctl="CTL-P010-047" variant="ghost" onClick={guard.requestClose} disabled={save.pending}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P010-048" variant="primary" busy={save.pending} feel={null} onClick={() => submit()}>
            {save.pending ? 'Saving…' : 'Save changes'}
          </Button>
        </>
      }
    >
      <form className="ch-hb-form" onSubmit={submit} noValidate>
        {input('name', 'Trip', 'text', errs.name, 'CH-10103')}
        {input('destination', 'Where', 'text', errs.destination, 'CH-10104')}
        <div className="ch-field">
          <span className="ch-field__label">Getting there</span>
          <Segmented label="Getting there" block value={v.transport} onChange={(k) => setV((cur) => ({ ...cur, transport: k }))} options={TRANSPORTS.map(([k, l]) => ({ value: k, label: l }))} />
        </div>
        <div className="ch-hb-2">
          {input('departDate', 'Departs', 'date', errs.departDate, 'CH-10105')}
          {input('departTime', 'Departure time', 'time')}
        </div>
        {input('from', 'From', 'text', null, undefined, { optional: true })}
        <div className="ch-hb-2">
          {input('returnDate', 'Returns', 'date', errs.returnDate, 'CH-10106', { min: v.departDate })}
          {input('returnTime', 'Return time', 'time')}
        </div>
        {input('hotel', 'Hotel', 'text', null, undefined, { optional: true })}
        <HotelDetails id={id} v={more} onChange={onMore} />
        <Field label="Itinerary for the players" id={`${id}-notes`} optional>
          <Textarea kind="notes" id={`${id}-notes`} className="ch-textarea" rows={4} value={v.notes} onChange={set('notes')} />
        </Field>
        <PackDetails id={id} v={more} onChange={onMore} byAir={v.transport === 'flight'} />
        {t?.upcoming && (
          <div className="ch-hb-opts">
            <Switch checked={tell} onChange={setTell} label="Tell the travelers" />
            <span className="ch-field__help">They get a notice when a day, time, place, ride or the hotel changes. Other edits send nothing.</span>
          </div>
        )}
        <button data-ctl="CTL-P010-050" type="submit" hidden />
      </form>
    </Modal>
    <DiscardAsk guard={guard} />
    </>
  );
}
