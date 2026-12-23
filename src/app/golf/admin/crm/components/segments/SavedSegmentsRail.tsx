'use client';

import { useState } from 'react';
import type { CrmSegment, SegmentDefinition } from '@/app/golf/admin/crm/types/foundations';
import { IconMoreHorizontal, IconPlus } from '@/components/icons';
import { Button, IconButton } from '@/components/ui/button';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { toast } from '@/components/ui/sonner';
import type { Coach } from '../../crm-config';
import { DEFAULT_FILTERS, type Filters } from '../filters';
import { errorText } from '../error-text';
import { CrmConfirm } from '../shell/CrmConfirm';
import type { ReadyList } from './ready-lists';
import type { SavedLists } from './use-saved-lists';

export { DEFAULT_FILTERS };

// ----------------------------------------------------------------------------
// applySegmentDefinition — REPLACE, not merge. Starts from DEFAULT_FILTERS
// and overlays only what the saved segment actually defines, so a facet
// that was active before applying the segment (but absent from the saved
// definition) is cleared instead of leaking through. Exported so the
// save->apply round trip is unit-testable; see
// SaveSegmentDialog.round-trip.test.ts.
// ----------------------------------------------------------------------------
export function applySegmentDefinition(definition: SegmentDefinition): Filters {
  return {
    ...DEFAULT_FILTERS,
    ...definition,
  };
}

/** A list in the side menu: ready-made, or one that was saved. */
export interface CoachList extends ReadyList {
  /** Who is on it now, and how many. Null while that isn't known. */
  coaches: readonly Coach[] | null;
  count: number | null;
  saved?: CrmSegment;
}

/** The lists in the side menu. Each one sets the filters and shows the coaches it picks; pressing it again shows everyone. */
export function SavedSegmentsRail({ lists, saved, filters, showing, onApply, onSave }: {
  lists: readonly CoachList[];
  saved: SavedLists;
  filters: Filters;
  /** The coach list is on screen, so the list it shows can be marked. */
  showing: boolean;
  onApply: (filters: Filters) => void;
  /** Keeps the filters that are on now as a new list. */
  onSave: () => void;
}) {
  return (
    <div>
      <div className="flex items-center justify-between">
        <h2 className="crm-nav__head">Lists</h2>
        <IconButton variant="default" onClick={onSave} title="Save the current filters as a list" aria-label="Save the current filters as a list" className="h-8 w-8 min-h-8 min-w-8 rounded-fw-sm bg-transparent text-nav-text-dim hover:bg-nav-surface hover:text-nav-text">
          <IconPlus size={14} aria-hidden />
        </IconButton>
      </div>
      <ul className="space-y-0.5">
        {lists.map((list) => {
          const on = showing && isApplied(list.filters, filters);
          return (
            <li key={list.id} className={list.saved && 'crm-nav__row'}>
              <Button variant="ghost" onClick={() => onApply(on ? DEFAULT_FILTERS : list.filters)} title={list.saved?.description ?? undefined} aria-pressed={on} className="crm-nav">
                <span className="min-w-0 flex-1 truncate leading-5">{list.name}</span>
                {list.count !== null && <span className="crm-nav__n crm-nav__n--quiet">{list.count.toLocaleString()}</span>}
              </Button>
              {list.saved && <SavedListMenu saved={saved} list={list.saved} />}
            </li>
          );
        })}
      </ul>
      {saved.error && <Button variant="ghost" onClick={() => void saved.reload()} className="crm-nav">Your lists didn’t load. Try again</Button>}
    </div>
  );
}

/** Whether the filters are exactly the ones this list keeps. A list that filters nothing never counts. */
export function isApplied(kept: Filters, filters: Filters): boolean {
  const keys = Object.keys(DEFAULT_FILTERS) as Array<keyof Filters>;
  const on = (of: Filters, key: keyof Filters) => of[key] ?? DEFAULT_FILTERS[key];
  return keys.some((key) => on(kept, key) !== DEFAULT_FILTERS[key]) && keys.every((key) => on(kept, key) === on(filters, key));
}

/** Pin or delete one list. */
export function SavedListMenu({ saved, list, className }: { saved: SavedLists; list: CrmSegment; className?: string }) {
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<void>) => {
    setBusy(true);
    try {
      await work();
      setDeleting(false);
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <IconButton variant="default" disabled={busy} aria-label={`More for ${list.name}`} className={className ?? 'crm-nav__more'}><IconMoreHorizontal size={16} aria-hidden /></IconButton>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="crm-menu">
          <DropdownMenuItem onSelect={() => void run(() => saved.togglePin(list))}>{saved.isPinned(list) ? 'Stop keeping at the top' : 'Keep at the top'}</DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setDeleting(true)} className="text-fw-danger-ink">Delete</DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {deleting && <CrmConfirm title={`Delete “${list.name}”?`} note="The coaches on it stay in the CRM." confirm="Delete" busy={busy} onClose={() => setDeleting(false)} onConfirm={() => void run(() => saved.remove(list))} />}
    </>
  );
}
