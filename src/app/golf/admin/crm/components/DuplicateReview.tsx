'use client';

/** Coaches who look like the same person. Pick the record to keep: the others' history moves to it and they are archived. */
import { useCallback, useEffect, useState } from 'react';
import { format } from 'date-fns';
import { findDuplicateCoaches, mergeCoaches, type DuplicateCoach, type DuplicateGroup } from '@/app/golf/actions/crm-dedup';
import { SkeletonList } from '@/components/fairway';
import { Button } from '@/components/ui/button';
import { STATUS_CONFIG, type CoachStatus } from '../crm-config';
import { CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { errorText } from './error-text';
import { count } from './results/parts';
import { CrmDialog } from './shell/CrmDialog';
import { CrmNotice } from './shell/CrmNotice';

/** The one to suggest keeping: furthest along, then contacted most recently. */
const STAGE_ORDER: Record<string, number> = { won: 6, proposal: 5, engaged: 4, contacted: 3, nurture: 2, lost: 1 };
export function suggestKeep(coaches: readonly DuplicateCoach[]): string {
  return [...coaches].sort(
    (a, b) => (STAGE_ORDER[b.status] ?? 0) - (STAGE_ORDER[a.status] ?? 0) || Date.parse(b.last_contacted_at ?? '1970-01-01') - Date.parse(a.last_contacted_at ?? '1970-01-01'),
  )[0]?.id ?? '';
}

export function DuplicateReview({ onClose, onMerged }: { onClose: () => void; onMerged?: () => void }) {
  const [groups, setGroups] = useState<DuplicateGroup[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [keep, setKeep] = useState<Record<string, string>>({});
  const [merging, setMerging] = useState<string | null>(null);
  const [merged, setMerged] = useState(0);

  const load = useCallback(async () => {
    setFailed(null);
    setGroups(null);
    try {
      const found = await findDuplicateCoaches();
      setKeep(Object.fromEntries(found.map((g) => [g.matchKey, suggestKeep(g.coaches)])));
      setGroups(found);
    } catch (err) {
      setFailed(errorText(err));
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const merge = async (group: DuplicateGroup) => {
    const keepId = keep[group.matchKey];
    if (!keepId) return;
    setMerging(group.matchKey);
    setError(null);
    try {
      for (const other of group.coaches.filter((c) => c.id !== keepId)) {
        await mergeCoaches({ keep_id: keepId, merge_id: other.id });
        setMerged((n) => n + 1);
      }
      setGroups((all) => (all ?? []).filter((g) => g.matchKey !== group.matchKey));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setMerging(null);
    }
  };

  const close = () => {
    if (merged > 0) onMerged?.();
    onClose();
  };

  return (
    <CrmDialog
      title="Duplicates"
      note="Pick the record to keep. The other’s history moves to it, and the other is archived."
      width="lg"
      locked={merging !== null}
      onClose={close}
      footer={<Button variant="ghost" disabled={merging !== null} onClick={close} className={CRM_SECONDARY_ACTION_CLASS}>Done</Button>}
    >
      <div className="space-y-5">
        {merged > 0 && <p role="status" className="text-[15px] leading-[22px] text-text-primary">{count(merged, 'duplicate')} merged.</p>}
        {error && <CrmNotice tone="danger" title="That merge didn’t finish">{error}</CrmNotice>}
        {failed ? (
          <CrmNotice tone="danger" title="Couldn’t look for duplicates" action={<Button variant="ghost" onClick={() => void load()} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{failed}</CrmNotice>
        ) : groups === null ? (
          <SkeletonList rows={4} label="Looking for duplicates" />
        ) : groups.length === 0 ? (
          <p className="text-[15px] leading-[22px] text-text-secondary">{merged > 0 ? 'No duplicates left.' : 'No duplicates. Every coach has their own email address, and no school has the same name twice.'}</p>
        ) : (
          groups.map((group) => (
            <fieldset key={group.matchKey} disabled={merging !== null} className="min-w-0">
              <legend className="crm-label">{group.matchType === 'email' ? `Same address, ${group.matchKey}` : 'Same name and school'}</legend>
              <div className="crm-pick">
                {group.coaches.map((coach) => (
                  <label key={coach.id}>
                    <input type="radio" name={`keep-${group.matchKey}`} checked={keep[group.matchKey] === coach.id} onChange={() => setKeep((all) => ({ ...all, [group.matchKey]: coach.id }))} />
                    <span className="min-w-0 flex-1">
                      <span className="crm-row-name block">{coach.name}, {coach.school}</span>
                      <span className="crm-row-line block">{coach.email || 'No email'}</span>
                      <span className="crm-row-line block">{STATUS_CONFIG[coach.status as CoachStatus]?.label ?? coach.status}, {coach.last_contacted_at ? `last contacted ${format(new Date(coach.last_contacted_at), 'MMM d, yyyy')}` : 'never contacted'}</span>
                    </span>
                  </label>
                ))}
              </div>
              <Button variant="ghost" onClick={() => void merge(group)} className={`${CRM_SECONDARY_ACTION_CLASS} mt-2`}>{merging === group.matchKey ? 'Merging' : `Keep this one, merge ${group.coaches.length === 2 ? 'the other' : `the other ${group.coaches.length - 1}`}`}</Button>
            </fieldset>
          ))
        )}
      </div>
    </CrmDialog>
  );
}
