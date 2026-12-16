'use client';

import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';

/**
 * Earned change (motion audit 2026-12-03, decisions 2, 3 and 9; `.claude/rules/clubhouse.md`): a named widget may move
 * only when its value changes after mount, never on first paint. This hook says when that happened.
 *
 * `seq` is 0 on first paint and counts each change after it; `from` is the value before the latest change. A consumer
 * keys its animation on `seq` (a layout effect, so it starts before the new value paints) and starts it from `from`.
 *
 * With `persistKey` the last value this device showed is kept in localStorage, so a goal ring fills once per new value
 * since the last view: a client mount that finds a different stored value reports one change from it. A hydrating mount
 * (the page the document loaded) never does: its first paint is the server's final value, and rewinding it to the old
 * one would be first-paint motion. It only records the value. Storage that is blocked or full is skipped quietly.
 */
export interface ChChange<T> {
  /** The value before the latest change after mount; undefined until one happens. */
  from: T | undefined;
  /** 0 on first paint, then one more per change after mount. */
  seq: number;
}

export interface ChChangedValueOptions<T> {
  /** A localStorage key (prefixed `ch-seen:`) for the last value shown on this device. The value must survive JSON. */
  persistKey?: string;
  /** When two values are the same change-wise (default Object.is). */
  equals?: (a: T, b: T) => boolean;
}

const PREFIX = 'ch-seen:';

function readSeen<T>(key: string): { value: T } | undefined {
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw == null ? undefined : { value: JSON.parse(raw) as T };
  } catch {
    return undefined;
  }
}

function writeSeen<T>(key: string, value: T): void {
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // Blocked or full storage: the next view simply shows the value still.
  }
}

/**
 * Whether this device last showed a different value under `key` (a change since the last view is waiting to play). False
 * on the server, with nothing stored, or with storage blocked. Read it before the mount's own effect records the new value.
 */
export function chSeenDiffers<T>(key: string, value: T, equals: (a: T, b: T) => boolean = Object.is): boolean {
  if (typeof window === 'undefined') return false;
  const seen = readSeen<T>(key);
  return !!seen && !equals(seen.value, value);
}

const noSubscribe = () => () => {};

/** True while React hydrates server HTML (and on the server); false for a render that started on the client. */
function useHydrating(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => false,
    () => true,
  );
}

export function useChangedValue<T>(value: T, { persistKey, equals = Object.is }: ChChangedValueOptions<T> = {}): ChChange<T> {
  const [change, setChange] = useState<ChChange<T>>({ from: undefined, seq: 0 });
  const hydrating = useHydrating();
  const hydratedMount = useRef(hydrating);
  const last = useRef(value);
  const same = useRef(equals);
  same.current = equals;

  // On mount, with a key: compare with what this device last showed, then record the value.
  useLayoutEffect(() => {
    if (!persistKey) return;
    const seen = readSeen<T>(persistKey);
    const now = last.current;
    writeSeen(persistKey, now);
    if (hydratedMount.current || !seen || same.current(seen.value, now)) return;
    setChange((c) => ({ from: seen.value, seq: c.seq + 1 }));
  }, [persistKey]);

  // After mount: every real change.
  useLayoutEffect(() => {
    if (same.current(last.current, value)) return;
    const from = last.current;
    last.current = value;
    if (persistKey) writeSeen(persistKey, value);
    setChange((c) => ({ from, seq: c.seq + 1 }));
  }, [value, persistKey]);

  return change;
}
