'use client';

/**
 * One email to one coach or many, and each gets their own: their name, their school, and nobody else on it. Helm sends
 * hundreds at once, Gmail one every few seconds. Until the CRM can send from Gmail, that side opens one email with everyone in BCC.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { getSuppressions } from '@/app/golf/actions/crm-foundations';
import { sendCoachViaGmail } from '@/app/golf/actions/crm-gmail-send';
import { getSendingHealth } from '@/app/golf/actions/crm-sync-health';
import type { TemplateFormat } from '@/app/golf/actions/crm-templates';
import { IconChevronLeft, IconChevronRight } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { withoutTheirAddress } from '@/lib/crm/demo-link';
import { composeEmail, EVERYONE } from '@/lib/crm/compose-email';
import { buildGmailComposeUrl, LONGEST_LINK } from '@/lib/crm/gmail-compose';
import { tagsIn } from '@/lib/crm/merge-tags';
import { withFix, withOtherwise } from '@/lib/crm/spam-compliance';
import { cn } from '@/lib/utils';
import type { Coach } from '../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS, isSuppressedEmailStatus } from '../page-contracts';
import { useEmailKit } from './email/email-kit';
import { greetingIn } from './email/greeting';
import { pickedCoaches, recipientOf, sortOut, type PrefilledRecipient } from './email/recipients';
import { logGmailSend, sendFromHelm, sendOneByOne, type Draft, type SendReport } from './email/send-mail';
import { SendReportList } from './email/SendReportList';
import { wordsFor } from './email/what-to-write';
import { errorText } from './error-text';
import { count } from './results/numbers';
import { Fold } from './results/parts';
import { useLoad } from './results/use-load';
import { CrmDialog, CrmField } from './shell/CrmDialog';
import { CrmSegmented } from './shell/CrmSegmented';
import { CrmCheck } from './shell/parts';
import { audienceOf } from './templates/audience';
import { DetailKeys } from './templates/DetailKeys';
import { EmailChecks } from './templates/EmailChecks';
import { EmailPreview } from './templates/EmailPreview';
import { TemplateDialog } from './templates/TemplateDialog';
import { FORMATS, insertAt, tokensIn } from './templates/template-words';
import { ReadyOptions, TemplateOptions } from './templates/TemplateOptions';
import { WordsEditor } from './templates/WordsEditor';
import { CrmNotice } from './shell/CrmNotice';

const NOTHING: Draft = { subject: '', body: '' };
const names = (coaches: readonly Coach[]) => coaches.slice(0, 3).map((c) => c.name).join(', ') + (coaches.length > 3 ? ` and ${coaches.length - 3} more` : '');

export function BulkEmailModal({ coaches, start = '', sorted = false, onClose, onSuccess, prefilledRecipients }: {
  coaches: Coach[];
  /** What it opens with, as a choice in what-to-write.ts. */
  start?: string;
  /** They were chosen one by one or by a list that already asked about main contacts. */
  sorted?: boolean;
  onClose: () => void;
  onSuccess: () => void;
  /** An explicit list of addresses. It is the whole selection. */
  prefilledRecipients?: PrefilledRecipient[];
}) {
  const [via, setVia] = useState<'helm' | 'gmail'>('helm');
  const { coaches: everybody, templates, settings, gmail, fix } = useEmailKit();
  const health = useLoad(getSendingHealth);
  /** The CRM sends from Gmail itself, to one coach at a time. */
  const direct = via === 'gmail' && gmail.data?.configured === true;
  /** One email for everyone, which nobody's own details can be in. */
  const bcc = via === 'gmail' && !direct;
  const helmIsOff = via === 'helm' && !!health.data && (!health.data.unsubKey || !health.data.resend);
  /** Gmail has it, and only you can say whether it went. */
  const [opened, setOpened] = useState(false);
  const [opening] = useState(() => (start ? wordsFor(start, templates.data ?? [], settings) : null));
  const [message, setMessage] = useState<Draft>(opening ? { subject: opening.subject, body: opening.body } : NOTHING);
  const [own, setOwn] = useState<ReadonlyMap<string, Draft>>(new Map());
  /** What it started from, as a choice in what-to-write.ts. */
  const [choice, setChoice] = useState(start);
  const [chosenFormat, setFormat] = useState<TemplateFormat>(opening?.format ?? 'plain');
  const [view, setView] = useState<'words' | 'code'>('words');
  /** Counts what replaced the whole email, so a design's words are read afresh. */
  const [round, setRound] = useState(0);
  const [at, setAt] = useState(0);
  /** How many have gone, while it sends. */
  const [running, setRunning] = useState<number | null>(null);
  const [report, setReport] = useState<SendReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [saving, setSaving] = useState(false);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const stop = useRef(false);
  // Leaving the page takes the Stop button with it, so it stops too.
  useEffect(() => () => { stop.current = true; }, []);
  // Gmail sends a letter as its words alone, so it can't have Helm's frame around it.
  const format: TemplateFormat = via === 'gmail' && chosenFormat === 'plain' ? 'text' : chosenFormat;

  // ── Who gets it ──
  const picked = useMemo(() => pickedCoaches(coaches, prefilledRecipients), [coaches, prefilledRecipients]);
  const explicit = (prefilledRecipients?.length ?? 0) > 0;
  const hasMain = picked.some((c) => c.is_primary_contact);
  const [mainOnly, setMainOnly] = useState(!explicit && !sorted && hasMain);
  const emails = useMemo(() => [...new Set(picked.flatMap((c) => (c.email ? [c.email.toLowerCase()] : [])))], [picked]);
  // Someone can be on the do-not-email list while their own record still looks fine.
  const blockedList = useLoad(useCallback(() => (emails.length > 0 ? getSuppressions(emails) : Promise.resolve([])), [emails]));
  const { to, noEmail, blocked, notMain, twice } = useMemo(() => {
    const listed = new Set(blockedList.data?.map((row) => row.email.toLowerCase()));
    return sortOut(picked, { mainOnly, blocked: (c) => isSuppressedEmailStatus(c.email_status) || listed.has(c.email!.toLowerCase()) });
  }, [picked, mainOnly, blockedList.data]);
  const reader = to[Math.min(at, to.length - 1)];

  // ── What they get ──
  const template = templates.data?.find((t) => t.id === choice);
  const mine = reader && own.get(reader.id);
  const draft = mine ?? message;
  const designed = !bcc && format === 'html' && draft.body.trim() !== '';
  const greets = useMemo(() => greetingIn({ ...message, format }), [message, format]);
  const write = (change: Partial<Draft>) => {
    setError(null);
    setOpened(false);
    if (reader && mine) setOwn(new Map(own).set(reader.id, { ...mine, ...change }));
    else setMessage((m) => ({ ...m, ...change }));
  };
  const notTheirOwn = () => setOwn(new Map([...own].filter(([id]) => id !== reader?.id)));
  const startFrom = (id: string) => {
    const { format: as, ...words } = wordsFor(id, templates.data ?? [], settings);
    setChoice(id);
    setOwn(new Map());
    setError(null);
    setOpened(false);
    setMessage(words);
    setFormat(as);
    setView('words');
    setRound((n) => n + 1);
  };
  const insert = (text: string) => {
    const box = bodyRef.current;
    const next = insertAt(draft.body, text, box?.selectionStart ?? draft.body.length, box?.selectionEnd ?? draft.body.length);
    write({ body: next.text });
    requestAnimationFrame(() => { box?.focus(); box?.setSelectionRange(next.cursor, next.cursor); });
  };

  const audience = useMemo(() => audienceOf(to, everybody), [to, everybody]);

  // ── Sending ──
  /** How many more Gmail takes today. */
  const room = direct && gmail.data?.dailyCap ? Math.max(0, gmail.data.dailyCap - (gmail.data.sentToday ?? 0)) : Infinity;
  /** Who it goes to now. The rest wait for tomorrow. */
  const now = to.slice(0, room);
  const send = async () => {
    const missing = [!message.subject.trim() && 'a subject', !message.body.trim() && 'a message'].filter(Boolean);
    if (missing.length > 0) {
      setError(`It still needs ${missing.join(' and ')}.`);
      return;
    }
    setRunning(0);
    setError(null);
    stop.current = false;
    const result = direct
      ? await sendOneByOne(
        now,
        (c) => sendCoachViaGmail({ coachId: c.id, words: { ...(own.get(c.id) ?? message), format }, templateId: template?.id ?? null, cold: true }),
        { stopped: () => stop.current, onStep: (so) => setRunning(so.details.length) },
      )
      : await sendFromHelm({ coaches: to, message, own, templateId: template?.id ?? null, format }, setRunning, () => stop.current);
    if (direct) gmail.reload();
    setRunning(null);
    if (result.sent > 0) onSuccess();
    if (result.sent > 0 || result.details.length > 0) setReport(result);
    else setError(result.problem ?? 'Nothing was sent.');
  };
  // Everyone in BCC reads the same words, so nobody's own details can be in it.
  const same = useMemo(() => composeEmail({ ...message, body: withoutTheirAddress(message.body), format }, EVERYONE, { postalAddress: settings.postalAddress, keepMissing: true }), [message, format, settings.postalAddress]);
  const unfilled = bcc ? [...new Set(tagsIn(`${same.subject}\n${same.text}`).map((t) => t.token))] : [];
  const link = buildGmailComposeUrl({ bcc: to.map((c) => c.email!), subject: same.subject, body: same.text });
  const tooLong = link.length > LONGEST_LINK;
  const openGmail = (e: MouseEvent) => {
    const missing = [!same.subject && 'a subject', !same.text && 'a message'].filter(Boolean);
    if (missing.length > 0) {
      e.preventDefault();
      setError(`It still needs ${missing.join(' and ')}.`);
      return;
    }
    setError(null);
    setOpened(true);
  };
  const markSent = async () => {
    setRunning(0);
    try {
      await logGmailSend(to, same.subject);
      toast.success(`${count(to.length, 'coach', 'coaches')} marked as emailed`);
      onSuccess();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setRunning(null);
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
    const waiting = to.length - (report.sent + report.skipped + report.failed);
    return (
      <CrmDialog
        title={`${count(report.sent, 'email')} sent`}
        note={[report.skipped > 0 && `${report.skipped} skipped`, report.failed > 0 && `${report.failed} failed`, waiting > 0 && `${waiting} still to send`].filter(Boolean).join(', ') || undefined}
        width="lg"
        onClose={onClose}
        footer={<Button variant="primary" onClick={onClose} className={CRM_PRIMARY_ACTION_CLASS}>Done</Button>}
      >
        {report.problem && <CrmNotice tone="warning" title="Not all of them went">{report.problem}</CrmNotice>}
        {report.unlogged > 0 && <CrmNotice tone="warning" title={`${count(report.unlogged, 'email')} went out without being written down`}>They reached the coach, but the coach’s history may not show them.</CrmNotice>}
        <SendReportList report={report} />
      </CrmDialog>
    );
  }

  const checking = blockedList.loading && !blockedList.data;
  // Helm checks the list again as it sends. Nothing checks it in Gmail.
  const unchecked = bcc && blockedList.error !== null;
  return (
    <CrmDialog
      title="Email coaches"
      note={checking ? undefined : now.length < to.length ? `Goes to ${now.length} of ${count(to.length, 'coach', 'coaches')} today.` : `Goes to ${count(to.length, 'coach', 'coaches')}.`}
      width="xl"
      onClose={onClose}
      locked={running !== null}
      unsaved={!!(message.subject.trim() || message.body.trim())}
      footer={
        running !== null ? (
          <div className="flex w-full items-center gap-4">
            <p role="status" className="shrink-0 crm-text tabular-nums">{bcc ? 'Writing it down' : `Sending ${running} of ${(direct ? now : to).length}`}</p>
            <progress className="crm-progress" value={bcc ? undefined : running} max={(direct ? now : to).length} aria-label="Sending" />
            {!bcc && <Button variant="ghost" onClick={() => { stop.current = true; }} className={CRM_SECONDARY_ACTION_CLASS}>Stop</Button>}
          </div>
        ) : opened ? (
          <>
            <p role="status" className="crm-text">Did you send it in Gmail?</p>
            <Button variant="ghost" onClick={() => setOpened(false)} className={CRM_SECONDARY_ACTION_CLASS}>Not yet</Button>
            <Button variant="primary" onClick={() => void markSent()} className={CRM_PRIMARY_ACTION_CLASS}>Yes, it’s sent</Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={onClose} className={CRM_SECONDARY_ACTION_CLASS}>Cancel</Button>
            {checking || unchecked || to.length === 0 || !bcc ? (
              <Button variant="primary" disabled={checking || unchecked || helmIsOff || room === 0 || to.length === 0} onClick={() => void send()} className={CRM_PRIMARY_ACTION_CLASS}>
                {checking ? 'Checking who unsubscribed' : `${bcc ? 'Open Gmail for' : 'Send to'} ${count(now.length || to.length, 'coach', 'coaches')}`}
              </Button>
            ) : (
              // A real link: a browser can refuse a window that a script opens.
              <Button asChild variant="primary" className={CRM_PRIMARY_ACTION_CLASS}>
                <a href={tooLong ? buildGmailComposeUrl({ subject: same.subject, body: '' }) : link} target="_blank" rel="noopener noreferrer" onClick={openGmail}>Open Gmail for {count(to.length, 'coach', 'coaches')}</a>
              </Button>
            )}
          </>
        )
      }
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <fieldset disabled={running !== null} className="min-w-0 space-y-4">
          <section aria-label="Who gets it">
            <p className="crm-label">To</p>
            <p className="crm-text">{to.length > 0 ? names(to) : 'Nobody yet'}</p>
            {to.length > 1 && <Button variant="ghost" aria-expanded={showAll} onClick={() => setShowAll((v) => !v)} className="crm-plain">{showAll ? 'Hide the list' : bcc ? `Show all ${to.length}` : 'Show how each one starts'}</Button>}
            {showAll && to.length > 1 && (
              <Fold rows={to} first={12}>
                {(shown) => (
                  <ul className="crm-rows crm-rows--under crm-rows--flush">
                    {shown.map((c) => (
                      <li key={c.id} className="flex items-baseline gap-3 py-2">
                        <span className="min-w-0 flex-1"><span className="crm-row-name">{c.name}</span><span className="crm-row-line">{c.school}</span></span>
                        {!bcc && <span className="max-w-[55%] truncate text-right crm-card__note">{(own.has(c.id) ? greetingIn({ ...own.get(c.id)!, format }) : greets)(c)}</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </Fold>
            )}
            <ul className="mt-1 space-y-0.5 crm-card__note">
              {blocked.length > 0 && <li>{names(blocked)} {blocked.length === 1 ? 'is' : 'are'} left out: unsubscribed, bounced or marked us as spam.</li>}
              {noEmail.length > 0 && <li>{names(noEmail)} {noEmail.length === 1 ? 'has' : 'have'} no email address.</li>}
              {twice.length > 0 && <li>{names(twice)} {twice.length === 1 ? 'shares' : 'share'} an address with someone here, so it goes there once.</li>}
              {notMain.length > 0 && <li>{names(notMain)} {notMain.length === 1 ? 'isn’t' : 'aren’t'} the main contact at their school.</li>}
            </ul>
            {!explicit && !sorted && hasMain && <CrmCheck label="Main contacts only" checked={mainOnly} onChange={setMainOnly} />}
            {blockedList.error && (
              <CrmNotice tone="warning" title="Couldn’t read the do-not-email list" action={<Button variant="ghost" onClick={blockedList.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>
                {bcc ? 'Gmail would send to people who unsubscribed, so it waits for the list.' : 'It’s checked again as each email goes, so nobody on it gets this.'}
              </CrmNotice>
            )}
          </section>

          <CrmSegmented
            label="How it goes out"
            value={via}
            options={[{ id: 'helm', label: 'From Helm' }, { id: 'gmail', label: 'From your Gmail' }]}
            onChange={(next) => { setVia(next); if (next === 'gmail' && !gmail.data?.configured) setOwn(new Map()); setError(null); setOpened(false); }}
          />
          <p className="-mt-2 crm-card__note">
            {via === 'helm' ? 'Each coach gets their own email, with their own name on it, and you see who opens it. Up to 500 a day.'
              : direct ? `Each coach gets their own email from your Gmail, a few seconds apart. ${gmail.data?.dailyCap ? `${room} more can go today.` : ''}`
              : 'Opens one email with everyone in BCC, for you to send. Use the admin@helmsportslabs.com account.'}
          </p>
          {helmIsOff && (
            <CrmNotice tone="warning" title="Helm can’t send yet" action={<Button variant="ghost" onClick={() => { onClose(); fix(null); }} className={CRM_SECONDARY_ACTION_CLASS}>Open Settings</Button>}>
              {health.data?.unsubKey ? 'It isn’t connected to Resend.' : 'Every email needs an unsubscribe link, and the key that makes them is missing.'} Settings says how to put it right.
            </CrmNotice>
          )}
          {direct && room < to.length && <CrmNotice title={room === 0 ? 'Gmail is full for the day' : room === 1 ? 'Only the first one goes today' : `The first ${room} go today`}>{room === 0 ? 'Send from Helm, or try again tomorrow.' : 'Send to the rest tomorrow, or send to everyone from Helm.'}</CrmNotice>}

          <div className={cn('grid grid-cols-1 gap-3', via === 'helm' && 'sm:grid-cols-2')}>
            <CrmField label="Start from" htmlFor="mail-template">
              <NativeSelect id="mail-template" value={choice} onChange={(e) => startFrom(e.target.value)}>
                <option value="">A blank email</option>
                <TemplateOptions templates={templates.data} />
                <ReadyOptions />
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

          <CrmField label={mine ? `Subject for ${reader.name}` : 'Subject'} htmlFor="mail-subject"><Input id="mail-subject" value={draft.subject} onChange={(e) => write({ subject: e.target.value })} /></CrmField>
          {designed && <CrmSegmented kind="choice" label="Change the email by" value={view} options={[{ id: 'words', label: 'Words' }, { id: 'code', label: 'Code' }]} onChange={setView} />}
          {designed && view === 'words' ? <WordsEditor key={`${round} ${mine ? reader.id : ''}`} html={draft.body} onChange={(body) => write({ body })} /> : (
            <CrmField label={`${designed ? 'Code' : 'Message'}${mine ? ` for ${reader.name}` : ''}`} htmlFor="mail-body">
              <Textarea id="mail-body" ref={bodyRef} rows={10} value={draft.body} onChange={(e) => write({ body: e.target.value })} className="resize-y" />
            </CrmField>
          )}
          {!bcc ? (
            <>
              {!(designed && view === 'words') && <DetailKeys used={tokensIn(`${draft.subject} ${draft.body}`)} onInsert={insert} />}
              <div className="flex flex-wrap gap-2">
                {reader && to.length > 1 && (mine
                  ? <Button variant="ghost" onClick={notTheirOwn} className={CRM_SECONDARY_ACTION_CLASS}>Send {reader.name} the same as the rest</Button>
                  : <Button variant="ghost" disabled={!message.body.trim()} onClick={() => setOwn(new Map(own).set(reader.id, message))} className={CRM_SECONDARY_ACTION_CLASS}>Change it for {reader.name} only</Button>)}
                <Button variant="ghost" disabled={!message.body.trim()} onClick={() => setSaving(true)} className={CRM_TERTIARY_ACTION_CLASS}>Save as a template</Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button variant="ghost" disabled={unchecked || checking || to.length === 0} onClick={() => void copy(to.map((c) => c.email!).join(', '), 'Addresses copied')} className={CRM_SECONDARY_ACTION_CLASS}>Copy the addresses</Button>
              <Button variant="ghost" disabled={!message.body.trim()} onClick={() => void copy(same.text, 'Message copied')} className={CRM_SECONDARY_ACTION_CLASS}>Copy the message</Button>
            </div>
          )}
          {bcc && tooLong && <CrmNotice title="Too much for Gmail’s window">It opens with the subject only. Copy the addresses into BCC and the message under it.</CrmNotice>}
          {unfilled.length > 0 && (
            <CrmNotice
              tone="warning"
              title="Gmail sends these exactly as written"
              action={withOtherwise(unfilled, message.subject + message.body) !== message.subject + message.body && (
                <Button variant="ghost" onClick={() => write({ subject: withOtherwise(unfilled, message.subject), body: withOtherwise(unfilled, message.body) })} className={CRM_SECONDARY_ACTION_CLASS}>Use general words</Button>
              )}
            >
              {unfilled.map((t) => `{${t}}`).join(', ')}. Everyone gets the same email there. From Helm, each coach gets their own.
            </CrmNotice>
          )}
          {error && <CrmNotice tone="danger" title={opened ? 'Not written down' : 'Not sent'}>{error}</CrmNotice>}
        </fieldset>

        <div className="min-w-0 space-y-5">
          <section aria-label="Preview">
            <div className="flex min-h-9 items-center justify-between gap-2">
              <p className="crm-label mb-0!">{bcc ? 'What everyone reads' : reader ? `What ${reader.name} reads` : 'What a coach reads'}</p>
              {!bcc && to.length > 1 && (
                <div className="flex shrink-0 items-center">
                  <IconButton variant="default" aria-label="Previous coach" disabled={at <= 0} onClick={() => setAt(Math.max(0, Math.min(at, to.length - 1) - 1))} className={CRM_ICON_ACTION_CLASS}><IconChevronLeft size={18} aria-hidden /></IconButton>
                  <span className="crm-card__note tabular-nums">{Math.min(at, to.length - 1) + 1} of {to.length}</span>
                  <IconButton variant="default" aria-label="Next coach" disabled={at >= to.length - 1} onClick={() => setAt(at + 1)} className={CRM_ICON_ACTION_CLASS}><IconChevronRight size={18} aria-hidden /></IconButton>
                </div>
              )}
            </div>
            {bcc ? <EmailPreview words={{ subject: same.subject, body: same.text, format: 'text' }} to={EVERYONE} /> : <EmailPreview words={{ ...draft, format }} to={reader ? recipientOf(reader) : undefined} />}
          </section>
          {(draft.subject.trim() || draft.body.trim()) && <EmailChecks words={{ ...draft, format }} audience={bcc ? undefined : audience} onFix={(fix) => { write(withFix(draft, fix)); setRound((n) => n + 1); }} />}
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
