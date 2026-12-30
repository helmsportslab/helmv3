'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { useChMotionMode } from '../../lib/reduced-motion';

/**
 * MO-3 (owner pick, 2026-12-03): on the first view of Rounds after a counted round was posted, that round rises into
 * its month (ListPresence's insert: 8 px over the base beat on the iOS curve, the rows below easing down into place),
 * then the season figures roll their changed digits (SeasonCard's `seenKey`, `COUNTED_ROLL_DELAY_MS` later).
 *
 * "New since the last view" is per device and per person: the counted round ids this device last showed are kept in
 * localStorage under `ch-seen:` (as lib/changed-value.ts keeps a ring's last value). No server write. The rules:
 *   - A first view on this device (nothing stored) and a hydrating mount (the page the document loaded) only record.
 *   - A list that didn't load (`ids` null) is neither compared nor recorded, so a failed read never makes every round new.
 *   - Only counted rounds rise (18 holes, counted, not practice); a round marked "Not counted" appears in place.
 *   - More than `COUNTED_RISE_MAX` new at once (a long absence) is a catch-up, not a moment: nothing rises, figures still roll.
 *   - Reduce Motion: the round fades in over the quick beat, nothing moves. Animations off: nothing.
 */
export const COUNTED_RISE_MAX = 3;
/** The season figures roll once the round has risen. */
export const COUNTED_ROLL_DELAY_MS = CH_DUR_MS.base;
export const countedSeenKey = (playerId: string) => `rounds-counted:${playerId}`;

const PREFIX = 'ch-seen:';
const noSubscribe = () => () => {};

function readIds(key: string): string[] | undefined {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    const v: unknown = raw == null ? undefined : JSON.parse(raw);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined;
  } catch {
    return undefined;
  }
}

function writeIds(key: string, ids: readonly string[]): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(ids));
  } catch {
    // Blocked or full storage: the next view simply shows the list still.
  }
}

/** The counted rounds new since this device last showed the list, once per view; empty on first paint. */
export function useNewCounted(playerId: string, ids: readonly string[] | null): ReadonlySet<string> {
  const hydrating = useSyncExternalStore(
    noSubscribe,
    () => false,
    () => true,
  );
  const hydratedMount = useRef(hydrating);
  const known = useRef<readonly string[] | null>(null);
  const [fresh, setFresh] = useState<ReadonlySet<string>>(() => new Set());
  const sig = ids ? [...ids].sort().join('\n') : null;

  useLayoutEffect(() => {
    if (sig == null) return;
    const key = countedSeenKey(playerId);
    const now = sig ? sig.split('\n') : [];
    // Within a view, the list as last shown; on the view's first good read, what this device last showed.
    const first = known.current == null;
    const before = first ? readIds(key) : known.current;
    known.current = now;
    writeIds(key, now);
    if (!before || (first && hydratedMount.current)) return;
    const had = new Set(before);
    const added = now.filter((id) => !had.has(id));
    if (added.length > 0 && added.length <= COUNTED_RISE_MAX) setFresh(new Set(added));
  }, [sig, playerId]);

  return fresh;
}

/**
 * Plays the rise for `fresh` rounds inside `root`: each row (`[data-round-id]`) rises 8 px as it fades in, and the rows
 * after it in its month, and the months below, ease down from where they stood without it. Transform and opacity only.
 */
export function useCountedRise(root: RefObject<HTMLElement | null>, fresh: ReadonlySet<string>): void {
  const motion = useChMotionMode();
  const played = useRef<ReadonlySet<string> | null>(null);
  useLayoutEffect(() => {
    const el = root.current;
    if (!el || fresh.size === 0 || played.current === fresh) return;
    played.current = fresh;
    if (motion === 'off') return;
    for (const id of fresh) {
      const row = el.querySelector<HTMLElement>(`[data-round-id="${CSS.escape(id)}"]`);
      if (!row || typeof row.animate !== 'function') continue;
      if (motion === 'fade') {
        row.animate([{ opacity: 0 }, { opacity: 1 }], { duration: CH_DUR_MS.fade, easing: CH_EASE_IOS_CSS, fill: 'backwards' });
        continue;
      }
      const timing = { duration: CH_DUR_MS.base, easing: CH_EASE_IOS_CSS, fill: 'backwards' as const };
      row.animate(
        [
          { opacity: 0, transform: 'translateY(8px)' },
          { opacity: 1, transform: 'none' },
        ],
        timing,
      );
      const book = row.parentElement;
      if (!book) continue;
      const gap = parseFloat(getComputedStyle(book).rowGap) || 0;
      const by = row.offsetHeight + gap;
      if (!by) continue;
      const below: HTMLElement[] = [];
      for (let n = row.nextElementSibling; n; n = n.nextElementSibling) below.push(n as HTMLElement);
      // The months below the round's own move with it.
      const month = book.closest('.ch-rd-grp');
      for (let n = month?.nextElementSibling ?? null; n; n = n.nextElementSibling) below.push(n as HTMLElement);
      for (const b of below) b.animate?.([{ transform: `translateY(${-by}px)` }, { transform: 'none' }], timing);
    }
  }, [root, fresh, motion]);
}
