'use client';

/**
 * Results, Delivery: did the mail arrive? Everything Helm sends through Resend, product mail (sign-in links, receipts)
 * included. Emails written in Gmail aren't here, because Gmail reports nothing back.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
import { observeRealtimeChannel } from '@/lib/observability/supabase/realtime';
import { useVisibilityAwareInterval } from '@/hooks/useVisibilityAwareInterval';
import { addSuppression } from '@/app/golf/actions/crm-foundations';
import {
  getDomainBreakdown,
  getEmailsList,
  getFailedEmails,
  getRecentActivityFeed,
  getResendActivityStats,
  type ActivityWindow,
  type EmailEventRow,
  type EmailRow,
  type EmailsListFilters,
  type ResendActivityStats,
} from '@/app/golf/actions/resend-activity';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { cn } from '@/lib/utils';
import type { Coach } from '../../crm-config';
import { CRM_SECONDARY_ACTION_CLASS, isSuppressedEmailStatus } from '../../page-contracts';
import { errorText } from '../error-text';
import { DomainAuthCard } from '../resend/DomainAuthCard';
import { EmailDetailPanel, type FollowupRecipient } from '../resend/EmailDetailPanel';
import { getFailedEmailCounts } from '../resend/actions';
import { deriveStatus, formatRelative, STATUS_WORDS, EVENT_WORDS } from '../resend/shared';
import { Facts } from '../shell/Facts';
import { count, share } from './numbers';
import { Bars, Figures, Fold, LoadCard } from './parts';
import { useLoad } from './use-load';

const SOURCE: Record<string, string> = { crm: 'Outreach from the CRM', transactional: 'Product mail', unknown: 'Not labelled' };
const PAGE = 10;
const HOURS: Partial<Record<ActivityWindow, number>> = { '24h': 24, '7d': 168, '30d': 720 };
const day = (iso: string) => format(new Date(`${iso.slice(0, 10)}T12:00:00`), 'MMM d');

interface DeliveryResultsProps {
  dates: ActivityWindow;
  coaches: readonly Coach[];
  /** A coach's address was blocked here. */
  onBlocked: (coachId: string) => void;
  onSendFollowup: (recipients: FollowupRecipient[]) => void;
}

export function DeliveryResults({ dates, coaches, onBlocked, onSendFollowup }: DeliveryResultsProps) {
  const [message, setMessage] = useState<string | null>(null);
  const stats = useLoad(useCallback(() => getResendActivityStats(dates), [dates]));
  // Worked out here, not read from the totals, so the list doesn't have to wait for them.
  const since = useMemo(() => (HOURS[dates] ? new Date(Date.now() - HOURS[dates] * 3_600_000).toISOString() : undefined), [dates]);
  const domains = useLoad(useCallback(() => getDomainBreakdown(dates), [dates]));
  // One query, so a minute between looks costs nothing. Stops while the tab is hidden.
  useVisibilityAwareInterval(stats.reload, 60_000);

  const s = stats.data;
  const n = (value: number | undefined) => (stats.error ? 'Didn’t load' : value === undefined ? '…' : value.toLocaleString());
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-busy={stats.loading}>
      <div className="lg:col-span-2">
        <Facts
          facts={[
            { label: 'Sent through Resend', value: n(s?.sent), note: 'Product mail included, Gmail not' },
            { label: 'Delivered', value: s ? share(s.delivered, s.sent) : n(undefined), note: s && `${s.delivered.toLocaleString()} arrived, ${s.pending.toLocaleString()} on the way` },
            { label: 'Opened', value: s ? share(s.opened, s.delivered) : n(undefined), note: s && `${count(s.open_count, 'open')}, ${count(s.click_count, 'click')} by ${count(s.clicked, 'person', 'people')}` },
            { label: 'Bounced', value: n(s?.bounced), note: s && `${share(s.bounced, s.sent)} of sent, ${s.complained.toLocaleString()} marked as spam` },
          ]}
        />
      </div>

      <LoadCard title={dates === 'all' ? 'Each week' : 'Each day'} from={stats} isEmpty={(d) => !d.by_day || d.by_day.length === 0} empty="Nothing was sent in these dates." note={<DayKey />}>
        {(d) => <DayBars days={dates === 'all' ? byWeek(d.by_day!) : d.by_day!} weekly={dates === 'all'} />}
      </LoadCard>
      <FailedCard coaches={coaches} onOpen={setMessage} onBlocked={onBlocked} />

      <EmailsCard since={since} onOpen={setMessage} />

      <LoadCard title="Where it was going" note="By the receiving domain" from={domains} isEmpty={(rows) => rows.length === 0} empty="Nothing was sent in these dates.">
        {(rows) => (
          <Figures
            rows={rows}
            nameLabel="Domain"
            name={(r) => r.domain}
            columns={[
              { id: 'total', label: 'Emails', value: (r) => r.total },
              { id: 'delivered', label: 'Arrived', value: (r) => r.delivered / Math.max(1, r.total), text: (r) => share(r.delivered, r.total) },
              { id: 'opened', label: 'Opened', value: (r) => r.opened / Math.max(1, r.delivered), text: (r) => share(r.opened, r.delivered), wide: true },
              { id: 'clicked', label: 'Clicked', value: (r) => r.clicked / Math.max(1, r.delivered), text: (r) => share(r.clicked, r.delivered), wide: true },
              { id: 'bounced', label: 'Bounced', value: (r) => r.bounced / Math.max(1, r.total), text: (r) => share(r.bounced, r.total), warn: (r) => r.total >= 10 && r.bounced / r.total > 0.05 },
            ]}
          />
        )}
      </LoadCard>
      <div className="space-y-4">
      <LoadCard title="What it was" from={stats} rows={2} isEmpty={(d) => Object.keys(d.by_source ?? {}).length === 0} empty="Nothing was sent in these dates.">
        {(d) => {
          const rows = Object.entries(d.by_source ?? {}).sort((a, b) => b[1] - a[1]);
          const total = rows.reduce((sum, [, value]) => sum + value, 0);
          return <Bars bars={rows.map(([id, value]) => ({ label: SOURCE[id] ?? id, value, note: share(value, total) }))} />;
        }}
      </LoadCard>
      {/* It looks up DNS records, and the page's reads wait in line behind each other: so it goes after the numbers. */}
      {(stats.data || stats.error) && <DomainAuthCard />}
      </div>

      <FeedCard onOpen={setMessage} />
      <EmailDetailPanel resendMessageId={message} onClose={() => setMessage(null)} onSendFollowup={onSendFollowup} />
    </div>
  );
}

/** What bounced or was marked as spam, and the coaches the CRM would still email. */
export function FailedCard({ coaches, onOpen, onBlocked }: { coaches: readonly Coach[]; onOpen: (messageId: string) => void; onBlocked: (coachId: string) => void }) {
  const failed = useLoad(useCallback(async () => {
    const [rows, counts] = await Promise.all([getFailedEmails(150), getFailedEmailCounts()]);
    return { rows, counts };
  }, []));
  const [busy, setBusy] = useState<string | null>(null);
  const byEmail = useMemo(() => new Map(coaches.flatMap((c) => (c.email ? [[c.email.toLowerCase(), c] as const] : []))), [coaches]);

  const block = async (coach: Coach, reason: 'hard_bounce' | 'complained') => {
    setBusy(coach.id);
    try {
      // The list every sender checks, then the status the CRM shows.
      await addSuppression({ email: coach.email!, reason });
      const { error } = await createClient().from('crm_coaches').update({ email_status: reason === 'complained' ? 'complained' : 'bounced' }).eq('id', coach.id);
      if (error) throw new Error(error.message);
      onBlocked(coach.id);
      toast.success(`The CRM won’t email ${coach.name} again`);
    } catch (err) {
      toast.error(`Couldn’t block ${coach.name}’s address`, errorText(err));
    } finally {
      setBusy(null);
    }
  };

  const counts = failed.data?.counts;
  return (
    <LoadCard
      title="Didn’t arrive"
      note={failed.data && (counts ? `All time: ${count(counts.bounced, 'bounce')}, ${counts.complained.toLocaleString()} marked as spam` : 'The all-time totals didn’t load')}
      from={failed}
      isEmpty={(d) => d.rows.length === 0}
      empty="Nothing has bounced or been marked as spam."
    >
      {({ rows }) => (
        <Fold rows={rows} first={5}>
          {(shown) => (
            <ul className="crm-rows">
              {shown.map((row) => {
                const to = row.to_addresses?.[0] ?? 'Unknown address';
                const coach = byEmail.get(to.toLowerCase());
                const open = coach && !isSuppressedEmailStatus(coach.email_status) ? coach : null;
                return (
                  <li key={row.resend_message_id} className="crm-person-row">
                    <Button variant="ghost" onClick={() => onOpen(row.resend_message_id)} className="crm-person">
                      <span className="min-w-0 flex-1">
                        <span className="crm-row-name whitespace-normal!">{coach ? `${coach.name}, ${coach.school}` : to}</span>
                        <span className="crm-row-line whitespace-normal!">{[coach && to, row.complained_at ? 'Marked as spam' : 'Bounced', formatRelative(row.complained_at ?? row.bounced_at)].filter(Boolean).join(', ')}</span>
                      </span>
                    </Button>
                    {open && (
                      <Button variant="ghost" disabled={busy === open.id} onClick={() => void block(open, row.complained_at ? 'complained' : 'hard_bounce')} aria-label={`Stop emailing ${open.name}`} className={cn(CRM_SECONDARY_ACTION_CLASS, 'mr-1 shrink-0 px-3')}>
                        {busy === open.id ? 'Stopping' : 'Stop emailing'}
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </Fold>
      )}
    </LoadCard>
  );
}

const STATUS_FILTERS: ReadonlyArray<{ id: NonNullable<EmailsListFilters['status']>; label: string }> = [
  { id: 'all', label: 'Any result' },
  { id: 'delivered', label: 'Delivered' },
  { id: 'opened', label: 'Opened' },
  { id: 'clicked', label: 'Clicked' },
  { id: 'pending', label: 'On the way' },
  { id: 'bounced', label: 'Bounced' },
  { id: 'complained', label: 'Marked as spam' },
];
const SOURCE_FILTERS: ReadonlyArray<{ id: NonNullable<EmailsListFilters['source']>; label: string }> = [
  { id: 'all', label: 'All mail' },
  { id: 'crm', label: 'Outreach' },
  { id: 'transactional', label: 'Product mail' },
];

function EmailsCard({ since, onOpen }: { since: string | undefined; onOpen: (messageId: string) => void }) {
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<(typeof STATUS_FILTERS)[number]['id']>('all');
  const [source, setSource] = useState<(typeof SOURCE_FILTERS)[number]['id']>('all');
  const [page, setPage] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => { setSearch(typed); setPage(0); }, 300);
    return () => clearTimeout(timer);
  }, [typed]);
  useEffect(() => setPage(0), [since]);
  const emails = useLoad(useCallback(() => getEmailsList({ search, status, source, since, limit: PAGE, offset: page * PAGE }), [search, status, source, since, page]));
  const total = emails.data?.count ?? 0;
  const filtered = search !== '' || status !== 'all' || source !== 'all';

  return (
    <LoadCard
      title="Every email"
      note={emails.data && (emails.data.cut ? 'Many addresses match. These are the newest: type more of the address to reach older mail.' : count(total, 'email'))}
      className="lg:col-span-2"
      from={emails}
      rows={6}
      isEmpty={(d) => d.rows.length === 0}
      empty={filtered ? 'No email matches. Clear the search, or show all mail.' : 'Nothing was sent in these dates.'}
      action={
        <div className="flex flex-wrap gap-2 max-sm:w-full sm:justify-end">
          <div className="w-full sm:w-60"><Input type="search" aria-label="Search the emails" placeholder="Address or subject" value={typed} onChange={(e) => setTyped(e.target.value)} /></div>
          <NativeSelect aria-label="Result" value={status} onChange={(e) => { setStatus(e.target.value as typeof status); setPage(0); }} className="crm-select">
            {STATUS_FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </NativeSelect>
          <NativeSelect aria-label="Kind of mail" value={source} onChange={(e) => { setSource(e.target.value as typeof source); setPage(0); }} className="crm-select">
            {SOURCE_FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </NativeSelect>
        </div>
      }
    >
      {({ rows }) => (
        <>
          <ul className="crm-rows" aria-busy={emails.loading}>
            {rows.map((row) => <EmailLine key={row.resend_message_id} row={row} onOpen={onOpen} />)}
          </ul>
          {total > PAGE && (
            <div className="flex items-center justify-between gap-3 border-t border-border-subtle px-4 py-2 crm-card__note">
              <span className="tabular-nums">{(page * PAGE + 1).toLocaleString()} to {Math.min((page + 1) * PAGE, total).toLocaleString()} of {total.toLocaleString()}</span>
              <span className="flex gap-2">
                <Button variant="ghost" disabled={page === 0} onClick={() => setPage((p) => p - 1)} className={CRM_SECONDARY_ACTION_CLASS}>Newer</Button>
                <Button variant="ghost" disabled={(page + 1) * PAGE >= total} onClick={() => setPage((p) => p + 1)} className={CRM_SECONDARY_ACTION_CLASS}>Older</Button>
              </span>
            </div>
          )}
        </>
      )}
    </LoadCard>
  );
}

function EmailLine({ row, onOpen }: { row: EmailRow; onOpen: (messageId: string) => void }) {
  const status = deriveStatus(row);
  const more = (row.to_addresses?.length ?? 0) - 1;
  const to = `${row.to_addresses?.[0] ?? 'Unknown address'}${more > 0 ? ` and ${more} more` : ''}`;
  return (
    <li>
      <Button variant="ghost" onClick={() => onOpen(row.resend_message_id)} className="crm-person">
        <span className="min-w-0 flex-1">
          <span className="crm-row-name">{row.subject || 'No subject'}</span>
          <span className="crm-row-line">{[to, row.open_count > 1 && `${row.open_count} opens`, row.click_count > 0 && count(row.click_count, 'click')].filter(Boolean).join(', ')}</span>
        </span>
        <span className="shrink-0 text-right">
          <span className={cn('block text-sm leading-5 text-text-secondary', (status === 'bounced' || status === 'complained') && 'crm-late')}>{STATUS_WORDS[status]}</span>
          <span className="crm-row-line">{formatRelative(row.last_event_at)}</span>
        </span>
      </Button>
    </li>
  );
}

/** What Resend reports, as it reports it. */
function FeedCard({ onOpen }: { onOpen: (messageId: string) => void }) {
  const feed = useLoad(useCallback(() => getRecentActivityFeed(100), []));
  const [added, setAdded] = useState<EmailEventRow[]>([]);
  const [live, setLive] = useState(true);
  useEffect(() => {
    if (!live) return;
    const db = createClient();
    const channel = observeRealtimeChannel(
      db.channel('resend-activity-feed').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'email_events' }, (payload) => {
        const row = payload.new as EmailEventRow;
        if (row?.id) setAdded((prev) => (prev.some((e) => e.id === row.id) ? prev : [row, ...prev].slice(0, 100)));
      }),
      { feature: 'golf.crm_resend_activity', channelClass: 'email_events', subscriptionType: 'postgres_changes' },
    );
    return () => { void db.removeChannel(channel); };
  }, [live]);

  return (
    <LoadCard
      title="As it happens"
      note={live ? 'New reports appear by themselves' : 'Paused'}
      className="lg:col-span-2"
      from={feed}
      isEmpty={(rows) => rows.length + added.length === 0}
      empty="No reports yet. They appear here as soon as an email goes out."
      action={<Button variant="ghost" onClick={() => { if (!live) { setAdded([]); feed.reload(); } setLive((v) => !v); }} className={CRM_SECONDARY_ACTION_CLASS}>{live ? 'Pause' : 'Resume'}</Button>}
    >
      {(rows) => {
        const known = new Set(added.map((e) => e.id));
        return (
          <Fold rows={[...added, ...rows.filter((e) => !known.has(e.id))]} first={6}>
            {(shown) => (
              <ul className="crm-rows">
                {shown.map((e) => {
                  const subject = (e.raw_payload as { data?: { subject?: string } } | null)?.data?.subject;
                  return (
                    <li key={e.id}>
                      <Button variant="ghost" onClick={() => onOpen(e.resend_message_id)} className="crm-person">
                        <span className="min-w-0 flex-1">
                          <span className="crm-row-name">{e.recipient_email ?? 'Unknown address'}</span>
                          <span className="crm-row-line">{subject ?? 'No subject'}</span>
                        </span>
                        <span className="shrink-0 text-right">
                          <span className={cn('block text-sm leading-5 text-text-secondary', /bounced|complained/.test(e.event_type) && 'crm-late')}>{EVENT_WORDS[e.event_type] ?? e.event_type}</span>
                          <span className="crm-row-line">{formatRelative(e.occurred_at)}</span>
                        </span>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </Fold>
        );
      }}
    </LoadCard>
  );
}

const SERIES = [
  { key: 'sent', label: 'Sent' },
  { key: 'delivered', label: 'Delivered' },
  { key: 'opened', label: 'Opened' },
  { key: 'clicked', label: 'Clicked' },
] as const;

function DayKey() {
  return (
    <span className="crm-days__key">
      {SERIES.map((x) => <span key={x.key}><i data-step={x.key} />{x.label}</span>)}
    </span>
  );
}

type Day = NonNullable<ResendActivityStats['by_day']>[number];

/** The days added up by week, each under its Monday, with the weeks between that had nothing. */
export function byWeek(days: readonly Day[]): Day[] {
  const weeks = new Map<string, Day>();
  const mondayOf = (iso: string) => {
    const at = new Date(`${iso.slice(0, 10)}T12:00:00Z`);
    at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
    return at;
  };
  const empty = (at: Date): Day => ({ day: at.toISOString().slice(0, 10), sent: 0, delivered: 0, opened: 0, clicked: 0, bounced: 0 });
  if (days.length === 0) return [];
  const sorted = [...days].sort((a, b) => a.day.localeCompare(b.day));
  const last = mondayOf(sorted[sorted.length - 1]!.day);
  for (const at = mondayOf(sorted[0]!.day); at <= last; at.setUTCDate(at.getUTCDate() + 7)) weeks.set(empty(at).day, empty(at));
  for (const d of sorted) {
    const week = weeks.get(empty(mondayOf(d.day)).day)!;
    for (const key of ['sent', 'delivered', 'opened', 'clicked', 'bounced'] as const) week[key] += d[key];
  }
  return [...weeks.values()];
}

/** Each step is part of the one before it, so the bars stand in front of each other: what still shows is what was lost. */
function DayBars({ days, weekly }: { days: readonly Day[]; weekly: boolean }) {
  const top = Math.max(1, ...days.map((d) => d.sent));
  return (
    <div className="px-4 pb-4" style={{ maxWidth: days.length * 100 + 32 }}>
      <ol className="crm-days">
        {days.map((d) => {
          const words = `${weekly ? 'Week of ' : ''}${day(d.day)}: ${d.sent} sent, ${d.delivered} delivered, ${d.opened} opened, ${d.clicked} clicked${d.bounced > 0 ? `, ${d.bounced} bounced` : ''}`;
          return (
            <li key={d.day} title={words}>
              <span className="sr-only">{words}</span>
              {SERIES.map((x) => <i key={x.key} aria-hidden data-step={x.key} style={{ height: `${Math.min(100, (d[x.key] / top) * 100)}%` }} />)}
            </li>
          );
        })}
      </ol>
      <div aria-hidden className="mt-2 flex justify-between crm-card__note">
        <span>{day(days[0]!.day)}</span>
        <span>Tallest: {top.toLocaleString()} sent</span>
        {days.length > 1 && <span>{day(days[days.length - 1]!.day)}</span>}
      </div>
    </div>
  );
}
