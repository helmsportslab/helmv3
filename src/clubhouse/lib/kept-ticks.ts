'use client';

import { useSyncExternalStore } from 'react';
import { CH_KEPT_MAX_AGE_MS, CH_KEPT_PREFIX, isNoSignal } from './kept-scores';

/**
 * A player's practice ticks kept on this phone (PRAC-C6): their own work marked done, or a make-up, with no signal. The same
 * promise as `kept-scores.ts`: kept under the signed-in person, replaced by a newer tick for the same line, sent when the
 * connection is back, and a refusal comes back as one instead of vanishing. One that waited more than a week no longer sends
 * by itself, and it is never dropped unsaid: it stays until that person sends or deletes it (`stale`, the WaitingScores card)
 * or marks the line again. A sign-out sends that person's first and asks about what can't go (`unsent-work.ts`); a session
 * that runs out leaves them here, and they send when that person is back.
 */

/** Own work names its block; a make-up is a plan of its own, so its block is null. */
export interface TickOf {
  kind: 'own' | 'makeup';
  planId: string;
  blockId: string | null;
}

export interface KeptTick extends TickOf {
  done: boolean;
  /** When it was kept (epoch ms): the order they are sent in, and how the server tells it from a newer mark. */
  keptAt: number;
  /** What it was for, to say away from its own line. */
  label?: string;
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

/** Everything a key holds, oldest first, whatever its age. */
function readAll(key: string | null): KeptTick[] {
  if (!key || typeof window === 'undefined') return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(key) ?? '[]') as unknown;
    const list = Array.isArray(parsed) ? parsed.filter(valid) : [];
    return list.sort((a, b) => a.keptAt - b.keptAt);
  } catch {
    return [];
  }
}

const isStale = (t: KeptTick, now: number) => now - t.keptAt > CH_KEPT_MAX_AGE_MS;

/** The ticks waiting to be sent. */
export function readTicks(key: string | null, now: number = Date.now()): KeptTick[] {
  return readAll(key).filter((t) => !isStale(t, now));
}

/** The ticks that waited more than a week: still here, sent only when the person who marked them says so. */
export function staleTicks(key: string | null, now: number = Date.now()): KeptTick[] {
  return readAll(key).filter((t) => isStale(t, now));
}

const listeners = new Set<() => void>();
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
  return write(key, [...readAll(key).filter((k) => !sameTick(k, tick)), { ...tick, keptAt: now }]);
}

/** Forgets a line's kept tick, however old, and answers it: it was sent or deleted, or the line is being marked again. */
export function dropTick(key: string | null, tick: TickOf): KeptTick | null {
  if (!key) return null;
  const list = readAll(key);
  const had = list.find((k) => sameTick(k, tick)) ?? null;
  if (had) write(key, list.filter((k) => !sameTick(k, tick)));
  return had;
}

/** Puts back a tick that was just dropped, as it was, unless that line was marked again since. */
export function restoreTick(key: string | null, tick: KeptTick | null): void {
  if (!key || !tick) return;
  const list = readAll(key);
  if (!list.some((k) => sameTick(k, tick))) write(key, [...list, tick]);
}

/** A kept tick that was saved while the app is open: what its line reads as until the page is read again. */
export interface SentTick extends KeptTick {
  sentAt: number;
}
const sentByKey = new Map<string, SentTick[]>();

/** Sends one kept tick and settles it: sent or refused forgets it (the caller says a refusal), anything else leaves it waiting. */
async function sendOne(key: string, tick: KeptTick, send: (tick: KeptTick) => Promise<TickSend>): Promise<TickSend> {
  const r = await send(tick).catch((err: unknown): TickSend => (isNoSignal(err) ? { status: 'offline' } : { status: 'refused', error: 'Couldn’t mark it done. Try again.' }));
  if (r.status === 'offline' || r.status === 'later') return r;
  // Marked again while this one was out: the newer tick stands and goes next time.
  if (readAll(key).find((k) => sameTick(k, tick))?.keptAt !== tick.keptAt) return r.status === 'sent' ? r : { status: 'later' };
  if (r.status === 'sent') sentByKey.set(key, [...(sentByKey.get(key) ?? []).filter((k) => !sameTick(k, tick)), { ...tick, sentAt: Date.now() }]);
  dropTick(key, tick);
  return r;
}

const sending = new Set<string>();

/** Sends a person's kept ticks, oldest first, and stops at the first that still has no signal. One that failed for a moment stays and the next is tried. One run at a time. */
export async function sendKeptTicks(key: string | null, send: (tick: KeptTick) => Promise<TickSend>): Promise<{ sent: number; refused: RefusedTick[] }> {
  const out = { sent: 0, refused: [] as RefusedTick[] };
  if (!key || sending.has(key)) return out;
  sending.add(key);
  try {
    for (const tick of readTicks(key)) {
      const r = await sendOne(key, tick, send);
      if (r.status === 'offline') break;
      if (r.status === 'sent') out.sent += 1;
      if (r.status === 'refused') out.refused.push({ ...tick, error: r.error });
    }
  } finally {
    sending.delete(key);
  }
  return out;
}

/** Sends one tick that waited more than a week, because the person who marked it asked. */
export function sendStaleTick(key: string, tick: KeptTick, send: (tick: KeptTick) => Promise<TickSend>): Promise<TickSend> {
  return sendOne(key, tick, send);
}

export interface TickState {
  /** Waiting to be sent. */
  kept: KeptTick[];
  /** Waited more than a week: they no longer send by themselves. */
  stale: KeptTick[];
  /** Saved from this phone while the app is open, the last one a line. */
  sent: SentTick[];
}
const EMPTY: TickState = { kept: [], stale: [], sent: [] };
const snapshots = new Map<string, { raw: string; state: TickState }>();

function snapshot(key: string | null): TickState {
  if (!key) return EMPTY;
  const state = { kept: readTicks(key), stale: staleTicks(key), sent: sentByKey.get(key) ?? [] };
  if (!state.kept.length && !state.stale.length && !state.sent.length) return EMPTY;
  const raw = JSON.stringify(state);
  const last = snapshots.get(key);
  if (last?.raw === raw) return last.state;
  snapshots.set(key, { raw, state });
  return state;
}

/**
 * Whether a line reads as done: what is kept on this phone, then the last thing saved from here since the page opened (a tap,
 * or a kept tick that was sent), then what the page read. Only something saved counts as saved: a tick that waited too long
 * or was refused leaves the line as the page read it.
 */
export function tickDone(state: TickState, tick: TickOf, saved: { done: boolean; at: number } | null | undefined, since: number, read: boolean): boolean {
  const kept = state.kept.find((t) => sameTick(t, tick));
  if (kept) return kept.done;
  const sent = state.sent.find((t) => sameTick(t, tick) && t.sentAt >= since);
  if (sent && (!saved || sent.sentAt >= saved.at)) return sent.done;
  return saved ? saved.done : read;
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

/** A person's kept ticks, and the ones sent since, kept current. Empty on the server and while hydrating. */
export function useKeptTicks(key: string | null): TickState {
  return useSyncExternalStore(
    subscribe,
    () => snapshot(key),
    () => EMPTY,
  );
}
