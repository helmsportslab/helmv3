'use client';

import { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { updateTournament } from '@/app/golf/actions/tournaments';
import { updateGolfTravelItinerary } from '@/app/golf/actions/travel';
import { createTournamentFromCalendar } from '@/app/golf/actions/tournaments-calendar';
import { newRequestId } from '../../data/recruiting-shape';
import { haptic } from '../../lib/haptics';
import { useAction } from '../../lib/use-action';
import { Button } from '../../ui/Button';
import { Section } from '../../ui/Section';
import { Select } from '../../ui/Select';
import { Skeleton } from '../../ui/States';
import { useToast } from '../../ui/Toast';
import { LIVE_WRITES } from '../qualifiers/writes';
import { TournamentFields } from './fields/TournamentFields';
import { refusalNotice, type TournamentRefusal } from './fields/refusals';
import { initialTourState, receiptSentence, LOCK_NOT_SAVED, TIEBREAK_NOT_SAVED, toCreatePayload, validate, type ChTourErrors, type ChTourState } from './fields/rounds-model';
import { TourCrumb, TourFailed, TourHead, TourLoading, TourMain, TourPhoneTop, tourGate, useTourPhone } from './parts';
import { useTourPaths } from './paths';
import { useLeaveGuard } from './use-leave-guard';
import { stateFromDraft, toUpdateInput } from './edit-model';
import { needsReload, refusalText } from './tour-write';
import type { ChTourFormData, EventFormProps } from './types';
import '../../styles/tournament-fields.css';
import '../../styles/tournaments-lineup.css';
import { Input } from '../../ui/Input';

const TITLE_ID = 'ch-tour-form-title';
const NO_QUALIFIER = '';
const NO_TRIP = '';

/**
 * New event (plan 4.33, 5.2). The calendar editor's tournament section, on its own page: the same fields
 * (`TournamentFields`) and the same write (`createTournamentFromCalendar`, one calendar entry per round), so a
 * tournament made here and one made from the calendar are the same thing. Coach only; a full page on desktop and on
 * the phone. Edit event is the same page on the event's saved values: the same fields, saved through
 * `updateTournament` with the version it was opened at (a changed event is refused as stale, never overwritten).
 */
export function EventForm({ data, load, phone: forced }: EventFormProps) {
  const phone = useTourPhone(forced);
  const title = data.mode === 'edit' ? 'Edit event' : 'New event';
  return tourGate(load, {
    loading: () => (
      <TourLoading view="form" phone={phone} title={title} className="ch-tour-lu-form">
        <Skeleton width="100%" height={52} radius={12} />
        <Skeleton width="100%" height={phone ? 420 : 360} radius={16} shape="solid" />
      </TourLoading>
    ),
    failed: () => <TourFailed view="form" phone={phone} id={TITLE_ID} eyebrow="Tournaments" title={title} className="ch-tour-lu-form" />,
    ready: () => <NewEvent data={data} phone={phone} />,
  });
}

/** This page has no Track switch, so the course message says what to do here. */
const errorsFor = (s: ChTourState): ChTourErrors => {
  const e = validate(s);
  if (e.course) e.course = { code: e.course.code, text: 'Pick the course the team plays, or give each round its own.' };
  return e;
};

const FIELD_IDS: Array<[keyof ChTourErrors, string]> = [
  ['name', 'ch-tour-form-name'],
  ['days', 'ch-tfx-days'],
  ['course', 'ch-tfx-course'],
  ['rounds', 'ch-tfx-days'],
  ['counting', 'ch-tfx-counting'],
  ['resultsUrl', 'ch-tfx-results'],
];

/** Moves the event's trip link: the new trip first, then the old one is let go, so a failure never leaves the event with none. */
async function linkTrip(from: string, to: string, roundEventId: string | null): Promise<boolean> {
  try {
    if (to) {
      if (!roundEventId) return false;
      if (!(await updateGolfTravelItinerary({ id: to, event_id: roundEventId })).success) return false;
    }
    return !from || from === to || (await updateGolfTravelItinerary({ id: from, event_id: null })).success;
  } catch {
    // The event itself is saved: say only that the link is not.
    return false;
  }
}

function NewEvent({ data, phone }: { data: ChTourFormData; phone: boolean }) {
  const paths = useTourPaths();
  const router = useRouter();
  const toast = useToast();
  const editing = data.mode === 'edit' && !!data.eventId;
  const [state, setState] = useState<ChTourState>(() =>
    editing ? stateFromDraft(data.initial, data.courses, data.timezone) : initialTourState(data.today, data.today, { name: data.fromCalendar?.title ?? '' }),
  );
  // The version the page was opened at, and the one the last save returned: each save compares against it.
  const version = useRef<number | null>(data.initial.version);
  const [qualifierId, setQualifierId] = useState(NO_QUALIFIER);
  // The link is saved on the trip, so a changed one is its own save after the event's (TRN-C19).
  const savedTrip = editing ? (data.initial.itineraryId ?? NO_TRIP) : NO_TRIP;
  const [tripId, setTripId] = useState(savedTrip);
  const [touched, setTouched] = useState(false);
  const back = editing && data.eventId ? paths.desk(data.eventId) : paths.home();
  const now = JSON.stringify([state, qualifierId, tripId]);
  const [opened] = useState(now);
  const { question, leave } = useLeaveGuard(now !== opened, back);
  const [said, setSaid] = useState('');
  const [stale, setStale] = useState(false);
  const [note, setNote] = useState<{ code: string; text: string } | null>(null);
  // One request id per distinct payload: a second tap or a Retry after a lost reply replays the same save.
  const attempt = useRef<{ sig: string; id: string } | null>(null);
  // Set once this save has drawn its own outcome. A save that throws never gets there, so useAction's error toast and
  // haptic speak for it instead of the coach hearing nothing.
  const surfaced = useRef(false);

  const errors = errorsFor(state);
  const qualifier = data.qualifiers.find((q) => q.id === qualifierId) ?? null;

  const requestIdFor = (sig: string) => {
    if (attempt.current?.sig === sig) return attempt.current.id;
    attempt.current = { sig, id: newRequestId() };
    return attempt.current.id;
  };

  const save = useAction<[], unknown>(
    editing ? 'tournaments.update' : 'tournaments.create',
    async () => {
      surfaced.current = false;
      setNote(null);
      if (editing && data.eventId) {
        if (version.current == null) {
          setNote({ code: 'CH-16060', text: refusalText('failed') });
          surfaced.current = true;
          return { success: false as const };
        }
        const input = toUpdateInput(state, data.timezone);
        const res = await updateTournament(data.eventId, input, version.current);
        if (res.success) {
          version.current = res.data.version;
          // A day taken off the event takes its calendar entry, and any trip link on it, with it: then the same trip is linked again.
          const kept = (input.rounds ?? []).flatMap((r) => (r.id ? [r.id] : []));
          const dayGone = data.initial.rounds.some((r) => r.eventId && !kept.includes(r.eventId));
          const linked = tripId === savedTrip && !(tripId && dayGone) ? true : await linkTrip(savedTrip, tripId, kept[0] ?? null);
          haptic(linked ? 'success' : 'warning');
          toast({ title: `${state.name.trim()} is saved`, code: 'CH-16061', ...(linked ? {} : { body: 'The trip couldn’t be linked. Open Edit event to try again.' }) });
          leave(paths.desk(data.eventId));
        } else {
          haptic('error');
          setNote({ code: 'CH-16060', text: refusalText(res.code) });
          setStale(needsReload(res.code));
          requestAnimationFrame(() => document.getElementById('ch-tour-form-error')?.focus());
        }
        surfaced.current = true;
        return res;
      }
      const payload = toCreatePayload(state, data.timezone, {
        teamId: data.teamId,
        requestId: '',
        requiresRsvp: false,
        attendeeIds: [],
        qualifierId: qualifierId || null,
        itineraryId: tripId || null,
      });
      const { requestId: _unused, ...signature } = payload;
      const res = await createTournamentFromCalendar({ ...payload, requestId: requestIdFor(JSON.stringify(signature)) });
      if (res.success) {
        setNote(null);
        haptic('success');
        const id = res.data.tournamentId;
        toast({ title: `${state.name.trim()} is set up in Tournaments`, code: 'CH-6040', ...(notSaved(res.data) ? { body: notSaved(res.data) } : {}), action: { label: 'Open', run: () => router.push(paths.desk(id)) } });
        leave(paths.desk(id));
      } else {
        const refusal = (res.code ?? 'failed') as TournamentRefusal;
        const n = refusalNotice(refusal, { save: 'create', name: state.name.trim() });
        haptic('error');
        setNote({ code: n.code, text: n.text });
        requestAnimationFrame(() => document.getElementById('ch-tour-form-error')?.focus());
      }
      surfaced.current = true;
      return res;
    },
    { done: '', failed: editing ? `Couldn’t save ${state.name.trim() || 'the event'}` : `Couldn’t set up ${state.name.trim() || 'the event'}`, hint: 'Your changes are still on this page. Try again.', code: 'CH-6001' },
    // The page draws the outcome it got back itself (the toast with Open, or the notice at the top), so the action stays
    // quiet for those. A thrown or rejected save has nothing on the page: the standard failure toast and haptic stand.
    (_result, c) => ({ ...c, quiet: surfaced.current }),
  );

  const submit = async () => {
    setTouched(true);
    const first = FIELD_IDS.find(([k]) => errors[k]);
    if (first) {
      document.getElementById(first[1])?.focus();
      return;
    }
    await save.run();
  };

  const heading = editing ? 'Edit event' : 'New event';
  return (
    <TourMain view="form" phone={phone} labelledBy={TITLE_ID} className="ch-tour-lu-form">
      <TourPhoneTop phone={phone} title={heading} back={{ label: editing ? 'Event' : 'Tournaments', href: back }} />
      <TourHead
        id={TITLE_ID}
        phone={phone}
        // The phone's back label already says Tournaments (F-0054).
        eyebrow={phone ? undefined : 'Tournaments'}
        title={heading}
        line={editing ? 'Change the days, the course or the format. Scores and the lineup stay as they are.' : 'Name it, pick the days and the course. The team’s lineup comes next.'}
        crumb={phone ? undefined : <TourCrumb data-ctl="CTL-P016-027" href={back}>{editing ? data.initial.name || 'Event' : 'Tournaments'}</TourCrumb>}
      />
      {question}
      <form
        className="ch-tour-lu-form__body"
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {note && (
          <div className="ch-tfx-note ch-tfx-note--error" role="alert" tabIndex={-1} data-ch-code={note.code} id="ch-tour-form-error">
            <b>{editing ? 'Couldn’t save the changes. Nothing was changed.' : 'Couldn’t set up the tournament. Nothing was saved.'}</b>
            {/* The generic refusal already is this sentence: say it once (audit 2026-10-31). */}
            {note.text !== 'Couldn’t set up the tournament. Nothing was saved.' && <span>{note.text}</span>}
            {stale && (
              <Button data-ctl="CTL-P016-028" size="sm" onClick={() => router.refresh()}>
                Reload the event
              </Button>
            )}
          </div>
        )}
        {/* The fields at the left; at the right, held in view, what saving does and the two keys (the qualifier form's
            layout). One column on the phone, in the same order. */}
        <div className="ch-tour-lu-form__main">
          <Section id="ch-tour-form-details" title="Details">
            <div className="ch-tour-lu-form__fields">
              <div className="ch-tour-lu-form__name">
                <label htmlFor="ch-tour-form-name" className="ch-tour-lu-form__lbl">
                  Name
                </label>
                <Input
                  kind="text"
                  enterKeyHint="done"
                  id="ch-tour-form-name"
                  className="ch-input ch-tour-lu-form__input"
                  placeholder="Pinehurst Invitational"
                  value={state.name}
                  maxLength={120}
                  aria-invalid={touched && !!errors.name}
                  aria-describedby={touched && errors.name ? 'ch-tour-form-name-err' : undefined}
                  onChange={(e) => setState({ ...state, name: e.target.value })}
                />
                {touched && errors.name && (
                  <p id="ch-tour-form-name-err" className="ch-field__help is-error" data-ch-code={errors.name.code}>
                    {errors.name.text}
                  </p>
                )}
              </div>
              <section className="ch-tfx" aria-label="Tournament details">
                <TournamentFields state={state} onChange={setState} errors={errors} showErrors={touched} timezone={data.timezone} courseWrites={LIVE_WRITES} announce={setSaid} daysLabelHidden />
              </section>
              {!editing && data.qualifiers.length > 0 && (
                <div className="ch-tour-lu-form__qual">
                  <label htmlFor="ch-tour-form-qual" className="ch-tour-lu-form__lbl">
                    Qualifier
                  </label>
                  <Select
                    id="ch-tour-form-qual"
                    value={qualifierId}
                    onChange={setQualifierId}
                    options={[{ value: NO_QUALIFIER, label: 'None' }, ...data.qualifiers.map((q) => ({ value: q.id, label: q.status === 'open' ? `${q.name} (open)` : q.name }))]}
                  />
                </div>
              )}
              {data.itineraries.length > 0 && (
                <div className="ch-tour-lu-form__qual">
                  <label htmlFor="ch-tour-form-trip" className="ch-tour-lu-form__lbl">
                    Trip
                  </label>
                  <Select
                    id="ch-tour-form-trip"
                    value={tripId}
                    onChange={setTripId}
                    options={[{ value: NO_TRIP, label: 'None' }, ...data.itineraries.map((t) => ({ value: t.id, label: t.label }))]}
                  />
                </div>
              )}
            </div>
          </Section>
        </div>
        <div className="ch-tour-lu-form__side">
          <Section id="ch-tour-form-summary" title={editing ? 'Changes' : 'Summary'}>
            <div className="ch-tour-lu-form__fields">
              <p className="ch-tour-lu-form__receipt">{editing ? 'Scores and the lineup stay as they are.' : receiptSentence({ state, convert: false, rsvp: false, qualifierName: qualifier?.name })}</p>
            </div>
          </Section>
          <p className="ch-sr-only" role="status" aria-live="polite">
            {said}
          </p>
          <div className="ch-tour-lu-form__actions">
            <Button data-ctl="CTL-P016-029" variant="ghost" href={back}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P016-030" variant="primary" type="submit" busy={save.pending}>
              {editing ? (save.pending ? 'Saving…' : 'Save changes') : save.pending ? 'Creating…' : 'Create event'}
            </Button>
          </div>
        </div>
      </form>
    </TourMain>
  );
}

/** What a create's follow-up update failed to save, in one line (F-04 ties, F-05 the lock time). */
function notSaved(d: { tiebreakFailed?: boolean; lockFailed?: boolean }): string | undefined {
  return [d.tiebreakFailed ? TIEBREAK_NOT_SAVED : '', d.lockFailed ? LOCK_NOT_SAVED : ''].filter(Boolean).join(' ') || undefined;
}
