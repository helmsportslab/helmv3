'use client';

/** The emails you reuse, and ready-written ones to start from. The open one shows as a coach reads it, and what it led to. */
import { useCallback, useMemo, useState } from 'react';
import { getEmailResults } from '@/app/golf/actions/crm-email-results';
import { deleteTemplate, duplicateTemplate, sendTestTemplate, setDefaultTemplate, type CrmEmailTemplate, type TemplateCategory } from '@/app/golf/actions/crm-templates';
import { SkeletonList } from '@/components/fairway';
import { IconMoreHorizontal, IconPlus } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import type { Words } from '@/lib/crm/compose-email';
import type { EmailResult } from '@/lib/crm/email-results';
import { lintTemplate, type Fix } from '@/lib/crm/spam-compliance';
import { STARTERS, starterWords } from '@/lib/crm/starter-templates';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { daysAgo } from './coaches/coach-words';
import { useEmailKit } from './email/email-kit';
import { readyId } from './email/what-to-write';
import { errorText } from './error-text';
import { MailFrame, PaneHead } from './inbox/MailFrame';
import { share } from './results/numbers';
import { useLoad } from './results/use-load';
import { CoachPicker } from './shell/CoachPicker';
import { CrmConfirm } from './shell/CrmConfirm';
import { CrmDialog, CrmField } from './shell/CrmDialog';
import { CrmNotice } from './shell/CrmNotice';
import { CrmSegmented } from './shell/CrmSegmented';
import { Facts } from './shell/Facts';
import { outreachAudience } from './templates/audience';
import { EmailChecks } from './templates/EmailChecks';
import { EmailPreview } from './templates/EmailPreview';
import { NEW_TEMPLATE, TemplateDialog, type TemplateDraft } from './templates/TemplateDialog';
import { formatWords, isConversation, PURPOSES, purposeWords } from './templates/template-words';

interface Row {
  /** Its choice in the writing window (what-to-write.ts). */
  id: string;
  name: string;
  line: string;
  category: TemplateCategory;
  words: Words;
  /** Left out for a ready-written one, which can't be changed, only copied. */
  template?: CrmEmailTemplate;
}

const draftOf = ({ name, category, words, template }: Row): TemplateDraft => ({ name, category, ...words, is_default: template?.is_default ?? false });

export function TemplateManager({ start = null, onOpenSettings }: { /** The one to open on. */ start?: string | null; onOpenSettings: () => void }) {
  const { coaches, templates: list, details, settings, write } = useEmailKit();
  const results = useLoad(useCallback(() => getEmailResults(), []));
  const [shelf, setShelf] = useState<'yours' | 'ready'>('yours');
  const [typed, setTyped] = useState('');
  const [chosen, setChosen] = useState<string | null>(start);
  const [open, setOpen] = useState(start !== null);
  const [editing, setEditing] = useState<{ id?: string; draft: TemplateDraft; fix?: Fix } | null>(null);
  const [deleting, setDeleting] = useState<CrmEmailTemplate | null>(null);
  const [using, setUsing] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const audience = useMemo(() => outreachAudience(coaches), [coaches]);

  const rows = useMemo<Row[]>(
    () => shelf === 'ready'
      ? STARTERS.map((s) => ({ id: readyId(s), name: s.name, line: s.when, category: s.category, words: starterWords(s, settings) }))
      : (list.data ?? []).map((t) => ({ id: t.id, name: t.name, line: t.subject, category: t.category, words: { subject: t.subject, body: t.body, format: t.format }, template: t })),
    [shelf, list.data, settings],
  );
  const groups = useMemo(() => {
    const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
    const some = rows.filter((r) => { const all = `${r.name} ${r.words.subject} ${r.words.body}`.toLowerCase(); return words.every((w) => all.includes(w)); });
    const known = PURPOSES.map((p) => p.id as string);
    const order = [...known, ...new Set(some.map((r) => r.category as string).filter((c) => !known.includes(c)))];
    return order.map((id) => ({ id, rows: some.filter((r) => r.category === id) })).filter((g) => g.rows.length > 0);
  }, [rows, typed]);
  /** What each of yours still needs. An address nobody has saved is one job in Settings, said above the list. */
  const toFix = useMemo(
    () => new Map(rows.filter((r) => r.template).map((r) => [
      r.id,
      lintTemplate({ ...r.words, conversation: isConversation(r.category), postalAddress: settings.postalAddress, audience })
        .checks.filter((c) => c.level === 'fail' && (c.id !== 'address' || settings.postalAddress !== '')).length,
    ])),
    [rows, settings.postalAddress, audience],
  );
  const found = groups.flatMap((g) => g.rows).find((r) => r.id === chosen);
  const shown = found ?? groups[0]?.rows[0];
  const template = shown?.template;
  const result = template && results.data?.find((r) => r.template_id === template.id);

  const run = async (work: () => Promise<string>, failed: string) => {
    setBusy(true);
    try {
      toast.success(await work());
      list.reload();
    } catch (err) {
      toast.error(failed, errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const test = (t: CrmEmailTemplate) => run(async () => {
    const sent = await sendTestTemplate({ id: t.id });
    if (!sent.ok) throw new Error(sent.error);
    return `Test sent to ${sent.to}`;
  }, 'The test wasn’t sent');

  if (list.error && !list.data) {
    return <CrmNotice tone="danger" title="Couldn’t load the templates" action={<Button variant="ghost" onClick={list.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{list.error}</CrmNotice>;
  }
  if (!list.data) return <SkeletonList rows={5} label="Loading the templates" />;

  return (
    <div className="space-y-4">
      {details.data && !settings.postalAddress && (
        <div className="crm-inbox-tools">
          <CrmNotice title="Save your postal address once" action={<Button variant="ghost" onClick={onOpenSettings} className={CRM_SECONDARY_ACTION_CLASS}>Open Settings</Button>}>
            The law asks for it in every sales email. Then it goes into the ready-written ones by itself, and into yours with one press.
          </CrmNotice>
        </div>
      )}
      <div className="crm-inbox-tools flex flex-wrap items-center justify-between gap-3">
        <CrmSegmented
          label="Templates"
          value={shelf}
          options={[{ id: 'yours', label: 'Yours' }, { id: 'ready', label: 'Ready-written' }]}
          onChange={(next) => { setShelf(next); setChosen(null); setOpen(false); }}
        />
        <Button variant="primary" onClick={() => setEditing({ draft: NEW_TEMPLATE })} className={CRM_PRIMARY_ACTION_CLASS}>
          <IconPlus size={16} aria-hidden /> New template
        </Button>
      </div>
      <MailFrame
        label="Templates"
        title={shown?.name ?? ''}
        onClose={() => setOpen(false)}
        open={open && found !== undefined}
        list={
          <>
            <div className="crm-mail__tools">
              <Input type="search" aria-label="Search templates" placeholder="Search templates" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
            {groups.length === 0 && (
              <p className="crm-card__empty pt-3!">{typed.trim() ? 'Nothing matches.' : 'You have no templates yet. Write one, or copy a ready-written one.'}</p>
            )}
            {groups.map((g) => (
              <section key={g.id} aria-label={purposeWords(g.id)}>
                <h3 className="crm-label mb-0! px-[18px] pt-3">{purposeWords(g.id)}</h3>
                <ul>
                  {g.rows.map((r) => {
                    const fixes = toFix.get(r.id) ?? 0;
                    return (
                      <li key={r.id}>
                        <Button variant="ghost" aria-current={r === shown || undefined} onClick={() => { setChosen(r.id); setOpen(true); }} className="crm-mailrow crm-mailrow--short">
                          <span className="min-w-0 flex-1">
                            <span className="flex items-baseline gap-2">
                              <span className="crm-row-name flex-1">{r.name}</span>
                              {fixes > 0 ? <span className="crm-row-when crm-late">{fixes} to fix</span> : r.template?.is_default && <span className="crm-row-when">Usual one</span>}
                            </span>
                            <span className="crm-row-line">{r.line}</span>
                          </span>
                        </Button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </>
        }
        pane={!shown ? <p className="crm-card__empty pt-4!">Pick a template to read it.</p> : (
          <article key={shown.id}>
            <PaneHead
              name={shown.name}
              avatar={false}
              line={template
                ? `${formatWords(template.format)}, ${result?.last_sent_at || template.last_used_at ? `last sent ${daysAgo(result?.last_sent_at ?? template.last_used_at).toLowerCase()}` : 'never sent'}`
                : shown.line}
            >
              <Button variant="ghost" disabled={busy} onClick={() => setUsing(shown)} className={CRM_SECONDARY_ACTION_CLASS}>Write to a coach</Button>
              {template
                ? <Button variant="ghost" disabled={busy} onClick={() => setEditing({ id: template.id, draft: draftOf(shown) })} className={CRM_SECONDARY_ACTION_CLASS}>Edit</Button>
                : <Button variant="ghost" onClick={() => setEditing({ draft: draftOf(shown) })} className={CRM_SECONDARY_ACTION_CLASS}>Add to yours</Button>}
              {template && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton variant="default" disabled={busy} aria-label={`More for ${template.name}`} className={CRM_ICON_ACTION_CLASS}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="crm-menu">
                    <DropdownMenuItem onSelect={() => void test(template)}>Send me a test</DropdownMenuItem>
                    {!template.is_default && (
                      <DropdownMenuItem onSelect={() => void run(async () => { await setDefaultTemplate(template.id, template.category); return `Now the usual one for ${purposeWords(template.category).toLowerCase()}`; }, 'That didn’t save')}>Make it the usual one</DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => void run(async () => { await duplicateTemplate(template.id); return 'Copy added'; }, 'Couldn’t copy it')}>Duplicate</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setDeleting(template)} className="text-fw-danger-ink">Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </PaneHead>
            <div className="crm-mail__body">
              {result && <WhatItLedTo result={result} />}
              {template && results.error && (
                <CrmNotice tone="warning" title="Couldn’t load what it led to" action={<Button variant="ghost" onClick={results.reload} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{results.error}</CrmNotice>
              )}
              <EmailPreview words={shown.words} />
              <EmailChecks
                words={shown.words}
                conversation={isConversation(shown.category)}
                audience={audience}
                onFix={template && ((fix) => setEditing({ id: template.id, draft: draftOf(shown), fix }))}
              />
            </div>
          </article>
        )}
      />
      {using && (
        <CrmDialog title="Who is it for?" note={`Opens “${using.name}” with their details filled in, to change before it goes.`} onClose={() => setUsing(null)}>
          <CrmField label="Coach" htmlFor="use-coach">
            <CoachPicker id="use-coach" coaches={coaches.filter((c) => c.email)} onPick={(c) => { setUsing(null); write({ coachId: c.id, start: using.id }); }} />
          </CrmField>
        </CrmDialog>
      )}
      {editing && (
        <TemplateDialog
          id={editing.id}
          initial={editing.draft}
          fix={editing.fix}
          audience={audience}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); setShelf('yours'); list.reload(); }}
        />
      )}
      {deleting && (
        <CrmConfirm
          title={`Delete “${deleting.name}”?`}
          note="Emails already sent with it stay in every coach’s history."
          confirm="Delete"
          busy={busy}
          onClose={() => setDeleting(null)}
          onConfirm={() => void run(async () => { await deleteTemplate(deleting.id); setDeleting(null); setOpen(false); return 'Template deleted'; }, 'Couldn’t delete it')}
        />
      )}
    </div>
  );
}

function WhatItLedTo({ result }: { result: EmailResult }) {
  const { sent, tracked, delivered, bounced, opens_reported, opened, clicked, visited, answered } = result;
  return (
    <Facts
      facts={[
        { label: 'Sent', value: sent.toLocaleString(), note: bounced > 0 && `${bounced.toLocaleString()} bounced` },
        tracked === 0 ? { label: 'Opened', value: '–', note: 'Gmail doesn’t say' }
          : opens_reported ? { label: 'Opened', value: share(opened, delivered), note: `${opened.toLocaleString()} people, ${clicked.toLocaleString()} clicked` }
          : { label: 'Clicked', value: share(clicked, delivered), note: `${clicked.toLocaleString()} people. Opens weren’t reported` },
        { label: 'Toured', value: visited.toLocaleString(), note: 'the demo' },
        { label: 'Answered', value: answered.toLocaleString(), note: 'or asked for a demo' },
      ]}
    />
  );
}
