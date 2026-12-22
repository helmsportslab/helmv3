'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { deleteSegment, listSegments, updateSegment } from '@/app/golf/actions/crm-foundations';
import type { CrmSegment } from '@/app/golf/admin/crm/types/foundations';
import { errorText } from '../error-text';

const isPinned = (list: CrmSegment) => list.pin_order !== null && list.pin_order !== undefined;

/** The saved lists, kept once by the page: the side menu, the filters and the save dialog all show the same ones. */
export function useSavedLists() {
  const [rows, setRows] = useState<CrmSegment[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    setError(null);
    try {
      setRows(await listSegments());
    } catch (err) {
      setError(errorText(err));
    }
  }, []);
  useEffect(() => { void reload(); }, [reload]);

  const lists = useMemo(
    () => (rows ? [...rows].sort((a, b) => Number(isPinned(b)) - Number(isPinned(a)) || (a.pin_order ?? 0) - (b.pin_order ?? 0) || (b.created_at || '').localeCompare(a.created_at || '')) : null),
    [rows],
  );
  const add = useCallback((list: CrmSegment) => setRows((all) => [list, ...(all ?? [])]), []);
  const togglePin = useCallback(async (list: CrmSegment) => {
    const saved = await updateSegment(list.id, { pin_order: isPinned(list) ? null : 0 });
    setRows((all) => (all ?? []).map((l) => (l.id === list.id ? saved : l)));
  }, []);
  const remove = useCallback(async (list: CrmSegment) => {
    await deleteSegment(list.id);
    setRows((all) => (all ?? []).filter((l) => l.id !== list.id));
  }, []);

  return { lists, error, reload, add, togglePin, remove, isPinned };
}
export type SavedLists = ReturnType<typeof useSavedLists>;
