'use client';

import { useCallback, useEffect, useState } from 'react';

export const TABLE_COLUMNS = [
  { id: 'stage', label: 'Stage' },
  { id: 'interest', label: 'Interest' },
  { id: 'contacted', label: 'Last contacted' },
  { id: 'next', label: 'Next step' },
  { id: 'sequence', label: 'Sequence' },
  { id: 'conference', label: 'Conference' },
  { id: 'priority', label: 'Priority' },
  { id: 'owner', label: 'Owner' },
  { id: 'email', label: 'Email' },
  { id: 'uses', label: 'Golf apps' },
] as const;
export type ColumnId = (typeof TABLE_COLUMNS)[number]['id'];

export interface TableView {
  columns: ColumnId[];
  compact: boolean;
  bySchool: boolean;
}

export const DEFAULT_VIEW: TableView = { columns: ['stage', 'interest', 'contacted', 'next', 'conference'], compact: false, bySchool: false };
const KEY = 'crm_coach_table_view_v1';

/** What was saved, with anything that is no longer a column dropped. */
export function parseView(raw: string | null): TableView {
  try {
    const saved = JSON.parse(raw ?? '') as Partial<TableView>;
    const known = TABLE_COLUMNS.map((c) => c.id).filter((id) => saved.columns?.includes(id));
    return { columns: saved.columns ? known : DEFAULT_VIEW.columns, compact: saved.compact === true, bySchool: saved.bySchool === true };
  } catch {
    return DEFAULT_VIEW;
  }
}

/** How the coach table looks, remembered on this device. */
export function useTableView() {
  const [view, setView] = useState<TableView>(DEFAULT_VIEW);
  useEffect(() => {
    try { setView(parseView(window.localStorage.getItem(KEY))); } catch { /* storage blocked: the default view */ }
  }, []);
  const change = useCallback((next: Partial<TableView>) => {
    setView((prev) => {
      const merged = { ...prev, ...next };
      try { window.localStorage.setItem(KEY, JSON.stringify(merged)); } catch { /* not remembered, still applied */ }
      return merged;
    });
  }, []);
  return [view, change] as const;
}
