'use client';

import { useSyncExternalStore } from 'react';
import { CH_KEPT_PREFIX, isNoSignal } from './kept-scores';

/**
 * A player's practice ticks kept on this phone (PRAC-C6): their own work marked done, or a make-up, with no signal. The same
 * promise as `kept-scores.ts`: kept under the signed-in person, replaced by a newer tick for the same line, sent when the
 * connection is back however long that takes (work done stays done), and a refusal comes back as one instead of vanishing. The key sits under the kept scores' prefix, so
 * the sweep every sign-out runs (`clearAllKeptScores`) takes these with it.
 */

/** Own work names its block; a make-up is a plan of its own, so its block is null. */
export interface TickOf {
  kind: 'own' | 'makeup';
  planId: string;
  blockId: string | null;
}

export interface KeptTick extends TickOf {
  done: boolean;
  /** When it was kept (epoch ms): the order they are sent in. */
  keptAt: number;
}

export interface RefusedTick extends KeptTick {
  error: string;
}

export type TickSend = { status: 'sent' } | { status: 'refused'; error: string } | { status: 'offline' } | { status: 'later' };

export const sameTick = (a: TickOf, b: TickOf) => a.kind === b.kind && a.planId === b.planId && a.blockId === b.blockId;

/** The key a person's kept ticks live under, or null with no one signed in. */
export function tickKey(userId: string | null | undefined): string | null {
  return userId ? `${CH_KEPT_PREFIX}ticks:${userId}` : null;
}

function valid(t: unknown): t is KeptTick {
  const k = t as Partial<KeptTick> | null;
  return !!k && (k.kind === 'own' || k.kind === 'makeup') && typeof k.planId === 'string' && (k.blockId === null || typeof k.blockId === 'string') && typeof k.done === 'boolean' && typeof k.keptAt === 'number';
}

export function readTicks(key: string | null): KeptTick[] {
  if (!key || typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown;
    const list = Array.isArray(parsed) ? parsed.filter(valid) : [];
    return list.sort((a, b) => a.keptAt - b.keptAt);
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();
const refusedByKey = new Map<string, RefusedTick[]>();
const changed = () => {
  for (const l of listeners) l();
};

function write(key: string, list: KeptTick[]): boolean {
  try {
    if (list.length) window.localStorage.setItem(key, JSON.stringify(list));
    else window.localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  } finally {
    changed();
  }
}

/** Keeps a tick to send later, replacing a kept one for the same line. False when nothing could be kept. */
export function keepTick(key: string | null, tick: Omit<KeptTick, 'keptAt'>, now: number = Date.now()): boolean {
  if (!key) return false;
  return write(key, [...readTicks(key).filter((k) => !sameTick(k, tick)), { ...tick, keptAt: now }]);
}

/** Forgets a line's kept tick and any refusal: it was sent, or marked again since. */
export function dropTick(key: string | null, tick: TickOf): void {
  if (!key) return;
  const refused = refusedByKey.get(key) ?? [];
  refusedByKey.set(key, refused.filter((r) => !sameTick(r, tick)));
  const list = readTicks(key);
  if (list.some((k) => sameTick(k, tick))) write(key, list.filter((k) => !sameTick(k, tick)));
  else if (refused.length) changed();
}

const sending = new Set<string>();

/** Sends a person's kept ticks, oldest first, and stops at the first that still has no signal. One that failed for a moment stays and the next is tried. One run at a time. */
export async function sendKeptTicks(key: string | null, send: (tick: KeptTick) => Promise<TickSend>): Promise<{ sent: number; refused: RefusedTick[] }> {
  const out = { sent: 0, refused: [] as RefusedTick[] };
  if (!key || sending.has(key)) return out;
  sending.add(key);
  try {
    for (const tick of readTicks(key)) {
      const r = await send(tick).catch((err: unknown): TickSend => (isNoSignal(err) ? { status: 'offline' } : { status: 'refused', error: 'Couldn’t mark it done. Try again.' }));
      if (r.status === 'offline') break;
      if (r.status === 'later') continue;
      // Marked again while this one was out: the newer tick stands and goes next time.
      const now = readTicks(key).find((k) => sameTick(k, tick));
      if (r.status === 'sent') out.sent += 1;
      else if (now?.keptAt === tick.keptAt) out.refused.push({ ...tick, error: r.error });
      if (now?.keptAt === tick.keptAt) {
        dropTick(key, tick);
        if (r.status === 'refused') {
          refusedByKey.set(key, [...(refusedByKey.get(key) ?? []), { ...tick, error: r.error }]);
          changed();
        }
      }
    }
  } finally {
    sending.delete(key);
  }
  return out;
}

export interface TickState {
  kept: KeptTick[];
  refused: RefusedTick[];
}
const EMPTY: TickState = { kept: [], refused: [] };
const snapshots = new Map<string, { raw: string; state: TickState }>();

function snapshot(key: string | null): TickState {
  if (!key) return EMPTY;
  const state = { kept: readTicks(key), refused: refusedByKey.get(key) ?? [] };
  if (!state.kept.length && !state.refused.length) return EMPTY;
  const raw = JSON.stringify(state);
  const last = snapshots.get(key);
  if (last?.raw === raw) return last.state;
  snapshots.set(key, { raw, state });
  return state;
}

function subscribe(fn: () => void): () => void {
  listeners.add(fn);
  const onStorage = (e: StorageEvent) => {
    if (!e.key || e.key.startsWith(CH_KEPT_PREFIX)) fn();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener('storage', onStorage);
  };
}

/** A person's kept and refused ticks, kept current. Empty on the server and while hydrating. */
export function useKeptTicks(key: string | null): TickState {
  return useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => EMPTY,
  );
}
