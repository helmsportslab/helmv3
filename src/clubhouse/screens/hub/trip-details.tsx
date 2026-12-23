'use client';

import type { ChHubTrip } from '../../data/hub';
import { Input, Textarea } from '../../ui/Input';
import { Field } from './sheets';
import type { ChTripDetails } from './writes';

/*
 * What a traveler needs beyond the days and the hotel's name, on both trip forms (Plan a trip and Edit trip). All six are
 * optional, and Travel shows a player each one that has something in it. The lengths are the ones the server takes.
 */

type DetailKey = keyof ChTripDetails;

export const NO_DETAILS: ChTripDetails = { hotelAddress: '', hotelPhone: '', uniform: '', gear: '', rooms: '', flight: '' };

/** The six as the page has them. */
export const detailsOf = (t: ChHubTrip | null): ChTripDetails => ({
  hotelAddress: t?.hotelAddress ?? '',
  hotelPhone: t?.hotelPhone ?? '',
  uniform: t?.uniform ?? '',
  gear: t?.gear ?? '',
  rooms: t?.rooms ?? '',
  flight: t?.flight ?? '',
});

/** The ones the coach changed. An untouched one is not sent, so a value this page can't show is never cleared by a save. */
export function changedDetails(now: ChTripDetails, was: ChTripDetails): Partial<ChTripDetails> | undefined {
  const keys = (Object.keys(now) as DetailKey[]).filter((k) => now[k].trim() !== was[k].trim());
  return keys.length ? Object.fromEntries(keys.map((k) => [k, now[k]])) : undefined;
}

interface PartProps {
  id: string;
  v: ChTripDetails;
  onChange: (key: DetailKey, value: string) => void;
}

/** Under the hotel's name: where it is and its number. On Travel the address opens a map and the number calls. */
export function HotelDetails({ id, v, onChange }: PartProps) {
  return (
    <>
      <Field label="Hotel address" id={`${id}-hotelAddress`} optional>
        <Input kind="text" id={`${id}-hotelAddress`} className="ch-input" maxLength={500} value={v.hotelAddress} onChange={(e) => onChange('hotelAddress', e.target.value)} />
      </Field>
      <Field label="Hotel phone" id={`${id}-hotelPhone`} optional>
        <Input kind="tel" type="tel" id={`${id}-hotelPhone`} className="ch-input" maxLength={50} value={v.hotelPhone} onChange={(e) => onChange('hotelPhone', e.target.value)} />
      </Field>
    </>
  );
}

/** Uniform, gear and rooms; flight details for a trip by air, and for any trip that already has some. */
export function PackDetails({ id, v, onChange, byAir }: PartProps & { byAir: boolean }) {
  return (
    <>
      {(byAir || v.flight !== '') && (
        <Field label="Flight details" id={`${id}-flight`} optional>
          <Textarea kind="notes" id={`${id}-flight`} className="ch-textarea" rows={2} maxLength={1000} value={v.flight} onChange={(e) => onChange('flight', e.target.value)} />
        </Field>
      )}
      <Field label="Rooms" id={`${id}-rooms`} optional>
        <Textarea kind="notes" id={`${id}-rooms`} className="ch-textarea" rows={3} maxLength={2000} value={v.rooms} onChange={(e) => onChange('rooms', e.target.value)} />
      </Field>
      <Field label="Uniform" id={`${id}-uniform`} optional>
        <Input kind="text" id={`${id}-uniform`} className="ch-input" maxLength={1000} value={v.uniform} onChange={(e) => onChange('uniform', e.target.value)} />
      </Field>
      <Field label="Gear" id={`${id}-gear`} optional>
        <Input kind="text" id={`${id}-gear`} className="ch-input" maxLength={2000} value={v.gear} onChange={(e) => onChange('gear', e.target.value)} />
      </Field>
    </>
  );
}
