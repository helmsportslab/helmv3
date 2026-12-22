'use client';

/**
 * Results, Email: did the outreach work? Every email to a coach, from Gmail and from the CRM. Opens and clicks come only
 * from the CRM's own (outreach-math.ts), and each number says which it is.
 */
import { useCallback, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logError } from '@/lib/error-logging';
import {
  getClickDestinations,
  getCrmFunnel,
  getTemplatePerformance,
  getTimeToOpenDistribution,
  type InsightsWindow,
} from '@/app/golf/actions/crm-insights';
import { IconChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { daysAgo } from '../coaches/coach-words';
import { Facts } from '../shell/Facts';
import { CrmCard } from '../shell/parts';
import { mailings, outreachTotals, stepOf, type EmailStep, type Mailing, type OutreachEmail } from './outreach-math';
import { count, share } from './numbers';
import { Bars, Figures, Fold, LoadCard } from './parts';
import { useLoad } from './use-load';
import { CrmNotice } from '../shell/CrmNotice';

const DAYS: Record<InsightsWindow, number> = { '7d': 7, '30d': 30, '90d': 90 };

const STEP: Record<EmailStep, string> = { sent: 'Sent', delivered: 'Delivered', opened: 'Opened', clicked: 'Clicked', bounced: 'Bounced' };
const EVENT: Record<string, string> = {
  'email.sent': 'Sent',
  'email.delivered': 'Delivered',
  'email.delivery_delayed': 'Delayed',
  'email.opened': 'Opened',
  'email.clicked': 'Clicked',
  'email.bounced': 'Bounced',
  'email.complained': 'Marked as spam',
};
const SHOW: ReadonlyArray<{ id: 'all' | EmailStep; label: string; has: (m: Mailing) => boolean }> = [
  { id: 'all', label: 'All emails', has: () => true },
  { id: 'delivered', label: 'Delivered', has: (m) => m.totals.delivered > 0 },
  { id: 'opened', label: 'Opened', has: (m) => m.totals.opened > 0 },
  { id: 'clicked', label: 'Clicked', has: (m) => m.totals.clicked > 0 },
  { id: 'bounced', label: 'Bounced', has: (m) => m.totals.bounced > 0 },
];

/** Seconds to the first open, in the buckets get_crm_time_to_open returns. */
const WAITS: ReadonlyArray<[number, string]> = [
  [0, 'Within a minute'],
  [60, '1 to 10 minutes'],
  [600, '10 minutes to an hour'],
  [3600, '1 to 4 hours'],
  [14_400, '4 hours to a day'],
  [86_400, 'More than a day'],
];

async function readOutreach(dates: InsightsWindow): Promise<OutreachEmail[]> {
  const db = createClient();
  const since = new Date(Date.now() - DAYS[dates] * 86_400_000).toISOString();
  // Paged past PostgREST's 1,000-row cap, in a fixed order so that no page repeats a row.
  const { data, error } = await fetchAllRowsResult<OutreachEmail>((from, to) =>
    db
      .from('crm_contact_log')
      .select('id, contact_date, subject, resend_message_id, crm_coaches!coach_id(id, name, school, email), crm_email_events(event_type, occurred_at)')
      .eq('contact_type', 'email')
      .gte('contact_date', since)
      .order('contact_date', { ascending: false })
      .order('id', { ascending: true })
      .range(from, to) as unknown as PromiseLike<{ data: OutreachEmail[] | null; error: { message: string } | null }>,
  );
  if (error) {
    const failed = new Error(error.message);
    logError(failed, { component: 'EmailResults', action: 'fetch-email-outreach', sport: 'golf' }, 'high');
    throw failed;
  }
  return data ?? [];
}

export function EmailResults({ dates, onOpenCoach }: { dates: InsightsWindow; onOpenCoach: (coachId: string) => void }) {
  const outreach = useLoad(useCallback(() => readOutreach(dates), [dates]));
  const funnel = useLoad(useCallback(() => getCrmFunnel(dates), [dates]));
  const templates = useLoad(useCallback(() => getTemplatePerformance(dates), [dates]));
  const waits = useLoad(useCallback(() => getTimeToOpenDistribution(dates), [dates]));
  const links = useLoad(useCallback(() => getClickDestinations(dates, 25), [dates]));

  const t = useMemo(() => (outreach.data ? outreachTotals(outreach.data) : null), [outreach.data]);
  const sends = useMemo(() => mailings(outreach.data ?? []), [outreach.data]);
  const [show, setShow] = useState<(typeof SHOW)[number]['id']>('all');
  const shownSends = sends.filter(SHOW.find((s) => s.id === show)!.has);

  if (outreach.error) {
    return (
      <CrmNotice tone="danger" title="Couldn’t load the outreach emails" action={<Button variant="ghost" onClick={outreach.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>
        {outreach.error}
      </CrmNotice>
    );
  }

  const n = (value: number | undefined) => (value === undefined ? '…' : value.toLocaleString());
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-busy={outreach.loading}>
      <div className="lg:col-span-2">
        <Facts
          facts={[
            { label: 'Emails to coaches', value: n(t?.all), note: t && `${t.gmail.toLocaleString()} from Gmail, ${t.tracked.toLocaleString()} from the CRM` },
            { label: 'Coaches emailed', value: n(t?.coaches) },
            { label: 'Opened', value: t ? share(t.opened, t.tracked) : '…', note: t && (t.tracked > 0 ? `${t.opened.toLocaleString()} of ${t.tracked.toLocaleString()} from the CRM` : 'Gmail doesn’t report opens') },
            { label: 'Replies', value: funnel.error ? 'Didn’t load' : n(funnel.data?.replied ?? (funnel.data === null ? 0 : undefined)), note: funnel.data && `from ${count(funnel.data.coaches_replied, 'coach', 'coaches')}` },
          ]}
        />
      </div>

      <LoadCard title="From sent to clicked" note="Emails sent from the CRM. Gmail doesn’t report these." from={outreach} isEmpty={() => t?.tracked === 0} empty="No emails were sent from the CRM in these dates.">
        {() => t && (
          <Bars
            max={t.tracked}
            bars={[
              { label: 'Sent', value: t.tracked, note: '' },
              { label: 'Delivered', value: t.delivered, note: share(t.delivered, t.tracked) },
              { label: 'Opened', value: t.opened, note: share(t.opened, t.tracked) },
              { label: 'Clicked', value: t.clicked, note: share(t.clicked, t.tracked) },
              { label: 'Bounced', value: t.bounced, note: share(t.bounced, t.tracked) },
            ]}
          />
        )}
      </LoadCard>
      <LoadCard title="Time to first open" note="Emails sent from the CRM" from={waits} rows={5} isEmpty={(rows) => rows.every((r) => r.count === 0)} empty="Nobody opened an email in these dates.">
        {(rows) => {
          const total = rows.reduce((sum, r) => sum + r.count, 0);
          return <Bars bars={WAITS.map(([from, label]) => { const value = rows.find((r) => r.bucket_min === from)?.count ?? 0; return { label, value, note: share(value, total) }; })} />;
        }}
      </LoadCard>

      <CrmCard
        title="Emails sent"
        note={outreach.data && `${count(sends.length, 'mailing')} to ${count(t?.coaches ?? 0, 'coach', 'coaches')}`}
        className="lg:col-span-2"
        action={sends.length > 0 && (
          <NativeSelect aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as typeof show)} className="crm-select">
            {SHOW.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </NativeSelect>
        )}
      >
        {shownSends.length === 0 ? (
          <p className="crm-card__empty">{!outreach.data ? 'Loading the emails' : sends.length === 0 ? 'No emails went to coaches in these dates.' : 'None of the emails got that far.'}</p>
        ) : (
          <Fold rows={shownSends} first={8}>
            {(shown) => <ul className="crm-rows">{shown.map((m) => <MailingRow key={m.key} mailing={m} onOpenCoach={onOpenCoach} />)}</ul>}
          </Fold>
        )}
      </CrmCard>

      <LoadCard title="Templates" note="Emails sent from the CRM with a saved template" from={templates} isEmpty={(rows) => rows.length === 0} empty="No template was used in these dates.">
        {(rows) => (
          <Figures
            rows={rows}
            nameLabel="Template"
            name={(r) => r.template_name}
            columns={[
              { id: 'sent', label: 'Sent', value: (r) => r.sent_count },
              { id: 'open', label: 'Opened', value: (r) => r.open_rate ?? -1, text: (r) => share(r.opened_count, r.delivered_count) },
              { id: 'click', label: 'Clicked', value: (r) => r.click_rate ?? -1, text: (r) => share(r.clicked_count, r.delivered_count) },
              { id: 'bounce', label: 'Bounced', value: (r) => r.bounced_count, warn: (r) => r.bounced_count > 0, wide: true },
            ]}
          />
        )}
      </LoadCard>
      <LoadCard title="Links they clicked" from={links} isEmpty={(rows) => rows.length === 0} empty="Nobody clicked a link in these dates.">
        {(rows) => (
          <Fold rows={rows} first={6}>
            {(shown) => (
              <ul className="crm-rows">
                {shown.map((r) => (
                  <li key={r.clicked_url} className="flex min-h-14 items-center gap-3 px-4 py-2">
                    <a href={r.clicked_url} target="_blank" rel="noopener noreferrer" title={r.clicked_url} className="flex min-h-11 min-w-0 flex-1 flex-col justify-center">
                      <span className="crm-row-name">{linkName(r.clicked_url)}</span>
                      <span className="crm-row-line">{count(r.unique_recipients, 'person', 'people')}</span>
                    </a>
                    <span className="crm-row-when self-center">{count(r.click_count, 'click')}</span>
                  </li>
                ))}
              </ul>
            )}
          </Fold>
        )}
      </LoadCard>
    </div>
  );
}

/** "helmsportslabs.com/demo". */
function linkName(url: string): string {
  try {
    const { hostname, pathname } = new URL(url);
    return hostname.replace(/^www\./, '') + (pathname === '/' ? '' : pathname);
  } catch {
    return url;
  }
}

/** One mailing: who it went to is behind it. */
function MailingRow({ mailing, onOpenCoach }: { mailing: Mailing; onOpenCoach: (coachId: string) => void }) {
  const [open, setOpen] = useState(false);
  const { totals: t } = mailing;
  const only = mailing.emails.length === 1 ? mailing.emails[0]! : null;
  const how = t.tracked === 0 ? 'from Gmail' : only ? (only.crm_email_events.length > 0 ? STEP[stepOf(only)].toLowerCase() : 'no report yet') : [
    t.delivered > 0 && `${t.delivered.toLocaleString()} delivered`,
    t.opened > 0 && `${t.opened.toLocaleString()} opened`,
    t.clicked > 0 && `${t.clicked.toLocaleString()} clicked`,
  ].filter(Boolean).join(', ') || 'no report yet';
  return (
    <li>
      <Button variant="ghost" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="crm-person">
        <span className="min-w-0 flex-1">
          <span className="crm-row-name">{mailing.subject}</span>
          <span className="crm-row-line">
            {only?.crm_coaches?.name ?? count(t.all, 'coach', 'coaches')}, {how}
            {!only && t.bounced > 0 && <span className="crm-late">, {t.bounced.toLocaleString()} bounced</span>}
          </span>
        </span>
        <span className="crm-row-when self-center">{format(new Date(mailing.at), 'MMM d')}</span>
        <IconChevronDown size={16} aria-hidden className={cn('shrink-0 text-text-tertiary transition-transform', open && 'rotate-180')} />
      </Button>
      {open && (
        <ul className="crm-rows crm-rows--fold">
          {mailing.emails.map((email) => {
            const coach = email.crm_coaches;
            const step = stepOf(email);
            const events = [...email.crm_email_events].sort((a, b) => a.occurred_at.localeCompare(b.occurred_at));
            const line = events.length > 0
              ? events.map((e) => `${EVENT[e.event_type] ?? e.event_type} ${format(new Date(e.occurred_at), 'MMM d, h:mm a')}`).join(', ')
              : email.resend_message_id ? 'No report yet' : 'Sent from Gmail';
            return (
              <li key={email.id}>
                <Button variant="ghost" disabled={!coach} onClick={() => coach && onOpenCoach(coach.id)} className="crm-person pl-8!">
                  <span className="min-w-0 flex-1">
                    <span className="crm-row-name">{coach ? `${coach.name}, ${coach.school}` : 'A coach who was removed'}</span>
                    <span className="crm-row-line whitespace-normal!">{line}</span>
                  </span>
                  <span className={cn('crm-row-when', step === 'bounced' && 'crm-late')}>{email.resend_message_id ? STEP[step] : daysAgo(email.contact_date)}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
