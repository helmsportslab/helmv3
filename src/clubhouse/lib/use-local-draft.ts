'use client';

import { useCallback, useEffect, useState } from 'react';
import { useClubhouseUserId } from '../shell/context';

/**
 * A typed draft kept on this device until it is saved (KB-3, KB-4; owner picks, 3 Dec 2026). Ninety typed holes or a
 * new event's notes survive a closed tab, a locked phone or an iOS web-view kill, which the "Leave without saving?"
 * question never sees.
 *
 * - **Whose:** a draft is kept under the signed-in person's user id and the record it belongs to
 *   (`ch-draft:v1:<user>:<scope>:<record>`), so on a shared phone one coach never sees another's. With no user id
 *   (outside the shell) nothing is kept. Every sign-out sweeps every draft on the device (`clearAllLocalDrafts`, from
 *   `chEndSession`).
 * - **Where:** this device's localStorage only. A draft never reaches the server, the page's data or anyone else, and
 *   notifies no one.
 * - **How long:** until it is saved, the coach starts over, or a week passes (`CH_DRAFT_MAX_AGE_MS`).
 * - **Failures:** private mode, a full quota or bad JSON read as "no draft"; a refused write keeps nothing and says
 *   nothing. Typing never waits on storage.
 *
 * The draft is read after mount, never during the server render, so a page hydrates the same with or without one.
 */

export const CH_DRAFT_PREFIX = 'ch-draft:v1:';
/** A draft older than this is dropped unread: a week covers a weekend event's cards and a coach's slow Monday. */
export const CH_DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface ChDraft<T> {
  value: T;
  /** When it was kept (epoch ms). */
  savedAt: number;
}

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The key a draft is kept under, or null with no one signed in. */
export function draftKey(userId: string | null | undefined, scope: string, record: string): string | null {
  if (!userId) return null;
  return `${CH_DRAFT_PREFIX}${userId}:${scope}:${record}`;
}

export function readDraft<T>(key: string | null, now: number = Date.now()): ChDraft<T> | null {
  const s = key ? store() : null;
  if (!s || !key) return null;
  try {
    const raw = s.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ChDraft<T>> | null;
    if (!parsed || typeof parsed.savedAt !== 'number' || !('value' in parsed)) {
      s.removeItem(key);
      return null;
    }
    if (now - parsed.savedAt > CH_DRAFT_MAX_AGE_MS) {
      s.removeItem(key);
      return null;
    }
    return { value: parsed.value as T, savedAt: parsed.savedAt };
  } catch {
    return null;
  }
}

/** Keeps `value` under `key`; returns when it was kept, or null when storage refused it. */
export function writeDraft<T>(key: string | null, value: T, now: number = Date.now()): number | null {
  const s = key ? store() : null;
  if (!s || !key) return null;
  try {
    s.setItem(key, JSON.stringify({ value, savedAt: now } satisfies ChDraft<T>));
    return now;
  } catch {
    return null;
  }
}

export function clearDraft(key: string | null): void {
  const s = key ? store() : null;
  if (!s || !key) return;
  try {
    s.removeItem(key);
  } catch {
    // Nothing to do: a draft that can't be removed expires on its own.
  }
}

/** Every draft on this device, whoever kept it: sign-out calls this, so the next person on the phone sees none. */
export function clearAllLocalDrafts(): void {
  const s = store();
  if (!s) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(CH_DRAFT_PREFIX)) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    // Storage unreadable: there is nothing it could have kept either.
  }
}

export interface ChLocalDraft<T> {
  /** The draft that was on the device when the form opened, or null (none, or not read yet). */
  found: ChDraft<T> | null;
  /** When this form last kept its draft (epoch ms), for the quiet "Draft kept" line; null until it has. */
  keptAt: number | null;
  /** Keep `value` as the draft. Call it as the form changes, only while it differs from what it opened with. */
  keep: (value: T) => void;
  /** Forget the draft: after a save that landed, on Start over, or when the form is back to what it opened with. */
  clear: () => void;
  /** Answer the offer without touching the stored draft (the coach chose Continue: what they type keeps it). */
  dismiss: () => void;
}

/**
 * One form's draft. `record` names what it is a draft of (an event, a round, "new"); `enabled` is false while the form
 * is closed or for a form that keeps no draft (an edit of a saved event). The draft found is read once each time the
 * form opens (or its record changes), after mount.
 */
export function useLocalDraft<T>(scope: string, record: string, enabled: boolean = true): ChLocalDraft<T> {
  const userId = useClubhouseUserId();
  const key = enabled ? draftKey(userId, scope, record) : null;
  const [found, setFound] = useState<ChDraft<T> | null>(null);
  const [keptAt, setKeptAt] = useState<number | null>(null);
  useEffect(() => {
    setKeptAt(null);
    setFound(key ? readDraft<T>(key) : null);
  }, [key]);

  const keep = useCallback(
    (value: T) => {
      const at = writeDraft(key, value);
      if (at != null) setKeptAt(at);
    },
    [key],
  );
  const clear = useCallback(() => {
    clearDraft(key);
    setFound(null);
    setKeptAt(null);
  }, [key]);
  const dismiss = useCallback(() => setFound(null), []);

  return { found, keptAt, keep, clear, dismiss };
}
