'use client';

/** What the CRM does on its own, each rule as the sentence it follows. */
import { useCallback, useMemo, useState } from 'react';
import { createAutomation, deleteAutomation, listAutomations, updateAutomation } from '@/app/golf/actions/crm-automations';
import { listSequences } from '@/app/golf/actions/crm-sequences';
import { Switch } from '@/components/fairway';
import { IconMoreHorizontal } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import type { CrmAutomation } from '@/lib/crm/automations-engine';
import { CRM_ICON_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { count, LoadCard } from '../results/parts';
import { useLoad } from '../results/use-load';
import { CrmConfirm } from '../shell/CrmConfirm';
import { AutomationEditor } from './AutomationEditor';
import { ruleWords } from './automation-words';
import { AUTOMATIONS_SEED, TRIGGER_EVENTS } from './AutomationsSeed';

const RUNS = new Set(TRIGGER_EVENTS.filter((t) => t.wired).map((t) => t.value));

export function AutomationsList() {
  const rules = useLoad(useCallback(() => listAutomations(), []));
  const sequences = useLoad(useCallback(() => listSequences(), []));
  const [editing, setEditing] = useState<{ rule?: CrmAutomation } | null>(null);
  const [deleting, setDeleting] = useState<CrmAutomation | null>(null);
  const [busy, setBusy] = useState(false);

  const names = useMemo(() => new Map((sequences.data ?? []).map((s) => [s.id, s.name])), [sequences.data]);
  const missing = useMemo(() => (rules.data ? AUTOMATIONS_SEED.filter((seed) => !rules.data!.some((r) => r.name === seed.name)) : []), [rules.data]);

  const run = async (work: () => Promise<unknown>, done: string) => {
    setBusy(true);
    try {
      await work();
      toast.success(done);
      rules.reload();
      setDeleting(null);
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(false);
    }
  };
  const order = (r: CrmAutomation) => TRIGGER_EVENTS.findIndex((t) => t.value === r.trigger_event) * 10_000 + r.priority;

  return (
    <>
      <LoadCard
        title="Automations"
        note="What the CRM does by itself when a coach acts on an email."
        action={<Button variant="ghost" onClick={() => setEditing({})} className={CRM_TERTIARY_ACTION_CLASS}>Add</Button>}
        from={rules}
        empty="Nothing runs by itself."
        isEmpty={(all) => all.length === 0}
      >
        {(all) => (
          <ul className="divide-y divide-border-subtle border-t border-border-subtle">
            {[...all].sort((a, b) => order(a) - order(b)).map((rule) => (
              <li key={rule.id} className="crm-setting flex-nowrap!">
                <div className="min-w-0 flex-1">
                  <p className="crm-row-name">{rule.name}</p>
                  <p className="text-[14px] leading-5 text-text-secondary">{ruleWords(rule, names)}</p>
                  {!RUNS.has(rule.trigger_event) && <p className="crm-late text-[13px] leading-[18px]">Nothing starts this one yet, so it never runs.</p>}
                </div>
                <Switch aria-label={`Run “${rule.name}”`} checked={rule.is_active} disabled={busy} onCheckedChange={(on) => void run(() => updateAutomation(rule.id, { is_active: on }), on ? 'Turned on' : 'Turned off')} />
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <IconButton variant="default" disabled={busy} aria-label={`More for ${rule.name}`} className={CRM_ICON_ACTION_CLASS}><IconMoreHorizontal size={18} aria-hidden /></IconButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end" className="crm-menu">
                    <DropdownMenuItem onSelect={() => setEditing({ rule })}>Edit</DropdownMenuItem>
                    <DropdownMenuItem onSelect={() => setDeleting(rule)} className="text-fw-danger-ink">Delete</DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </li>
            ))}
          </ul>
        )}
      </LoadCard>
      {missing.length > 0 && !rules.error && (
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => void run(
            () => Promise.all(missing.map((seed) => createAutomation(seed))),
            `${count(missing.length, 'automation')} brought back`,
          )}
          className={`${CRM_TERTIARY_ACTION_CLASS} mt-1`}
        >
          Bring back {missing.length === 1 ? 'the one' : `the ${missing.length}`} the CRM came with
        </Button>
      )}
      {editing && <AutomationEditor automation={editing.rule} sequences={sequences.data ?? []} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); rules.reload(); }} />}
      {deleting && <CrmConfirm title={`Delete “${deleting.name}”?`} note={`${ruleWords(deleting, names)} This stops happening.`} confirm="Delete" busy={busy} onClose={() => setDeleting(null)} onConfirm={() => void run(() => deleteAutomation(deleting.id), 'Automation deleted')} />}
    </>
  );
}
