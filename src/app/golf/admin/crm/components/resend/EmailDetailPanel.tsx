'use client';

/** One email: what became of it, who opened it and what they clicked. */
import { useCallback, type ReactNode } from 'react';
import { getEmailClicks, getEmailDetail, type EmailClick, type EmailEventRow, type EmailRow } from '@/app/golf/actions/resend-activity';
import { Sheet, SkeletonList } from '@/components/fairway';
import { IconMoreHorizontal } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { Facts } from '../shell/Facts';
import { CrmCard } from '../shell/parts';
import { useLoad } from '../results/use-load';
import { deriveStatus, EVENT_WORDS, formatFullTimestamp, formatRelative, STATUS_WORDS, type EmailStatus } from './shared';
import { CrmNotice } from '../shell/CrmNotice';

export type FollowupRecipient = { email: string; name?: string | null; coach_id?: string | null };

/** When the email last did what its status says. */
const AT: Record<EmailStatus, (e: EmailRow) => string | null> = {
  complained: (e) => e.complained_at,
  bounced: (e) => e.bounced_at,
  clicked: (e) => e.clicked_at,
  opened: (e) => e.opened_at,
  delivered: (e) => e.delivered_at,
  delayed: (e) => e.delivery_delayed_at,
  pending: (e) => e.sent_at,
};

const SOURCE: Record<string, string> = { crm: 'Outreach from the CRM', transactional: 'Product mail' };

/** "iPhone", from a browser's own description of itself. */
export function deviceWords(userAgent: string | null): string {
  const ua = (userAgent ?? '').toLowerCase();
  if (/iphone|ipad|ipod/.test(ua)) return 'iPhone or iPad';
  if (ua.includes('android')) return 'Android';
  if (/mac os|macintosh/.test(ua)) return 'Mac';
  if (ua.includes('windows')) return 'Windows';
  if (ua.includes('linux')) return 'Linux';
  return 'Unknown device';
}

async function copy(text: string, what: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`${what} copied`);
  } catch {
    toast.error(`Couldn’t copy the ${what.toLowerCase()}`);
  }
}

export function EmailDetailPanel({ resendMessageId, onClose, onSendFollowup }: { resendMessageId: string | null; onClose: () => void; onSendFollowup?: (recipients: FollowupRecipient[]) => void }) {
  if (!resendMessageId) return null;
  return <Panel key={resendMessageId} id={resendMessageId} onClose={onClose} onSendFollowup={onSendFollowup} />;
}

function Panel({ id, onClose, onSendFollowup }: { id: string; onClose: () => void; onSendFollowup?: (recipients: FollowupRecipient[]) => void }) {
  const mail = useLoad(useCallback(() => getEmailDetail(id), [id]));
  const clicks = useLoad(useCallback(() => getEmailClicks(id), [id]));
  const email = mail.data?.email;
  const to = email?.to_addresses ?? [];
  const tryAgain = (reload: () => void) => <Button variant="ghost" onClick={reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>;

  return (
    <Sheet open onOpenChange={(open) => { if (!open) onClose(); }} side="right" mobileSide="bottom" title={email?.subject || 'Email'} customTitle className="crm-panel">
      <div className="crm-panel__top">
        <div className="min-w-0 flex-1 pr-10">
          <Sheet.Title className="crm-section wrap-anywhere">{email ? email.subject || 'No subject' : 'Email'}</Sheet.Title>
          {to.length > 0 && <p className="text-sm leading-5 text-text-secondary wrap-anywhere">To {to.join(', ')}</p>}
        </div>
      </div>
      <Sheet.Body className="crm-panel__body" data-vaul-no-drag="">
        {mail.error ? (
          <CrmNotice tone="danger" title="Couldn’t load this email" action={tryAgain(mail.reload)}>{mail.error}</CrmNotice>
        ) : !mail.data ? (
          <SkeletonList rows={5} label="Loading the email" />
        ) : !email ? (
          <CrmNotice tone="info" title="Nothing on file for this email yet">Resend’s report on a new email can take a few minutes.</CrmNotice>
        ) : (
          <>
            <Outcome email={email} />
            <div className="flex gap-2">
              {onSendFollowup && to.length > 0 && (
                <Button variant="ghost" onClick={() => onSendFollowup(to.map((address) => ({ email: address, name: null, coach_id: null })))} className={cn(CRM_PRIMARY_ACTION_CLASS, 'flex-1')}>Send a follow-up</Button>
              )}
              <a href={`https://resend.com/emails/${id}`} target="_blank" rel="noopener noreferrer" className={cn('inline-flex flex-1 items-center justify-center', CRM_SECONDARY_ACTION_CLASS)}>Open in Resend</a>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton variant="default" aria-label="More for this email" className={cn(CRM_ICON_ACTION_CLASS, 'shrink-0')}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="crm-menu">
                  {to.length > 0 && <DropdownMenuItem onSelect={() => void copy(to.join(', '), 'Address')}>Copy the address</DropdownMenuItem>}
                  <DropdownMenuItem onSelect={() => void copy(id, 'Message ID')}>Copy the message ID</DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <Events events={mail.data.events} />
            {clicks.error ? (
              <CrmNotice tone="danger" title="Couldn’t load the clicks" action={tryAgain(clicks.reload)}>{clicks.error}</CrmNotice>
            ) : (clicks.data?.length ?? 0) > 0 || email.click_count > 0 ? (
              <Clicks clicks={clicks.data ?? []} />
            ) : null}
            <CrmCard title="Details">
              <dl className="crm-details">
                <Detail label="From">{email.from_address ?? 'Unknown'}</Detail>
                <Detail label="Kind">{SOURCE[email.source] ?? email.source}</Detail>
                <Detail label="First seen">{formatFullTimestamp(email.first_seen_at)}</Detail>
                <Detail label="Last report">{formatFullTimestamp(email.last_event_at)}</Detail>
              </dl>
            </CrmCard>
          </>
        )}
      </Sheet.Body>
    </Sheet>
  );
}

const Detail = ({ label, children }: { label: string; children: ReactNode }) => (
  <div><dt>{label}</dt><dd className="wrap-anywhere">{children}</dd></div>
);

function Outcome({ email }: { email: EmailRow }) {
  const status = deriveStatus(email);
  const bad = status === 'bounced' || status === 'complained';
  return (
    <Facts
      facts={[
        { label: 'Result', value: <span className={bad ? 'crm-late' : undefined}>{STATUS_WORDS[status]}</span>, note: formatRelative(AT[status](email)) },
        { label: 'Opens', value: email.open_count.toLocaleString() },
        { label: 'Clicks', value: email.click_count.toLocaleString() },
      ]}
    />
  );
}

function Events({ events }: { events: EmailEventRow[] }) {
  return (
    <CrmCard title="What happened">
      {events.length === 0 ? <p className="crm-card__empty">No report yet.</p> : (
        <ol className="crm-rows">
          {events.map((e) => (
            <li key={e.id} className="flex min-h-12 items-center justify-between gap-3 px-4 py-2">
              <span className="min-w-0">
                <span className={cn('block text-[15px] leading-5 text-text-primary', /bounced|complained/.test(e.event_type) && 'crm-late')}>{EVENT_WORDS[e.event_type] ?? e.event_type}</span>
                {e.recipient_email && <span className="crm-row-line">{e.recipient_email}</span>}
              </span>
              <span className="crm-row-when">{formatFullTimestamp(e.occurred_at)}</span>
            </li>
          ))}
        </ol>
      )}
    </CrmCard>
  );
}

function Clicks({ clicks }: { clicks: EmailClick[] }) {
  return (
    <CrmCard title="Clicks">
      {clicks.length === 0 ? <p className="crm-card__empty">They clicked, but Resend didn’t say which link.</p> : (
        <ul className="crm-rows">
          {clicks.map((c) => (
            <li key={c.id} className="px-4 py-2.5">
              {c.clicked_url ? <a href={c.clicked_url} target="_blank" rel="noopener noreferrer" className="crm-plain text-[15px] leading-5 wrap-anywhere">{c.clicked_url}</a> : <span className="text-[15px] leading-5">Link not recorded</span>}
              <span className="crm-row-line">{[c.recipient_email, deviceWords(c.user_agent), formatRelative(c.occurred_at)].filter(Boolean).join(', ')}</span>
            </li>
          ))}
        </ul>
      )}
    </CrmCard>
  );
}
