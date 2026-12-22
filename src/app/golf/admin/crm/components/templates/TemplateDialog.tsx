'use client';

/** Write or change a template, with the email beside it as a coach would read it. */
import { useRef, useState } from 'react';
import { createTemplate, updateTemplate, type CrmEmailTemplate, type TemplateCategory, type TemplateFormat } from '@/app/golf/actions/crm-templates';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import { toast } from '@/components/ui/sonner';
import { Textarea } from '@/components/ui/textarea';
import { DESIGNS } from '@/lib/crm/email-designs';
import { withFix, type Audience, type Fix } from '@/lib/crm/spam-compliance';
import { useEmailKit } from '../email/email-kit';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmSegmented } from '../shell/CrmSegmented';
import { CrmCheck } from '../shell/parts';
import { DetailKeys } from './DetailKeys';
import { EmailChecks } from './EmailChecks';
import { EmailPreview } from './EmailPreview';
import { FORMATS, insertAt, isConversation, MOMENTS, purposeWords, tokensIn } from './template-words';
import { WordsEditor } from './WordsEditor';
import { CrmNotice } from '../shell/CrmNotice';

export type TemplateDraft = Pick<CrmEmailTemplate, 'name' | 'category' | 'subject' | 'body' | 'format' | 'is_default'>;

export const NEW_TEMPLATE: TemplateDraft = { name: '', category: 'cold_outreach', subject: '', body: '', format: 'text', is_default: false };

export function TemplateDialog({ id, initial, fix, putAway = false, audience, onClose, onSaved }: {
  /** Left out for a new one. */
  id?: string;
  initial: TemplateDraft;
  /** Already made when it opens, to look over and save. */
  fix?: Fix;
  /** One that is put away can't be the default. */
  putAway?: boolean;
  /** Everyone it could go to, to say who it would read wrong to. */
  audience?: Audience;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState(() => withFix(initial, fix));
  const { settings } = useEmailKit();
  const [view, setView] = useState<'words' | 'code'>('words');
  /** Counts what replaced the whole email, so the words are read afresh. */
  const [round, setRound] = useState(0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const set = (change: Partial<TemplateDraft>) => setDraft((d) => ({ ...d, ...change }));

  const html = draft.format === 'html';
  const words = html && view === 'words' && draft.body.trim() !== '';
  const startFrom = (designId: string) => {
    const design = DESIGNS.find((d) => d.id === designId);
    if (!design) return;
    set({ format: 'html', body: design.html(settings), subject: draft.subject.trim() ? draft.subject : design.subject });
    setView('words');
    setRound((n) => n + 1);
  };
  const insert = (text: string) => {
    const box = bodyRef.current;
    const next = insertAt(draft.body, text, box?.selectionStart ?? draft.body.length, box?.selectionEnd ?? draft.body.length);
    set({ body: next.text });
    requestAnimationFrame(() => { box?.focus(); box?.setSelectionRange(next.cursor, next.cursor); });
  };

  const save = async () => {
    const missing = [!draft.name.trim() && 'a name', !draft.subject.trim() && 'a subject', !draft.body.trim() && 'a message'].filter(Boolean);
    if (missing.length > 0) {
      setError(`It still needs ${missing.join(' and ')}.`);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const values = { ...draft, name: draft.name.trim(), merge_tags: tokensIn(`${draft.subject} ${draft.body}`) };
      if (id) await updateTemplate(id, values);
      else await createTemplate(values);
      toast.success(id ? 'Template saved' : 'Template added');
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setSaving(false);
    }
  };

  return (
    <CrmDialog
      title={id ? 'Edit template' : 'New template'}
      width="xl"
      onClose={onClose}
      unsaved={JSON.stringify(draft) !== JSON.stringify(initial)}
      onSubmit={() => void save()}
      footer={<CrmDialogKeys onCancel={onClose} save={id ? 'Save' : 'Add template'} busy={saving} />}
    >
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="space-y-4">
          <CrmField label="Name" htmlFor="tpl-name"><Input id="tpl-name" value={draft.name} onChange={(e) => set({ name: e.target.value })} placeholder="First email, fall" /></CrmField>
          <div className="grid grid-cols-2 gap-3">
            <CrmField label="For" htmlFor="tpl-category">
              <NativeSelect id="tpl-category" value={draft.category} onChange={(e) => set({ category: e.target.value as TemplateCategory })}>
                {MOMENTS.map((m) => <optgroup key={m.id} label={m.label}>{m.purposes.map((p) => <option key={p} value={p}>{purposeWords(p)}</option>)}</optgroup>)}
              </NativeSelect>
            </CrmField>
            <CrmField label="Format" htmlFor="tpl-format">
              <NativeSelect id="tpl-format" value={draft.format} onChange={(e) => set({ format: e.target.value as TemplateFormat })} aria-describedby="tpl-format-help">
                {FORMATS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
              </NativeSelect>
            </CrmField>
          </div>
          <p id="tpl-format-help" className="-mt-2 crm-card__note">{FORMATS.find((f) => f.id === draft.format)?.help}</p>
          {!id && !draft.body.trim() && (
            <CrmField label="Start from a design" htmlFor="tpl-design">
              <NativeSelect id="tpl-design" value="" onChange={(e) => startFrom(e.target.value)}>
                <option value="">None, write it here</option>
                {DESIGNS.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </NativeSelect>
            </CrmField>
          )}
          <CrmField label="Subject" htmlFor="tpl-subject"><Input id="tpl-subject" value={draft.subject} onChange={(e) => set({ subject: e.target.value })} placeholder="Golf stats at {school}" /></CrmField>
          {html && draft.body.trim() !== '' && (
            <CrmSegmented kind="choice" label="Change the email by" value={view} options={[{ id: 'words', label: 'Words' }, { id: 'code', label: 'Code' }]} onChange={setView} />
          )}
          {words ? <WordsEditor key={round} html={draft.body} onChange={(body) => set({ body })} /> : (
            <>
              <CrmField label={html ? 'Code' : 'Message'} htmlFor="tpl-body">
                <Textarea id="tpl-body" ref={bodyRef} rows={12} value={draft.body} onChange={(e) => set({ body: e.target.value })} placeholder={html ? '<!doctype html>' : 'Hi {first_name},'} className="resize-y" />
              </CrmField>
              <DetailKeys used={tokensIn(`${draft.subject} ${draft.body}`)} onInsert={insert} />
            </>
          )}
          {!putAway && <CrmCheck label={`Use this one by default for “${purposeWords(draft.category)}”`} checked={draft.is_default} onChange={(on) => set({ is_default: on })} />}
          {error && <CrmNotice tone="danger" title="Not saved">{error}</CrmNotice>}
        </div>
        <div className="space-y-5 lg:sticky lg:top-0 lg:self-start">
          <div>
            <p className="crm-label">What a coach reads</p>
            <EmailPreview words={draft} />
          </div>
          <EmailChecks words={draft} conversation={isConversation(draft.category)} audience={audience} onFix={(next) => { setDraft((d) => withFix(d, next)); setRound((n) => n + 1); }} />
        </div>
      </div>
    </CrmDialog>
  );
}
