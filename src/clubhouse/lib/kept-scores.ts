'use client';

import { useSyncExternalStore } from 'react';

/**
 * Practice F5 scores kept on this phone (PRAC-5, owner pick A, 3 Dec 2026). A coach on the range saves a score with no
 * signal: the score is kept here and sent with the same `recordDrillScore` call when the connection comes back, oldest
 * first, instead of a toast and a lost number.
 *
 * - **Whose:** kept under the signed-in person's user id and the plan (`ch-kept-scores:v1:<user>:<plan>`), so on a shared
 *   phone one coach never sends another's. With no user id nothing is kept (the save fails as it always did). Every
 *   sign-out sweeps every kept score on the device (`clearAllKeptScores`, from `chEndSession`). This follows the pattern
 *   of the local drafts in #2756 (`use-local-draft.ts`), which is not on main yet.
 * - **What:** one score per block, drill and player: entering again replaces the kept one, as the server's entry does.
 * - **Where:** this device's localStorage only. Nothing is sent anywhere but `recordDrillScore`.
 * - **Failures:** private mode, a full quota or bad JSON read as "nothing kept"; a refused write keeps nothing, and the
 *   caller says the save failed instead.
 * - **Sending:** `sendKeptScores` sends oldest first and stops at the first one that still has no connection. A refusal
 *   from the server (a bad value, the practice taken down) stops that score from being sent again and stays here with the
 *   server's words for a week, or until that score is entered again, so its row says so however often the app is reopened.
 *
 * Read after mount only (`useKeptScores` answers [] on the server and while hydrating), so a page hydrates the same.
 */

export const CH_KEPT_PREFIX = 'ch-kept-scores:v1:';
/** A kept score older than this is dropped unsent: a practice's scores are for that week, not next month. */
export const CH_KEPT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface KeptScore {
  blockId: string;
  drillId: string;
  playerId: string;
  value: number;
  /** When it was kept (epoch ms): the order they are sent in. */
  keptAt: number;
}

/** A kept score the server refused when it was sent: the row says so with the server's words. */
export interface RefusedScore extends KeptScore {
  error: string;
  /** When it was refused (epoch ms): it is said for as long after this as a kept score waits. */
  refusedAt: number;
}

const same = (a: Pick<KeptScore, 'blockId' | 'drillId' | 'playerId'>, b: Pick<KeptScore, 'blockId' | 'drillId' | 'playerId'>) => a.blockId === b.blockId && a.drillId === b.drillId && a.playerId === b.playerId;

function store(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** The key a plan's kept scores live under, or null with no one signed in (or no plan). */
export function keptKey(userId: string | null | undefined, planId: string | null | undefined): string | null {
  if (!userId || !planId || planId === 'preview') return null;
  return `${CH_KEPT_PREFIX}${userId}:${planId}`;
}

/** The plans this person has kept scores for on this phone, so a page can send them without knowing which practice it was. */
export function keptPlans(userId: string | null | undefined): string[] {
  const s = userId ? store() : null;
  if (!s) return [];
  const prefix = `${CH_KEPT_PREFIX}${userId}:`;
  try {
    return Array.from({ length: s.length }, (_, i) => s.key(i)).flatMap((k) => (k?.startsWith(prefix) ? [k.slice(prefix.length)] : []));
  } catch {
    return [];
  }
}

const valid = (s: unknown): s is KeptScore => {
  const k = s as Partial<KeptScore> | null;
  return !!k && typeof k.blockId === 'string' && typeof k.drillId === 'string' && typeof k.playerId === 'string' && Number.isInteger(k.value) && typeof k.keptAt === 'number';
};

const isRefused = (k: KeptScore | RefusedScore): k is RefusedScore => {
  const r = k as Partial<RefusedScore>;
  return typeof r.error === 'string' && typeof r.refusedAt === 'number';
};

/** Everything a key holds, oldest first: the scores waiting to go and the ones the server refused. */
function readAll(key: string | null, now: number = Date.now()): Array<KeptScore | RefusedScore> {
  const s = key ? store() : null;
  if (!s || !key) return [];
  try {
    const raw = s.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    const list = Array.isArray(parsed) ? parsed.filter(valid).filter((k) => now - (isRefused(k) ? k.refusedAt : k.keptAt) <= CH_KEPT_MAX_AGE_MS) : [];
    return list.sort((a, b) => a.keptAt - b.keptAt);
  } catch {
    return [];
  }
}

/** The scores waiting to be sent. */
export function readKept(key: string | null, now: number = Date.now()): KeptScore[] {
  return readAll(key, now).filter((k) => !isRefused(k));
}

const listeners = new Set<() => void>();
const changed = () => {
  for (const l of listeners) l();
};

function writeKept(key: string, list: Array<KeptScore | RefusedScore>): boolean {
  const s = store();
  if (!s) return false;
  try {
    if (list.length) s.setItem(key, JSON.stringify(list));
    else s.removeItem(key);
    return true;
  } catch {
    return false;
  } finally {
    changed();
  }
}

/** Keeps a score to send later, replacing a kept one for the same player and drill. False when nothing could be kept. */
export function keepScore(key: string | null, score: Omit<KeptScore, 'keptAt'>, now: number = Date.now()): boolean {
  if (!key) return false;
  const list = readAll(key, now).filter((k) => !same(k, score));
  return writeKept(key, [...list, { ...score, keptAt: now }]);
}

/** Forgets a waiting score: it was sent, or the coach entered or cleared that player's score since. A refused one stays (`clearRefused`). */
export function dropKept(key: string | null, score: Pick<KeptScore, 'blockId' | 'drillId' | 'playerId'>): void {
  if (!key) return;
  const gone = (k: KeptScore | RefusedScore) => !isRefused(k) && same(k, score);
  const list = readAll(key);
  if (list.some(gone)) writeKept(key, list.filter((k) => !gone(k)));
}

/** Every kept score on this device, whoever kept it: sign-out calls this, so the next person on the phone sends none. */
export function clearAllKeptScores(): void {
  const s = store();
  if (!s) return;
  try {
    const keys: string[] = [];
    for (let i = 0; i < s.length; i++) {
      const k = s.key(i);
      if (k?.startsWith(CH_KEPT_PREFIX)) keys.push(k);
    }
    for (const k of keys) s.removeItem(k);
  } catch {
    // Storage unreadable: there is nothing it could have kept either.
  }
  changed();
}

/**
 * Whether a save that threw failed for want of a connection (keep it) rather than on the server (say so). A server action
 * with no network rejects with a TypeError from fetch ("Load failed" in Safari, "Failed to fetch" in Chrome); a phone that
 * knows it is offline says so first.
 */
export function isNoSignal(err: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  if (err instanceof TypeError) return true;
  const message = err instanceof Error ? err.message : typeof err === 'string' ? err : '';
  return /load failed|failed to fetch|network ?error|networkerror|the internet connection appears to be offline/i.test(message);
}

/** What one send came to: sent (with the server's id), refused (the server's words), still no signal, or a failure that may pass (kept, tried again later). */
export type KeptSend = { status: 'sent'; id: string } | { status: 'refused'; error: string } | { status: 'offline' } | { status: 'later' };

/** The kept scores the server refused on their way out, for the rows to say so. Cleared once that score is saved, or kept again. */
export function refusedScores(key: string | null, now: number = Date.now()): RefusedScore[] {
  return readAll(key, now).filter(isRefused);
}

export function clearRefused(key: string | null, score: Pick<KeptScore, 'blockId' | 'drillId' | 'playerId'>): void {
  if (!key) return;
  const gone = (k: KeptScore | RefusedScore) => isRefused(k) && same(k, score);
  const list = readAll(key);
  if (list.some(gone)) writeKept(key, list.filter((k) => !gone(k)));
}

let sending = new Set<string>();

/**
 * Sends a plan's kept scores, oldest first, through `send` (the same `recordDrillScore` call a save makes). Stops at the first
 * that still has no signal and keeps it and the rest; one that failed for a moment is kept and the next one is tried. Answers what was sent, so the page can show the scores as saved.
 * One run a key at a time: a second call while one is out answers nothing, in this tab or in another one on this device
 * (the browser's lock, where it has one).
 */
export async function sendKeptScores(key: string | null, send: (score: KeptScore) => Promise<KeptSend>): Promise<Array<KeptScore & { id: string }>> {
  if (!key || sending.has(key)) return [];
  sending = new Set(sending).add(key);
  try {
    const locks = typeof navigator === 'undefined' ? undefined : (navigator.locks as LockManager | undefined);
    if (!locks) return await sendAll(key, send);
    let asked = false;
    try {
      return await locks.request(key, { ifAvailable: true }, (lock) => {
        asked = true;
        return lock ? sendAll(key, send) : [];
      });
    } catch (err) {
      // The browser refused the lock itself (a private window, a page on its way out): send as where there is no lock.
      if (asked) throw err;
      return await sendAll(key, send);
    }
  } finally {
    const next = new Set(sending);
    next.delete(key);
    sending = next;
  }
}

async function sendAll(key: string, send: (score: KeptScore) => Promise<KeptSend>): Promise<Array<KeptScore & { id: string }>> {
  const sent: Array<KeptScore & { id: string }> = [];
  for (const score of readKept(key)) {
    const r = await send(score).catch((err: unknown): KeptSend => (isNoSignal(err) ? { status: 'offline' } : { status: 'refused', error: 'Couldn’t save the score.' }));
    if (r.status === 'offline') break;
    if (r.status === 'later') continue;
    // Entered again or cleared while this one was out: what was done since stands, so this one only changes if it is still here.
    const still = readKept(key).find((k) => same(k, score));
    const unchanged = still?.keptAt === score.keptAt;
    if (r.status === 'sent') {
      if (unchanged) dropKept(key, score);
      sent.push({ ...score, id: r.id });
    } else if (unchanged) writeKept(key, [...readAll(key).filter((k) => !same(k, score)), { ...score, error: r.error, refusedAt: Date.now() }]);
  }
  return sent;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  // Another tab on this phone kept or sent one.
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith(CH_KEPT_PREFIX)) fn();
  };
  if (typeof window !== 'undefined') window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    if (typeof window !== 'undefined') window.removeEventListener('storage', onStorage);
  };
}

const snapshots = new Map<string, { raw: string; list: KeptScore[] }>();
const EMPTY: KeptScore[] = [];

function snapshot(key: string | null): KeptScore[] {
  if (!key) return EMPTY;
  const list = readKept(key);
  const raw = JSON.stringify(list);
  const last = snapshots.get(key);
  if (last && last.raw === raw) return last.list;
  const next = list.length ? list : EMPTY;
  snapshots.set(key, { raw, list: next });
  return next;
}

/** A plan's kept scores, kept current as scores are kept and sent (and across tabs). [] on the server and while hydrating. */
export function useKeptScores(key: string | null): KeptScore[] {
  return useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => EMPTY,
  );
}

const refusedSnapshots = new Map<string, { raw: string; list: RefusedScore[] }>();
const NONE: RefusedScore[] = [];

/** The refused kept scores of a plan, kept current. */
export function useRefusedScores(key: string | null): RefusedScore[] {
  return useSyncExternalStore(
    subscribe,
    () => {
      const list = refusedScores(key);
      if (!key || !list.length) return NONE;
      const raw = JSON.stringify(list);
      const last = refusedSnapshots.get(key);
      if (last && last.raw === raw) return last.list;
      refusedSnapshots.set(key, { raw, list });
      return list;
    },
    () => NONE,
  );
}
