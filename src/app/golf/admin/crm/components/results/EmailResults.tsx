'use client';

/**
 * Results, Email: did the outreach work, and which email works best? Every email to a coach, from Gmail and from the
 * CRM. Opens and clicks come only from the CRM's own, and count people, not mail scanners (outreach-math.ts).
 */
import { useCallback, useMemo, useState } from 'react';
import { format, isThisYear } from 'date-fns';
import { getEmailResults } from '@/app/golf/actions/crm-email-results';
import { createClient } from '@/lib/supabase/client';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { logError } from '@/lib/error-logging';
import { isAutoReply } from '@/lib/crm/activity-model';
import type { EmailResult } from '@/lib/crm/email-results';
import { IconChevronDown } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { cn } from '@/lib/utils';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { daysAgo } from '../coaches/coach-words';
import { Facts } from '../shell/Facts';
import { CrmCard } from '../shell/parts';
import { coachesWho, mailings, outreachTotals, peopleOnly, pressedLinks, stepOf, waitsToOpen, type EmailStep, type Mailing, type OutreachCoach, type OutreachEmail } from './outreach-math';
import { startOf, type EmailDates } from './dates';
import { count, share } from './numbers';
import { Bars, Figures, Fold, LoadCard } from './parts';
import { useLoad } from './use-load';
import { WhoDialog } from './WhoDialog';
import { CrmNotice } from '../shell/CrmNotice';

const STEP: Record<EmailStep, string> = { sent: 'Sent', delivered: 'Delivered', opened: 'Opened', clicked: 'Clicked', bounced: 'Bounced', spam: 'Marked as spam' };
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
  { id: 'spam', label: 'Marked as spam', has: (m) => m.totals.spam > 0 },
];

type Page<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;
interface Reply { id: string; subject: string | null; crm_coaches: OutreachCoach | null }
const COACH = 'crm_coaches!coach_id(id, name, school, email)';

/** Paged past PostgREST's 1,000-row cap, in a fixed order so that no page repeats a row. */
async function readOutreach(dates: EmailDates) {
  const db = createClient();
  const since = startOf(dates) ?? '1970-01-01';
  const [sent, received] = await Promise.all([
    fetchAllRowsResult<OutreachEmail>((from, to) =>
      db
        .from('crm_contact_log')
        .select(`id, contact_date, subject, resend_message_id, ${COACH}, crm_email_events(event_type, occurred_at, link:raw_payload->data->click->>link)`)
        .eq('contact_type', 'email')
        .gte('contact_date', since)
        .order('contact_date', { ascending: false })
        .order('id', { ascending: true })
        .range(from, to) as unknown as Page<OutreachEmail>),
    fetchAllRowsResult<Reply>((from, to) =>
      db.from('crm_replies').select(`id, subject, ${COACH}`).gte('received_at', since).order('id', { ascending: true }).range(from, to) as unknown as Page<Reply>),
  ]);
  const error = sent.error ?? received.error;
  if (error) {
    const failed = new Error(error.message);
    logError(failed, { component: 'EmailResults', action: 'fetch-email-outreach', sport: 'golf' }, 'high');
    throw failed;
  }
  return { ...peopleOnly(sent.data ?? []), replies: (received.data ?? []).filter((r) => !isAutoReply(r.subject)) };
}

export function EmailResults({ dates, onOpenCoach }: { dates: EmailDates; onOpenCoach: (coachId: string) => void }) {
  const outreach = useLoad(useCallback(() => readOutreach(dates), [dates]));
  const results = useLoad(useCallback(() => getEmailResults(startOf(dates)), [dates]));
  const [who, setWho] = useState<{ title: string; coaches: OutreachCoach[]; look?: boolean } | null>(null);
  const [show, setShow] = useState<(typeof SHOW)[number]['id']>('all');

  const s = useMemo(() => {
    if (!outreach.data) return null;
    const { emails, replies } = outreach.data;
    return {
      totals: outreachTotals(emails),
      sends: mailings(emails),
      waits: waitsToOpen(emails),
      links: pressedLinks(emails),
      repliers: [...new Map(replies.flatMap((r) => (r.crm_coaches ? [[r.crm_coaches.id, r.crm_coaches] as const] : []))).values()],
    };
  }, [outreach.data]);

  if (outreach.error) {
    return (
      <CrmNotice tone="danger" title="Couldn’t load the outreach emails" action={<Button variant="ghost" onClick={outreach.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>
        {outreach.error}
      </CrmNotice>
    );
  }

  const t = s?.totals;
  const sends = s?.sends ?? [];
  const shownSends = sends.filter(SHOW.find((o) => o.id === show)!.has);
  const scanned = outreach.data?.scanned ?? 0;
  const n = (value: number | undefined) => (value === undefined ? '…' : value.toLocaleString());
  const see = (title: string, coaches: OutreachCoach[], look = false) => (coaches.length > 0 ? () => setWho({ title, coaches, look }) : undefined);
  const seeStep = (step: 'opened' | 'clicked' | 'bounced' | 'spam', title: string) => see(title, coachesWho(step, outreach.data?.emails ?? []), step === 'bounced' || step === 'spam');
  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2" aria-busy={outreach.loading}>
      <div className="lg:col-span-2">
        <Facts
          facts={[
            { label: 'Emails to coaches', value: n(t?.all), note: t && `${t.gmail.toLocaleString()} from Gmail, ${t.tracked.toLocaleString()} from the CRM` },
            { label: 'Coaches emailed', value: n(t?.coaches) },
            { label: 'Opened', value: t ? share(t.opened, t.delivered) : '…', note: t && (t.tracked > 0 ? `${t.opened.toLocaleString()} of ${t.delivered.toLocaleString()} the CRM delivered` : 'Gmail doesn’t report opens') },
            { label: 'Replies', value: n(outreach.data?.replies.length), note: s && s.repliers.length > 0 && (
              <Button variant="ghost" onClick={see('Wrote back', s.repliers)} className="crm-plain">from {count(s.repliers.length, 'coach', 'coaches')}</Button>
            ) },
          ]}
        />
      </div>

      <LoadCard
        title="From sent to clicked"
        note={`Emails sent from the CRM. ${scanned > 0 ? `${count(scanned, 'email')} had opens or clicks by a mail scanner, which are left out.` : 'Gmail doesn’t report these.'}`}
        from={outreach}
        isEmpty={() => t?.tracked === 0}
        empty="No emails were sent from the CRM in these dates."
      >
        {() => t && (
          <Bars
            max={t.tracked}
            bars={[
              { label: 'Sent', value: t.tracked, note: '' },
              { label: 'Delivered', value: t.delivered, note: share(t.delivered, t.tracked) },
              { label: 'Opened', value: t.opened, note: `${share(t.opened, t.delivered)} of delivered`, onPick: seeStep('opened', 'Opened an email') },
              { label: 'Clicked', value: t.clicked, note: `${share(t.clicked, t.delivered)} of delivered`, onPick: seeStep('clicked', 'Clicked a link') },
              { label: 'Bounced', value: t.bounced, note: share(t.bounced, t.tracked), onPick: seeStep('bounced', 'Their email bounced') },
              ...(t.spam > 0 ? [{ label: 'Marked as spam', value: t.spam, note: `${share(t.spam, t.delivered)} of delivered`, onPick: seeStep('spam', 'Marked an email as spam') }] : []),
            ]}
          />
        )}
      </LoadCard>
      <LoadCard title="Time to first open" note="Emails sent from the CRM, from when they arrived" from={outreach} rows={5} isEmpty={() => !s?.waits.some((w) => w.value > 0)} empty="Nobody opened an email in these dates.">
        {() => {
          const total = (s?.waits ?? []).reduce((sum, w) => sum + w.value, 0);
          return <Bars bars={(s?.waits ?? []).map((w) => ({ ...w, note: share(w.value, total) }))} />;
        }}
      </LoadCard>

      <LoadCard
        title="Which email works"
        note="By template, or by subject. A tour, an answer or a booking counts when it came within three weeks."
        from={results}
        className="lg:col-span-2"
        isEmpty={(rows) => rows.length === 0}
        empty="No emails went to coaches in these dates."
      >
        {(rows) => (
          <Figures
            rows={rows}
            nameLabel="Email"
            id={(r) => r.template_id ?? `subject ${r.subject}`}
            name={(r) => emailName(r, rows)}
            columns={[
              { id: 'sent', label: 'Sent', value: (r) => r.sent },
              // A dash where nothing reports opens, which isn't the same as nobody opening it.
              { id: 'opened', label: 'Opened', value: (r) => (r.opens_reported && r.delivered > 0 ? r.opened / r.delivered : -1), text: (r) => (r.opens_reported ? share(r.opened, r.delivered) : '–') },
              { id: 'clicked', label: 'Clicked', value: (r) => (r.delivered > 0 ? r.clicked / r.delivered : -1), text: (r) => share(r.clicked, r.delivered), wide: true },
              { id: 'visited', label: 'Toured', value: (r) => r.visited, wide: true },
              { id: 'answered', label: 'Answered', value: (r) => r.answered },
              { id: 'booked', label: 'Booked', value: (r) => r.booked ?? 0, wide: true },
              { id: 'bounced', label: 'Bounced', value: (r) => r.bounced, warn: (r) => r.bounced > 0, wide: true },
            ]}
          />
        )}
      </LoadCard>

      <CrmCard
        title="Emails sent"
        note={s && `${count(sends.length, 'mailing')} to ${count(t?.coaches ?? 0, 'coach', 'coaches')}`}
        className="lg:col-span-2"
        action={sends.length > 0 && (
          <NativeSelect aria-label="Show" value={show} onChange={(e) => setShow(e.target.value as typeof show)} className="crm-select">
            {SHOW.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </NativeSelect>
        )}
      >
        {shownSends.length === 0 ? (
          <p className="crm-card__empty">{!s ? 'Loading the emails' : sends.length === 0 ? 'No emails went to coaches in these dates.' : 'None of the emails got that far.'}</p>
        ) : (
          <Fold rows={shownSends} first={8}>
            {(shown) => <ul className="crm-rows">{shown.map((m) => <MailingRow key={m.key} mailing={m} onOpenCoach={onOpenCoach} />)}</ul>}
          </Fold>
        )}
      </CrmCard>

      <LoadCard title="Links they clicked" className="lg:col-span-2" from={outreach} isEmpty={() => s?.links.length === 0} empty="Nobody clicked a link in these dates.">
        {() => (
          <Fold rows={s?.links ?? []} first={6}>
            {(shown) => (
              <ul className="crm-rows">
                {shown.map((r) => (
                  <li key={r.url}>
                    <Button variant="ghost" disabled={r.coaches.length === 0} onClick={see(`Clicked ${linkName(r.url)}`, r.coaches)} className="crm-person">
                      <span className="min-w-0 flex-1">
                        <span className="crm-row-name">{linkName(r.url)}</span>
                        <span className="crm-row-line">{count(r.coaches.length, 'coach', 'coaches')}</span>
                      </span>
                      <span className="crm-row-when self-center">{count(r.clicks, 'click')}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Fold>
        )}
      </LoadCard>
      {who && <WhoDialog {...who} onOpenCoach={onOpenCoach} onClose={() => setWho(null)} />}
    </div>
  );
}

/** Its template, with the subject too where another has the same name. A detail in a subject reads as "(school)". */
function emailName({ template_id, template_name, subject }: EmailResult, all: readonly EmailResult[]): string {
  const about = subject?.replace(/\{([a-z_]+)\}/g, (_, token: string) => `(${token.replace(/_/g, ' ')})`) || 'No subject';
  if (!template_name) return about;
  return all.some((r) => r.template_name === template_name && r.template_id !== template_id) ? `${template_name}: ${about}` : template_name;
}

/** "helmsportslabs.com/demo". */
function linkName(url: string): string {
  const { hostname, pathname } = new URL(url);
  if (pathname.endsWith('/unsubscribe')) return 'Unsubscribe';
  return hostname.replace(/^www\./, '') + (pathname === '/' ? '' : pathname);
}

const day = (iso: string) => format(new Date(iso), isThisYear(new Date(iso)) ? 'MMM d' : 'MMM d, yyyy');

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
            {!only && t.spam > 0 && <span className="crm-late">, {t.spam.toLocaleString()} marked as spam</span>}
          </span>
        </span>
        <span className="crm-row-when self-center">{day(mailing.at)}</span>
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
                  <span className={cn('crm-row-when', (step === 'bounced' || step === 'spam') && 'crm-late')}>{email.resend_message_id ? STEP[step] : daysAgo(email.contact_date)}</span>
                </Button>
              </li>
            );
          })}
        </ul>
      )}
    </li>
  );
}
