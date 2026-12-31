import { useState } from 'react';
import type { ChDeepInsight } from '../../../data/coachhelm-dive-shape';

/** A read the page had, and where it stood in the list. */
interface Kept {
  read: ChDeepInsight;
  at: number;
}

const has = (list: readonly ChDeepInsight[], id: string) => list.some((i) => i.base.id === id);

/** `list` with each kept read back where it stood; one the list still holds is not repeated. */
function withKept(list: readonly ChDeepInsight[], kept: readonly Kept[]): readonly ChDeepInsight[] {
  if (kept.length === 0) return list;
  const out = [...list];
  for (const k of [...kept].sort((a, b) => a.at - b.at)) if (!has(out, k.read.base.id)) out.splice(Math.min(k.at, out.length), 0, k.read);
  return out;
}

/**
 * The reads the ledger draws: the loaded ones, and any the coach dismissed on this visit. The dismissal re-reads the page and the new
 * list no longer holds the read, which took "Insight dismissed. Undo" away a moment after it was drawn; kept here, the read stays
 * marked Dismissed, with its Undo, until the coach leaves the page. An undone read stays too, until the page's own list holds it again.
 * `dismissed`: whether this visit dismissed the read, or is dismissing it now (the new list can land before the save's answer does).
 */
export function useKeptReads(list: readonly ChDeepInsight[], dismissed: (id: string) => boolean): readonly ChDeepInsight[] {
  const [s, setS] = useState<{ list: readonly ChDeepInsight[]; away: readonly Kept[]; mine: readonly string[] }>({ list, away: [], mine: [] });
  const away =
    s.list === list
      ? s.away
      : [...s.away.filter((k) => !has(list, k.read.base.id)), ...s.list.flatMap((read, at) => (has(list, read.base.id) || s.away.some((k) => k.read.base.id === read.base.id) ? [] : [{ read, at }]))];
  const known = [...list.map((i) => i.base.id), ...away.map((k) => k.read.base.id)];
  // Dismissed here, or undone here and not back in the page's own list yet.
  const mine = known.filter((id) => dismissed(id) || (s.mine.includes(id) && !has(list, id)));
  if (s.list !== list || mine.join() !== s.mine.join()) setS({ list, away, mine });
  return withKept(
    list,
    away.filter((k) => mine.includes(k.read.base.id)),
  );
}
