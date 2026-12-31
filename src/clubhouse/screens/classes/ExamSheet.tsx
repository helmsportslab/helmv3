'use client';

import { useEffect, useId, useState } from 'react';
import type { ChClassTerm } from '@/lib/golf/class-day-shape';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { Modal } from '../../ui/Modal';
import { TimeField } from '../../ui/TimeField';
import { addMinutes } from '../../ui/date-time';
import { newClassId } from './writes';
import { defaultExamLabel, examComplete, examLabelFor, validateExam, type ExamValues } from './exam-form';
import { useFaultFocus } from './sheet-focus';
import '../../styles/class-awareness.css';
import { Input } from '../../ui/Input';

/**
 * P-10 class awareness: "Add an exam". A one-off block for a class: a date inside the confirmed term (or its exam
 * period), a start and an end of at most 4 hours, and a label that begins with the class's code ("STAT 201 exam"). It
 * counts as a class for class status, and for holding pushes.
 */
export function ExamSheet({
  open,
  onClose,
  c,
  term,
  today,
  pending,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  c: { code: string; name: string } | null;
  term: ChClassTerm | null;
  today: string;
  pending: boolean;
  /** `id`: the row's own, made when the sheet opens, so pressing Add again after a lost answer finds the exam instead of adding a second. */
  onAdd: (v: ExamValues & { id: string }) => void;
}) {
  const id = useId();
  const [v, setV] = useState<ExamValues>({ on: '', start: '', end: '', label: '' });
  const [shown, setShown] = useState(false);
  const [rowId, setRowId] = useState('');
  useEffect(() => {
    if (open && c) {
      setV({ on: '', start: '', end: '', label: defaultExamLabel(c) });
      setShown(false);
    }
  }, [open, c]);
  // Changed values are another exam: the old id would answer with the one it first saved.
  useEffect(() => setRowId(newClassId()), [v]);
  const fault = useFaultFocus();
  const issue = validateExam(v, term, today);
  const bad = shown && issue ? issue : null;
  const submit = () => {
    setShown(true);
    if (issue) fault.show();
    if (!c || !examComplete(v) || issue || pending) return;
    onAdd({ ...v, id: rowId, label: examLabelFor(v.label, c) });
  };
  const err = (f: 'on' | 'end') =>
    bad?.field === f && (
      <span id={`${id}-err`} className="ch-field__help is-error" role="alert" data-ch-code={bad.code}>
        {bad.message}
      </span>
    );
  return (
    <Modal
      head="large"
      open={open}
      onClose={pending ? () => {} : onClose}
      width={440}
      title="Add an exam"
      description={c ? `${c.code || c.name}. It counts as a class while it runs.` : undefined}
      footer={
        <>
          <Button data-ctl="CTL-P012-032" variant="ghost" disabled={pending} onClick={onClose}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P012-033" variant="primary" busy={pending} disabled={!examComplete(v)} onClick={submit}>
            {pending ? 'Adding…' : 'Add exam'}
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
          submit();
        }}
      >
        <button data-ctl="CTL-P012-034" type="submit" hidden />
        <div className="ch-field">
          <span className="ch-field__label">Date</span>
          <DateField value={v.on} onChange={(d) => setV((x) => ({ ...x, on: d }))} label="Exam date" min={today} today={today} anchor={term && today < term.classesStart ? term.classesStart : undefined} aria-invalid={bad?.field === 'on' ? true : undefined} aria-describedby={bad?.field === 'on' ? `${id}-err` : undefined} />
          {err('on')}
        </div>
        <div className="ch-ca-2">
          <div className="ch-field">
            <span className="ch-field__label">Starts</span>
            <TimeField label="Exam start" stepMinutes={5} value={v.start} onChange={(t) => setV((x) => ({ ...x, start: t }))} />
          </div>
          <div className="ch-field">
            <span className="ch-field__label">Ends</span>
            <TimeField label="Exam end" stepMinutes={5} min={addMinutes(v.start, 15)} value={v.end} onChange={(t) => setV((x) => ({ ...x, end: t }))} aria-invalid={bad?.field === 'end' ? true : undefined} aria-describedby={bad?.field === 'end' ? `${id}-err` : undefined} />
          </div>
          {err('end')}
        </div>
        <div className="ch-field">
          <label htmlFor={`${id}-label`} className="ch-field__label">
            Name
          </label>
          <Input kind="text" enterKeyHint="done" id={`${id}-label`} className="ch-input" value={v.label} maxLength={60} onChange={(e) => {
              const label = e.target.value;
              setV((x) => ({ ...x, label }));
            }} />
        </div>
      </form>
    </Modal>
  );
}
