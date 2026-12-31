'use client';

import { useState } from 'react';
import { savePracticeTemplate } from '@/app/golf/actions/practice-library';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import { haptic } from '../../lib/haptics';
import { chReport } from '../../lib/track';
import { Input } from '../../ui/Input';
import { useToast } from '../../ui/Toast';
import { copyBody } from './builder/builder-model';
import { PracticeSheet } from './PracticeSheet';

const NAME_MAX = 60;

/**
 * Save as template (PRAC-C13), from the builder and the plan page. It keeps the plan's blocks, stations, drills and the names of its groups.
 * The server takes every person out (players, coaches, own work, tee times) with the rain plan, since those belong to the day, and works out
 * the minutes. `plan` answers with the body to save, or null when it couldn't be read. Key it by `useOpenKey(open)`, so each opening starts
 * from the plan's name and its way out still plays.
 */
export function SaveTemplateSheet({ open = true, onClose, teamId, name: planName, plan, preview = false }: { open?: boolean; onClose: () => void; teamId: string; name: string; plan: () => PlanBodyV2 | Promise<PlanBodyV2 | null>; preview?: boolean }) {
  const toast = useToast();
  const [suggested] = useState(planName.trim().slice(0, NAME_MAX));
  const [name, setName] = useState(suggested);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    if (preview) return onClose();
    setBusy(true);
    setError(null);
    try {
      const body = await plan();
      if (!body) return setError('This plan couldn’t be read, so no template was saved. Try again.');
      const r = await savePracticeTemplate({ teamId, name: name.trim(), kind: 'session', body: copyBody(body, body.players) });
      if (!r.success) {
        haptic('error');
        return setError(r.error ?? 'Couldn’t save the template.');
      }
      haptic('success');
      toast({ title: 'Added to your templates' });
      onClose();
    } catch (err) {
      chReport(err, { surface: 'practice.saveTemplate', action: 'practice.saveTemplate', severity: 'high' });
      haptic('error');
      setError('Couldn’t save the template.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <PracticeSheet open={open} onClose={onClose} title="Save as template" onAction={() => void save()} actionDisabled={!name.trim()} busy={busy} dirty={name !== suggested} note={error ?? undefined}>
      <div className="ch-prc-fields">
        <div className="ch-field">
          <label className="ch-field__label" htmlFor="ch-prc-st-n">
            Name
          </label>
          <Input kind="text" id="ch-prc-st-n" className="ch-input" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
      </div>
    </PracticeSheet>
  );
}
