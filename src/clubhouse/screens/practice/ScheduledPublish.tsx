'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { cancelScheduledPublish, schedulePracticePublish } from '@/app/golf/actions/practice-schedule';
import { defaultPublishAt, publishAtLine, publishDays } from '@/lib/golf/practice-schedule-time';
import { Button } from '../../ui/Button';
import { Segmented } from '../../ui/Segmented';
import { TimeField } from '../../ui/TimeField';
import { useToast } from '../../ui/Toast';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';

/*
 * Scheduled publish (RULES F6): "Publish at 8 PM the night before", cancellable until it goes. The time is the team's wall clock; the
 * server reads it in the team's zone. At that minute the cron publishes the saved plan exactly as Publish does and tells players the
 * same way, or tells the coach why it couldn't.
 */

const SET_FAILED = 'Couldn’t schedule the publish. Nothing changed.';
const CANCEL_FAILED = 'Couldn’t cancel the scheduled publish. It still goes at its time.';

/**
 * The small "Publish at…" option beside Publish in the builder's confirm. `held` is Publish's own hold (R9): a save that didn't land
 * holds a schedule too, since the cron publishes what is saved. `open`/`onOpenChange` let the confirm know when the time picker is
 * open: then Schedule is the one primary and the confirm hides its own Publish, so a coach meaning to schedule can't publish now.
 */
export function PublishAtOption({ planId, start, zone, publishAt, held, onDone, open: openProp, onOpenChange }: { planId: string; start: string; zone: string; publishAt: string | null; held: boolean; onDone: () => void; open?: boolean; onOpenChange?: (open: boolean) => void }) {
  const router = useRouter();
  const toast = useToast();
  const days = publishDays(start, zone);
  const initial = defaultPublishAt(start, zone, publishAt);
  const [openOwn, setOpenOwn] = useState(false);
  const open = openProp ?? openOwn;
  const setOpen = (v: boolean) => {
    setOpenOwn(v);
    onOpenChange?.(v);
  };
  const [date, setDate] = useState(initial?.date ?? '');
  const [time, setTime] = useState(initial?.time ?? '20:00');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!days) return null;
  const schedule = async () => {
    setBusy(true);
    setError(null);
    const r = await schedulePracticePublish({ planId, date, time }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.builder', action: 'practice.schedulePublish', severity: 'high' });
      return { success: false as const, error: SET_FAILED };
    });
    setBusy(false);
    if (!r.success) {
      haptic('error');
      return setError(r.error ?? SET_FAILED);
    }
    // The write landed: its outcome is Schedule's one haptic, so the key itself stays silent (no feel).
    haptic('success');
    toast({ title: `Publishes ${publishAtLine(r.publishAt, zone)}`, body: 'Players are told then, as Publish tells them.' });
    setOpen(false);
    onDone();
    router.refresh();
  };
  if (!open) {
    return (
      <div className="ch-prc-schedule" data-ch="practice-publish-at">
        {publishAt && <p className="ch-prc-note ch-num">Scheduled: publishes {publishAtLine(publishAt, zone)}.</p>}
        <Button data-ctl="CTL-P017-155" variant="ghost" size="sm" disabled={held} onClick={() => setOpen(true)}>
          {publishAt ? 'Change time…' : 'Publish at…'}
        </Button>
      </div>
    );
  }
  return (
    <div className="ch-prc-schedule" data-ch="practice-publish-at" role="group" aria-label="Publish at">
      <Segmented
        label="Day"
        value={date === days.practiceDay ? 'day' : 'before'}
        options={[
          { value: 'before', label: 'Night before' },
          { value: 'day', label: 'Practice day' },
        ]}
        onChange={(v) => setDate(v === 'day' ? days.practiceDay : days.nightBefore)}
      />
      <TimeField label="Time" value={time} onChange={setTime} />
      <p className="ch-prc-note">Publishes the plan as it’s saved then. You can change or cancel it until it goes.</p>
      {error && (
        <p className="ch-prc-new__err" role="alert" data-code="CH-17020">
          {error}
        </p>
      )}
      <div className="ch-prc-schedule__a">
        <Button data-ctl="CTL-P017-156" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Back
        </Button>
        <Button data-ctl="CTL-P017-157" variant="primary" size="sm" busy={busy} disabled={held || !time} onClick={() => void schedule()}>
          Schedule
        </Button>
      </div>
    </div>
  );
}

/** The plan bar's line while a publish is scheduled: "Publishes Tue 8:00 PM", with Cancel. */
export function ScheduledLine({ planId, at, zone }: { planId: string; at: string; zone: string }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const cancel = async () => {
    setBusy(true);
    const r = await cancelScheduledPublish({ planId }).catch((err: unknown) => {
      chReport(err, { surface: 'practice.plan', action: 'practice.cancelScheduledPublish', severity: 'high' });
      return { success: false as const, error: CANCEL_FAILED };
    });
    setBusy(false);
    if (!r.success) {
      haptic('error');
      return toast({ tone: 'error', title: r.error ?? CANCEL_FAILED, code: 'CH-17020' });
    }
    haptic('success');
    toast({ title: 'Scheduled publish cancelled' });
    router.refresh();
  };
  return (
    <p className="ch-prc-scheduled ch-num" data-ch="practice-scheduled">
      Publishes {publishAtLine(at, zone)}
      <Button data-ctl="CTL-P017-158" variant="ghost" size="sm" busy={busy} onClick={() => void cancel()}>
        Cancel
      </Button>
    </p>
  );
}
