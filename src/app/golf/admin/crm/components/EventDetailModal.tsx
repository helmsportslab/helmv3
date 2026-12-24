'use client';

import { describeError } from '@/lib/utils/describe-error';
import { useState, useId, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { pushEventToGoogle } from '@/lib/crm/google-calendar-client';
import { format, parseISO } from 'date-fns';
import { googleInviteLink } from '@/lib/crm/google-invite';
import type { CRMEvent, CRMEventType } from './CalendarView';
import { saveNoShow } from './calendar/no-show';
import { useEmailKit } from './email/email-kit';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/sonner';
import { CRM_DANGER_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { CrmConfirm } from './shell/CrmConfirm';
import { CrmDialog, CrmDialogKeys, CrmField } from './shell/CrmDialog';
import { CrmSegmented } from './shell/CrmSegmented';
import { morningIn } from './today/today-plan';

// ============================================================================
// TYPES
// ============================================================================
interface EventDetailModalProps {
  event: CRMEvent;
  /** Opens at "How did it go?". */
  finish?: boolean;
  onClose: () => void;
  onEdit: () => void;
  onRefresh: () => void;
  onOpenCoach?: (coachId: string) => void;
}

const TYPE_LABEL: Record<CRMEventType, string> = {
  demo: 'Demo',
  follow_up: 'Follow-up',
  call: 'Call',
  meeting: 'Meeting',
  email_reminder: 'Email',
  other: 'Other',
};

const STATUS_OPTIONS = [
  { id: 'scheduled', label: 'Scheduled' },
  { id: 'completed', label: 'Done' },
  { id: 'no_show', label: 'No-show' },
  { id: 'cancelled', label: 'Cancelled' },
];
/** An event that was moved is still to come. */
const shownStatus = (status: string) => (status === 'rescheduled' ? 'scheduled' : status);

/** Days until the coach's next step. */
const NEXT_STEPS = [
  { value: '2', label: 'In 2 days' },
  { value: '7', label: 'In a week' },
  { value: '14', label: 'In 2 weeks' },
  { value: '30', label: 'In a month' },
  { value: '', label: 'None' },
];

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export function EventDetailModal({
  event,
  finish = false,
  onClose,
  onEdit,
  onRefresh,
  onOpenCoach,
}: EventDetailModalProps) {
  const uid = useId();
  const [status, setStatus] = useState(finish ? 'completed' : shownStatus(event.status));
  const { coaches, write } = useEmailKit();
  const coach = coaches.find((c) => c.id === event.coach_id);
  const [nextStep, setNextStep] = useState('2');
  const [outcome, setOutcome] = useState('');
  const [showOutcomeForm, setShowOutcomeForm] = useState(finish);
  const [submitting, setSubmitting] = useState(false);

  const [asking, setAsking] = useState<'delete' | 'cancel' | null>(null);

  const supabase = createClient();
  const startTime = parseISO(event.start_time);
  const endTime = parseISO(event.end_time);
  /** Who Google writes to when a booking of theirs is called off. */
  const told = event.source === 'google' && endTime > new Date() ? event.coach_name ?? 'whoever booked it' : null;
  /** Nobody has missed a meeting that is still to come. */
  const started = startTime <= new Date() || event.status === 'no_show';

  // Update event status
  const handleStatusChange = async (newStatus: string, sure = false) => {
    // Pressing the chosen one again would log the same meeting twice.
    if (newStatus === status) return;
    if (newStatus === 'completed') {
      setShowOutcomeForm(true);
      setStatus(newStatus);
      return;
    }

    // It also comes off the Google calendar, where the guests are.
    if (newStatus === 'cancelled' && !sure) return setAsking('cancel');

    setSubmitting(true);
    try {
      if (newStatus === 'no_show') {
        const { next } = await saveNoShow(event);
        toast.success('Marked as a no-show', next ? `Finding another time with ${event.coach_name ?? 'them'} is on Today tomorrow.` : undefined);
        // Finish would mark it as held after all.
        setShowOutcomeForm(false);
        setStatus(newStatus);
        onRefresh();
        return;
      }
      const { error } = await supabase
        .from('crm_events')
        .update({ status: newStatus })
        .eq('id', event.id);
      if (error) throw error;
      // A cancelled demo must not stay on the calendar.
      if (newStatus === 'cancelled') {
        if (!(await pushEventToGoogle(event.id, 'delete'))) {
          toast.error('Google Calendar', 'It may still be on your Google calendar. Delete it there too.');
        }
      } else if (status === 'cancelled' && !(await pushEventToGoogle(event.id))) {
        toast.error('Google Calendar', 'It is back in the CRM but not on your Google calendar.');
      }

      setShowOutcomeForm(false);
      setStatus(newStatus);
      onRefresh();
    } catch (err) {
      console.error('Failed to update status:', describeError(err));
      toast.error('Couldn’t update the event', 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Complete event with outcome
  const handleComplete = async () => {
    setSubmitting(true);
    try {
      const { error: completeError } = await supabase
        .from('crm_events')
        .update({
          status: 'completed',
          completed_at: new Date().toISOString(),
          outcome: outcome || null,
        })
        .eq('id', event.id);
      if (completeError) throw completeError;

      // Log contact to coach if linked
      if (event.coach_id) {
        const { error: logError } = await supabase.from('crm_contact_log').insert({
          coach_id: event.coach_id,
          contact_type: event.event_type === 'demo' ? 'demo' : event.event_type === 'call' ? 'call' : 'meeting',
          notes: outcome.trim() || null,
          // The day it was held, not the day it was written down.
          ...(started ? { contact_date: event.start_time } : {}),
        });
        if (logError) throw logError;

        // The meeting was their next step. Left as it was, they would be overdue from now on.
        const now = new Date().toISOString();
        const { error: stepError } = await supabase.from('crm_coaches').update({ last_contacted_at: now, updated_at: now, next_follow_up_at: nextStep ? morningIn(Number(nextStep)) : null }).eq('id', event.coach_id);
        const { error: stageError } = await supabase.from('crm_coaches').update({ status: 'contacted' }).eq('id', event.coach_id).eq('status', 'new_lead');
        if (stepError || stageError) toast.error('The event is done', 'The coach’s next step didn’t save. Set it from their panel.');
      }

      onRefresh();
      onClose();
    } catch (err) {
      console.error('Failed to complete event:', describeError(err));
      toast.error('Couldn’t complete the event', 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete event
  const handleDelete = async () => {
    setSubmitting(true);
    try {
      // Always asked: `event` can be older than the id Google gave it.
      if (!(await pushEventToGoogle(event.id, 'delete'))) {
        toast.error('Google Calendar', 'It may still be on your Google calendar. Delete it there too.');
      }
      const { error } = await supabase.from('crm_events').delete().eq('id', event.id);
      if (error) throw error;
      onRefresh();
      onClose();
    } catch (err) {
      console.error('Failed to delete:', describeError(err));
      toast.error('Couldn’t delete the event', 'Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (asking) {
    const remove = asking === 'delete';
    return (
      <CrmConfirm
        key={asking}
        title={remove ? 'Delete this event?' : 'Cancel this event?'}
        note={`“${event.title}”${event.google_event_id ? ` also comes off your Google calendar${told ? `, and Google emails ${told}` : ''}.` : remove ? ' is gone for good.' : ' stays in the CRM, marked as cancelled.'}`}
        confirm={remove ? 'Delete' : 'Cancel the event'}
        keep="Keep it"
        busy={submitting}
        onConfirm={() => void (remove ? handleDelete() : handleStatusChange('cancelled', true).then(() => setAsking(null)))}
        onClose={() => setAsking(null)}
      />
    );
  }

  return (
    <CrmDialog
      title={event.title}
      note={`${TYPE_LABEL[event.event_type]}, ${format(startTime, 'EEEE, MMM d')}, ${format(startTime, 'h:mm a')} to ${format(endTime, 'h:mm a')}`}
      onClose={onClose}
      unsaved={showOutcomeForm && outcome.trim() !== ''}
      locked={submitting}
      start={!showOutcomeForm && <Button variant="ghost" onClick={() => setAsking('delete')} disabled={submitting} className={CRM_DANGER_ACTION_CLASS}>Delete</Button>}
      footer={showOutcomeForm ? (
        <CrmDialogKeys onCancel={() => { setShowOutcomeForm(false); setStatus(shownStatus(event.status)); }} save="Finish" busy={submitting} onSave={() => void handleComplete()} />
      ) : (
        <Button variant="primary" onClick={onEdit} className={CRM_PRIMARY_ACTION_CLASS}>Edit</Button>
      )}
    >
      <CrmSegmented kind="choice" label="Status" value={status} options={started ? STATUS_OPTIONS : STATUS_OPTIONS.filter((o) => o.id !== 'no_show')} onChange={(next) => void handleStatusChange(next)} className="justify-self-start" />
      {showOutcomeForm ? (
        <>
          <CrmField label="How did it go?" htmlFor={`${uid}-outcome`} optional>
            <Textarea id={`${uid}-outcome`} value={outcome} onChange={(e) => setOutcome(e.target.value)} rows={4} />
          </CrmField>
          {event.coach_id && (
            <CrmField label={`Follow up with ${event.coach_name ?? 'them'}`} htmlFor={`${uid}-next`}>
              <NativeSelect id={`${uid}-next`} value={nextStep} onChange={(e) => setNextStep(e.target.value)}>
                {NEXT_STEPS.map((n) => <option key={n.value} value={n.value}>{n.label}</option>)}
              </NativeSelect>
            </CrmField>
          )}
        </>
      ) : (
        <dl className="crm-details -mx-4">
          {([
            ['Coach', event.coach_name && (coach && onOpenCoach
              ? <Button variant="ghost" onClick={() => onOpenCoach(coach.id)} className="crm-plain">{event.coach_name}, {event.coach_school}</Button>
              : [event.coach_name, event.coach_school].filter(Boolean).join(', ')) || (event.source === 'google' && 'Not a coach we know. Choose one under Edit.')],
            ['Link', event.meeting_url && <a href={event.meeting_url} target="_blank" rel="noopener noreferrer" className="crm-plain wrap-anywhere">Join the meeting</a>],
            ['Place', event.location],
            ['Notes', event.description && <span className="whitespace-pre-wrap">{event.description}</span>],
            ['Calendar', event.google_event_id && 'On your Google calendar'],
          ] as Array<[string, ReactNode]>).filter(([, value]) => value).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
      {!showOutcomeForm && status === 'scheduled' && coach?.email && (
        <div className="flex flex-wrap gap-2">
          {/* Once it is on Google Calendar, guests are added there. A second copy would be a second event. */}
          {!event.google_event_id && endTime > new Date() && (
            <Button asChild variant="ghost" className={CRM_SECONDARY_ACTION_CLASS}><a href={googleInviteLink(event, coach)} target="_blank" rel="noopener noreferrer">Invite {coach.name}</a></Button>
          )}
          <Button variant="ghost" onClick={() => { onClose(); write({ coachId: coach.id }); }} className={CRM_SECONDARY_ACTION_CLASS}>Write to them</Button>
        </div>
      )}
    </CrmDialog>
  );
}
