'use client';

/** One rule, written as a sentence: when this happens, if this is true, do that. */
import { useState } from 'react';
import { createAutomation, updateAutomation } from '@/app/golf/actions/crm-automations';
import type { CrmSequence } from '@/app/golf/actions/crm-sequences';
import { IconX } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/select';
import type { CrmAutomation, CrmAutomationAction, CrmAutomationCondition, CrmAutomationConditionOp, CrmAutomationTrigger } from '@/lib/crm/automations-engine';
import { CRM_ICON_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmCheck } from '../shell/parts';
import { ACTION_KINDS, TRIGGER_EVENTS } from './AutomationsSeed';
import { fieldOf, OPS, opsFor, parseValue, RULE_FIELDS, ruleWords, STAGES, takesMany, takesValue, valueText } from './automation-words';

type Condition = { field: string; op: CrmAutomationConditionOp; text: string };

export function AutomationEditor({ automation, sequences, onClose, onSaved }: {
  /** Left out for a new one. */
  automation?: CrmAutomation;
  sequences: readonly CrmSequence[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(automation?.name ?? '');
  const [note, setNote] = useState(automation?.description ?? '');
  const [trigger, setTrigger] = useState<CrmAutomationTrigger>(automation?.trigger_event ?? 'email.opened');
  const [active, setActive] = useState(automation?.is_active ?? true);
  const [priority, setPriority] = useState(String(automation?.priority ?? 100));
  const [conditions, setConditions] = useState<Condition[]>(() => (automation?.conditions ?? []).map((c) => ({ field: c.field, op: c.op, text: valueText(c.value) })));
  const [actions, setActions] = useState<CrmAutomationAction[]>(automation?.actions.length ? automation.actions : [{ kind: 'set_coach_status', params: { value: '' } }]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const rule = {
    trigger_event: trigger,
    conditions: conditions.map(({ field, op, text }): CrmAutomationCondition => (takesValue(op) ? { field, op, value: parseValue(field, op, text) } : { field, op })),
    actions,
  };
  const setCondition = (at: number, change: Partial<Condition>) => setConditions((all) => all.map((c, i) => (i === at ? { ...c, ...change } : c)));
  const setAction = (at: number, next: CrmAutomationAction) => setActions((all) => all.map((a, i) => (i === at ? next : a)));
  const paramOf = (a: CrmAutomationAction) => ACTION_KINDS.find((k) => k.value === a.kind)?.paramKey ?? 'value';

  const save = async () => {
    if (conditions.some((c) => takesValue(c.op) && !c.text.trim())) return setError('One of the “if” lines has nothing to compare with.');
    if (actions.some((a) => !valueText(a.params?.[paramOf(a)]).trim())) return setError('One of the “do this” lines isn’t filled in.');
    setBusy(true);
    setError(null);
    try {
      const values = { name: name.trim(), description: note.trim() || null, ...rule, is_active: active, priority: Number.parseInt(priority, 10) || 0 };
      if (automation) await updateAutomation(automation.id, values);
      else await createAutomation(values);
      onSaved();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
    return undefined;
  };

  return (
    <CrmDialog
      title={automation ? 'Edit automation' : 'New automation'}
      width="lg"
      onClose={onClose}
      onSubmit={() => void save()}
      footer={<CrmDialogKeys onCancel={onClose} save={automation ? 'Save' : 'Create'} busy={busy} disabled={!name.trim()} />}
    >
      <div className="space-y-5">
        <CrmField label="Name" htmlFor="rule-name"><Input id="rule-name" maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="Engaged when they open" /></CrmField>

        <CrmField label="When" htmlFor="rule-trigger">
          <NativeSelect id="rule-trigger" value={trigger} onChange={(e) => setTrigger(e.target.value as CrmAutomationTrigger)}>
            {/* An old rule can hold a trigger that nothing runs. It keeps it, and the list says so. */}
            {TRIGGER_EVENTS.filter((t) => t.wired || t.value === automation?.trigger_event).map((t) => <option key={t.value} value={t.value}>{t.label}{t.wired ? '' : ' (never runs)'}</option>)}
          </NativeSelect>
        </CrmField>

        <div role="group" aria-labelledby="rule-if">
          <p id="rule-if" className="crm-label">If</p>
          {conditions.length === 0 && <p className="text-[15px] leading-[22px] text-text-secondary">Always. Add a line to run it for some coaches only.</p>}
          <ul className="space-y-2">
            {conditions.map((c, i) => {
              const field = fieldOf(c.field);
              const ops = opsFor(field);
              return (
                <li key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <div className="min-w-0 flex-1 basis-32">
                    <NativeSelect aria-label="What to look at" value={c.field} onChange={(e) => setCondition(i, { field: e.target.value, op: opsFor(fieldOf(e.target.value))[0]!, text: '' })}>
                      {(RULE_FIELDS.some((f) => f.id === c.field) ? RULE_FIELDS : [...RULE_FIELDS, field]).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                    </NativeSelect>
                  </div>
                  <div className="min-w-0 flex-1 basis-32">
                    <NativeSelect aria-label="How to compare it" value={c.op} onChange={(e) => setCondition(i, { op: e.target.value as CrmAutomationConditionOp })}>
                      {(ops.includes(c.op) ? ops : [...ops, c.op]).map((op) => <option key={op} value={op}>{OPS[op]}</option>)}
                    </NativeSelect>
                  </div>
                  {takesValue(c.op) && (
                    <div className="min-w-0 flex-1 basis-32">
                      {field.choices && !takesMany(c.op) ? (
                        <NativeSelect aria-label="Compare with" value={c.text} onChange={(e) => setCondition(i, { text: e.target.value })}>
                          <option value="">Pick one</option>
                          {field.choices.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </NativeSelect>
                      ) : field.choices ? (
                        <select
                          multiple
                          aria-label="Compare with any of these"
                          size={Math.min(5, field.choices.length)}
                          value={c.text.split(',').map((t) => t.trim()).filter(Boolean)}
                          onChange={(e) => setCondition(i, { text: [...e.target.selectedOptions].map((o) => o.value).join(', ') })}
                          className="w-full p-2 text-base lg:text-sm"
                        >
                          {field.choices.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                        </select>
                      ) : (
                        <Input aria-label="Compare with" value={c.text} onChange={(e) => setCondition(i, { text: e.target.value })} placeholder={takesMany(c.op) ? 'One, another' : undefined} />
                      )}
                    </div>
                  )}
                  <IconButton variant="default" type="button" aria-label={`Remove line ${i + 1}`} onClick={() => setConditions((all) => all.filter((_, k) => k !== i))} className={CRM_ICON_ACTION_CLASS}><IconX size={16} aria-hidden /></IconButton>
                </li>
              );
            })}
          </ul>
          <Button type="button" variant="ghost" onClick={() => setConditions((all) => [...all, { field: 'coach.status', op: 'eq', text: '' }])} className={`${CRM_TERTIARY_ACTION_CLASS} -ml-3`}>{conditions.length === 0 ? 'Add a condition' : 'And another'}</Button>
        </div>

        <div role="group" aria-labelledby="rule-do">
          <p id="rule-do" className="crm-label">Do this</p>
          <ul className="space-y-2">
            {actions.map((a, i) => {
              const key = paramOf(a);
              const kind = ACTION_KINDS.find((k) => k.value === a.kind);
              const value = valueText(a.params?.[key]);
              const change = (next: string) => setAction(i, { ...a, params: { ...a.params, [key]: next } });
              const options = a.kind === 'set_coach_status' ? STAGES : a.kind === 'enroll_in_sequence' ? sequences.map((s) => ({ value: s.id, label: s.name })) : null;
              return (
                <li key={i} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                  <div className="min-w-0 flex-1 basis-40">
                    <NativeSelect
                      aria-label="What to do"
                      value={a.kind}
                      onChange={(e) => {
                        const next = ACTION_KINDS.find((k) => k.value === e.target.value)!;
                        setAction(i, { kind: next.value, params: { [next.paramKey]: '' } });
                      }}
                    >
                      {ACTION_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                    </NativeSelect>
                  </div>
                  <div className="min-w-0 flex-1 basis-40">
                    {options ? (
                      <NativeSelect aria-label={kind?.paramLabel} value={value} onChange={(e) => change(e.target.value)}>
                        <option value="">Pick one</option>
                        {value && !options.some((o) => o.value === value) && <option value={value}>One that was deleted</option>}
                        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                      </NativeSelect>
                    ) : (
                      <Input aria-label={kind?.paramLabel} value={value} onChange={(e) => change(e.target.value)} placeholder={a.kind === 'create_task' ? 'Call them' : 'high interest'} />
                    )}
                  </div>
                  <IconButton variant="default" type="button" disabled={actions.length === 1} aria-label={`Remove step ${i + 1}`} onClick={() => setActions((all) => all.filter((_, k) => k !== i))} className={CRM_ICON_ACTION_CLASS}><IconX size={16} aria-hidden /></IconButton>
                </li>
              );
            })}
          </ul>
          <Button type="button" variant="ghost" onClick={() => setActions((all) => [...all, { kind: 'create_task', params: { title: '' } }])} className={`${CRM_TERTIARY_ACTION_CLASS} -ml-3`}>Then do something else</Button>
        </div>

        <CrmCheck label="Turned on" checked={active} onChange={setActive} />

        <details className="crm-fold">
          <summary>More</summary>
          <div className="space-y-4 pt-3">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-[minmax(0,1fr)_120px]">
              <CrmField label="Note" htmlFor="rule-note" optional><Input id="rule-note" value={note} onChange={(e) => setNote(e.target.value)} /></CrmField>
              <CrmField label="Order" htmlFor="rule-order"><Input id="rule-order" type="number" min={0} max={1000} value={priority} onChange={(e) => setPriority(e.target.value)} aria-describedby="rule-order-help" /></CrmField>
            </div>
            <p id="rule-order-help" className="text-[13px] leading-[18px] text-text-tertiary">When two rules match, the lower number runs first.</p>
            <pre aria-label="The rule as data" className="overflow-x-auto rounded-xl bg-surface-tint p-3 text-xs text-text-secondary">{JSON.stringify(rule, null, 2)}</pre>
          </div>
        </details>

        <p className="crm-letter text-[15px] leading-[22px] text-text-primary">{ruleWords(rule, new Map(sequences.map((s) => [s.id, s.name])))}</p>
        {error && <CrmNotice tone="danger" title="Not saved">{error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}
