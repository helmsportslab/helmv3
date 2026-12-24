'use client';

import { useEffect, useMemo, useState } from 'react';
import { getGolfConversationParticipantIdentities } from '@/app/golf/actions/messages';
import { chReport } from '../../lib/track';

/** The most conversations the action answers for in one ask. */
const PER_ASK = 100;
const NOBODY: ReadonlySet<string> = new Set();

/**
 * Of these two-person chats, the ones whose other person has left the team the chat belongs to (messages-40). `ids` are
 * only those whose other person the team's directory does not have, so most inboxes ask nothing. A failed ask is reported
 * and leaves the chat as it was.
 */
export function useWhoLeft(ids: string[]): ReadonlySet<string> {
  const [left, setLeft] = useState<ReadonlySet<string>>(NOBODY);
  const key = useMemo(() => [...ids].sort().join(','), [ids]);
  useEffect(() => {
    if (!key) return;
    let live = true;
    const all = key.split(',');
    const asks: string[][] = [];
    for (let i = 0; i < all.length; i += PER_ASK) asks.push(all.slice(i, i + PER_ASK));
    void Promise.all(asks.map((some) => getGolfConversationParticipantIdentities(some)))
      .then((answers) => {
        if (!live) return;
        const gone = answers.flatMap((a) => a?.participants ?? []).filter((p) => p.leftTeam).map((p) => p.conversationId);
        setLeft(gone.length ? new Set(gone) : NOBODY);
      })
      .catch((e) => chReport(e, { surface: 'messages', action: 'who-left' }));
    return () => {
      live = false;
    };
  }, [key]);
  return left;
}
