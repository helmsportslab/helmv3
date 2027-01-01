import { useState } from 'react';
import type { ChDeepInsight } from '../../../data/coachhelm-dive-shape';

type Reads = readonly ChDeepInsight[];
const idOf = (i: ChDeepInsight) => i.base.id;
const has = (list: Reads, id: string) => list.some((i) => idOf(i) === id);

/** `list` with each kept read back in its place: right after the nearest read before it in `order` (the ids as last drawn) that is still here. */
function withKept(list: Reads, kept: Reads, order: readonly string[]): Reads {
  if (kept.length === 0) return list;
  const out = [...list];
  const place = (i: ChDeepInsight) => order.indexOf(idOf(i));
  for (const read of [...kept].sort((a, b) => place(a) - place(b))) {
    const before = order.slice(0, Math.max(0, place(read))).reverse().find((id) => has(out, id));
    out.splice(before === undefined ? 0 : out.findIndex((i) => idOf(i) === before) + 1, 0, read);
  }
  return out;
}

interface State {
  list: Reads;
  /** Reads an earlier list held and this one does not. */
  away: Reads;
  /** Ids dismissed on this visit, or undone on it and not back in the page's own list yet. */
  mine: readonly string[];
  /** The ids as drawn before this list came. */
  order: readonly string[];
}

/**
 * The reads the ledger draws: the loaded ones, and any the coach dismissed on this visit. The dismissal re-reads the page and the new
 * list no longer holds the read, which took "Insight dismissed. Undo" away a moment after it was drawn; kept here, the read stays
 * marked Dismissed, with its Undo, until the coach leaves the page. An undone read stays too, until the page's own list holds it again.
 * `dismissed`: whether this visit dismissed the read, or is dismissing it now (the new list can land before the save's answer does).
 */
export function useKeptReads(list: Reads, dismissed: (id: string) => boolean): Reads {
  const [s, setS] = useState<State>({ list, away: [], mine: [], order: [] });
  const drawn = (x: State) =>
    withKept(
      x.list,
      x.away.filter((i) => x.mine.includes(idOf(i))),
      x.order,
    );
  const same = s.list === list;
  const away = same ? s.away : [...s.away, ...s.list].filter((i, n, all) => !has(list, idOf(i)) && all.findIndex((x) => idOf(x) === idOf(i)) === n);
  const mine = [...list, ...away].map(idOf).filter((id) => dismissed(id) || (s.mine.includes(id) && !has(list, id)));
  const next: State = { list, away, mine, order: same ? s.order : drawn(s).map(idOf) };
  if (!same || mine.join() !== s.mine.join()) setS(next);
  return drawn(next);
}
