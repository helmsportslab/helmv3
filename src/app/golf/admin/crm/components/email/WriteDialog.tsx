'use client';

/**
 * Writes to one person: a first email, a follow-up or an answer. It opens with the email that fits them, and what is in
 * the box is exactly what goes. The CRM sends it from Gmail itself when that is set up. Otherwise Gmail opens with it
 * written, and they count as written to once you say it went. Several people are written to one after another.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { markHandled } from '@/app/golf/actions/crm-activity';
import { sendCoachViaGmail } from '@/app/golf/actions/crm-gmail-send';
import { logManualGmailTouch } from '@/app/golf/actions/crm-manual-send';
import { setNextFollowUp } from '@/app/golf/actions/crm-signals';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { isInterested, type SignsByCoach } from '@/lib/crm/coach-signs';
import { composeEmail, isHtmlBody } from '@/lib/crm/compose-email';
import { buildGmailComposeUrl, LONGEST_LINK } from '@/lib/crm/gmail-compose';
import { tagsIn, type Recipient } from '@/lib/crm/merge-tags';
import { withFix } from '@/lib/crm/spam-compliance';
import { STARTERS } from '@/lib/crm/starter-templates';
import { cn } from '@/lib/utils';
import { CRM_DANGER_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS, isSuppressedEmailStatus } from '../../page-contracts';
import { daysAgo } from '../coaches/coach-words';
import { isEnrollmentWorking, type EnrollmentState } from '../enrollment-state';
import { errorText } from '../error-text';
import { gmailLink } from '../inbox/gmail-link';
import { MailText } from '../inbox/MailText';
import { askOf } from '../inbox/use-waiting';
import { CrmDialog, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { countToFix, EmailChecks } from '../templates/EmailChecks';
import { EmailPreview } from '../templates/EmailPreview';
import { TemplateOptions } from '../templates/TemplateOptions';
import { CoachHistory } from '../timeline/CoachHistory';
import { morningIn } from '../today/today-plan';
import { useEmailKit, type WriteRequest } from './email-kit';
import { recipientOf } from './recipients';
import type { Draft } from './send-mail';
import { fitting, isTalking, readyId, startWith, usualDays, wordsFor } from './what-to-write';

const WEEK = 7 * 86_400_000;

interface Letter {
  /** What it starts from. Null for the one that fits. */
  choice: string | null;
  /** What was typed. Null while it is still the email it started from. */
  own: Draft | null;
  /** What was typed before something else was picked, to go back to. */
  before: Draft | null;
  /** Days until the reminder, 0 for none. Null for the usual. */
  days: number | null;
  /** Gmail has it, and only you can say whether it went. */
  opened: boolean;
}
const FRESH: Letter = { choice: null, own: null, before: null, days: null, opened: false };

export interface Sent {
  coachId: string | null;
  /** The new reminder, or null when it stays as it was. */
  followUpAt: string | null;
}

export function WriteDialog({ requests, enrollments, signs, onSent, onClose }: {
  requests: readonly WriteRequest[];
  /** By coach id, to say when a sequence is writing to someone too. */
  enrollments: Readonly<Record<string, EnrollmentState | undefined>>;
  /** What each coach did. Left out until it has loaded. */
  signs?: SignsByCoach;
  onSent: (sent: Sent) => void;
  onClose: () => void;
}) {
  const { coaches, templates, details, settings, gmail, first } = useEmailKit();
  const [at, setAt] = useState(0);
  const [letter, setLetter] = useState(FRESH);
  const [skipping, setSkipping] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const checksRef = useRef<HTMLDivElement>(null);
  const change = (next: Partial<Letter>) => { setLetter((l) => ({ ...l, ...next })); setError(null); };

  // ── Who ──
  const { coachId, waiting, start } = requests[at]!;
  const coach = useMemo(() => coaches.find((c) => c.id === (coachId ?? waiting?.coachId)) ?? null, [coaches, coachId, waiting]);
  const to = useMemo<Recipient>(() => {
    const known = coach ? recipientOf(coach) : { id: '', email: '', name: waiting?.name ?? '', school: waiting?.school };
    // They get the answer where they wrote from.
    return { ...known, email: waiting?.email ?? known.email };
  }, [coach, waiting]);
  const who = to.name || to.email;
  const blocked = !!coach && isSuppressedEmailStatus(coach.email_status);
  const isReply = waiting?.kind === 'reply';
  /** The CRM sends it itself, to the address on their record. */
  const direct = gmail.data?.configured === true && !!coach && (!coach.email_status || coach.email_status === 'valid')
    && to.email.trim().toLowerCase() === coach.email?.trim().toLowerCase();
  const conversation = gmailLink(waiting?.messageId ?? null);

  // ── What ──
  const reader = { coach, waiting, interested: signs && coach ? isInterested(signs[coach.id]) : undefined };
  const choice = letter.choice ?? start ?? startWith(reader, templates.data ?? [], first);
  const words = useMemo(() => wordsFor(choice, templates.data ?? [], settings, waiting), [choice, templates.data, settings, waiting]);
  const composed = useMemo(() => composeEmail(words, to, { postalAddress: settings.postalAddress, keepMissing: true }), [words, to, settings.postalAddress]);
  const draft: Draft = letter.own ?? { subject: composed.subject, body: composed.text };
  const type = (next: Partial<Draft>) => change({ own: { ...draft, ...next } });
  /** A template of HTML goes as it is drawn. Gmail's own window takes its words only. */
  const designed = direct && !letter.own && isHtmlBody(words);
  /** Gmail keeps an answer in its conversation only under the same subject. */
  const answers = isReply && waiting.subject ? `Re: ${waiting.subject.replace(/^(\s*re:\s*)+/i, '')}` : null;
  const talking = isTalking(reader);
  const fits = fitting(reader);
  /** What the checks read: the email as it goes. */
  const checked = designed ? words : { ...draft, subject: answers ?? draft.subject, format: 'text' as const };
  const toFix = countToFix(checked, { conversation: talking, postalAddress: settings.postalAddress });

  /** The email as it goes, or null after saying what it still needs. */
  const finished = (): Draft | null => {
    const out = designed ? composed : composeEmail({ ...draft, format: 'text' }, to, { keepMissing: true });
    const subject = answers ?? out.subject;
    const gaps = [...new Set(tagsIn(`${subject}\n${designed ? composed.html : out.text}`).map((t) => t.token.replace(/_/g, ' ')))];
    const missing = [!subject && 'a subject', !out.text && 'a message'].filter(Boolean);
    if (missing.length > 0) setError(`It still needs ${missing.join(' and ')}.`);
    else if (gaps.length > 0) setError(`Nothing is on file for their ${gaps.join(' or ')}. ${designed ? 'Start from another email.' : 'Write it in, or take it out.'}`);
    else return { subject, body: out.text };
    return null;
  };

  // ── After ──
  const planned = coach?.next_follow_up_at && Date.parse(coach.next_follow_up_at) > Date.now() ? coach.next_follow_up_at : null;
  const days = letter.days ?? usualDays(coach);
  const next = () => {
    if (at === requests.length - 1) return onClose();
    setAt(at + 1);
    setLetter(FRESH);
    setSkipping(false);
    setError(null);
  };
  useEffect(() => { if (at > 0) bodyRef.current?.focus(); }, [at]);

  /** It has gone, so from here on nothing may read as an email that wasn't sent. */
  const finish = async () => {
    const followUpAt = coach && days > 0 ? morningIn(days) : null;
    const [reminder, answered] = await Promise.allSettled([
      followUpAt && setNextFollowUp(coach!.id, followUpAt),
      waiting && markHandled(waiting.kind, waiting.id, 'answered'),
    ]);
    if (reminder.status === 'rejected') toast.error('It went, but the reminder didn’t save', errorText(reminder.reason));
    if (answered.status === 'rejected') toast.error('It went, but they’re still on the waiting list', errorText(answered.reason));
    onSent({ coachId: coach?.id ?? null, followUpAt: reminder.status === 'fulfilled' ? followUpAt : null });
    gmail.reload();
    toast.success(`Sent to ${who}`, followUpAt && reminder.status === 'fulfilled' ? { description: `You’ll be reminded on ${format(new Date(followUpAt), 'EEEE, MMM d')}.` } : undefined);
    next();
  };
  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setError(null);
    try {
      const problem = await work();
      if (problem) setError(problem.replace(/\.?$/, '.'));
      else await finish();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const templateId = templates.data?.some((t) => t.id === choice) ? choice : null;
  const send = () => {
    const ready = finished();
    if (!ready) return;
    if (toFix > 0) return checksRef.current?.focus();
    void run(async () => {
      const result = await sendCoachViaGmail({
        coachId: coach!.id,
        words: designed ? words : { ...ready, format: 'text' },
        templateId,
        replyId: isReply ? waiting.id : null,
        cold: !talking && coach!.status === 'new_lead',
      });
      return result.status === 'sent' ? null : result.reason;
    });
  };
  const confirmSent = () => run(async () => {
    if (!coach) return null;
    const { ok } = await logManualGmailTouch({ coach_id: coach.id, subject: answers ?? draft.subject.trim(), template_id: templateId, first: !talking && coach.status === 'new_lead' });
    return ok ? null : 'The CRM couldn’t write it down. Try again';
  });

  const link = conversation ?? buildGmailComposeUrl({ to: to.email, subject: draft.subject, body: draft.body });
  /** Gmail can't be handed an answer or a very long email, so those are copied, to paste. */
  const pasted = conversation !== null || link.length > LONGEST_LINK;
  const openGmail = (e: React.MouseEvent) => {
    const ready = finished();
    if (!ready) return e.preventDefault();
    if (pasted) navigator.clipboard.writeText(ready.body).then(() => toast.success('Copied. Paste it in Gmail'), () => toast.error('Your browser wouldn’t copy it', 'Copy it from the box yourself.'));
    change({ opened: true });
  };

  const several = requests.length > 1;
  const canWrite = !blocked || !!waiting;
  const checking = gmail.loading && !gmail.data;
  const cap = gmail.data;
  const unsaved = letter.own !== null || letter.opened;
  return (
    <CrmDialog
      title={`${isReply ? 'Answer' : 'Write to'} ${who}`}
      note={[several && `${at + 1} of ${requests.length}`, to.school, to.name && to.email].filter(Boolean).join(' · ')}
      width="xl"
      onClose={onClose}
      locked={busy}
      unsaved={unsaved}
      start={several && !skipping && <Button variant="ghost" disabled={busy} onClick={() => (unsaved ? setSkipping(true) : next())} className={CRM_TERTIARY_ACTION_CLASS}>{at === requests.length - 1 ? 'Skip and finish' : 'Skip'}</Button>}
      footer={skipping ? (
        <>
          <p role="alert" className="mr-auto crm-text">Skip {who}? What you wrote isn’t kept.</p>
          <Button variant="ghost" onClick={next} className={CRM_DANGER_ACTION_CLASS}>Skip</Button>
          <Button variant="ghost" onClick={() => setSkipping(false)} className={CRM_SECONDARY_ACTION_CLASS}>Keep writing</Button>
        </>
      ) : letter.opened ? (
        <>
          <p role="status" className="crm-text">Did you send it in Gmail?</p>
          <Button variant="ghost" disabled={busy} onClick={() => change({ opened: false })} className={CRM_SECONDARY_ACTION_CLASS}>Not yet</Button>
          <Button variant="primary" disabled={busy} onClick={() => void confirmSent()} className={CRM_PRIMARY_ACTION_CLASS}>{busy ? 'Saving' : 'Yes, it’s sent'}</Button>
        </>
      ) : (
        <>
          {canWrite && toFix > 0 && <Button variant="ghost" onClick={() => checksRef.current?.focus()} className={cn(CRM_TERTIARY_ACTION_CLASS, 'crm-late px-3')}>{toFix} to fix</Button>}
          <Button variant="ghost" disabled={busy} onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>{several ? 'Stop here' : 'Cancel'}</Button>
          {canWrite && (checking ? (
            <Button variant="primary" disabled className={CRM_PRIMARY_ACTION_CLASS}>Checking Gmail</Button>
          ) : direct ? (
            <Button variant="primary" disabled={busy} onClick={send} className={CRM_PRIMARY_ACTION_CLASS}>{busy ? 'Sending' : several ? 'Send, then the next' : 'Send from Gmail'}</Button>
          ) : (
            // A real link: a browser can refuse a window that a script opens.
            <Button asChild variant="primary" className={CRM_PRIMARY_ACTION_CLASS}>
              <a href={pasted && !conversation ? buildGmailComposeUrl({ to: to.email, subject: draft.subject, body: '' }) : link} target="_blank" rel="noopener noreferrer" onClick={openGmail}>
                {conversation ? 'Copy it and open their email' : 'Open in Gmail'}
              </a>
            </Button>
          ))}
        </>
      )}
    >
      <div className="grid grid-cols-1 gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <fieldset disabled={busy || !canWrite} className="min-w-0 space-y-4 lg:row-span-2">
          {blocked && (
            <CrmNotice tone="warning" title={coach.email_status === 'bounced' ? 'Their email bounces' : 'They asked not to be emailed'}>
              {waiting?.stop ? 'Write only to say that they won’t hear from you again.' : waiting ? 'They got in touch since, so you can answer. Send it from Gmail yourself.' : coach.email_status === 'bounced' ? 'Find a working address, or call them.' : 'Write again only if they do first.'}
            </CrmNotice>
          )}
          {!waiting && coach?.last_contacted_at && Date.parse(coach.last_contacted_at) > Date.now() - WEEK && (
            <CrmNotice title={`You were in touch ${daysAgo(coach.last_contacted_at).toLowerCase()}`}>Their history is on this page.</CrmNotice>
          )}
          {coach && isEnrollmentWorking(enrollments[coach.id]) && (
            <CrmNotice tone="warning" title="A sequence is writing to them too">Stop it in Sequences if you’d rather take over.</CrmNotice>
          )}
          {(templates.error ?? details.error) && (
            <CrmNotice
              tone="warning"
              title={templates.error ? 'Your templates didn’t load' : 'Your details didn’t load'}
              action={<Button variant="ghost" onClick={() => { templates.reload(); details.reload(); }} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
            >
              {templates.error ? 'You can still use a ready-written one.' : 'Your name, booking link and postal address may be missing from this email.'}
            </CrmNotice>
          )}

          <CrmField label="Start from" htmlFor="write-from">
            <NativeSelect id="write-from" value={choice} onChange={(e) => change({ choice: e.target.value, own: null, before: letter.own ?? letter.before })}>
              <optgroup label="Fits them now"><option value={readyId(fits)}>{fits.name}</option></optgroup>
              <TemplateOptions templates={templates.data} />
              <optgroup label="Ready-written">
                {STARTERS.filter((s) => s !== fits).map((s) => <option key={s.id} value={readyId(s)}>{s.name}</option>)}
              </optgroup>
              <option value="">A blank email</option>
            </NativeSelect>
          </CrmField>
          {letter.before && !letter.own && (
            <Button variant="ghost" onClick={() => change({ own: letter.before, before: null })} className="crm-plain">Go back to what you wrote</Button>
          )}

          {designed ? (
            <>
              <EmailPreview words={words} to={to} />
              <Button variant="ghost" onClick={() => type({})} className={CRM_SECONDARY_ACTION_CLASS}>Write it as plain text instead</Button>
            </>
          ) : (
            <>
              {answers
                ? <p className="crm-text wrap-anywhere"><span className="crm-label">Subject</span>{answers}</p>
                : <CrmField label="Subject" htmlFor="write-subject"><Input id="write-subject" value={draft.subject} onChange={(e) => type({ subject: e.target.value })} /></CrmField>}
              <CrmField label="Message" htmlFor="write-body">
                <Textarea id="write-body" ref={bodyRef} rows={14} value={draft.body} onChange={(e) => type({ body: e.target.value })} className="field-sizing-content min-h-60! resize-y" />
              </CrmField>
            </>
          )}
          <div ref={checksRef} tabIndex={-1} className="outline-none">
            <EmailChecks brief words={checked} conversation={talking} onFix={designed ? undefined : (fix) => type(withFix(draft, fix))} />
          </div>

          {coach && (
            <CrmField label="Remind me to follow up" htmlFor="write-remind">
              <NativeSelect id="write-remind" value={days} onChange={(e) => change({ days: Number(e.target.value) })}>
                <option value={0}>{planned ? `Keep it on ${format(new Date(planned), 'MMM d')}` : 'No reminder'}</option>
                <option value={3}>In 3 days</option>
                <option value={7}>In a week</option>
                <option value={14}>In 2 weeks</option>
              </NativeSelect>
            </CrmField>
          )}
          {direct && cap?.dailyCap !== undefined && <p className="crm-card__note tabular-nums">Goes from your Gmail. {cap.sentToday} of {cap.dailyCap} sent today.</p>}
          {error && <CrmNotice tone="danger" title={letter.opened ? 'Not written down' : 'Not sent'}>{error}</CrmNotice>}
        </fieldset>

        {waiting && (
          <section aria-label="What they said" className="crm-waiting self-start max-lg:order-first">
            <p className="crm-strong">{askOf(waiting)} {daysAgo(waiting.at).toLowerCase()}</p>
            {waiting.text?.trim() && <MailText text={waiting.text} empty="" />}
          </section>
        )}
        {coach && <div className="min-w-0"><CoachHistory key={coach.id} coachId={coach.id} /></div>}
      </div>
    </CrmDialog>
  );
}
