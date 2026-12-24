'use client';

import { describeError } from '@/lib/utils/describe-error';
import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { logError } from '@/lib/error-logging';
import { linkMeeting } from '@/app/golf/actions/crm-meeting-path';
import { pushEventToGoogle } from '@/lib/crm/google-calendar-client';
import { format, addDays, addHours, parseISO } from 'date-fns';
import type { Coach } from '../crm-config';
import type { CRMEvent, CRMEventType } from './CalendarView';
import { startFor } from './calendar/calendar-items';
import { useEmailKit } from './email/email-kit';
import { useLoad } from './results/use-load';
import { Button } from '@/components/ui/button';
import { Input, Textarea } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { CRM_DANGER_ACTION_CLASS } from '../page-contracts';
import { errorText } from './error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from './shell/CrmDialog';
import { CoachPicker } from './shell/CoachPicker';
import { CrmNotice } from './shell/CrmNotice';

// ============================================================================
// TYPES
// ============================================================================
interface ScheduleEventModalProps {
  coach?: Coach | null;
  event?: CRMEvent | null; // For editing
  initialDate?: Date;
  onClose: () => void;
  onSuccess: () => void;
}

interface FormState {
  type: CRMEventType;
  title: string;
  date: string;
  time: string;
  duration: number;
  location: string;
  meetingUrl: string;
  description: string;
  coachId: string | null;
}

const EVENT_TYPES: { value: CRMEventType; label: string }[] = [
  { value: 'demo', label: 'Demo' },
  { value: 'follow_up', label: 'Follow-up' },
  { value: 'call', label: 'Call' },
  { value: 'meeting', label: 'Meeting' },
  { value: 'email_reminder', label: 'Email' },
  { value: 'other', label: 'Other' },
];

const DURATIONS = [
  { value: 15, label: '15 min' },
  { value: 30, label: '30 min' },
  { value: 45, label: '45 min' },
  { value: 60, label: '1 hour' },
  { value: 90, label: '1.5 hours' },
  { value: 120, label: '2 hours' },
];
/** An event that came from Google can be any length, so its own is offered too. */
const lengths = (current: number) =>
  DURATIONS.some((d) => d.value === current) ? DURATIONS : [...DURATIONS, { value: current, label: `${current} min` }].sort((a, b) => a.value - b.value);

/** Booking a demo moves someone forward to Engaged, and never back from a later stage. */
const BEFORE_ENGAGED = ['new_lead', 'contacted', 'nurture'] as const;

const QUICK_TIMES = [
  { label: 'Tomorrow, 10 am', getValue: () => ({ date: format(addDays(new Date(), 1), 'yyyy-MM-dd'), time: '10:00' }) },
  { label: 'Tomorrow, 2 pm', getValue: () => ({ date: format(addDays(new Date(), 1), 'yyyy-MM-dd'), time: '14:00' }) },
  { label: 'In 2 days', getValue: () => ({ date: format(addDays(new Date(), 2), 'yyyy-MM-dd'), time: '10:00' }) },
  { label: 'Next week', getValue: () => ({ date: format(addDays(new Date(), 7), 'yyyy-MM-dd'), time: '10:00' }) },
];

// The CRM event is saved by now, so a Google failure is a warning, not an error.
async function mirrorToGoogle(eventId: string): Promise<void> {
  if (!(await pushEventToGoogle(eventId))) {
    toast.error('Google Calendar', 'Saved in the CRM, but Google Calendar did not update.');
  }
}

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export function ScheduleEventModal({
  coach,
  event,
  initialDate,
  onClose,
  onSuccess,
}: ScheduleEventModalProps) {
  const uid = useId();
  const isEditing = !!event;

  const getInitialForm = (): FormState => {
    if (event) {
      const startTime = parseISO(event.start_time);
      const endTime = parseISO(event.end_time);
      const durationMinutes = Math.round((endTime.getTime() - startTime.getTime()) / 60000);

      return {
        type: event.event_type,
        title: event.title,
        date: format(startTime, 'yyyy-MM-dd'),
        time: format(startTime, 'HH:mm'),
        duration: durationMinutes,
        location: event.location || '',
        meetingUrl: event.meeting_url || '',
        description: event.description || '',
        coachId: event.coach_id,
      };
    }

    const start = startFor(initialDate);
    return {
      type: 'demo',
      title: coach ? `Demo with ${coach.school}` : '',
      date: format(start, 'yyyy-MM-dd'),
      time: format(start, 'HH:mm'),
      duration: 30,
      location: '',
      meetingUrl: '',
      description: '',
      coachId: coach?.id || null,
    };
  };

  const [form, setForm] = useState<FormState>(getInitialForm);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [removing, setRemoving] = useState(false);
  /** Who Google writes to when a booking of theirs changes. */
  const told = event?.source === 'google' && Date.parse(event.end_time) > Date.now() ? event.coach_name ?? 'whoever booked it' : null;

  const [selectedCoach, setSelectedCoach] = useState<Coach | null>(coach || null);

  const { coaches } = useEmailKit();
  const supabase = useMemo(() => createClient(), []);

  /** What else is on that day, to warn about two things at once. A failed read only loses the warning. */
  const sameDay = useLoad(useCallback(async () => {
    const day = new Date(`${form.date}T00:00`);
    if (Number.isNaN(day.getTime())) return [];
    const { data, error: failed } = await supabase.rpc('get_crm_events_in_range', { p_start: day.toISOString(), p_end: addDays(day, 1).toISOString() });
    if (failed) throw failed;
    return (data ?? []) as CRMEvent[];
  }, [supabase, form.date]));
  const from = new Date(`${form.date}T${form.time}`).getTime();
  const clash = sameDay.data?.find((e) => e.id !== event?.id && !e.all_day && e.status !== 'cancelled' && Date.parse(e.start_time) < from + form.duration * 60_000 && Date.parse(e.end_time) > from);

  // Update title when event type changes
  useEffect(() => {
    if (!isEditing && selectedCoach) {
      const typeConfig = EVENT_TYPES.find(t => t.value === form.type);
      setForm(f => ({ ...f, title: `${typeConfig?.label || 'Event'} with ${selectedCoach.school}` }));
    }
  }, [form.type, selectedCoach, isEditing]);

  // Handle submit
  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);

    try {
      const startTime = new Date(`${form.date}T${form.time}`);
      const endTime = addHours(startTime, form.duration / 60);

      const payload = {
        title: form.title,
        event_type: form.type,
        start_time: startTime.toISOString(),
        end_time: endTime.toISOString(),
        coach_id: form.coachId,
        location: form.location || null,
        meeting_url: form.meetingUrl || null,
        description: form.description || null,
      };

      if (isEditing && event) {
        const { error: updateError } = await supabase
          .from('crm_events')
          .update(payload)
          .eq('id', event.id);

        if (updateError) throw updateError;
        // Their next step was this event, so it moves too. One they were given since stays.
        if (event.coach_id && event.start_time !== payload.start_time) {
          const { error: stepError } = await supabase
            .from('crm_coaches')
            .update({ next_follow_up_at: payload.start_time })
            .eq('id', event.coach_id)
            .eq('next_follow_up_at', new Date(event.start_time).toISOString());
          if (stepError) toast.error('The event moved', 'The coach’s next step didn’t. Set it from their panel.');
        }
        // They booked with an address the CRM doesn't have. Now it knows who, and they are moved on as if it had.
        if (!event.coach_id && form.coachId) {
          await linkMeeting(event.id).catch(() => toast.error('The event is saved', 'The coach didn’t move on. Set their stage and next step from their panel.'));
        }
        void mirrorToGoogle(event.id);
      } else {
        const { data: created, error: insertError } = await supabase
          .from('crm_events')
          .insert(payload)
          .select('id')
          .single();

        if (insertError) throw insertError;
        void mirrorToGoogle(created.id);

        if (form.coachId) {
          const { error: followError } = await supabase
            .from('crm_coaches')
            .update({ next_follow_up_at: startTime.toISOString() })
            .eq('id', form.coachId);
          if (followError) toast.error('The event is saved', 'The coach’s next step didn’t change. Set it from their panel.');
        }
        if (form.coachId && form.type === 'demo') {
          const { error: stageError } = await supabase
            .from('crm_coaches')
            .update({ status: 'engaged' })
            .eq('id', form.coachId)
            .in('status', BEFORE_ENGAGED);
          if (stageError) toast.error('The event is saved', 'The coach’s stage didn’t change. Move them from their panel.');
        }
      }

      if (!isEditing) toast.success('Scheduled', selectedCoach?.email ? `Open it on the calendar to invite ${selectedCoach.name}.` : undefined);
      onSuccess();
      onClose();
    } catch (err) {
      console.error('Failed to save event:', describeError(err));
      setError(errorText(err));
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'ScheduleEventModal', action: isEditing ? 'update-crm-event' : 'create-crm-event', sport: 'golf', eventId: event?.id, coachId: form.coachId },
        'high'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Handle delete
  const handleDelete = async () => {
    if (!event) return;

    setSubmitting(true);
    try {
      // Always asked: `event` can be older than the id Google gave it.
      if (!(await pushEventToGoogle(event.id, 'delete'))) {
        toast.error('Google Calendar', 'It may still be on your Google calendar. Delete it there too.');
      }
      const { error } = await supabase
        .from('crm_events')
        .delete()
        .eq('id', event.id);

      if (error) throw error;
      onSuccess();
      onClose();
    } catch (err) {
      console.error('Failed to delete event:', describeError(err));
      setError(errorText(err));
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'ScheduleEventModal', action: 'delete-crm-event', sport: 'golf', eventId: event.id },
        'high'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (removing && event) {
    return (
      <CrmDialog
        title="Delete this event?"
        note={`“${event.title}” also comes off your Google calendar${told ? `, and Google emails ${told}` : ''}.`}
        width="sm"
        onClose={() => setRemoving(false)}
        footer={<CrmDialogKeys onCancel={() => setRemoving(false)} save="Delete" busy={submitting} onSave={() => void handleDelete()} />}
      >
        {error && <CrmNotice tone="danger" title="That didn’t work">{error}</CrmNotice>}
      </CrmDialog>
    );
  }

  const set = (change: Partial<FormState>) => setForm((f) => ({ ...f, ...change }));
  return (
    <CrmDialog
      title={isEditing ? 'Edit event' : 'Schedule an event'}
      note={[selectedCoach && `With ${selectedCoach.name}, ${selectedCoach.school}.`, told && `Google emails ${told} when you change the time or the place.`].filter(Boolean).join(' ') || undefined}
      onClose={onClose}
      onSubmit={() => void handleSubmit()}
      start={isEditing && <Button variant="ghost" type="button" onClick={() => setRemoving(true)} className={CRM_DANGER_ACTION_CLASS}>Delete</Button>}
      footer={<CrmDialogKeys onCancel={onClose} save={isEditing ? 'Save changes' : 'Schedule'} busy={submitting} disabled={!form.title || !form.date || !form.time} />}
    >
      {error && <CrmNotice tone="danger" title="That didn’t save">{error}</CrmNotice>}

      {!event?.coach_id && (selectedCoach ? (
        <Button variant="ghost" type="button" onClick={() => { setSelectedCoach(null); set({ coachId: null }); }} className="crm-plain justify-self-start">{isEditing ? 'Choose someone else' : 'Schedule it with someone else'}</Button>
      ) : (
        <CrmField label="Coach" htmlFor={`${uid}-coach-search`} optional>
          <CoachPicker id={`${uid}-coach-search`} coaches={coaches} onPick={(c) => { setSelectedCoach(coaches.find((x) => x.id === c.id) ?? null); set({ coachId: c.id }); }} />
        </CrmField>
      ))}

      <div className="grid grid-cols-2 gap-3">
        <CrmField label="Kind" htmlFor={`${uid}-type`}>
          <NativeSelect id={`${uid}-type`} value={form.type} onChange={(e) => set({ type: e.target.value as CRMEventType })} className="crm-select w-full">
            {EVENT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </NativeSelect>
        </CrmField>
        <CrmField label="Length" htmlFor={`${uid}-length`}>
          <NativeSelect id={`${uid}-length`} value={form.duration} onChange={(e) => set({ duration: Number(e.target.value) })} className="crm-select w-full">
            {lengths(form.duration).map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </NativeSelect>
        </CrmField>
      </div>
      <CrmField label="Title" htmlFor={`${uid}-title`}>
        <Input id={`${uid}-title`} type="text" value={form.title} onChange={(e) => set({ title: e.target.value })} />
      </CrmField>
      <div>
        <div className="grid grid-cols-2 gap-3">
          <CrmField label="Date" htmlFor={`${uid}-date`}>
            <Input id={`${uid}-date`} type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} />
          </CrmField>
          <CrmField label="Time" htmlFor={`${uid}-time`}>
            <Input id={`${uid}-time`} type="time" value={form.time} onChange={(e) => set({ time: e.target.value })} />
          </CrmField>
        </div>
        {clash && <p role="status" className="mt-2 crm-sub crm-late">You already have “{clash.title}” at {format(parseISO(clash.start_time), 'h:mm a')}.</p>}
        {!isEditing && (
          <div className="mt-2 flex flex-wrap gap-2">
            {QUICK_TIMES.map((qt) => (
              <Button key={qt.label} variant="ghost" type="button" onClick={() => set(qt.getValue())} className="crm-chip">{qt.label}</Button>
            ))}
          </div>
        )}
      </div>
      <CrmField label="Meeting link" htmlFor={`${uid}-meeting-url`} optional>
        <Input id={`${uid}-meeting-url`} type="url" value={form.meetingUrl} onChange={(e) => set({ meetingUrl: e.target.value })} placeholder="https://" />
      </CrmField>
      <CrmField label="Place" htmlFor={`${uid}-location`} optional>
        <Input id={`${uid}-location`} type="text" value={form.location} onChange={(e) => set({ location: e.target.value })} />
      </CrmField>
      <CrmField label="Notes" htmlFor={`${uid}-description`} optional>
        <Textarea id={`${uid}-description`} value={form.description} onChange={(e) => set({ description: e.target.value })} rows={3} />
      </CrmField>
    </CrmDialog>
  );
}
