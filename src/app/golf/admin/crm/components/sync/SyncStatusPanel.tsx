'use client';

/**
 * SyncStatusPanel — what feeds the CRM, and whether each feed is alive.
 * Top of Settings.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { IconActivity, IconCalendar, IconMail, IconSend } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { InlineNotice, SkeletonList, StatusPill, Surface } from '@/components/fairway';
import { getCrmSyncHealth, type CrmSyncHealth } from '@/app/golf/actions/crm-sync-health';
import { importOlderMail, type ImportProgress } from './import-older-mail';
import { connectGoogleCalendar, pushPendingEventsToGoogle } from '@/lib/crm/google-calendar-client';
import { STATUS_CONFIG, type CoachStatus } from '../../crm-config';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';

const HOUR = 60 * 60 * 1000;

/** "Last run 20 minutes ago." or, when nothing was ever recorded, "No run yet." */
function last(what: 'run' | 'event', iso: string | null): string {
  return iso ? `Last ${what} ${formatDistanceToNow(new Date(iso), { addSuffix: true })}.` : `No ${what} yet.`;
}

function isLate(iso: string | null, maxAgeMs: number): boolean {
  return !iso || Date.now() - Date.parse(iso) > maxAgeMs;
}

export function SyncStatusPanel({ onOpenCoach }: { onOpenCoach: (coachId: string) => void }) {
  const [health, setHealth] = useState<CrmSyncHealth | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState<ImportProgress | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setHealth(await getCrmSyncHealth());
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const connect = async () => {
    setBusy(true);
    try {
      await connectGoogleCalendar();
    } catch (err) {
      toast.error('Google Calendar', errorText(err));
      setBusy(false);
    }
  };
  const importMail = async () => {
    setImporting({ day: null, sent: 0, replies: 0, other: 0, missed: 0 });
    try {
      const total = await importOlderMail(setImporting);
      const report = total.missed > 0 ? toast.warning : toast.success;
      report(
        total.missed > 0 ? `${total.missed} message${total.missed === 1 ? '' : 's'} could not be imported. Run it again to pick them up.` : 'Older mail imported',
        `Added ${total.sent} sent email${total.sent === 1 ? '' : 's'}, ${total.replies} repl${total.replies === 1 ? 'y' : 'ies'} and ${total.other} other message${total.other === 1 ? '' : 's'}.`,
      );
      await load();
    } catch (err) {
      toast.error('The import stopped', `${errorText(err)} What it had read is kept.`);
    } finally {
      setImporting(null);
    }
  };
  const pushPending = async () => {
    setBusy(true);
    try {
      const { synced, failed } = await pushPendingEventsToGoogle();
      if (failed > 0) toast.error('Google Calendar', `${synced} sent, ${failed} failed.`);
      else toast.success(`${synced} event${synced === 1 ? '' : 's'} sent to Google`);
      await load();
    } catch (err) {
      toast.error('Google Calendar', errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="crm-sync-heading" className="space-y-3">
      <div>
        <h2 id="crm-sync-heading" className="text-h3 font-semibold text-text-primary">Sync</h2>
        <p className="mt-0.5 text-sm text-text-secondary">Where the CRM&rsquo;s data comes from, and when each source last reported.</p>
      </div>
      {error ? (
        <InlineNotice
          tone="danger"
          title="Couldn’t read the sync status"
          action={<Button variant="ghost" onClick={() => void load()} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
        >
          {error}
        </InlineNotice>
      ) : !health ? (
        <SkeletonList rows={4} label="Loading sync status" />
      ) : (
        <Surface padding="none">
          <ul className="divide-y divide-border-subtle">
            <Row
              icon={<IconMail size={16} aria-hidden />}
              name="Gmail"
              detail={`Replies, bounces and mail you send by hand, every hour. ${last('run', health.gmail.lastOkAt)}${
                health.gmail.failuresThisWeek > 0 ? ` ${health.gmail.failuresThisWeek} failed this week.` : ''
              }${
                health.gmail.blockedReason ? ' Google is refusing to let the CRM read the mailbox, so nothing new is coming in.' : ''
              }`}
              late={health.gmail.blockedReason !== null || isLate(health.gmail.lastOkAt, 3 * HOUR)}
              action={
                <Button variant="ghost" disabled={importing !== null} onClick={() => void importMail()} className={CRM_SECONDARY_ACTION_CLASS}>
                  {importing ? `Reading ${importing.day ? format(importing.day, 'MMM d') : 'mail'}…` : 'Import older mail'}
                </Button>
              }
            />
            <Row
              icon={<IconSend size={16} aria-hidden />}
              name="Resend"
              detail={`Deliveries, opens, clicks and bounces, as they happen. ${last('event', health.resendLastEventAt)}`}
              late={isLate(health.resendLastEventAt, 72 * HOUR)}
            />
            <Row
              icon={<IconActivity size={16} aria-hidden />}
              name="Engagement scores"
              detail={`Recalculated every four hours. ${last('run', health.engagement.lastOkAt)}`}
              late={isLate(health.engagement.lastOkAt, 9 * HOUR)}
            />
            <Row
              icon={<IconCalendar size={16} aria-hidden />}
              name="Google Calendar"
              detail={
                health.calendar.connected
                  ? `Demos and calls you schedule here are added to ${health.calendar.calendarName ?? 'your calendar'}.`
                  : 'Not connected. Demos and calls you schedule stay in the CRM only.'
              }
              pill={health.calendar.connected ? undefined : <StatusPill tone="neutral" dot={false}>Not connected</StatusPill>}
              action={
                !health.calendar.connected ? (
                  <Button variant="ghost" disabled={busy} onClick={() => void connect()} className={CRM_SECONDARY_ACTION_CLASS}>Connect</Button>
                ) : health.calendar.pendingEvents > 0 ? (
                  <Button variant="ghost" disabled={busy} onClick={() => void pushPending()} className={CRM_SECONDARY_ACTION_CLASS}>
                    Send {health.calendar.pendingEvents} to Google
                  </Button>
                ) : null
              }
            />
          </ul>
        </Surface>
      )}
      {health && health.signedUp.length > 0 && (
        <InlineNotice
          tone="info"
          title={`${health.signedUp.length} coach${health.signedUp.length === 1 ? ' has' : 'es have'} a Helm account but ${health.signedUp.length === 1 ? 'isn’t' : 'aren’t'} marked Won`}
        >
          <ul className="mt-1 space-y-1">
            {health.signedUp.map((c) => (
              <li key={c.id}>
                <Button
                  variant="ghost"
                  onClick={() => onOpenCoach(c.id)}
                  className="min-h-11 justify-start rounded-fw-sm px-2 text-left text-sm font-medium text-accent-700"
                >
                  {c.name} · {c.school} · {STATUS_CONFIG[c.status as CoachStatus]?.label ?? c.status}
                </Button>
              </li>
            ))}
          </ul>
        </InlineNotice>
      )}
    </section>
  );
}

function Row({ icon, name, detail, late = false, pill, action }: {
  icon: ReactNode; name: string; detail: string; late?: boolean; pill?: ReactNode; action?: ReactNode;
}) {
  return (
    <li className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
      <span className="text-text-secondary">{icon}</span>
      <div className="min-w-0 flex-1 basis-52">
        <p className="text-sm font-semibold text-text-primary">{name}</p>
        <p className="text-sm text-text-secondary">{detail}</p>
      </div>
      {pill ?? <StatusPill tone={late ? 'warning' : 'accent'}>{late ? 'Late' : 'Working'}</StatusPill>}
      {action}
    </li>
  );
}
