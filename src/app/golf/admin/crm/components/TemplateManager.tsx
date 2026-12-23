'use client';

/**
 * One shelf of emails, by the moment you need them: yours first, then the ready-written ones. The open one shows as a
 * coach reads it, with what it led to. The ones put away are folded at the end.
 */
import { useCallback, useMemo, useState } from 'react';
import { getEmailResults } from '@/app/golf/actions/crm-email-results';
import { deleteTemplate, duplicateTemplate, putTemplateAway, sendTestTemplate, setDefaultTemplate, type CrmEmailTemplate, type TemplateCategory } from '@/app/golf/actions/crm-templates';
import { SkeletonList } from '@/components/fairway';
import { IconChevronDown, IconMoreHorizontal, IconPlus } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Input } from '@/components/ui/input';
import { toast } from '@/components/ui/sonner';
import type { Words } from '@/lib/crm/compose-email';
import { DESIGNS } from '@/lib/crm/email-designs';
import type { EmailResult } from '@/lib/crm/email-results';
import { lintTemplate, type Fix } from '@/lib/crm/spam-compliance';
import { STARTERS, starterWords } from '@/lib/crm/starter-templates';
import { cn } from '@/lib/utils';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { daysAgo } from './coaches/coach-words';
import { useEmailKit } from './email/email-kit';
import { choiceIsTalk, designId, readyId, wordsFor } from './email/what-to-write';
import { errorText } from './error-text';
import { MailFrame, PaneHead } from './inbox/MailFrame';
import { share } from './results/numbers';
import { useLoad } from './results/use-load';
import { CoachPicker } from './shell/CoachPicker';
import { CrmConfirm } from './shell/CrmConfirm';
import { CrmDialog, CrmField } from './shell/CrmDialog';
import { CrmNotice } from './shell/CrmNotice';
import { Facts } from './shell/Facts';
import { outreachAudience } from './templates/audience';
import { EmailChecks } from './templates/EmailChecks';
import { EmailPreview } from './templates/EmailPreview';
import { NEW_TEMPLATE, TemplateDialog, type TemplateDraft } from './templates/TemplateDialog';
import { formatWords, MOMENTS, purposeWords } from './templates/template-words';

interface Row {
  /** Its choice in the writing window (what-to-write.ts). */
  id: string;
  name: string;
  line: string;
  category: TemplateCategory;
  words: Words;
  /** Left out for one of ours, which can't be changed, only copied. */
  template?: CrmEmailTemplate;
  /** What ours is called in the list. */
  ours?: 'Ready-written' | 'Designed';
}

const draftOf = ({ name, category, words, template }: Row): TemplateDraft => ({ name, category, ...words, is_default: template?.is_default ?? false });

export function TemplateManager({ start = null, onOpenSettings }: { /** The one to open on. */ start?: string | null; onOpenSettings: () => void }) {
  const { coaches, templates: list, putAway = [], details, settings, write, writeMany } = useEmailKit();
  const results = useLoad(useCallback(() => getEmailResults(), []));
  const [away, setAway] = useState(() => putAway.some((t) => t.id === start));
  const [typed, setTyped] = useState('');
  const [chosen, setChosen] = useState<string | null>(start);
  const [open, setOpen] = useState(start !== null);
  const [editing, setEditing] = useState<{ id?: string; draft: TemplateDraft; fix?: Fix } | null>(null);
  const [deleting, setDeleting] = useState<CrmEmailTemplate | null>(null);
  const [using, setUsing] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const audience = useMemo(() => outreachAudience(coaches), [coaches]);

  const rows = useMemo<Row[]>(
    () => [
      ...[...(list.data ?? []), ...putAway].map((t) => ({ id: t.id, name: t.name, line: t.subject, category: t.category, words: { subject: t.subject, body: t.body, format: t.format }, template: t })),
      ...STARTERS.map((s) => ({ id: readyId(s), name: s.name, line: s.when, category: s.category, words: starterWords(s, settings), ours: 'Ready-written' as const })),
      ...DESIGNS.map((d) => ({ id: designId(d), name: d.name, line: d.when, category: d.category, words: wordsFor(designId(d), [], settings), ours: 'Designed' as const })),
    ],
    [list.data, putAway, settings],
  );
  const { groups, stored } = useMemo(() => {
    const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
    const some = rows.filter((r) => { const all = `${r.name} ${r.words.subject} ${r.words.body}`.toLowerCase(); return words.every((w) => all.includes(w)); });
    const known = new Set<string>(MOMENTS.flatMap((m) => m.purposes));
    const inUse = some.filter((r) => !r.template?.archived_at);
    return {
      stored: some.filter((r) => r.template?.archived_at),
      groups: MOMENTS
        .map((m) => ({ ...m, rows: inUse.filter((r) => m.purposes.includes(r.category) || (m.id === 'other' && !known.has(r.category))) }))
        .filter((g) => g.rows.length > 0),
    };
  }, [rows, typed]);
  /** What each of yours still needs. An address nobody has saved is one job in Settings, said above the list. */
  const toFix = useMemo(
    () => new Map(rows.filter((r) => r.template && !r.template.archived_at).map((r) => [
      r.id,
      lintTemplate({ ...r.words, conversation: choiceIsTalk(r.id, [r.template!]), postalAddress: settings.postalAddress, audience })
        .checks.filter((c) => c.level === 'fail' && (c.id !== 'address' || settings.postalAddress !== '')).length,
    ])),
    [rows, settings.postalAddress, audience],
  );
  const found = [...groups.flatMap((g) => g.rows), ...stored].find((r) => r.id === chosen);
  const shown = found ?? groups[0]?.rows[0];
  const template = shown?.template;
  const resultOf = (r: Row | undefined) => (r?.template ? results.data?.find((x) => x.template_id === r.template!.id) : undefined);
  const result = resultOf(shown);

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

  const move = (t: CrmEmailTemplate, off: boolean) => run(async () => {
    const saved = await putTemplateAway(t.id, off);
    if ('error' in saved) throw new Error(saved.error);
    if (off) setChosen(null);
    return off ? `“${t.name}” is put away` : `“${t.name}” is back`;
  }, off ? 'It wasn’t put away' : 'It wasn’t brought back');

  const row = (r: Row) => {
    const fixes = toFix.get(r.id) ?? 0;
    const sent = resultOf(r);
    return (
      <li key={r.id}>
        <Button variant="ghost" aria-current={r === shown || undefined} onClick={() => { setChosen(r.id); setOpen(true); }} className="crm-mailrow crm-mailrow--short">
          <span className="min-w-0 flex-1">
            <span className="flex items-baseline gap-2">
              <span className="crm-row-name flex-1">{r.name}</span>
              {fixes > 0 ? <span className="crm-row-when crm-late">{fixes} to fix</span>
                : r.template?.is_default ? <span className="crm-row-when">Usual one</span>
                : r.ours && <span className="crm-row-when">{r.ours}</span>}
            </span>
            <span className="crm-row-line">{sent && sent.sent > 0 ? ledTo(sent) : r.line}</span>
          </span>
        </Button>
      </li>
    );
  };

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
      <MailFrame
        label="Templates"
        title={shown?.name ?? ''}
        onClose={() => setOpen(false)}
        open={open && found !== undefined}
        list={
          <>
            <div className="crm-mail__tools">
              <div className="flex min-w-0 flex-1 items-center gap-2">
                <Input type="search" aria-label="Search templates" placeholder="Search" value={typed} onChange={(e) => setTyped(e.target.value)} />
                <Button variant="primary" onClick={() => setEditing({ draft: NEW_TEMPLATE })} className={cn(CRM_PRIMARY_ACTION_CLASS, 'shrink-0')}>
                  <IconPlus size={16} aria-hidden /> New
                </Button>
              </div>
            </div>
            {groups.length === 0 && stored.length === 0 && <p className="crm-card__empty pt-3!">Nothing matches.</p>}
            {groups.map((g) => (
              <section key={g.id} aria-label={g.label}>
                <h3 className="crm-label mb-0! px-[18px] pt-3">{g.label}</h3>
                <ul>{g.rows.map(row)}</ul>
              </section>
            ))}
            {stored.length > 0 && (
              <section aria-label="Put away" className="mt-3">
                <Button variant="ghost" aria-expanded={away || typed.trim() !== ''} onClick={() => setAway((v) => !v)} className="crm-more">
                  <span className="flex-1 text-left">Put away, {stored.length}</span>
                  <IconChevronDown size={16} aria-hidden className={cn('transition-transform', (away || typed.trim()) && 'rotate-180')} />
                </Button>
                {(away || typed.trim() !== '') && <ul>{stored.map(row)}</ul>}
              </section>
            )}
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
              {template?.archived_at
                ? <Button variant="ghost" disabled={busy} onClick={() => void move(template, false)} className={CRM_SECONDARY_ACTION_CLASS}>Bring back</Button>
                : (
                  <>
                    {writeMany && <Button variant="ghost" disabled={busy} onClick={() => writeMany(shown.id)} className={CRM_SECONDARY_ACTION_CLASS}>Write to many</Button>}
                    <Button variant="ghost" disabled={busy} onClick={() => setUsing(shown)} className={CRM_SECONDARY_ACTION_CLASS}>Write to a coach</Button>
                  </>
                )}
              {template
                ? <Button variant="ghost" disabled={busy} onClick={() => setEditing({ id: template.id, draft: draftOf(shown) })} className={CRM_SECONDARY_ACTION_CLASS}>Edit</Button>
                : <Button variant="ghost" onClick={() => setEditing({ draft: draftOf(shown) })} className={CRM_SECONDARY_ACTION_CLASS}>Copy and edit</Button>}
              {template && (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton variant="default" disabled={busy} aria-label={`More for ${template.name}`} className={CRM_ICON_ACTION_CLASS}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="crm-menu">
                    <DropdownMenuItem onSelect={() => void test(template)}>Send me a test</DropdownMenuItem>
                    {!template.is_default && !template.archived_at && (
                      <DropdownMenuItem onSelect={() => void run(async () => { await setDefaultTemplate(template.id, template.category); return `Now the default for “${purposeWords(template.category)}”`; }, 'That didn’t save')}>Use it by default</DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => void run(async () => { await duplicateTemplate(template.id); return 'Copy added'; }, 'Couldn’t copy it')}>Duplicate</DropdownMenuItem>
                    {!template.archived_at && <DropdownMenuItem onSelect={() => void move(template, true)}>Put away</DropdownMenuItem>}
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
                conversation={choiceIsTalk(shown.id, template ? [template] : [])}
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
          putAway={putAway.some((t) => t.id === editing.id)}
          audience={audience}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); list.reload(); }}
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

/** What it led to, in a line. The strongest sign first; an open says the least. */
function ledTo({ sent, delivered, opens_reported, opened, visited, answered }: EmailResult): string {
  return [
    `${sent.toLocaleString()} sent`,
    answered > 0 && `${answered.toLocaleString()} answered`,
    visited > 0 && `${visited.toLocaleString()} toured`,
    opens_reported && delivered > 0 && `${share(opened, delivered)} opened`,
  ].filter(Boolean).join(', ');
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
