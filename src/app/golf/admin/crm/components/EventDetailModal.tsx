'use client';

import { describeError } from '@/lib/utils/describe-error';
import { useState, useId, type ReactNode } from 'react';
import { createClient } from '@/lib/supabase/client';
import { pushEventToGoogle } from '@/lib/crm/google-calendar-client';
import { format, parseISO } from 'date-fns';
import type { CRMEvent, CRMEventType } from './CalendarView';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/sonner';
import { CRM_DANGER_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS } from '../page-contracts';
import { CrmDialog, CrmDialogKeys, CrmField } from './shell/CrmDialog';
import { CrmSegmented } from './shell/CrmSegmented';

// ============================================================================
// TYPES
// ============================================================================
interface EventDetailModalProps {
  event: CRMEvent;
  onClose: () => void;
  onEdit: () => void;
  onRefresh: () => void;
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
  { id: 'rescheduled', label: 'Moved' },
  { id: 'cancelled', label: 'Cancelled' },
];

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export function EventDetailModal({
  event,
  onClose,
  onEdit,
  onRefresh,
}: EventDetailModalProps) {
  const uid = useId();
  const [status, setStatus] = useState(event.status);
  const [outcome, setOutcome] = useState('');
  const [showOutcomeForm, setShowOutcomeForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [removing, setRemoving] = useState(false);

  const supabase = createClient();
  const startTime = parseISO(event.start_time);
  const endTime = parseISO(event.end_time);

  // Update event status
  const handleStatusChange = async (newStatus: string) => {
    // Pressing the chosen one again would log the same meeting twice.
    if (newStatus === status) return;
    if (newStatus === 'completed') {
      setShowOutcomeForm(true);
      setStatus(newStatus);
      return;
    }

    setSubmitting(true);
    try {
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
        });
        if (logError) throw logError;

        // Update coach last contacted + auto-advance new_lead -> contacted
        const completedNow = new Date().toISOString();
        await supabase
          .from('crm_coaches')
          .update({ last_contacted_at: completedNow, updated_at: completedNow })
          .eq('id', event.coach_id);
        await supabase
          .from('crm_coaches')
          .update({ status: 'contacted' })
          .eq('id', event.coach_id)
          .eq('status', 'new_lead');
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

  if (removing) {
    return (
      <CrmDialog
        title="Delete this event?"
        note={`“${event.title}” also comes off your Google calendar.`}
        width="sm"
        onClose={() => setRemoving(false)}
        footer={<CrmDialogKeys onCancel={() => setRemoving(false)} save="Delete" busy={submitting} onSave={() => void handleDelete()} />}
      >
        {null}
      </CrmDialog>
    );
  }

  return (
    <CrmDialog
      title={event.title}
      note={`${TYPE_LABEL[event.event_type]}, ${format(startTime, 'EEEE, MMM d')}, ${format(startTime, 'h:mm a')} to ${format(endTime, 'h:mm a')}`}
      onClose={onClose}
      start={!showOutcomeForm && <Button variant="ghost" onClick={() => setRemoving(true)} disabled={submitting} className={CRM_DANGER_ACTION_CLASS}>Delete</Button>}
      footer={showOutcomeForm ? (
        <CrmDialogKeys onCancel={() => { setShowOutcomeForm(false); setStatus(event.status); }} save="Finish" busy={submitting} onSave={() => void handleComplete()} />
      ) : (
        <Button variant="primary" onClick={onEdit} className={CRM_PRIMARY_ACTION_CLASS}>Edit</Button>
      )}
    >
      <CrmSegmented kind="choice" label="Status" value={status} options={STATUS_OPTIONS} onChange={(next) => void handleStatusChange(next)} className="justify-self-start" />
      {showOutcomeForm ? (
        <CrmField label="How did it go?" htmlFor={`${uid}-outcome`} optional>
          <Textarea id={`${uid}-outcome`} value={outcome} onChange={(e) => setOutcome(e.target.value)} rows={4} />
        </CrmField>
      ) : (
        <dl className="crm-details -mx-4">
          {([
            ['Coach', event.coach_name && [event.coach_name, event.coach_school].filter(Boolean).join(', ')],
            ['Link', event.meeting_url && <a href={event.meeting_url} target="_blank" rel="noopener noreferrer" className="crm-plain wrap-anywhere">Join the meeting</a>],
            ['Place', event.location],
            ['Notes', event.description && <span className="whitespace-pre-wrap">{event.description}</span>],
            ['Calendar', event.google_event_id && 'On your Google calendar'],
          ] as Array<[string, ReactNode]>).filter(([, value]) => value).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>
      )}
    </CrmDialog>
  );
}
