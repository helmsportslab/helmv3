'use client';

/**
 * SyncStatusPanel — what feeds the CRM, and whether each feed is alive.
 * Top of Settings.
 */
import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { SkeletonList } from '@/components/fairway';
import { getCrmSyncHealth, type CrmSyncHealth } from '@/app/golf/actions/crm-sync-health';
import { importOlderMail, type ImportProgress } from './import-older-mail';
import { connectGoogleCalendar, pushPendingEventsToGoogle } from '@/lib/crm/google-calendar-client';
import { STATUS_CONFIG, type CoachStatus } from '../../crm-config';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { gmailStopped } from './gmail-stopped';
import { count } from '../results/numbers';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmAvatar, CrmCard } from '../shell/parts';
import { cn } from '@/lib/utils';

const HOUR = 60 * 60 * 1000;

/** "Last run 20 minutes ago." or, when nothing was ever recorded, "No run yet." */
function last(what: 'run' | 'event', iso: string | null): string {
  return iso ? `Last ${what} ${formatDistanceToNow(new Date(iso), { addSuffix: true })}.` : `No ${what} yet.`;
}

function isLate(iso: string | null, maxAgeMs: number): boolean {
  return !iso || Date.now() - Date.parse(iso) > maxAgeMs;
}

/** Why the hourly Gmail job can't read, by the reason it records, and who can fix it. */
const BLOCKED: Record<string, string> = {
  'not-armed': 'Google won’t let the CRM read the mailbox, so nothing new comes in. A Google Workspace admin fixes it at admin.google.com: Security, API controls, Domain-wide delegation, then add the gmail.readonly scope to the CRM’s entry.',
  'gmail-env-missing': 'The CRM has no Gmail account to read with, so nothing new comes in. Add GMAIL_SA_CLIENT_EMAIL, GMAIL_SA_PRIVATE_KEY and GMAIL_SEND_AS to the production settings, then deploy.',
};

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

  if (error) {
    return <CrmNotice tone="danger" title="Couldn’t read the sync status" action={<Button variant="ghost" onClick={() => void load()} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{error}</CrmNotice>;
  }
  return (
    <>
      <CrmCard title="Sync" note="Where the CRM’s data comes from, and when each source last reported.">
        {!health ? (
          <SkeletonList rows={4} label="Loading the sync status" />
        ) : (
          <ul className="crm-rows crm-rows--under">
            <Source
              name="Gmail"
              state={gmailStopped(health.gmail) ? 'Late' : 'Working'}
              detail={[
                'Replies, bounces and mail you send by hand, every hour.',
                last('run', health.gmail.lastOkAt),
                health.gmail.failuresThisWeek > 0 && `${health.gmail.failuresThisWeek} failed this week.`,
                health.gmail.blockedReason && (BLOCKED[health.gmail.blockedReason] ?? 'The CRM can’t read the mailbox, so nothing new comes in.'),
              ]}
              action={!health.gmail.blockedReason &&
                <Button variant="ghost" disabled={importing !== null} onClick={() => void importMail()} className={CRM_SECONDARY_ACTION_CLASS}>
                  {importing ? `Reading ${importing.day ? format(importing.day, 'MMM d') : 'mail'}` : 'Import older mail'}
                </Button>
              }
            />
            <Source
              name="Resend"
              state={health.cannotSend ? 'Can’t send' : isLate(health.resendLastEventAt, 72 * HOUR) ? 'Late' : 'Working'}
              detail={[health.cannotSend, 'Deliveries, opens, clicks and bounces, as they happen.', last('event', health.resendLastEventAt)]}
            />
            <Source
              name="Interest scores"
              state={isLate(health.engagement.lastOkAt, 9 * HOUR) ? 'Late' : 'Working'}
              detail={['Worked out again every four hours.', last('run', health.engagement.lastOkAt)]}
            />
            <Source
              name="Google Calendar"
              state={health.calendar.connected ? 'Working' : 'Not connected'}
              detail={[health.calendar.connected
                ? `Demos and calls you schedule here are added to ${health.calendar.calendarName ?? 'your calendar'}.`
                : 'Demos and calls you schedule stay in the CRM only.']}
              action={
                !health.calendar.connected ? (
                  <Button variant="ghost" disabled={busy} onClick={() => void connect()} className={CRM_SECONDARY_ACTION_CLASS}>Connect</Button>
                ) : health.calendar.pendingEvents > 0 ? (
                  <Button variant="ghost" disabled={busy} onClick={() => void pushPending()} className={CRM_SECONDARY_ACTION_CLASS}>Send {health.calendar.pendingEvents} to Google</Button>
                ) : null
              }
            />
          </ul>
        )}
      </CrmCard>
      {health && health.signedUp.length > 0 && (
        <CrmCard title="Signed up, not marked Customer" note={`${count(health.signedUp.length, 'coach has', 'coaches have')} a Helm account while the CRM still counts them as a lead.`}>
          <ul className="crm-rows">
            {health.signedUp.map((c) => (
              <li key={c.id}>
                <Button variant="ghost" onClick={() => onOpenCoach(c.id)} className="crm-person">
                  <CrmAvatar name={c.name} />
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{c.name}</span>
                    <span className="crm-row-line">{c.school}</span>
                  </span>
                  <span className="crm-row-when">{STATUS_CONFIG[c.status as CoachStatus]?.label ?? c.status}</span>
                </Button>
              </li>
            ))}
          </ul>
        </CrmCard>
      )}
    </>
  );
}

/** One place the data comes from. */
function Source({ name, state, detail, action }: { name: string; state: 'Working' | 'Late' | 'Can’t send' | 'Not connected'; detail: ReadonlyArray<string | false | null>; action?: ReactNode }) {
  return (
    <li className="crm-setting">
      <div className="min-w-0 flex-1 basis-60">
        <p className="flex items-baseline gap-2">
          <span className="crm-row-name">{name}</span>
          <span className={cn('crm-row-when', (state === 'Late' || state === 'Can’t send') && 'crm-late')}>{state}</span>
        </p>
        <p className="crm-sub">{detail.filter(Boolean).join(' ')}</p>
      </div>
      {action}
    </li>
  );
}
