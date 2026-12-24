'use client';

import { OUTBOX_PREFIX, outboxConversations, readOutbox, waitingEntries } from '@/lib/golf/message-outbox';
import { CH_KEPT_PREFIX, keptKey, keptPlans, readKept, refusedScores, staleScores } from './kept-scores';
import { readTicks, restoreTick, sendKeptTicks, staleTicks, tickKey } from './kept-ticks';
import { CH_DRAFT_PREFIX, clearAllLocalDrafts } from './use-local-draft';

/**
 * What a person wrote belongs to that person (messages-15 and login-11, one rule). A sign-out they choose sends what is
 * waiting first and asks about anything that can't go; only then is it forgotten, with every draft they typed. A session
 * that only runs out deletes nothing unsent: it stays under that person's id, shown to and sent for nobody else, and is
 * theirs again when they sign in.
 *
 * Unsent here means messages in the outbox (`golf.outbox:v1:<user>:`) and what Practice kept for want of signal:
 * scores (`ch-kept-scores:v1:<user>:`) and marks on own work and make-ups (`kept-ticks.ts`). Rounds have their own queue and rules (OfflineSync) and are not touched.
 */
export interface Unsent {
  messages: number;
  scores: number;
  /** Own work and make-ups a player marked. */
  marks: number;
  /** How many of them would still send themselves later. The rest were refused and need the person. */
  waiting: number;
}
export type SignOutAnswer = 'stay' | 'leave';

/** How long a sign-out waits for what is unsent to go before it asks instead. */
export const CH_SEND_BEFORE_SIGN_OUT_MS = 8000;

interface SignOutHost {
  userId: string;
  ask: (left: Unsent) => Promise<SignOutAnswer>;
  /** The send has started and may take a few seconds: say so. */
  sending?: (left: Unsent) => void;
}
let host: SignOutHost | null = null;

/** The shell offers itself to ask the question (shell/UnsentWork.tsx). Returns how to take the offer back. */
export function hostSignOutQuestion(next: SignOutHost): () => void {
  host = next;
  return () => {
    if (host === next) host = null;
  };
}

/** The person the shell on screen belongs to, or null outside it. */
export const hostedUserId = (): string | null => host?.userId ?? null;

/** Asks before a sign-out that would lose something; null when no shell is on screen to ask. */
export async function askBeforeSignOut(left: Unsent): Promise<SignOutAnswer | null> {
  return host ? host.ask(left) : null;
}

function storageKeys(s: Storage): string[] {
  return Array.from({ length: s.length }, (_, i) => s.key(i)).filter((k): k is string => k !== null);
}
/** Removes every key `match` picks. Unreadable storage holds nothing to remove. */
function sweep(kind: 'localStorage' | 'sessionStorage', match: (key: string) => boolean): void {
  try {
    const s = window[kind];
    for (const k of storageKeys(s).filter(match)) s.removeItem(k);
  } catch {
    // Private mode or a blocked store.
  }
}

function countUnsent(userId: string): Unsent | null {
  const messages = outboxConversations(userId).reduce((n, c) => n + readOutbox(userId, c).length, 0);
  const keys = keptPlans(userId).map((p) => keptKey(userId, p));
  const total = (read: (key: string | null) => unknown[]) => keys.reduce((n, k) => n + read(k).length, 0);
  const kept = total(readKept);
  // Refused, or waited more than a week: neither sends by itself, and neither is dropped unasked.
  const scores = kept + total(refusedScores) + total(staleScores);
  const ticks = readTicks(tickKey(userId)).length;
  const marks = ticks + staleTicks(tickKey(userId)).length;
  if (!messages && !scores && !marks) return null;
  return { messages, scores, marks, waiting: waitingEntries(userId).length + kept + ticks };
}

async function sendScores(userId: string): Promise<void> {
  const plans = keptPlans(userId);
  if (!plans.length) return;
  const { sendPlanScores } = await import('./send-kept-scores');
  for (const plan of plans) await sendPlanScores(userId, plan);
}
async function sendMarks(userId: string): Promise<void> {
  const key = tickKey(userId);
  if (!readTicks(key).length) return;
  const { sendTick } = await import('./send-kept-ticks');
  const { refused } = await sendKeptTicks(key, (t) => sendTick(userId, t));
  // Sending forgets a refused mark because Practice says it at once. Here nothing has yet, so it goes back to be asked about.
  for (const { error: _said, ...tick } of refused) restoreTick(key, tick);
}
async function sendMessages(userId: string): Promise<void> {
  const { drainMessageOutbox } = await import('@/hooks/golf/use-golf-messages');
  await drainMessageOutbox(userId);
}

/** Sends what this person has waiting, for a few seconds at most, and answers what is still here (null: nothing). */
export async function sendUnsent(userId: string): Promise<Unsent | null> {
  const before = countUnsent(userId);
  if (!before || !before.waiting || navigator.onLine === false) return before;
  host?.sending?.(before);
  const sends = Promise.allSettled([waitingEntries(userId).length ? sendMessages(userId) : null, sendScores(userId), sendMarks(userId)]);
  let timer = 0;
  await Promise.race([sends, new Promise((done) => (timer = window.setTimeout(done, CH_SEND_BEFORE_SIGN_OUT_MS)))]);
  window.clearTimeout(timer);
  return countUnsent(userId);
}

/** Session keys that belong to this device or this launch, not to what someone typed or opened. */
const DEVICE_SESSION_KEYS = new Set(['ch-deeplink-launch-seen', 'ch-signal-session', 'ch-brand-write']);
const THREAD_DRAFTS = 'ch.msg.drafts.';

/**
 * Forgets what this person typed and left on the device: every form draft, every half-written message or question, and
 * with `unsent` what has not sent. Another person's drafts and unsent work, left here when their session ran out, stay
 * theirs. The theme, the clock, units and other device settings are not typed work and stay.
 *
 * With no person known (the session had already ended) nothing unsent is touched, and every form draft goes, as before.
 */
export function forgetTypedWork(userId: string | null, { unsent }: { unsent: boolean }): void {
  if (typeof window === 'undefined') return;
  sweep('sessionStorage', (k) => /^ch[.:-]/.test(k) && !DEVICE_SESSION_KEYS.has(k) && !(k.startsWith(THREAD_DRAFTS) && k !== `${THREAD_DRAFTS}${userId}`));
  if (!userId) {
    clearAllLocalDrafts();
    return;
  }
  const gone = [`${CH_DRAFT_PREFIX}${userId}:`, ...(unsent ? [`${OUTBOX_PREFIX}${userId}:`, `${CH_KEPT_PREFIX}${userId}:`] : [])];
  const own = new Set([`ch.msg.unread.${userId}`, `ch.msg.safety.${userId}`, ...(unsent ? [tickKey(userId)] : [])]);
  sweep('localStorage', (k) => own.has(k) || gone.some((p) => k.startsWith(p)));
}
