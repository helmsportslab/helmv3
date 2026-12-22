'use client';

/** The emails you reuse: the list, and the open one as a coach would read it. */
import { useCallback, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { deleteTemplate, duplicateTemplate, listTemplates, sendTestTemplate, setDefaultTemplate, type CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import { SkeletonList } from '@/components/fairway';
import { IconMoreHorizontal, IconPlus } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import { CRM_ICON_ACTION_CLASS, CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { errorText } from './error-text';
import { MailFrame, PaneHead } from './inbox/MailFrame';
import { count } from './results/numbers';
import { useLoad } from './results/use-load';
import { CrmConfirm } from './shell/CrmConfirm';
import { CrmCard } from './shell/parts';
import { EmailChecks } from './templates/EmailChecks';
import { EmailPreview } from './templates/EmailPreview';
import { NEW_TEMPLATE, TemplateDialog, type TemplateDraft } from './templates/TemplateDialog';
import { formatWords, PURPOSES, purposeWords } from './templates/template-words';
import { CrmNotice } from './shell/CrmNotice';

export function TemplateManager() {
  const list = useLoad(useCallback(() => listTemplates(), []));
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<{ id?: string; draft: TemplateDraft } | null>(null);
  const [deleting, setDeleting] = useState<CrmEmailTemplate | null>(null);
  const [busy, setBusy] = useState(false);

  const templates = useMemo(() => list.data ?? [], [list.data]);
  const groups = useMemo(() => {
    const known = PURPOSES.map((p) => p.id as string);
    const order = [...known, ...new Set(templates.map((t) => t.category as string).filter((c) => !known.includes(c)))];
    return order.map((id) => ({ id, rows: templates.filter((t) => t.category === id) })).filter((g) => g.rows.length > 0);
  }, [templates]);
  const found = templates.find((t) => t.id === chosen);
  const shown = found ?? groups[0]?.rows[0];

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

  const add = (
    <Button variant="primary" onClick={() => setEditing({ draft: NEW_TEMPLATE })} className={CRM_PRIMARY_ACTION_CLASS}>
      <IconPlus size={16} aria-hidden /> New template
    </Button>
  );
  return (
    <div className="space-y-4">
      <div className="crm-inbox-tools flex items-center justify-between gap-3">
        <p className="crm-sub">{count(templates.length, 'template')}</p>
        {templates.length > 0 && add}
      </div>
      {!shown ? (
        <CrmCard title="No templates yet" note="Write an email once, and send it to any coach with their own name and school filled in.">
          <div className="px-4 pb-4 pt-1">{add}</div>
        </CrmCard>
      ) : (
        <MailFrame
          label="Templates"
          title={shown.name}
          onClose={() => setOpen(false)}
          open={open && found !== undefined}
          list={groups.map((g) => (
            <section key={g.id} aria-label={purposeWords(g.id)}>
              <h3 className="crm-label mb-0 px-[18px] pt-3">{purposeWords(g.id)}</h3>
              <ul>
                {g.rows.map((t) => (
                  <li key={t.id}>
                    <Button variant="ghost" aria-current={t === shown || undefined} onClick={() => { setChosen(t.id); setOpen(true); }} className="crm-mailrow crm-mailrow--short">
                      <span className="min-w-0 flex-1">
                        <span className="flex items-baseline gap-2">
                          <span className="crm-row-name flex-1">{t.name}</span>
                          {t.is_default && <span className="crm-row-when">Usual one</span>}
                        </span>
                        <span className="crm-row-line">{t.subject}</span>
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          pane={
            <article>
              <PaneHead
                name={shown.name}
                avatar={false}
                line={[formatWords(shown.format), shown.usage_count > 0 ? `sent ${shown.usage_count === 1 ? 'once' : `${shown.usage_count.toLocaleString()} times`}${shown.last_used_at ? `, last on ${format(new Date(shown.last_used_at), 'MMM d')}` : ''}` : 'never sent'].join(', ')}
              >
                <Button variant="ghost" disabled={busy} onClick={() => void test(shown)} className={CRM_SECONDARY_ACTION_CLASS}>Send me a test</Button>
                <Button variant="ghost" disabled={busy} onClick={() => setEditing({ id: shown.id, draft: { name: shown.name, category: shown.category, subject: shown.subject, body: shown.body, format: shown.format, is_default: shown.is_default } })} className={CRM_SECONDARY_ACTION_CLASS}>Edit</Button>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton variant="default" disabled={busy} aria-label={`More for ${shown.name}`} className={CRM_ICON_ACTION_CLASS}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="crm-menu">
                    {!shown.is_default && (
                      <DropdownMenuItem onSelect={() => void run(async () => { await setDefaultTemplate(shown.id, shown.category); return `Now the usual one for ${purposeWords(shown.category).toLowerCase()}`; }, 'That didn’t save')}>Make it the usual one</DropdownMenuItem>
                    )}
                    <DropdownMenuItem onSelect={() => void run(async () => { await duplicateTemplate(shown.id); return 'Copy added'; }, 'Couldn’t copy it')}>Duplicate</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setDeleting(shown)} className="text-fw-danger-ink">Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </PaneHead>
              <div className="crm-mail__body">
                <EmailPreview subject={shown.subject} body={shown.body} format={shown.format} />
                <EmailChecks subject={shown.subject} body={shown.body} format={shown.format} />
              </div>
            </article>
          }
        />
      )}
      {editing && <TemplateDialog id={editing.id} initial={editing.draft} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }} />}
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
