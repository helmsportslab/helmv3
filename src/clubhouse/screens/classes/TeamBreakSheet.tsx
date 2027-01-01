'use client';

import { Trash2 } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { addTeamBreak, removeTeamBreak, saveTeamTerm } from '@/app/golf/actions/class-status';
import { createClient } from '@/lib/supabase/client';
import { refetchTeamClassDay } from '../../lib/use-class-day';
import { loadTeamBreaks, loadTeamTerms, type ChTeamBreak } from '../../data/class-day';
import { Button, IconButton } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { InlineNotice } from '../../ui/Notices';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { useAction } from '../../lib/use-action';
import { breakLine, validateBreak } from './term-form';
import { useFaultFocus, useSheetOpener } from './sheet-focus';
import { ListPresence, PresenceRow } from '../../ui/ListPresence';
import '../../styles/class-awareness.css';
import { Input } from '../../ui/Input';

/**
 * P-10 class awareness: "Mark a day with no classes". A team-wide range (at most 21 days) with an optional name
 * ("Fall break"); one `golf_class_exceptions` row with no player. The ranges still ahead are listed here with a delete,
 * which asks first (D-70). A break releases waiting holds for the whole team on the next tick.
 */
export function TeamBreakSheet({ open, onClose, teamId, today }: { open: boolean; onClose: () => void; teamId: string; today: string }) {
  const id = useId();
  const [rows, setRows] = useState<ChTeamBreak[] | null>(null);
  const [startsOn, setStartsOn] = useState('');
  const [endsOn, setEndsOn] = useState('');
  const [label, setLabel] = useState('');
  const [shown, setShown] = useState(false);
  const [removing, setRemoving] = useState<ChTeamBreak | null>(null);

  // The list didn't load: said, never shown as "none marked" (RD-024 I-17).
  const [unread, setUnread] = useState(false);
  const [reading, setReading] = useState(false);

  const reload = useCallback(async () => {
    setReading(true);
    const next = await loadTeamBreaks(createClient(), teamId, today);
    setReading(false);
    setUnread(next == null);
    if (next) setRows(next);
  }, [teamId, today]);
  useEffect(() => {
    if (!open) return;
    requestId.current = '';
    setStartsOn('');
    setEndsOn('');
    setLabel('');
    setShown(false);
    void reload();
  }, [open, reload]);

  const toast = useToast();
  // The dates are saved and the calendar is behind: Try again runs only what brings the classes in line, never a second break (RD-024 I-18).
  const calendarBehind = (title: string, again: () => void) => toast({ tone: 'error', code: 'CH-2073', title, body: 'They still show the old days.', action: { label: 'Try again', run: again } });
  // One id for one filled-in form: pressing the button again, or Try again, after an answer was lost finds the days already marked instead of
  // marking them twice. What follows a save is inside the action, so every Try again does it too.
  const requestId = useRef('');
  // Other days are another request: the old id would answer with the days it first saved.
  const edited = (set: () => void) => {
    requestId.current = '';
    set();
  };
  const add = useAction(
    'addTeamBreak',
    async (input: Parameters<typeof addTeamBreak>[0]) => {
      const r = await addTeamBreak(input);
      if (!r.success) return r;
      // An answer that lands late leaves a form filled in since alone.
      if (requestId.current === input.requestId) {
        requestId.current = '';
        setStartsOn('');
        setEndsOn('');
        setLabel('');
        setShown(false);
      }
      await reload();
      void refetchTeamClassDay(teamId);
      if (r.data?.classesBehind) calendarBehind('The break is saved, but class times on the calendar didn’t update', () => void add.run(input));
      return r;
    },
    { done: '', failed: 'Couldn’t save the break', hint: 'Nothing was changed.', code: 'CH-2071' },
  );
  // A removed break is gone, so there is nothing to remove again: saving the term as it stands is what updates the classes.
  const catchUp = useAction(
    'saveTeamTerm',
    async () => {
      const terms = await loadTeamTerms(createClient(), teamId);
      if (!terms) return { success: false, error: 'The term dates didn’t load' };
      const term = terms[0];
      // Days can be marked before any term is saved, and then there is no term to save again.
      if (!term) return { success: false, error: 'Set your team’s term dates, and class times follow them' };
      return saveTeamTerm({ id: term.id, teamId, label: term.label, classesStart: term.classesStart, classesEnd: term.classesEnd, examsEnd: term.examsEnd, timeZone: term.timeZone });
    },
    { done: 'Class times updated', failed: 'Class times didn’t update', hint: 'They still show the old days. Try again.', code: 'CH-2073' },
  );
  const removedBehind = () =>
    calendarBehind('The break is removed, but class times on the calendar didn’t update', () => {
      void catchUp.run().then((r) => {
        if (r.success && (r.data as { classesBehind?: true } | undefined)?.classesBehind) removedBehind();
      });
    });

  const remove = useAction(
    'removeTeamBreak',
    async (input: Parameters<typeof removeTeamBreak>[0]) => {
      const r = await removeTeamBreak(input);
      if (!r.success) return r;
      setRemoving(null);
      await reload();
      void refetchTeamClassDay(teamId);
      if (r.data?.classesBehind) removedBehind();
      return r;
    },
    { done: '', failed: 'Couldn’t remove the break', hint: 'It is still on the list.', code: 'CH-2072', destructive: true },
  );

  const fault = useFaultFocus();
  const returnTo = useSheetOpener(open);
  const issue = validateBreak(startsOn, endsOn || startsOn);
  const submit = async () => {
    setShown(true);
    if (issue) fault.show();
    if (!startsOn || issue || add.pending) return;
    requestId.current ||= crypto.randomUUID();
    await add.run({ teamId, startsOn, endsOn: endsOn || startsOn, label: label.trim() || undefined, requestId: requestId.current });
  };
  const confirmRemove = async () => {
    if (!removing || remove.pending) return;
    await remove.run({ id: removing.id, teamId });
  };
  const bad = shown && issue ? issue : null;

  return (
    <>
      <Modal
        head="large"
        open={open && !removing}
        fallbackFocus={returnTo}
        onClose={add.pending ? () => {} : onClose}
        width={460}
        title="Mark a day with no classes"
        description="No one shows as in class on these days, and waiting pushes are delivered. Classes come off the calendar on these days, from today on."
        footer={
          <>
            <Button data-ctl="CTL-P012-056" variant="ghost" disabled={add.pending} onClick={onClose}>
              Close
            </Button>
            <Button data-ctl="CTL-P012-057" variant="primary" busy={add.pending} disabled={!startsOn} onClick={() => void submit()}>
              {add.pending ? 'Saving…' : 'Mark no classes'}
            </Button>
          </>
        }
      >
        <form
          ref={fault.form}
          className="ch-ca-form"
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <button data-ctl="CTL-P012-058" type="submit" hidden />
          <div className="ch-field">
            <span className="ch-field__label">First day</span>
            <DateField value={startsOn} onChange={(d) => edited(() => setStartsOn(d))} label="First day" min={today} today={today} />
          </div>
          <div className="ch-field">
            <span className="ch-field__label">
              Last day <span className="ch-field__opt">Optional</span>
            </span>
            <DateField value={endsOn} onChange={(d) => edited(() => setEndsOn(d))} label="Last day" min={startsOn || today} anchor={startsOn || undefined} clearable today={today} aria-invalid={bad ? true : undefined} aria-describedby={bad ? `${id}-err` : undefined} />
            {bad && (
              <span id={`${id}-err`} className="ch-field__help is-error" role="alert" data-ch-code={bad.code}>
                {bad.message}
              </span>
            )}
          </div>
          <div className="ch-field">
            <label htmlFor={`${id}-label`} className="ch-field__label">
              Name <span className="ch-field__opt">Optional</span>
            </label>
            <Input kind="text" enterKeyHint="done" id={`${id}-label`} className="ch-input" value={label} maxLength={60} placeholder="e.g. Fall break" onChange={(e) => edited(() => setLabel(e.target.value))} />
          </div>
        </form>
        {unread && <InlineNotice code="CH-12211" title="The days already marked didn’t load" body="Nothing you saved is lost. Try again." onRetry={() => void reload()} retrying={reading} />}
        {rows && rows.length > 0 && (
          <ul className="ch-ca-breaks" aria-label="Upcoming no-class days">
            <ListPresence>
            {rows.map((b) => (
              <PresenceRow as="li" key={b.id}>
                <span>{breakLine(b)}</span>
                <IconButton data-ctl="CTL-P012-059" icon={Trash2} label={`Remove ${breakLine(b)}`} size="sm" onClick={() => setRemoving(b)} />
              </PresenceRow>
            ))}
            </ListPresence>
          </ul>
        )}
      </Modal>
      <Modal
        head="large"
        code="CH-2570"
        open={open && !!removing}
        onClose={remove.pending ? () => {} : () => setRemoving(null)}
        width={420}
        title="Remove this break?"
        description={removing ? `${breakLine(removing)}. Class status counts those days again, and their classes go back on the calendar.` : undefined}
        footer={
          <>
            <Button data-ctl="CTL-P012-060" variant="ghost" disabled={remove.pending} onClick={() => setRemoving(null)}>
              Keep it
            </Button>
            <Button data-ctl="CTL-P012-061" variant="danger" busy={remove.pending} onClick={() => void confirmRemove()}>
              {remove.pending ? 'Removing…' : 'Remove break'}
            </Button>
          </>
        }
      >
        <p className="ch-ca-note">Players’ own “No class today” marks are not touched.</p>
      </Modal>
    </>
  );
}
