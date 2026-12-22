'use client';

import { useEffect, useState } from 'react';
import { createCrmTask, updateCrmTask } from '@/app/golf/actions/crm-foundations';
import { createClient } from '@/lib/supabase/client';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type {
  CrmTask,
  TaskKind,
  TaskPriority,
} from '@/app/golf/admin/crm/types/foundations';
import { InlineNotice } from '@/components/fairway';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';

// ============================================================================
// CreateTaskDialog — capture a new CrmTask against a coach, or edit one.
// ============================================================================
// 2026-07-29: `updateCrmTask` had been written, tested and revalidate-wired for
// months with ZERO callers, so a task was immutable once saved — the only verb
// the UI offered was "complete". A typo in a title, a due date set to the wrong
// day, a priority that turned out to be urgent: all permanent. Passing `task`
// puts this dialog in edit mode instead of adding a second near-identical one,
// the same shape ScheduleEventModal uses for its `event` prop.

interface CreateTaskDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  coachId: string;
  /** Fired with the newly-created task. */
  onCreated?: (task: CrmTask) => void;
  /**
   * When set, the dialog edits this task instead of creating one: fields
   * prefill from it and submit calls updateCrmTask.
   */
  task?: CrmTask | null;
  /** Fired with the updated task after a successful edit. */
  onUpdated?: (task: CrmTask) => void;
  /** Optional default priority (defaults to 'normal'). */
  defaultPriority?: TaskPriority;
  /** Optional default kind (defaults to 'general'). */
  defaultKind?: TaskKind;
}

/**
 * ISO instant -> the `YYYY-MM-DDTHH:mm` a datetime-local input expects, in LOCAL
 * time.
 *
 * Deliberately not `iso.slice(0, 16)` or `toISOString().slice(0, 16)`: both hand
 * back UTC, so opening the editor on a task due 9:00am would display it shifted
 * by the offset (4pm in UTC+7, or the previous evening in UTC-5) and saving
 * without touching the field would silently MOVE the due date. Round-tripping
 * has to be a no-op.
 */
function toLocalDateTimeInput(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const PRIORITY_OPTIONS: TaskPriority[] = ['low', 'normal', 'high', 'urgent'];
const PRIORITY_LABEL: Record<TaskPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
  urgent: 'Urgent',
};

const KIND_OPTIONS: TaskKind[] = [
  'general',
  'follow_up',
  'call',
  'demo',
  'email',
  'research',
];
const KIND_LABEL: Record<TaskKind, string> = {
  general: 'General',
  follow_up: 'Follow-up',
  call: 'Call',
  demo: 'Demo',
  email: 'Email',
  research: 'Research',
};

export function CreateTaskDialog({
  open,
  onOpenChange,
  coachId,
  onCreated,
  task,
  onUpdated,
  defaultPriority = 'normal',
  defaultKind = 'general',
}: CreateTaskDialogProps) {
  const isEdit = !!task;
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [dueAt, setDueAt] = useState('');
  const [priority, setPriority] = useState<TaskPriority>(defaultPriority);
  const [kind, setKind] = useState<TaskKind>(defaultKind);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      // Edit mode prefills from the task; create mode starts blank. Keyed on
      // task.id so reopening the dialog on a DIFFERENT task refreshes the fields
      // rather than showing the previous one's values.
      setTitle(task?.title ?? '');
      setDescription(task?.description ?? '');
      setDueAt(task?.due_at ? toLocalDateTimeInput(task.due_at) : '');
      setPriority(task?.priority ?? defaultPriority);
      setKind(task?.kind ?? defaultKind);
      setSubmitting(false);
      setError(null);
    }
  }, [
    open,
    defaultPriority,
    defaultKind,
    task?.id,
    task?.title,
    task?.description,
    task?.due_at,
    task?.priority,
    task?.kind,
  ]);

  // Resolve the acting admin so new tasks self-assign by default — without
  // this, assignee_id stays null and the task can never surface in the
  // creator's own "due today" inbox (listMyDueTasks filters on assignee_id).
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const supabase = createClient();
    supabase.auth.getUser().then(({ data }) => {
      if (!cancelled) setCurrentUserId(data.user?.id ?? null);
    });
    return () => {
      cancelled = true;
    };
  }, [open]);

  if (!open) return null;

  const handleSubmit = async () => {
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError('Give it a title.');
      return;
    }

    let dueIso: string | null = null;
    if (dueAt) {
      const date = new Date(dueAt);
      if (Number.isNaN(date.getTime())) {
        setError('That date doesn’t work. Pick another.');
        return;
      }
      dueIso = date.toISOString();
    }

    setSubmitting(true);
    setError(null);
    try {
      if (task) {
        // Only the five editable fields. status / completed_at stay out of the
        // patch on purpose — completion is completeCrmTask's job, and letting an
        // edit reopen a completed task would make the two paths fight over the
        // same columns. (updateCrmTask also strips id/created_by/created_at
        // server-side, so this is belt-and-braces.)
        const updated = await updateCrmTask(task.id, {
          title: trimmedTitle,
          description: description.trim() || null,
          due_at: dueIso,
          priority,
          kind,
        });
        onUpdated?.(updated);
      } else {
        const created = await createCrmTask({
          coach_id: coachId,
          assignee_id: currentUserId,
          title: trimmedTitle,
          description: description.trim() || null,
          due_at: dueIso,
          status: 'pending',
          priority,
          kind,
          source: 'manual',
          reminder_at: null,
          metadata: {},
        });
        onCreated?.(created);
      }
      onOpenChange(false);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <CrmDialog
      title={isEdit ? 'Edit task' : 'New task'}
      note={isEdit ? undefined : 'It goes to you, and shows on Today when it is due.'}
      onClose={() => onOpenChange(false)}
      onSubmit={() => void handleSubmit()}
      footer={<CrmDialogKeys onCancel={() => onOpenChange(false)} save={isEdit ? 'Save changes' : 'Create task'} busy={submitting} disabled={!title.trim()} />}
    >
      {error && <InlineNotice tone="danger" title="That didn’t save">{error}</InlineNotice>}
      <CrmField label="Title" htmlFor="task-title">
        <Input id="task-title" type="text" required maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Call about the demo" />
      </CrmField>
      <CrmField label="Description" htmlFor="task-description" optional>
        <Textarea id="task-description" rows={3} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
      </CrmField>
      <CrmField label="Due" htmlFor="task-due" optional>
        <Input id="task-due" type="datetime-local" value={dueAt} onChange={(e) => setDueAt(e.target.value)} />
      </CrmField>
      <div className="grid grid-cols-2 gap-3">
        <CrmField label="Priority" htmlFor="task-priority">
          <NativeSelect id="task-priority" value={priority} onChange={(e) => setPriority(e.target.value as TaskPriority)} className="crm-select w-full">
            {PRIORITY_OPTIONS.map((p) => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}
          </NativeSelect>
        </CrmField>
        <CrmField label="Kind" htmlFor="task-kind">
          <NativeSelect id="task-kind" value={kind} onChange={(e) => setKind(e.target.value as TaskKind)} className="crm-select w-full">
            {KIND_OPTIONS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
          </NativeSelect>
        </CrmField>
      </div>
    </CrmDialog>
  );
}
