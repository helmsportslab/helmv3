import { orderClasses, type ChClass } from '../../data/classes-shape';

/** How long a class saved here stands against a list the server read: longer than any calendar write takes to answer. */
export const OWN_CHANGE_MS = 20_000;

/** What this page has written: the class as saved, or null for one it removed. */
export type OwnChanges = Map<string, { is: ChClass | null; at: number }>;

export function noteOwn(changes: OwnChanges, list: ReadonlyArray<readonly [string, ChClass | null]>, at = Date.now()): void {
  for (const [id, is] of list) changes.set(id, { is, at });
}

/**
 * The server's list with this page's own writes kept. A calendar write answers with the page as it was read while that write ran, so the
 * list can be older than a class saved, or removed, since: without this a removed class comes back and a new one goes. A removed class never
 * returns (an id is used once); a saved one gives way to the server again after `OWN_CHANGE_MS`, so a change made elsewhere is taken.
 */
export function withOwnChanges(list: ChClass[], changes: OwnChanges, now = Date.now()): ChClass[] {
  const mine = [...changes].filter(([, v]) => v.is === null || now - v.at < OWN_CHANGE_MS);
  if (!mine.length) return list;
  const ids = new Set(mine.map(([id]) => id));
  return orderClasses([...list.filter((c) => !ids.has(c.id)), ...mine.flatMap(([, v]) => (v.is ? [v.is] : []))]);
}
