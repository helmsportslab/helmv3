'use client';

import { useState } from 'react';
import { createSegment } from '@/app/golf/actions/crm-foundations';
import type { CrmSegment, SegmentDefinition } from '@/app/golf/admin/crm/types/foundations';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import type { Filters } from '../CoachFilters';
import { errorText } from '../error-text';
import { CrmDialog, CrmDialogKeys, CrmField } from '../shell/CrmDialog';
import { CrmNotice } from '../shell/CrmNotice';
import { CrmCheck } from '../shell/parts';

// ----------------------------------------------------------------------------
// filtersToSegmentDefinition — the ONE place Filters is copied into a
// SegmentDefinition for persistence. Every key of Filters (CoachFilters.tsx)
// must appear here explicitly — no `...filters` spread — so a filter added
// to the Filters interface without a matching line here fails loudly at the
// TypeScript level (SegmentDefinition mirrors Filters field-for-field; see
// foundations.ts header comment) instead of silently vanishing on save.
// Exported so the save->apply round trip is unit-testable without mounting
// the dialog. See SaveSegmentDialog.round-trip.test.ts — that test is the
// contract future filter additions must extend.
// ----------------------------------------------------------------------------
export function filtersToSegmentDefinition(filters: Filters): SegmentDefinition {
  return {
    status: filters.status,
    division: filters.division,
    conference: filters.conference,
    program: filters.program,
    priority: filters.priority,
    search: filters.search,
    followUpDue: filters.followUpDue,
    starred: filters.starred,
    hasNotes: filters.hasNotes,
    noContact30Days: filters.noContact30Days,
    primaryOnly: filters.primaryOnly,
    hasPhone: filters.hasPhone,
    hasCell: filters.hasCell,
    queueStatus: filters.queueStatus,
    overdueFollowUp: filters.overdueFollowUp,
    noNextStep: filters.noNextStep,
    interest: filters.interest,
    neverContacted: filters.neverContacted,
    uses: filters.uses,
    usesUnsure: filters.usesUnsure,
  };
}

/** Keeps the filters that are on now as a list to come back to. */
export function SaveSegmentDialog({ filters, onClose, onSaved }: { filters: Filters; onClose: () => void; onSaved: (list: CrmSegment) => void }) {
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [shared, setShared] = useState(true);
  const [pinned, setPinned] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      onSaved(await createSegment({
        name: name.trim(),
        ...(note.trim() ? { description: note.trim() } : {}),
        definition: filtersToSegmentDefinition(filters),
        is_shared: shared,
        ...(pinned ? { pin_order: 0 } : {}),
      }));
      onClose();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  };

  return (
    <CrmDialog title="Save as a list" note="It keeps the filters, so coaches join and leave it by themselves." onClose={onClose} onSubmit={() => void save()} footer={<CrmDialogKeys onCancel={onClose} save="Save list" busy={busy} disabled={!name.trim()} />}>
      <div className="space-y-4">
        <CrmField label="Name" htmlFor="list-name"><Input id="list-name" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Cold D2 schools" /></CrmField>
        <CrmField label="Note" htmlFor="list-note" optional><Textarea id="list-note" rows={2} maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} /></CrmField>
        <div>
          <CrmCheck label="Keep it at the top" checked={pinned} onChange={setPinned} />
          <CrmCheck label="Share it with the team" checked={shared} onChange={setShared} />
        </div>
        {error && <CrmNotice tone="danger" title="Not saved">{error}</CrmNotice>}
      </div>
    </CrmDialog>
  );
}
