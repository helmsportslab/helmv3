import { useSyncExternalStore } from 'react';
import type { ChPerson } from './commands';

/**
 * The players the palette can jump to, from two places. The shell hands a coach's names and ids, loaded with the shell
 * data, so People works before Roster has been opened (owner, decision 16: `seedPeople`). A screen that has loaded the
 * team itself (the coach's Roster) hands its fuller rows (`publishPeople`), which take precedence over the seed until the
 * shell has read the names again a minute or more later (SET-C68): then who is on the team follows the newer read, and
 * each player keeps the fuller row's line. Either
 * way it is only what that coach already sees. Held in memory only, and dropped when the team or the signed-in person
 * changes (`setPeopleScope`) and when the frame unmounts, as the idle timeout's sign-out navigates to login
 * (CommandLayer, `clearPeople`): names are never written to storage, which sign-out does not clear.
 */
let scope: string | null = null;
/** The shell's names and ids. */
let base: readonly ChPerson[] = [];
/** A screen's own list; null until one publishes. */
let published: readonly ChPerson[] | null = null;
/** When each list came, so a list a page published long ago gives way to a newer read. */
let baseAt = 0;
let publishedAt = 0;
/** How long a list stands before an opening of the search reads it again. */
export const PEOPLE_STALE_MS = 60_000;
let people: readonly ChPerson[] = [];
const listeners = new Set<() => void>();

/** The newer list, each player with the line the older, fuller one had for them ("2027"), but never its old "Inactive". */
const withLines = (now: readonly ChPerson[], before: readonly ChPerson[]): readonly ChPerson[] => {
  const line = new Map(before.map((p) => [p.id, p.detail]));
  return now.map((p) => {
    const had = line.get(p.id);
    return p.detail || !had || /inactive/i.test(had) ? p : { ...p, detail: had };
  });
};

const settle = () => {
  const next = !published ? base : baseAt - publishedAt >= PEOPLE_STALE_MS ? withLines(base, published) : published;
  if (next === people) return;
  people = next;
  listeners.forEach((l) => l());
};

/**
 * Who and which team the palette is open for. A different one empties both lists: the old team's names (or the last
 * person's) must not carry over.
 */
export function setPeopleScope(next: string | null): void {
  if (scope !== null && next !== scope) {
    base = [];
    published = null;
    settle();
  }
  scope = next;
}

/** The shell's names and ids (decision 16). A screen's published list still wins until it is a minute older than this. */
export function seedPeople(next: readonly ChPerson[]): void {
  base = next;
  baseAt = Date.now();
  settle();
}

/** A screen's loaded players. Replaces the list, so a removed player leaves with the next publish. */
export function publishPeople(next: readonly ChPerson[]): void {
  published = next;
  publishedAt = Date.now();
  settle();
}

export function clearPeople(): void {
  base = [];
  published = null;
  settle();
}

export function usePeople(): readonly ChPerson[] {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => people,
    () => people,
  );
}
