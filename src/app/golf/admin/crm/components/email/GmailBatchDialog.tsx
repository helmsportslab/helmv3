'use client';

/**
 * Sends one email to each of several coaches from Gmail, one at a time with a pause, the way a person would. The browser
 * runs it, so it can be watched and stopped, and the server checks each coach again before it sends.
 */
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { sendCoachViaGmail, type GmailResult } from '@/app/golf/actions/crm-gmail-send';
import { setNextFollowUp } from '@/app/golf/actions/crm-signals';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { useMediaQuery } from '@/hooks/use-media-query';
import { composeEmail, type Words } from '@/lib/crm/compose-email';
import { tagsIn } from '@/lib/crm/merge-tags';
import { cn } from '@/lib/utils';
import type { Coach } from '../../crm-config';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { count } from '../results/numbers';
import { CrmDialog } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmCheck } from '../shell/parts';
import { countToFix, EmailChecks } from '../templates/EmailChecks';
import { EmailPreview } from '../templates/EmailPreview';
import { useEmailKit } from './email-kit';
import { FirstEmailSelect } from './FirstEmailSelect';
import { recipientOf } from './recipients';
import { SendReportList } from './SendReportList';
import type { SendReport } from './send-mail';
import { readyId, startWith, wordsFor } from './what-to-write';
import { morningIn } from '../today/today-plan';

export const GMAIL_BATCH = 10;
/** Two to six seconds. A burst of identical emails looks like a machine to Gmail. */
const pause = () => new Promise((resolve) => setTimeout(resolve, 2_000 + Math.random() * 4_000));
const NOTHING_YET: SendReport = { sent: 0, skipped: 0, failed: 0, details: [], problem: null, unlogged: 0 };

/** Details the email uses that this coach doesn't have: theirs would have a hole in it. */
export function missingFor(words: Words, coach: Coach): string[] {
  const { subject, text } = composeEmail(words, recipientOf(coach), { keepMissing: true });
  return [...new Set(tagsIn(`${subject}\n${text}`).map((t) => t.token.replace(/_/g, ' ')))];
}

/** The first email, to coaches picked from a list. */
export function GmailBatchDialog({ coaches, onSent, onClose }: {
  coaches: readonly Coach[];
  onSent: (coachId: string) => void;
  onClose: () => void;
}) {
  const { templates, settings, first } = useEmailKit();
  const words = useMemo(() => wordsFor(first ?? readyId({ id: 'first-email' }), templates.data ?? [], settings), [first, templates.data, settings]);
  // The list behind this one drops each coach as they get their email, so who it goes to is settled when it opens.
  const [people] = useState(coaches);
  return (
    <SendBatchDialog
      people={people}
      wordsTo={() => words}
      send={(coach) => sendCoachViaGmail({ coachId: coach.id, words, templateId: first, cold: true })}
      templateFor={() => first}
      choose={<FirstEmailSelect />}
      onSent={onSent}
      onClose={onClose}
    />
  );
}

/** A second or third email, to people who had one and did nothing. Each gets the one that fits how long ago that was. */
export function FollowUpBatchDialog({ coaches, subjects, onSent, onSkipped, onClose }: {
  coaches: readonly Coach[];
  /** By coach id, for those it goes to in the same conversation: Gmail keeps that one's subject. */
  subjects: Readonly<Record<string, string | undefined>>;
  onSent: (coachId: string, followUpAt: string | null) => void;
  /** The server wouldn't send to them. */
  onSkipped: (coachId: string) => void;
  onClose: () => void;
}) {
  const { templates, settings } = useEmailKit();
  const [people] = useState(coaches);
  const choices = useMemo(() => new Map(people.map((c) => [c.id, startWith({ coach: c, interested: false }, templates.data ?? [], null)] as const)), [people, templates.data]);
  const saved = (c: Coach) => { const id = choices.get(c.id)!; return templates.data?.some((t) => t.id === id) ? id : null; };
  const wordsTo = (c: Coach) => wordsFor(choices.get(c.id)!, templates.data ?? [], settings);
  const remind = async (coachId: string) => {
    const at = morningIn(7);
    // It went, so a reminder that didn't save must not read as an email that failed.
    const kept = await setNextFollowUp(coachId, at).then(() => true, () => false);
    if (!kept) toast.error('An email went, but its reminder didn’t save', 'Set the next step on that coach yourself.');
    onSent(coachId, kept ? at : null);
  };
  return (
    <SendBatchDialog
      people={people}
      wordsTo={wordsTo}
      subjectOf={(c) => subjects[c.id]}
      send={(coach) => sendCoachViaGmail({ coachId: coach.id, words: wordsTo(coach), templateId: saved(coach), followUp: true })}
      templateFor={saved}
      verb="Follow up with"
      note="Each goes from your Gmail, as a reply to your last email when it can. A coach gets two follow-ups at most, and you’re reminded in a week."
      onSent={(id) => void remind(id)}
      onSkipped={onSkipped}
      onClose={onClose}
    />
  );
}

export function SendBatchDialog({ people, wordsTo, subjectOf, send, templateFor, choose, verb = 'Send to', note = 'Each gets their own email from your Gmail, a few seconds apart.', onSent, onSkipped, onClose }: {
  /** Settled when it opens: this list must not change while it sends. */
  people: readonly Coach[];
  wordsTo: (coach: Coach) => Words;
  /** Shown instead of the email's own subject, for one that goes into a conversation. The checks read the email itself. */
  subjectOf?: (coach: Coach) => string | undefined;
  send: (coach: Coach) => Promise<GmailResult>;
  /** The template their email is, or null when it's written somewhere else. */
  templateFor: (coach: Coach) => string | null;
  /** Changes what everyone gets. */
  choose?: ReactNode;
  verb?: string;
  note?: string;
  onSent?: (coachId: string) => void;
  onSkipped?: (coachId: string) => void;
  onClose: () => void;
}) {
  const { gmail, settings: { postalAddress }, fix } = useEmailKit();
  const phone = useMediaQuery('(max-width: 1023px)');
  const emailRef = useRef<HTMLElement>(null);
  const [without, setWithout] = useState<ReadonlySet<string>>(new Set());
  const [running, setRunning] = useState(false);
  const [report, setReport] = useState<SendReport | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const stop = useRef(false);

  const holes = new Map(people.map((c) => [c.id, missingFor(wordsTo(c), c)] as const));
  const going = people.filter((c) => !without.has(c.id) && holes.get(c.id)!.length === 0);
  const done = report?.details.length ?? 0;
  /** Someone whose email can't go as it is. The server would refuse it, so nothing goes until it's put right. */
  const wrong = report ? undefined : going.find((c) => countToFix(wordsTo(c), { postalAddress }) > 0);
  const reader = people.find((c) => c.id === reading) ?? wrong ?? going[0] ?? people[0]!;
  const left = going.filter((c) => !report?.details.some((d) => d.email === c.email && d.status !== 'failed'));

  const run = async () => {
    stop.current = false;
    setRunning(true);
    const so: SendReport = { ...(report ?? NOTHING_YET), failed: 0, problem: null, details: (report?.details ?? []).filter((d) => d.status !== 'failed') };
    for (const [i, coach] of left.entries()) {
      if (i > 0) await pause();
      if (stop.current) break;
      const result = await send(coach)
        .catch((err: unknown) => ({ status: 'failed' as const, reason: errorText(err) }));
      so[result.status] += 1;
      so.details = [...so.details, { name: coach.name, email: coach.email!, ...result }];
      if (result.status === 'sent') onSent?.(coach.id);
      if (result.status === 'skipped') onSkipped?.(coach.id);
      // Whatever stopped this one would stop the rest.
      if (result.status === 'failed') so.problem = result.reason;
      setReport({ ...so });
      if (so.problem) break;
    }
    setRunning(false);
    gmail.reload();
  };

  const status = gmail.data;
  return (
    <CrmDialog
      title={report ? `${count(report.sent, 'email')} sent` : `${verb} ${count(going.length, 'coach', 'coaches')}`}
      note={report ? undefined : note}
      width="xl"
      onClose={onClose}
      locked={running}
      footer={running ? (
        <div className="flex w-full items-center gap-4">
          <p role="status" className="shrink-0 crm-text tabular-nums">Sending {Math.min(done + 1, going.length)} of {going.length}</p>
          <progress className="crm-progress" value={done} max={going.length} aria-label="Sending" />
          <Button variant="ghost" onClick={() => { stop.current = true; }} className={CRM_SECONDARY_ACTION_CLASS}>Stop</Button>
        </div>
      ) : (
        <>
          {!!status?.dailyCap && <p className="mr-auto crm-card__note tabular-nums">{status.sentToday} of {status.dailyCap} sent today</p>}
          <Button variant="ghost" onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>{report ? 'Close' : 'Cancel'}</Button>
          {wrong ? <Button variant="primary" onClick={() => { onClose(); fix(templateFor(wrong)); }} className={CRM_PRIMARY_ACTION_CLASS}>{templateFor(wrong) ? 'Fix the email' : 'Add your address'}</Button>
            : left.length > 0 && <Button variant="primary" onClick={() => void run()} className={CRM_PRIMARY_ACTION_CLASS}>{report ? `Send the other ${left.length}` : `Send ${count(left.length, 'email')}`}</Button>}
        </>
      )}
    >
      {report?.problem && <CrmNotice tone="danger" title="It stopped">{report.problem.replace(/\.?$/, '.')}</CrmNotice>}
      {report ? <SendReportList report={report} /> : (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <section aria-label="Who gets it">
            <div className="flex min-h-11 items-center"><p className="crm-label mb-0!">Who gets it</p></div>
            <ul className="crm-rows crm-rows--under crm-rows--flush">
              {people.map((c) => {
                const missing = holes.get(c.id)!;
                return (
                  <li key={c.id} className="crm-reading flex items-center gap-2" data-on={c === reader || undefined}>
                    <div className="min-w-0 flex-1 py-1.5">
                      {missing.length > 0
                        ? <p className="py-2"><span className="crm-row-name text-text-tertiary!">{c.name}</span><span className="crm-row-line">Left out: no {missing.join(' or ')} on file</span></p>
                        : <CrmCheck label={<span className="min-w-0"><span className="crm-row-name">{c.name}</span> <span className="crm-row-line">{c.school}</span></span>} checked={!without.has(c.id)} onChange={(on) => setWithout((prev) => { const next = new Set(prev); if (on) next.delete(c.id); else next.add(c.id); return next; })} />}
                    </div>
                    <Button variant="ghost" aria-pressed={c === reader} aria-label={`Read the email to ${c.name}`} onClick={() => { setReading(c.id); if (phone) emailRef.current?.scrollIntoView({ block: 'start' }); }} className={cn(CRM_TERTIARY_ACTION_CLASS, 'shrink-0 px-3')}>Read</Button>
                  </li>
                );
              })}
            </ul>
          </section>
          <section ref={emailRef} aria-label="The email" className="min-w-0">
            <div className="flex min-h-11 flex-wrap items-center justify-between gap-2">
              <p className="crm-label mb-0!">What {reader.name} reads</p>
              {choose}
            </div>
            <EmailPreview words={{ ...wordsTo(reader), subject: subjectOf?.(reader) ?? wordsTo(reader).subject }} to={recipientOf(reader)} />
            <div className="mt-3"><EmailChecks brief words={wordsTo(reader)} /></div>
          </section>
        </div>
      )}
    </CrmDialog>
  );
}
