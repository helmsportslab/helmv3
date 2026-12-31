'use client';

import { useEffect, useId, useMemo, useState } from 'react';
import { saveTeamTerm } from '@/app/golf/actions/class-status';
import { refetchTeamClassDay } from '../../lib/use-class-day';
import type { ChClassTerm } from '@/lib/golf/class-day-shape';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { Select } from '../../ui/Select';
import { useAction } from '../../lib/use-action';
import { TIMEZONE_OPTIONS } from '../settings/model';
import { termComplete, termDefaults, validateTerm, type OtherTerm, type TermValues } from './term-form';
import { useFaultFocus, useSheetOpener } from './sheet-focus';
import '../../styles/class-awareness.css';
import { Input } from '../../ui/Input';

/**
 * P-10 class awareness: "Fall 2026 term". The coach confirms the dates class status uses; outside them no one shows as
 * in class. The label prefills from the most common semester among the team's classes, the dates from the label's usual
 * window and say so until the coach changes them. Saving is the confirmation: nothing is stored unconfirmed.
 * Phone: a bottom sheet. Desktop: a Modal 460 wide.
 */
export function TermSheet({
  open,
  onClose,
  teamId,
  editing,
  others,
  label,
  teamTimeZone,
  classTimeZone,
  today,
}: {
  open: boolean;
  onClose: () => void;
  teamId: string;
  /** The term that covers today, when one is being edited. */
  editing: ChClassTerm | null;
  /** The team's other terms (the overlap check). */
  others: readonly OtherTerm[];
  /** The label to prefill with: the most common semester among the team's classes. */
  label: string | null;
  teamTimeZone: string;
  classTimeZone: string;
  today: string;
}) {
  const id = useId();
  const initial = useMemo(
    () => termDefaults({ editing: editing ? { ...editing } : null, label, timeZone: editing?.timeZone ?? classTimeZone ?? teamTimeZone }),
    [editing, label, teamTimeZone, classTimeZone],
  );
  const [v, setV] = useState<TermValues>(initial.values);
  const [suggested, setSuggested] = useState(initial.suggested);
  const [shown, setShown] = useState(false);
  // Each opening starts from the defaults again.
  useEffect(() => {
    if (!open) return;
    setV(initial.values);
    setSuggested(initial.suggested);
    setShown(false);
  }, [open, initial]);

  const set = <K extends keyof TermValues>(k: K, value: TermValues[K]) => {
    setV((x) => ({ ...x, [k]: value }));
    if (k !== 'label' && k !== 'timeZone') setSuggested(false);
  };
  const issue = validateTerm(v, others.filter((o) => o.id !== editing?.id));
  const fault = useFaultFocus();
  const returnTo = useSheetOpener(open);
  const complete = termComplete(v);
  const toast = useToast();
  const save = useAction(
    'saveTeamTerm',
    saveTeamTerm,
    { done: '', failed: 'Couldn’t save the term dates', hint: 'Nothing was changed.', code: 'CH-2070' },
  );
  const write = async (id: string | undefined, dates: TermValues) => {
    const r = await save.run({ teamId, id, ...dates });
    if (!r.success) return false;
    void refetchTeamClassDay(teamId);
    // Saved either way: only the class times on the calendar are behind, and the same save brings them along.
    const saved = r.data;
    if (saved?.classesBehind) {
      toast({
        tone: 'error',
        code: 'CH-2073',
        title: 'The term dates are saved, but class times on the calendar didn’t update',
        body: 'They still show the old dates.',
        action: { label: 'Try again', run: () => void write(saved.id, dates) },
      });
    }
    return true;
  };
  const submit = async () => {
    setShown(true);
    if (issue) fault.show();
    if (!complete || issue || save.pending) return;
    if (await write(editing?.id, v)) onClose();
  };
  const zones = TIMEZONE_OPTIONS.some((z) => z.value === v.timeZone) ? [...TIMEZONE_OPTIONS] : [...TIMEZONE_OPTIONS, { value: v.timeZone, label: v.timeZone.replace(/_/g, ' ') }];
  const bad = shown && issue ? issue : null;
  const field = (f: 'label' | 'classesStart' | 'classesEnd' | 'examsEnd') => (bad?.field === f ? { 'aria-invalid': true as const, 'aria-describedby': `${id}-err` } : {});

  // Under the field it is about: at the foot of a phone's sheet it was below the fold.
  const err = (f: 'label' | 'classesStart' | 'classesEnd' | 'examsEnd') =>
    bad?.field === f && (
      <span id={`${id}-err`} className="ch-field__help is-error" role="alert" data-ch-code={bad.code}>
        {bad.message}
      </span>
    );

  return (
    <Modal
      head="large"
      open={open}
      fallbackFocus={returnTo}
      onClose={save.pending ? () => {} : onClose}
      width={460}
      title={`${v.label.trim() || 'This'} term`}
      description="Class status uses these dates. Outside them, no one shows as in class. Classes on the calendar follow these dates from today on."
      initialFocus={editing ? undefined : `[id="${id}-label"]`}
      footer={
        <>
          <Button data-ctl="CTL-P012-062" variant="ghost" disabled={save.pending} onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P012-063" variant="primary" busy={save.pending} disabled={!complete} onClick={() => void submit()}>
            {save.pending ? 'Saving…' : 'Save dates'}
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
        <button data-ctl="CTL-P012-064" type="submit" hidden />
        <div className="ch-field">
          <label htmlFor={`${id}-label`} className="ch-field__label">
            Term name
          </label>
          <Input kind="text" enterKeyHint="done" id={`${id}-label`} className="ch-input" value={v.label} maxLength={40} onChange={(e) => set('label', e.target.value)} placeholder="e.g. Fall 2026" {...field('label')} />
          {err('label')}
        </div>
        <div className="ch-field">
          <span className="ch-field__label" id={`${id}-start-l`}>
            Classes start
          </span>
          <DateField value={v.classesStart} onChange={(d) => set('classesStart', d)} label="Classes start" today={today} {...field('classesStart')} />
          {err('classesStart')}
        </div>
        <div className="ch-field">
          <span className="ch-field__label" id={`${id}-end-l`}>
            Last day of classes
          </span>
          <DateField value={v.classesEnd} onChange={(d) => set('classesEnd', d)} label="Last day of classes" anchor={v.classesStart || undefined} min={v.classesStart || undefined} today={today} {...field('classesEnd')} />
          {err('classesEnd')}
        </div>
        <div className="ch-field">
          <span className="ch-field__label" id={`${id}-exams-l`}>
            Exams end
          </span>
          <DateField value={v.examsEnd} onChange={(d) => set('examsEnd', d)} label="Exams end" anchor={v.classesEnd || undefined} min={v.classesEnd || undefined} today={today} {...field('examsEnd')} />
          {err('examsEnd')}
        </div>
        <div className="ch-field">
          <label htmlFor={`${id}-tz`} className="ch-field__label">
            Class time zone
          </label>
          <Select id={`${id}-tz`} value={v.timeZone} options={zones} onChange={(z) => set('timeZone', z)} />
        </div>
        {suggested && !bad && <span className="ch-field__help">These are typical dates. Check them against your college’s calendar.</span>}
      </form>
    </Modal>
  );
}
