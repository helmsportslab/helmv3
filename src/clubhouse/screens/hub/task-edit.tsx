'use client';

import { Pencil } from 'lucide-react';
import { useId, useState, type FormEvent } from 'react';
import type { ChHubTask, ChTeamHub } from '../../data/hub';
import { isoDay } from '../../lib/dates';
import { normalise, useAction } from '../../lib/use-action';
import { useChPhone } from '../../lib/use-phone';
import { Button } from '../../ui/Button';
import { DateField } from '../../ui/DateField';
import { DiscardAsk, useDiscardGuard } from '../../ui/DiscardAsk';
import { Input, Textarea } from '../../ui/Input';
import { Modal } from '../../ui/Modal';
import { Field, PickAll, PlayerPicks } from './sheets';
import type { ChHubWrites, ChTaskChange } from './writes';

interface TaskEditSheetProps {
  /** The task being changed; null closes the sheet. */
  task: ChHubTask | null;
  onClose: () => void;
  players: ChTeamHub['players'];
  playersError: boolean;
  write: NonNullable<ChHubWrites['editTask']>;
  /** After a save: the page reads again. */
  onDone: () => void;
}

const openIds = (t: ChHubTask | null) => (t?.given ?? []).filter((g) => !g.done).map((g) => g.id);

/**
 * Change a task after it is given: its words, its day, who it is for. Players who finished it stay on it and are named,
 * not offered, so a change never costs anyone the work they did. A save that fails keeps what was typed.
 */
export function TaskEditSheet({ task, onClose, players, playersError, write, onDone }: TaskEditSheetProps) {
  const id = useId();
  const phone = useChPhone();
  // Keep the last task while the sheet closes, so it doesn't change shape on the way out.
  const [last, setLast] = useState(task);
  const [title, setTitle] = useState(task?.title ?? '');
  const [detail, setDetail] = useState(task?.description ?? '');
  const [due, setDue] = useState(task?.dueDate ?? '');
  const [picked, setPicked] = useState<string[]>(() => openIds(task));
  const [tried, setTried] = useState(false);
  const [wasOpen, setWasOpen] = useState(task != null);
  if ((task != null) !== wasOpen || (task && task !== last)) {
    setWasOpen(task != null);
    if (task) {
      setLast(task);
      setTitle(task.title);
      setDetail(task.description ?? '');
      setDue(task.dueDate ?? '');
      setPicked(openIds(task));
      setTried(false);
    }
  }
  const t = task ?? last;
  const was = openIds(t);
  const finished = new Set((t?.given ?? []).filter((g) => g.done).map((g) => g.id));
  const finishedNames = players.filter((p) => finished.has(p.id)).map((p) => p.name);
  const choices = players.filter((p) => !finished.has(p.id));
  const add = picked.filter((x) => !was.includes(x));
  const remove = was.filter((x) => !picked.includes(x));
  const dirty = !!t && (title !== t.title || detail !== (t.description ?? '') || due !== (t.dueDate ?? '') || add.length > 0 || remove.length > 0);
  const titleErr = tried && title.trim().length < 3 ? 'Name the task, at least three characters.' : null;
  const nobody = picked.length + finished.size === 0;

  // What follows a landed save is inside the action, so the toast's Retry does it too.
  const save = useAction(
    'hub.editTask',
    async (i: { id: string; change: ChTaskChange }) => {
      const res = await write(i.id, i.change);
      if (normalise(res).success) {
        onClose();
        onDone();
      }
      return res;
    },
    (i) => ({ done: `${i.change.title} updated`, failed: `Couldn’t update ${i.change.title}`, hint: 'What you entered is still here.', code: 'CH-10016' }),
  );
  const guard = useDiscardGuard({ open: task != null, dirty, busy: save.pending, onClose });

  const submit = (e?: FormEvent) => {
    e?.preventDefault();
    if (!t) return;
    setTried(true);
    if (title.trim().length < 3) {
      document.getElementById(`${id}-t`)?.focus();
      return;
    }
    if (nobody) {
      document.getElementById(`${id}-picks`)?.querySelector('button')?.focus();
      return;
    }
    if (!dirty) return onClose();
    void save.run({ id: t.id, change: { title: title.trim(), detail, dueDate: due || null, add, remove } });
  };

  // A due day already past can stay as it is; a new one starts at today.
  const today = isoDay(new Date());
  const min = t?.dueDate && t.dueDate < today ? t.dueDate : today;

  return (
    <>
      <Modal
        open={guard.formOpen}
        onClose={guard.requestClose}
        busy={save.pending}
        icon={Pencil}
        title="Edit task"
        initialFocus={phone ? undefined : `[id="${id}-t"]`}
        footer={
          <>
            <Button data-ctl="CTL-P010-117" variant="ghost" onClick={guard.requestClose} disabled={save.pending}>
              Cancel
            </Button>
            <Button data-ctl="CTL-P010-118" variant="primary" busy={save.pending} feel={null} onClick={() => submit()}>
              {save.pending ? 'Saving…' : 'Save task'}
            </Button>
          </>
        }
      >
        <form className="ch-hb-form" onSubmit={submit} noValidate>
          <Field label="Task" id={`${id}-t`} error={titleErr} errorCode="CH-10107">
            <Input kind="text" enterKeyHint="done" id={`${id}-t`} className="ch-input" value={title} maxLength={140} aria-invalid={!!titleErr} aria-describedby={titleErr ? `${id}-t-err` : undefined} onChange={(e) => setTitle(e.target.value)} />
          </Field>
          <Field label="What it’s for" id={`${id}-d`} optional>
            <Textarea kind="notes" id={`${id}-d`} className="ch-textarea" rows={3} value={detail} onChange={(e) => setDetail(e.target.value)} />
          </Field>
          <Field label="Due" id={`${id}-due`} optional>
            <DateField id={`${id}-due`} label="Due" value={due} min={min} clearable onChange={setDue} />
          </Field>
          <div className="ch-field">
            <div className="ch-hb-fhead">
              <span className="ch-field__label">For</span>
              <PickAll players={choices} picked={picked} onChange={setPicked} />
            </div>
            {choices.length > 0 || players.length === 0 ? <PlayerPicks players={choices} error={playersError} picked={picked} onChange={setPicked} label="Players the task is for" id={`${id}-picks`} /> : null}
            {finishedNames.length > 0 && <span className="ch-field__help">Already done, so they stay on it: {finishedNames.join(', ')}.</span>}
            {tried && nobody && players.length > 0 && (
              <span className="ch-field__help is-error" role="alert" data-ch-code="CH-10108">
                Choose at least one player.
              </span>
            )}
          </div>
          {/* Enter in Task saves, as the button does. */}
          <button data-ctl="CTL-P010-119" type="submit" hidden />
        </form>
      </Modal>
      <DiscardAsk guard={guard} />
    </>
  );
}
