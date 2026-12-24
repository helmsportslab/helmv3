'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { getGolfMarkedUnread, setGolfMarkedUnread } from '@/app/golf/actions/message-marks';
import { chAfterArrival } from '../../lib/nav-motion';
import { chReport } from '../../lib/track';
import { readMarkedUnread, withMark, writeMarkedUnread } from './marked-unread';

/**
 * The conversations the viewer marked unread (item 33). The mark is saved on the viewer's own seat, so their other
 * devices and the badge see it. On a database without that column (the migration 20261223090200 is held) it is kept in
 * this browser, as before (marked-unread.ts), and marks this browser already held move up once the column is there.
 */
export function useMarkedUnread(viewerId: string) {
  const [marked, setMarked] = useState<ReadonlySet<string>>(() => readMarkedUnread(viewerId));
  const current = useRef(marked);
  current.current = marked;
  /** True once the account is known to hold marks. */
  const saved = useRef(false);
  /** Marks changed here before the first read answered: they win over it. */
  const changed = useRef(new Map<string, boolean>());

  const write = useCallback(async (id: string, unread: boolean): Promise<boolean> => {
    const res = await setGolfMarkedUnread(id, unread).catch((err: unknown) => {
      chReport(err, { surface: 'messages.conversations', action: 'markUnread', severity: 'low', extra: { conversationId: id } });
      return { success: false as const };
    });
    return res.success;
  }, []);

  useEffect(() => {
    let live = true;
    const cancel = chAfterArrival(() => {
      void getGolfMarkedUnread().then(
        (res) => {
          if (!live || !res.success || !res.supported) return;
          saved.current = true;
          const held = readMarkedUnread(viewerId);
          const next = new Set([...res.ids, ...held]);
          for (const [id, unread] of changed.current) {
            if (unread) next.add(id);
            else next.delete(id);
          }
          setMarked(next);
          // This browser's marks move to the account; kept here until each one is there.
          void Promise.all([...next].filter((id) => !res.ids.includes(id)).map((id) => write(id, true))).then((ok) => {
            if (ok.every(Boolean)) writeMarkedUnread(viewerId, new Set());
          });
          for (const id of res.ids) if (!next.has(id)) void write(id, false);
        },
        (err: unknown) => chReport(err, { surface: 'messages.conversations', action: 'readMarks', severity: 'low' }),
      );
    });
    return () => {
      live = false;
      cancel();
    };
  }, [viewerId, write]);

  const apply = useCallback(
    (id: string, unread: boolean) => {
      const next = withMark(current.current, id, unread);
      if (next === current.current) return false;
      current.current = next;
      changed.current.set(id, unread);
      setMarked(next);
      if (!saved.current) writeMarkedUnread(viewerId, next);
      return true;
    },
    [viewerId],
  );

  /** Set or take off a mark, saving it behind. */
  const mark = useCallback(
    (id: string, unread: boolean) => {
      if (apply(id, unread) && saved.current) void write(id, unread);
    },
    [apply, write],
  );

  /** Mark as unread, asked for by the viewer: waits for the save, and takes the mark back when it fails. */
  const saveUnread = useCallback(
    async (id: string): Promise<boolean> => {
      const added = apply(id, true);
      if (!saved.current || !added) return true;
      if (await write(id, true)) return true;
      apply(id, false);
      return false;
    },
    [apply, write],
  );

  return { marked, mark, saveUnread };
}
