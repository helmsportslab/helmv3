'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getGolfMessageSafety } from '@/app/golf/actions/message-safety';
import { chReport } from '../../lib/track';

/**
 * Report and block in Messages (App Store Guideline 1.2), the screen's half. A message from someone the viewer blocked,
 * or one they reported, is not drawn for them (`visibilityFor`), in groups and one-to-ones alike, whether it came with
 * the first read or later over realtime: the thread is derived from the hook's rows through this rule. The database holds
 * the same rule (`hidden_from_me`, migration 20261223030000) for what it counts and lists: unread, the inbox line, files.
 *
 * Two cases are covered instead of hidden, with a line in place of the words and a tap to read them:
 *   - a blocked coach's post in the Team Channel: it can hold a tee time or a van call the player still needs;
 *   - anyone's message while the block list has never been read on this device and can't be read now.
 *
 * The list is kept on the device per person, so a failed read uses the last good one. It is read again until it answers.
 * Until the reports migration is applied the read answers `available: false`, and the screens offer no Report or Block.
 */

export type ChReportReason = 'harassment' | 'hate' | 'sexual' | 'violence' | 'spam' | 'other';

/** The report sheet's reasons, in order (the table's check constraint holds the same six). */
export const REPORT_REASONS: ReadonlyArray<{ value: ChReportReason; label: string; hint: string }> = [
  { value: 'harassment', label: 'Harassment or bullying', hint: 'Targeting, threatening or putting someone down' },
  { value: 'hate', label: 'Hate', hint: 'Attacks on who someone is' },
  { value: 'sexual', label: 'Sexual content', hint: 'Explicit or unwanted sexual messages' },
  { value: 'violence', label: 'Violence or self-harm', hint: 'Threats, or someone at risk' },
  { value: 'spam', label: 'Spam', hint: 'Scams, ads or repeated junk' },
  { value: 'other', label: 'Something else', hint: 'Tell us in the note' },
];

export const REPORT_NOTE_MAX = 500;

export interface ChSafetyState {
  available: boolean;
  /** `ready`: a list is known (read now, or the last good one). `loading`: the first read is out. `failed`: none could be read yet. */
  status: 'loading' | 'ready' | 'failed';
  blocked: ReadonlySet<string>;
  reported: ReadonlySet<string>;
}

const EMPTY: ChSafetyState = { available: false, status: 'loading', blocked: new Set(), reported: new Set() };

type Lists = Pick<ChSafetyState, 'blocked' | 'reported'>;
export type ChVisibility = 'shown' | 'covered' | 'hidden';

/** Where a message sits, for the one exception to hiding: a coach's post in the Team Channel. */
export interface ChMessagePlace {
  channel: boolean;
  senderIsCoach: boolean;
}

/** Whether the viewer sees a message: their own always; a reported one never; a blocked person's never, but for the exception above. */
export function visibilityFor(m: { id: string; senderId: string; mine: boolean }, s: Lists, place?: ChMessagePlace): ChVisibility {
  if (m.mine) return 'shown';
  if (s.reported.has(m.id)) return 'hidden';
  if (!s.blocked.has(m.senderId)) return 'shown';
  return place?.channel && place.senderIsCoach ? 'covered' : 'hidden';
}

/** Whether a message is left out of the thread for the viewer altogether. */
export const hiddenForViewer = (m: { id: string; senderId: string; mine: boolean }, s: Lists, place?: ChMessagePlace) => visibilityFor(m, s, place) === 'hidden';

/** What a covered message says wherever its words would be: the thread, a quote of it, a preview, the screen reader's line. */
export const COVERED_TEXT = { blocked: 'Message from someone you blocked', checking: 'Message not shown yet' } as const;

const keyOf = (userId: string) => `ch.msg.safety.${userId}`;
const idsOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string' && id.length > 0) : []);

/** The last list this device read for this person, or null when it never has (or storage is off). */
export function readKeptSafety(userId: string): Lists | null {
  try {
    const raw = typeof localStorage === 'undefined' ? null : localStorage.getItem(keyOf(userId));
    const kept = raw ? (JSON.parse(raw) as { blocked?: unknown; reported?: unknown } | null) : null;
    return kept ? { blocked: new Set(idsOf(kept.blocked)), reported: new Set(idsOf(kept.reported)) } : null;
  } catch {
    // Blocked or malformed storage: as if never read.
    return null;
  }
}

function keepSafety(userId: string, s: Lists): void {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(keyOf(userId), JSON.stringify({ blocked: [...s.blocked], reported: [...s.reported] }));
  } catch {
    // A refused write: the list is read again next time.
  }
}

/** A first read that hangs is a failed one by now: the thread opens with others' messages covered. */
const GIVE_UP_MS = 6_000;
/** After a failed read: soon, then less often, until one answers. */
const RETRY_MS = [2_000, 8_000, 30_000];
const retryIn = (failures: number) => RETRY_MS[Math.min(failures, RETRY_MS.length) - 1] ?? 30_000;

function startFor(userId: string): ChSafetyState {
  const kept = readKeptSafety(userId);
  return kept ? { available: true, status: 'ready', ...kept } : EMPTY;
}

export function useMessageSafety(viewerUserId: string) {
  const [state, setState] = useState<ChSafetyState>(() => startFor(viewerUserId));
  // Blocks and reports made here. One made while a read is out would be lost to that read's older answer, so it reads again.
  const changes = useRef(0);
  useEffect(() => {
    let live = true;
    let failures = 0;
    let timer = 0;
    setState(startFor(viewerUserId));
    const giveUp = window.setTimeout(() => setState((s) => (s.status === 'loading' ? { ...s, status: 'failed' } : s)), GIVE_UP_MS);
    const read = async () => {
      window.clearTimeout(timer);
      const before = changes.current;
      try {
        const r = await getGolfMessageSafety();
        if (!live) return;
        if (!r.success) throw new Error(r.error);
        if (before !== changes.current) return void read();
        failures = 0;
        const lists = { blocked: new Set(r.blockedUserIds), reported: new Set(r.reportedMessageIds) };
        if (r.available) keepSafety(viewerUserId, lists);
        setState({ available: r.available, status: 'ready', ...lists });
      } catch (err) {
        if (!live) return;
        failures += 1;
        if (failures === 1) chReport(err, { surface: 'messages.safety', action: 'getGolfMessageSafety', severity: 'low' });
        setState((s) => (s.status === 'loading' ? { ...s, status: 'failed' } : s));
        timer = window.setTimeout(() => void read(), retryIn(failures));
      }
    };
    void read();
    const online = () => {
      if (failures > 0) void read();
    };
    window.addEventListener('online', online);
    return () => {
      live = false;
      window.clearTimeout(giveUp);
      window.clearTimeout(timer);
      window.removeEventListener('online', online);
    };
  }, [viewerUserId]);
  const change = useCallback(
    (make: (s: ChSafetyState) => ChSafetyState) => {
      changes.current += 1;
      setState((s) => {
        const next = make(s);
        // Only a list that was read is kept: one block on top of an unread list would pass for the whole of it.
        if (next.status === 'ready') keepSafety(viewerUserId, next);
        return next;
      });
    },
    [viewerUserId],
  );
  const setBlocked = useCallback(
    (userId: string, on: boolean) =>
      change((s) => {
        const blocked = new Set(s.blocked);
        if (on) blocked.add(userId);
        else blocked.delete(userId);
        return { ...s, blocked };
      }),
    [change],
  );
  const addReported = useCallback((messageId: string) => change((s) => ({ ...s, reported: new Set(s.reported).add(messageId) })), [change]);
  return { state, setBlocked, addReported };
}
