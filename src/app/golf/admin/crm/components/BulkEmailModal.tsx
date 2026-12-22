'use client';

/** One email to one coach or many. Helm sends each their own copy; Gmail gets one email with everyone hidden from each other. */
import { useCallback, useMemo, useRef, useState } from 'react';
import { getSuppressions } from '@/app/golf/actions/crm-foundations';
import { listTemplates, type TemplateFormat } from '@/app/golf/actions/crm-templates';
import { IconChevronLeft, IconChevronRight } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { Coach } from '../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS, isSuppressedEmailStatus } from '../page-contracts';
import { pickedCoaches, recipientOf, sortOut, type PrefilledRecipient } from './email/recipients';
import { gmailBccUrl, logGmailSend, sendFromHelm, type Draft, type SendReport } from './email/send-mail';
import { SendReportList } from './email/SendReportList';
import { errorText } from './error-text';
import { count } from './results/numbers';
import { useLoad } from './results/use-load';
import { CrmDialog, CrmField } from './shell/CrmDialog';
import { CrmSegmented } from './shell/CrmSegmented';
import { CrmCheck } from './shell/parts';
import { DetailKeys } from './templates/DetailKeys';
import { EmailChecks } from './templates/EmailChecks';
import { EmailPreview } from './templates/EmailPreview';
import { TemplateDialog } from './templates/TemplateDialog';
import { FORMATS, insertAt, tokensIn } from './templates/template-words';
import { TemplateOptions } from './templates/TemplateOptions';
import { CrmNotice } from './shell/CrmNotice';

const NOTHING: Draft = { subject: '', body: '' };
const names = (coaches: readonly Coach[]) => coaches.slice(0, 3).map((c) => c.name).join(', ') + (coaches.length > 3 ? ` and ${coaches.length - 3} more` : '');

export function BulkEmailModal({ coaches, onClose, onSuccess, prefilledRecipients }: {
  coaches: Coach[];
  onClose: () => void;
  onSuccess: () => void;
  /** An explicit list of addresses. It is the whole selection. */
  prefilledRecipients?: PrefilledRecipient[];
}) {
  const [via, setVia] = useState<'helm' | 'gmail'>('helm');
  const [opening, setOpening] = useState(false);
  const [message, setMessage] = useState<Draft>(NOTHING);
  const [own, setOwn] = useState<ReadonlyMap<string, Draft>>(new Map());
  const [templateId, setTemplateId] = useState('');
  const [format, setFormat] = useState<TemplateFormat>('plain');
  const [at, setAt] = useState(0);
  const [running, setRunning] = useState<{ what: 'Writing' | 'Sending'; done: number } | null>(null);
  const [report, setReport] = useState<SendReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [everyone, setEveryone] = useState(false);
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);

  // ── Who gets it ──
  const picked = useMemo(() => pickedCoaches(coaches, prefilledRecipients), [coaches, prefilledRecipients]);
  const explicit = (prefilledRecipients?.length ?? 0) > 0;
  const hasMain = picked.some((c) => c.is_primary_contact);
  const [mainOnly, setMainOnly] = useState(!explicit && hasMain);
  const emails = useMemo(() => [...new Set(picked.flatMap((c) => (c.email ? [c.email.toLowerCase()] : [])))], [picked]);
  // Someone can be on the do-not-email list while their own record still looks fine.
  const blockedList = useLoad(useCallback(() => (emails.length > 0 ? getSuppressions(emails) : Promise.resolve([])), [emails]));
  const { to, noEmail, blocked, notMain } = useMemo(() => {
    const listed = new Set(blockedList.data?.map((row) => row.email.toLowerCase()));
    return sortOut(picked, { mainOnly, blocked: (c) => isSuppressedEmailStatus(c.email_status) || listed.has(c.email!.toLowerCase()) });
  }, [picked, mainOnly, blockedList.data]);
  const reader = to[Math.min(at, to.length - 1)];

  // ── What they get ──
  const templates = useLoad(useCallback(() => listTemplates(), []));
  const draft = (reader && own.get(reader.id)) ?? message;
  /** Who the box changes the email for, once some coaches have their own. */
  const whose = own.size === 0 || !reader ? '' : own.has(reader.id) ? ` for ${reader.name}` : ' for everyone else';
  const write = (change: Partial<Draft>) => {
    setError(null);
    if (reader && own.has(reader.id)) setOwn(new Map(own).set(reader.id, { ...draft, ...change }));
    else setMessage((m) => ({ ...m, ...change }));
  };
  const applyTemplate = (id: string) => {
    const template = templates.data?.find((t) => t.id === id);
    setTemplateId(id);
    setOwn(new Map());
    setError(null);
    setMessage(template ? { subject: template.subject, body: template.body } : NOTHING);
    setFormat(template?.format ?? 'plain');
  };
  const insert = (text: string) => {
    const box = bodyRef.current;
    const next = insertAt(draft.body, text, box?.selectionStart ?? draft.body.length, box?.selectionEnd ?? draft.body.length);
    write({ body: next.text });
    requestAnimationFrame(() => { box?.focus(); box?.setSelectionRange(next.cursor, next.cursor); });
  };

  const personalize = async () => {
    setRunning({ what: 'Writing', done: 0 });
    setError(null);
    const written = new Map<string, Draft>();
    const { personalizeEmail } = await import('@/lib/crm/personalize');
    for (const [i, c] of to.entries()) {
      try {
        written.set(c.id, await personalizeEmail(message.body, message.subject, {
          name: c.name,
          school: c.school,
          conference: c.conference,
          division: c.division || undefined,
          program: c.program || undefined,
          team_size: c.team_size || undefined,
          current_software: c.current_software || undefined,
          pain_points: c.pain_points || undefined,
          notes: c.notes || undefined,
          tags: c.tags || undefined,
          decision_timeline: c.decision_timeline || undefined,
        }));
      } catch {
        // They get the message as you wrote it, and the notice says how many.
      }
      setRunning({ what: 'Writing', done: i + 1 });
      if (i < to.length - 1) await new Promise((resolve) => setTimeout(resolve, 200));
    }
    setOwn(written);
    setRunning(null);
    if (written.size < to.length) setError(written.size === 0 ? 'The AI couldn’t write it. Your own message is still here and will go as it is.' : `The AI couldn’t write it for ${count(to.length - written.size, 'coach', 'coaches')}. They get your own message.`);
  };

  // ── Sending ──
  const send = async () => {
    const missing = [!message.subject.trim() && 'a subject', !message.body.trim() && 'a message'].filter(Boolean);
    if (missing.length > 0) {
      setError(`It still needs ${missing.join(' and ')}.`);
      return;
    }
    setRunning({ what: 'Sending', done: 0 });
    setError(null);
    const result = await sendFromHelm({ coaches: to, message, own, templateId: templateId || null, format }, (done) => setRunning({ what: 'Sending', done }));
    setRunning(null);
    if (result.sent > 0) onSuccess();
    if (result.sent > 0 || result.details.length > 0) setReport(result);
    else setError(result.problem ?? 'Nothing was sent.');
  };
  const openGmail = async () => {
    setOpening(true);
    window.open(gmailBccUrl(to, message), '_blank');
    try {
      await logGmailSend(to, message.subject);
      onSuccess();
    } catch (err) {
      toast.error('Gmail opened, but the CRM couldn’t note the email', errorText(err));
    } finally {
      setOpening(false);
    }
  };
  const copy = async (text: string, done: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(done);
    } catch {
      toast.error('Your browser wouldn’t copy it');
    }
  };

  if (report) {
    return (
      <CrmDialog
        title={`${count(report.sent, 'email')} sent`}
        note={[report.skipped > 0 && `${report.skipped} skipped`, report.failed > 0 && `${report.failed} failed`].filter(Boolean).join(', ') || undefined}
        width="lg"
        onClose={onClose}
        footer={<Button variant="primary" onClick={onClose} className={CRM_PRIMARY_ACTION_CLASS}>Done</Button>}
      >
        {report.problem && <CrmNotice tone="warning" title="Not all of them went">{report.problem}</CrmNotice>}
        <SendReportList report={report} />
      </CrmDialog>
    );
  }

  const checking = blockedList.loading && !blockedList.data;
  // Helm checks the list again as it sends. Nothing checks it in Gmail.
  const unchecked = via === 'gmail' && blockedList.error !== null;
  const unfilled = via === 'gmail' ? tokensIn(`${message.subject} ${message.body}`) : [];
  return (
    <CrmDialog
      title="Email coaches"
      note={checking ? undefined : `Goes to ${count(to.length, 'coach', 'coaches')}.`}
      width="xl"
      onClose={onClose}
      locked={running !== null}
      unsaved={!!(message.subject.trim() || message.body.trim())}
      footer={
        running ? (
          <div className="flex w-full items-center gap-4">
            <p role="status" className="shrink-0 crm-text tabular-nums">{running.what} {running.done} of {to.length}</p>
            <progress className="crm-progress" value={running.done} max={to.length} aria-label={running.what} />
          </div>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>Cancel</Button>
            <Button variant="primary" disabled={checking || unchecked || opening || to.length === 0} onClick={() => void (via === 'gmail' ? openGmail() : send())} className={CRM_PRIMARY_ACTION_CLASS}>
              {checking ? 'Checking who unsubscribed' : via === 'gmail' ? `Open Gmail for ${count(to.length, 'coach', 'coaches')}` : `Send to ${count(to.length, 'coach', 'coaches')}`}
            </Button>
          </>
        )
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <fieldset disabled={running !== null} className="min-w-0 space-y-4">
          <section aria-label="Who gets it">
            <p className="crm-label">To</p>
            <p className="crm-text">{to.length > 0 ? (everyone ? to.map((c) => c.name).join(', ') : names(to)) : 'Nobody yet'}</p>
            {to.length > 3 && <Button variant="ghost" onClick={() => setEveryone((v) => !v)} className="crm-plain">{everyone ? 'Show fewer' : `Show all ${to.length}`}</Button>}
            <ul className="mt-1 space-y-0.5 crm-card__note">
              {blocked.length > 0 && <li>{names(blocked)} {blocked.length === 1 ? 'is' : 'are'} left out: unsubscribed, bounced or marked us as spam.</li>}
              {noEmail.length > 0 && <li>{names(noEmail)} {noEmail.length === 1 ? 'has' : 'have'} no email address.</li>}
              {notMain.length > 0 && <li>{names(notMain)} {notMain.length === 1 ? 'isn’t' : 'aren’t'} the main contact at their school.</li>}
            </ul>
            {!explicit && hasMain && <CrmCheck label="Main contacts only" checked={mainOnly} onChange={setMainOnly} />}
            {blockedList.error && (
              <CrmNotice tone="warning" title="Couldn’t read the do-not-email list" action={<Button variant="ghost" onClick={blockedList.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>
                {via === 'gmail' ? 'Gmail would send to people who unsubscribed, so it waits for the list.' : 'Helm checks it again as it sends, so nobody on it gets this.'}
              </CrmNotice>
            )}
          </section>

          <CrmSegmented
            label="How it goes out"
            value={via}
            options={[{ id: 'helm', label: 'From Helm' }, { id: 'gmail', label: 'From your Gmail' }]}
            onChange={(next) => { setVia(next); setOwn(new Map()); setError(null); }}
          />
          <p className="-mt-2 crm-card__note">
            {via === 'helm' ? 'Each coach gets their own email, and you see who opens it.' : 'Opens one email with everyone in BCC, for you to send. Use the admin@helmsportslabs.com account.'}
          </p>

          <div className={cn('grid grid-cols-1 gap-3', via === 'helm' && 'sm:grid-cols-2')}>
            <CrmField label="Start from" htmlFor="mail-template">
              <NativeSelect id="mail-template" value={templateId} onChange={(e) => applyTemplate(e.target.value)}>
                <option value="">{templates.error ? 'Couldn’t load the templates' : 'A blank email'}</option>
                <TemplateOptions templates={templates.data} />
              </NativeSelect>
            </CrmField>
            {via === 'helm' && (
              <CrmField label="Format" htmlFor="mail-format">
                <NativeSelect id="mail-format" value={format} onChange={(e) => setFormat(e.target.value as TemplateFormat)}>
                  {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </NativeSelect>
              </CrmField>
            )}
          </div>

          <CrmField label={`Subject${whose}`} htmlFor="mail-subject"><Input id="mail-subject" value={draft.subject} onChange={(e) => write({ subject: e.target.value })} /></CrmField>
          <CrmField label={`Message${whose}`} htmlFor="mail-body">
            <Textarea id="mail-body" ref={bodyRef} rows={10} value={draft.body} onChange={(e) => write({ body: e.target.value })} className="resize-y" />
          </CrmField>
          {via === 'helm' ? (
            <>
              <DetailKeys used={tokensIn(`${draft.subject} ${draft.body}`)} onInsert={insert} />
              <div className="flex flex-wrap gap-2">
                {own.size > 0 ? (
                  <Button variant="ghost" onClick={() => setOwn(new Map())} className={CRM_SECONDARY_ACTION_CLASS}>Go back to one message</Button>
                ) : (
                  <Button variant="ghost" disabled={!message.body.trim() || to.length === 0} onClick={() => void personalize()} className={CRM_SECONDARY_ACTION_CLASS}>
                    {to.length === 1 ? 'Write it for them with AI' : 'Write one for each coach with AI'}
                  </Button>
                )}
                <Button variant="ghost" disabled={!message.body.trim()} onClick={() => setSaving(true)} className={CRM_TERTIARY_ACTION_CLASS}>Save as a template</Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" disabled={unchecked || checking || to.length === 0} onClick={() => void copy(to.map((c) => c.email!).join(', '), 'Addresses copied')} className={CRM_SECONDARY_ACTION_CLASS}>Copy the addresses</Button>
              <Button variant="ghost" disabled={!message.body.trim()} onClick={() => void copy(message.body.trim(), 'Message copied')} className={CRM_SECONDARY_ACTION_CLASS}>Copy the message</Button>
            </div>
          )}
          {unfilled.length > 0 && <CrmNotice tone="warning" title="Gmail sends these exactly as written">{unfilled.map((t) => `{${t}}`).join(', ')}. Everyone gets the same email, so take them out or send from Helm.</CrmNotice>}
          {error && <CrmNotice tone="danger" title="Not sent">{error}</CrmNotice>}
        </fieldset>

        <div className="min-w-0 space-y-5">
          <section aria-label="Preview">
            <div className="flex min-h-9 items-center justify-between gap-2">
              <p className="crm-label mb-0">{reader ? `What ${reader.name} reads` : 'What a coach reads'}</p>
              {to.length > 1 && (
                <div className="flex shrink-0 items-center">
                  <IconButton variant="default" aria-label="Previous coach" disabled={at <= 0} onClick={() => setAt(Math.max(0, Math.min(at, to.length - 1) - 1))} className={CRM_ICON_ACTION_CLASS}><IconChevronLeft size={18} aria-hidden /></IconButton>
                  <span className="crm-card__note tabular-nums">{Math.min(at, to.length - 1) + 1} of {to.length}</span>
                  <IconButton variant="default" aria-label="Next coach" disabled={at >= to.length - 1} onClick={() => setAt(at + 1)} className={CRM_ICON_ACTION_CLASS}><IconChevronRight size={18} aria-hidden /></IconButton>
                </div>
              )}
            </div>
            <EmailPreview subject={draft.subject} body={draft.body} format={via === 'gmail' ? 'text' : format} fill={via === 'helm'} to={reader ? recipientOf(reader) : undefined} />
          </section>
          {(draft.subject.trim() || draft.body.trim()) && <EmailChecks subject={draft.subject} body={draft.body} format={via === 'gmail' ? 'text' : format} />}
        </div>
      </div>
      {saving && (
        <TemplateDialog
          initial={{ name: '', category: 'cold_outreach', ...message, format, is_default: false }}
          onClose={() => setSaving(false)}
          onSaved={() => { setSaving(false); templates.reload(); }}
        />
      )}
    </CrmDialog>
  );
}
