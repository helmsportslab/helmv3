'use client';

import { useCallback, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';

/** One step back as the reader scrolls up. */
export const OLDER_PAGE = 50;
/** A search hit far back is read down to in larger steps, so it takes a few requests and not dozens. */
const REACH_PAGE = 500;

interface Row {
  id: string;
  created_at: string | null;
}

/** The oldest message loaded: its time as the server wrote it (to the microsecond), then its id for messages sharing one. */
export interface MessageCursor {
  id: string;
  createdAt: string;
}

export interface MessagePage<T> {
  /** Newest first, as read. */
  rows: T[];
  error: unknown;
}

export type ReadMessagePage<T> = (conversationId: string, limit: number, before: MessageCursor | null) => Promise<MessagePage<T>>;

/** The PostgREST filter for "before this message", in the thread's own order (time, then id). */
export function beforeFilter(c: MessageCursor): string {
  return `created_at.lt."${c.createdAt}",and(created_at.eq."${c.createdAt}",id.lt."${c.id}")`;
}

const isBefore = (row: Row, c: MessageCursor): boolean => {
  const at = row.created_at ?? '';
  return at < c.createdAt || (at === c.createdAt && row.id < c.id);
};

const cursorOf = (row: Row | undefined): MessageCursor | null => (row?.created_at ? { id: row.id, createdAt: row.created_at } : null);

/**
 * The newest `limit` messages, then on back past `downTo` (the oldest message the reader has already loaded), so a refresh
 * covers everything on screen and leaves no hole. `more` says whether anything older than what came back may exist.
 */
export async function readBackTo<T extends Row>(read: ReadMessagePage<T>, conversationId: string, limit: number, downTo: MessageCursor | null): Promise<MessagePage<T> & { more: boolean }> {
  const first = await read(conversationId, limit, null);
  if (first.error) return { ...first, more: false };
  const rows = [...first.rows];
  let more = first.rows.length >= limit;
  while (more && downTo) {
    const last = rows[rows.length - 1]!;
    if (last.id === downTo.id || isBefore(last, downTo)) break;
    const next = await read(conversationId, REACH_PAGE, cursorOf(last));
    if (next.error) return { rows: [], error: next.error, more: false };
    rows.push(...next.rows);
    more = next.rows.length >= REACH_PAGE;
  }
  return { rows, error: null, more };
}

interface Reach {
  conversationId: string;
  oldest: MessageCursor | null;
  hasOlder: boolean;
  /** The conversation is longer than its first page, so its start is worth naming once reached. */
  long: boolean;
}

export interface OlderMessages {
  /** The newest page has been read, so `hasOlder` is an answer and not a guess. */
  known: boolean;
  hasOlder: boolean;
  /** Everything is loaded, in a conversation long enough to have been paged. */
  atStart: boolean;
  loading: boolean;
  failed: boolean;
  /** Reads one page back. `still` resolves when the screen can take the rows without moving under a finger. */
  loadOlder: (still?: () => Promise<void>) => Promise<void>;
  /** Reads back to one message (a search hit), and a page past it. False when it is gone or couldn't be read. */
  loadTo: (messageId: string) => Promise<boolean>;
}

/**
 * The part of a conversation above its first page (messages-01). The thread read the newest 200 messages and stopped, so
 * anything older could not be opened. What is loaded is always one unbroken run ending at the newest message: a page is
 * read before the oldest one loaded, by time and then id, and a search hit fills the run down to itself.
 */
export function useOlderMessages<T extends Row>(
  conversationId: string,
  {
    read,
    locate,
    setMessages,
    onError,
  }: {
    read: ReadMessagePage<T>;
    /** Where a message sits, or null when it is gone or not the viewer's to read. */
    locate: (conversationId: string, messageId: string) => Promise<MessageCursor | null>;
    setMessages: Dispatch<SetStateAction<T[]>>;
    onError: (err: unknown, conversationId: string) => void;
  },
) {
  const reach = useRef<Reach | null>(null);
  // One stay in one conversation. Leaving and coming back is a new stay: a page asked for in the last one is dropped, since
  // what is on screen starts again from the newest page.
  const visit = useRef({ conversationId });
  if (visit.current.conversationId !== conversationId) {
    visit.current = { conversationId };
    reach.current = null;
  }
  const deps = useRef({ read, locate, onError });
  deps.current = { read, locate, onError };
  const [shown, setShown] = useState<{ reach: Reach | null; loading: boolean; failed: boolean }>({ reach: null, loading: false, failed: false });
  const running = useRef<{ visit: object; done: Promise<void> } | null>(null);

  const reachOf = useCallback((id: string) => (reach.current?.conversationId === id ? reach.current : null), []);

  /** The newest page landed (or a refresh of everything loaded). */
  const landed = useCallback((id: string, oldest: T | undefined, hasOlder: boolean) => {
    if (visit.current.conversationId !== id) return;
    const was = reach.current;
    reach.current = { conversationId: id, oldest: cursorOf(oldest), hasOlder, long: hasOlder || !!was?.long };
    setShown({ reach: reach.current, loading: running.current?.visit === visit.current, failed: false });
  }, []);

  /** Reads pages until `enough` or the start, and puts them above what is loaded in one go. */
  const run = useCallback(
    (pageSize: number, enough: (oldest: MessageCursor) => boolean, still?: () => Promise<void>): Promise<void> => {
      const here = visit.current;
      const id = here.conversationId;
      if (running.current?.visit === here) return running.current.done;
      const from = reachOf(id);
      if (!id || !from?.oldest || !from.hasOlder) return Promise.resolve();
      setShown({ reach: from, loading: true, failed: false });
      const work = async () => {
        const found: T[] = [];
        let oldest: MessageCursor = from.oldest!;
        let hasOlder = true;
        let error: unknown;
        do {
          const size: number = enough(oldest) ? OLDER_PAGE : pageSize;
          const page: MessagePage<T> = await deps.current.read(id, size, oldest).catch((err: unknown) => ({ rows: [], error: err }));
          if (visit.current !== here) return;
          error = page.error;
          if (error) break;
          found.push(...page.rows);
          hasOlder = page.rows.length >= size;
          oldest = cursorOf(page.rows[page.rows.length - 1]) ?? oldest;
          if (size === OLDER_PAGE) break;
        } while (hasOlder);
        if (error) deps.current.onError(error, id);
        if (found.length && still) {
          await still();
          if (visit.current !== here) return;
        }
        if (found.length) {
          reach.current = { conversationId: id, oldest, hasOlder, long: true };
          setMessages((prev) => {
            const have = new Set(prev.map((m) => m.id));
            return [...found.filter((m) => !have.has(m.id)).reverse(), ...prev];
          });
        } else if (!error) reach.current = { ...from, hasOlder: false };
        setShown({ reach: reach.current, loading: false, failed: !!error });
      };
      const done = work().finally(() => {
        if (running.current?.done === done) running.current = null;
      });
      running.current = { visit: here, done };
      return done;
    },
    [reachOf, setMessages],
  );

  const loadOlder = useCallback((still?: () => Promise<void>) => run(OLDER_PAGE, () => false, still), [run]);

  const loadTo = useCallback(
    async (messageId: string): Promise<boolean> => {
      const here = visit.current;
      const id = here.conversationId;
      if (!id) return false;
      const at = await deps.current.locate(id, messageId).catch((err: unknown) => {
        deps.current.onError(err, id);
        return null;
      });
      if (!at || visit.current !== here) return false;
      const reached = () => {
        const oldest = reachOf(id)?.oldest;
        return !!oldest && (oldest.id === at.id || isBefore({ id: oldest.id, created_at: oldest.createdAt }, at));
      };
      // A page may already be on its way (the reader was near the top): it lands first, then this reads on from there.
      if (running.current?.visit === here) await running.current.done;
      if (visit.current !== here) return false;
      if (!reached()) await run(REACH_PAGE, (oldest) => oldest.id === at.id || isBefore({ id: oldest.id, created_at: oldest.createdAt }, at));
      return visit.current === here && reached();
    },
    [reachOf, run],
  );

  const mine = shown.reach?.conversationId === conversationId ? shown : null;
  const older: OlderMessages = useMemo(
    () => ({
      known: !!mine,
      hasOlder: !!mine?.reach?.hasOlder,
      atStart: !!mine?.reach?.long && !mine.reach.hasOlder,
      loading: !!mine?.loading,
      failed: !!mine?.failed,
      loadOlder,
      loadTo,
    }),
    [mine, loadOlder, loadTo],
  );
  return { older, reachOf, landed };
}
