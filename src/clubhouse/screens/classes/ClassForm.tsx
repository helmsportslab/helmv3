'use client';

import { useId, useMemo, useState } from 'react';
import { TriangleAlert } from 'lucide-react';
import {
  CH_DAYS,
  DAY_SHORT,
  checkDraft,
  conflictsOf,
  dayToken,
  daysLabel,
  draftOf,
  eventLabel,
  eventWhen,
  inputFromDraft,
  inTerm,
  inTermLabel,
  meetsOn,
  overlapsAmong,
  shortDay,
  sortDays,
  termEnd,
  termOptions,
  type ChClass,
  type ChClassesPage,
  type ChClassDraft,
  type ChClassInput,
  type ChFormField,
  type ChFormIssue,
  type ChTerm,
  type ChWeek,
} from '../../data/classes-shape';
import { useChClock } from '../../lib/use-clock';
import { haptic } from '../../lib/haptics';
import { useChPhone } from '../../lib/use-phone';
import { Button } from '../../ui/Button';
import { ChoiceGroup } from '../../ui/ChoiceGroup';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Select } from '../../ui/Select';
import { addMinutes } from '../../ui/date-time';
import { TimeField } from '../../ui/TimeField';
import { Input, Textarea } from '../../ui/Input';

/** An hour's lecture, the two-a-week one, and the long seminar or lab. */
const USUAL_MINUTES = [50, 75, 110] as const;

/**
 * Add or edit a class (classes.jsx `AddClass`; the board's inline card form is
 * the same fields, so the dashed tile opens this sheet). Course code, name and
 * term are required; the times are both or neither; a class that meets at
 * exactly another's days and times is refused. An overlap with another class or
 * with a team event this week is said, and doesn't stop the save. Only classes
 * in the term the form is set to count, and the team's week is only this term's.
 */
export function ClassForm({
  open,
  editing,
  classes,
  term,
  teamTerms,
  week,
  todayIso,
  saving,
  saveLabel = 'Save changes',
  asksFrom = false,
  returnTo,
  atRest = false,
  onSave,
  onClose,
}: {
  open: boolean;
  editing: ChClass | null;
  classes: readonly ChClass[];
  term: ChTerm;
  teamTerms?: ChClassesPage['teamTerms'];
  week: ChWeek;
  /** Today in the team's zone: near a term's end the other names stay as they are. */
  todayIso?: string;
  saving: boolean;
  /** What an edit's button says. The import's review keeps the change and saves nothing yet, so it says Done. */
  saveLabel?: string;
  /** The class's term is under way and it is on the calendar: new days or times ask whether they start today or change the whole term (CAL-C77). */
  asksFrom?: boolean;
  /** Where focus goes when what opened the form is gone. */
  returnTo?: () => HTMLElement | null;
  /** Opened by a link: it is there as the page is, with no rise. */
  atRest?: boolean;
  onSave: (input: ChClassInput, editing: ChClass | null, wholeTerm: boolean) => unknown;
  onClose: () => void;
}) {
  const uid = useId();
  const hours = useChClock();
  const id = (f: string) => `${uid}-${f}`;
  const phone = useChPhone();
  // A new class goes in the term new ones do. One saved with no term is in this one, as the page and the calendar read it (RD-024 I-15).
  const termFor = editing ? term.label : term.forNew;
  const [was, setWas] = useState(false);
  const [v, setV] = useState<ChClassDraft>(() => draftOf(editing, termFor));
  const [attempted, setAttempted] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [from, setFrom] = useState<'today' | 'term'>('today');
  // Each time the sheet opens it starts from the class being edited, or a blank one.
  if (open !== was) {
    setWas(open);
    if (open) {
      setV(draftOf(editing, termFor));
      setAttempted(false);
      setDiscarding(false);
      setFrom('today');
    }
  }
  const initial = useMemo(() => draftOf(editing, termFor), [editing, termFor]);
  const dirty = JSON.stringify({ ...v, days: sortDays(v.days) }) !== JSON.stringify({ ...initial, days: sortDays(initial.days) });
  const set = <K extends keyof ChClassDraft>(k: K, value: ChClassDraft[K]) => setV((x) => ({ ...x, [k]: value }));

  const retimed = v.start !== initial.start || v.end !== initial.end || sortDays(v.days).join() !== sortDays(initial.days).join();
  const wasTimed = !!initial.start && !!initial.end && initial.days.length > 0;
  const askFrom = asksFrom && retimed && wasTimed && !!v.start && !!v.end && v.semester === initial.semester;

  const others = useMemo(() => classes.filter((c) => c.id !== editing?.id), [classes, editing]);
  const issues = useMemo(() => checkDraft(v, others, editing?.id ?? null, term.label), [v, others, editing, term.label]);
  const shown = attempted ? issues : [];
  const issue = (f: ChFormField): ChFormIssue | undefined => shown.find((x) => x.field === f);

  // Overlaps that warn without blocking.
  const meeting = { id: editing?.id ?? 'new', days: v.days, start: v.start, end: v.end };
  const clashes = overlapsAmong(
    meeting,
    others.filter((o) => inTermLabel(o, v.semester, term.label)),
  ).filter((x) => !x.exact);
  // This week's events meet only a class in this term.
  const thisTerm = inTerm({ semester: v.semester }, term);
  const team = week.error || !thisTerm ? [] : conflictsOf([{ ...meeting, semester: v.semester }], week.events, week.dates, (c, day) => meetsOn(c, day, term, teamTerms));

  // The lengths most classes run, so the end takes one tap once the start is in.
  const lengths = USUAL_MINUTES.flatMap((minutes) => {
    const end = addMinutes(v.start, minutes);
    return end ? [{ minutes, end }] : [];
  });

  const windowEnd = v.semester ? termEnd(v.semester, term, teamTerms) : undefined;
  const FOCUS: Record<ChFormField, string> = { code: id('code'), name: id('name'), semester: id('term'), time: id('start'), credits: id('credits'), duplicate: id('days') };

  const submit = () => {
    if (saving) return;
    setAttempted(true);
    const first = issues[0];
    if (first) {
      // CH-12804: a refused save says what is wrong beside the field (role=alert, aria-invalid) and moves focus to the first one.
      document.getElementById(FOCUS[first.field])?.focus();
      return;
    }
    void onSave(inputFromDraft(v), editing, askFrom && from === 'term');
  };
  const requestClose = () => {
    if (saving) return;
    if (dirty) setDiscarding(true);
    else onClose();
  };
  const err = (f: ChFormField) => {
    const x = issue(f);
    return x ? (
      <span id={id(`${f}-h`)} className="ch-field__help is-error" role="alert" data-ch-code={x.code}>
        {x.message}
      </span>
    ) : null;
  };
  const inv = (f: ChFormField) => ({ 'aria-invalid': issue(f) ? true : undefined, 'aria-describedby': issue(f) ? id(`${f}-h`) : undefined });

  return (
    <>
      {/* The form steps aside while the discard question is up (one dialog at a time), and comes back with what was typed. */}
      <Modal
        head="large"
        open={open && !discarding}
        fallbackFocus={returnTo}
        atRest={atRest}
        onClose={requestClose}
        title={editing ? 'Edit class' : 'Add a class'}
        // A new class starts on its course code, so it can be typed at once. An edit keeps the heading first, and the phone
        // does too, so the sheet doesn't rise with the keyboard over it (as the calendar editor). useId's id needs the attribute form.
        initialFocus={!editing && !phone ? `[id="${id('code')}"]` : undefined}
        description={windowEnd ? `Repeats weekly until ${shortDay(windowEnd)}, the end of the term.` : 'Repeats weekly for the term.'}
        width={520}
        footer={
          <>
            <Button data-ctl="CTL-P012-006" variant="ghost" onClick={requestClose}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P012-007" variant="primary" busy={saving} onClick={submit}>
              {saving ? (editing ? 'Saving…' : 'Adding…') : editing ? saveLabel : 'Add class'}
            </Button>
          </>
        }
      >
        <form
          className="ch-cl-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
        >
          {/* Return walks the fields (Next, MOB-CRH-8) and saves from Room (Done); this is the submit it reaches. */}
          <button data-ctl="CTL-P012-008" type="submit" hidden />
          <div className="ch-cl-2">
            <div className="ch-field">
              <label htmlFor={id('code')} className="ch-field__label">
                Course code
              </label>
              <Input
                kind="code" enterKeyHint="next"
                id={id('code')}
                className="ch-input"
                value={v.code}
                onChange={(e) => set('code', e.target.value.toUpperCase())}
                placeholder="e.g. GEOG 110"
                maxLength={20}
                required
                {...inv('code')}
              />
              {err('code')}
            </div>
            <div className="ch-field">
              <label htmlFor={id('credits')} className="ch-field__label">
                Credits <span className="ch-field__opt">Optional</span>
              </label>
              <Input
                kind="numeric"
                id={id('credits')}
                className="ch-input"
                value={v.credits}
                onChange={(e) => set('credits', e.target.value)}
                maxLength={2}
                placeholder="e.g. 3"
                {...inv('credits')}
              />
              {err('credits')}
            </div>
          </div>
          <div className="ch-field">
            <label htmlFor={id('name')} className="ch-field__label">
              Course name
            </label>
            <Input
              kind="text"
              id={id('name')}
              className="ch-input"
              value={v.name}
              onChange={(e) => set('name', e.target.value)}
              placeholder="e.g. Global Environmental Change"
              maxLength={120}
              required
              {...inv('name')}
            />
            {err('name')}
          </div>
          <div className="ch-field">
            <label htmlFor={id('prof')} className="ch-field__label">
              Instructor <span className="ch-field__opt">Optional</span>
            </label>
            <Input kind="name" id={id('prof')} className="ch-input" value={v.instructor} onChange={(e) => set('instructor', e.target.value)} placeholder="e.g. Dr. J. Alvarez" maxLength={80} autoComplete="off" />
          </div>
          <div className="ch-field">
            <span className="ch-field__label" id={id('days-l')}>
              Days
            </span>
            <div className="ch-cl-daypick" role="group" aria-labelledby={id('days-l')} id={id('days')} tabIndex={-1}>
              {CH_DAYS.map((d) => (
                <button data-ctl="CTL-P012-009"
                  key={d}
                  type="button"
                  aria-pressed={v.days.includes(d)}
                  aria-label={DAY_SHORT[d]}
                  onClick={() => {
                    // CH-12703: choosing a day is a selection tap.
                    haptic('select');
                    set('days', sortDays(v.days.includes(d) ? v.days.filter((x) => x !== d) : [...v.days, d]));
                  }}
                >
                  {DAY_SHORT[d]}
                </button>
              ))}
            </div>
            {err('duplicate')}
          </div>
          <div className="ch-cl-2">
            <div className="ch-field">
              <label htmlFor={id('start')} className="ch-field__label">
                Starts
              </label>
              <TimeField id={id('start')} label="Starts" stepMinutes={5} value={v.start} onChange={(t) => set('start', t)} {...inv('time')} />
            </div>
            <div className="ch-field">
              <label htmlFor={id('end')} className="ch-field__label">
                Ends
              </label>
              <TimeField id={id('end')} label="Ends" stepMinutes={5} min={addMinutes(v.start, 15)} value={v.end} onChange={(t) => set('end', t)} {...inv('time')} />
            </div>
          </div>
          {lengths.length > 0 && (
            <Segmented
              label="Class length"
              block
              value={lengths.find((l) => l.end === v.end)?.end ?? null}
              options={lengths.map((l) => ({ value: l.end, label: `${l.minutes} min` }))}
              onChange={(end) => set('end', end)}
            />
          )}
          {err('time')}
          {askFrom && (
            <ChoiceGroup
              legend="Change the calendar"
              value={from}
              onChange={setFrom}
              options={[
                { value: 'today', label: 'From today', hint: 'Classes already held keep their old time.' },
                { value: 'term', label: 'Whole term', hint: 'Every class changes, past ones too.' },
              ]}
            />
          )}
          {clashes.length > 0 && (
            <div className="ch-cl-clash" role="status" data-ch-code="CH-12108">
              <Icon icon={TriangleAlert} size={15} />
              <span>
                <b>Overlaps another class</b>
                {clashes
                  .slice(0, 2)
                  .map((x) => `${x.other.code || x.other.name} on ${daysLabel(x.days)}`)
                  .join('; ')}
                {clashes.length > 2 ? ` and ${clashes.length - 2} more` : ''}.
              </span>
            </div>
          )}
          {team.length > 0 && (
            <div className="ch-cl-clash" role="status" data-ch-code="CH-12109">
              <Icon icon={TriangleAlert} size={15} />
              <span>
                <b>Overlaps the team</b>
                {team
                  .slice(0, 2)
                  .map((x) => `${eventLabel(x.event)} on ${DAY_SHORT[dayToken(x.date)]}, ${eventWhen(x.event, x.date, hours)}`)
                  .join('; ')}
                {team.length > 2 ? ` and ${team.length - 2} more` : ''}. Only this week was checked. Your coach can see your classes.
              </span>
            </div>
          )}
          {week.error && thisTerm && v.days.length > 0 && !!v.start && !!v.end && <span className="ch-field__help">The team’s events didn’t load, so overlaps with practice and travel can’t be checked. You can still save.</span>}
          <div className="ch-cl-2">
            <div className="ch-field">
              <label htmlFor={id('building')} className="ch-field__label">
                Building <span className="ch-field__opt">Optional</span>
              </label>
              <Input kind="text" id={id('building')} className="ch-input" value={v.building} onChange={(e) => set('building', e.target.value)} placeholder="e.g. Carroll Hall" maxLength={80} />
            </div>
            <div className="ch-field">
              <label htmlFor={id('room')} className="ch-field__label">
                Room <span className="ch-field__opt">Optional</span>
              </label>
              <Input kind="text" enterKeyHint="done" id={id('room')} className="ch-input" value={v.room} onChange={(e) => set('room', e.target.value)} placeholder="e.g. 111" maxLength={40} />
            </div>
          </div>
          <div className="ch-field">
            <label htmlFor={id('term')} className="ch-field__label">
              Term
            </label>
            <Select id={id('term')} value={v.semester} options={termOptions(term.label, editing?.semester ?? v.semester, teamTerms, todayIso).map((t) => ({ value: t, label: t }))} onChange={(t) => set('semester', t)} />
            {err('semester')}
          </div>
          <div className="ch-field">
            <label htmlFor={id('notes')} className="ch-field__label">
              Notes <span className="ch-field__opt">Optional</span>
            </label>
            <Textarea kind="notes" id={id('notes')} className="ch-textarea" value={v.notes} onChange={(e) => set('notes', e.target.value)} rows={2} maxLength={500} />
          </div>
        </form>
      </Modal>
      <Modal
        head="large"
        open={discarding}
        onClose={() => setDiscarding(false)}
        icon={TriangleAlert}
        code="CH-12502"
        title="Discard your changes?"
        description="What you typed here isn’t saved."
        footer={
          <>
            <Button data-ctl="CTL-P012-010" variant="ghost" onClick={() => setDiscarding(false)}>
              Keep editing
            </Button>
            <Button data-ctl="CTL-P012-011"
              variant="danger"
              feel="warning"
              onClick={() => {
                setDiscarding(false);
                onClose();
              }}
            >
              Discard
            </Button>
          </>
        }
      />
    </>
  );
}
