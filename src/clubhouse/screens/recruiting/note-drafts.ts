'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChProspect } from '../../data/recruiting-shape';
import { useChSessionState } from '../../lib/session-state';
import { useClubhouseUserId } from '../../shell/context';

/** The words typed for one prospect. `sent` is the dated line they were last sent as, until they are changed again. */
interface Draft {
  text: string;
  sent?: string;
}
type Drafts = Record<string, Draft>;
const NONE: Drafts = {};
const without = (d: Drafts, id: string): Drafts => Object.fromEntries(Object.entries(d).filter(([k]) => k !== id));

/**
 * Notes being typed, one per prospect (REC-C4), kept for this visit so leaving the page half way through one doesn't lose
 * it. They are kept for the person who typed them and shown to nobody else; with no one to key them to (a preview), they
 * last as long as the page.
 *
 * A note can land with this page gone (saved as the coach left, or by a notice's Try again), so nobody here hears the
 * answer. The prospect's own notes say it instead: once they hold the line that was sent, the words are done with. Words
 * that were never sent are never dropped, whatever they say.
 */
export function useNoteDrafts(prospects: readonly ChProspect[], loaded: boolean) {
  const person = useClubhouseUserId();
  const kept = useChSessionState<Drafts>(`notes:${person ?? ''}`, NONE);
  const here = useState<Drafts>(NONE);
  const [drafts, setDrafts] = person ? kept : here;

  // A box opened and left empty isn't work to bring back.
  useEffect(() => {
    setDrafts((d) => (Object.values(d).every((x) => x.text.trim()) ? d : Object.fromEntries(Object.entries(d).filter(([, x]) => x.text.trim()))));
  }, [setDrafts]);

  useEffect(() => {
    if (!loaded) return;
    setDrafts((d) => {
      const left = Object.entries(d).filter(([id, x]) => {
        const p = prospects.find((one) => one.id === id);
        return !!p && !(x.sent && p.notes?.split('\n\n').join('\n').includes(x.sent.split('\n\n').join('\n')));
      });
      return left.length === Object.keys(d).length ? d : Object.fromEntries(left);
    });
  }, [prospects, loaded, setDrafts]);

  // Only a box the coach just opened takes the cursor; words brought back wait to be picked.
  const opening = useRef<string | null>(null);

  return {
    text: (id: string): string | null => drafts[id]?.text ?? null,
    open: (id: string, text: string) => {
      opening.current = id;
      setDrafts((d) => ({ ...d, [id]: { text } }));
    },
    type: (id: string, text: string) => setDrafts((d) => ({ ...d, [id]: { text } })),
    drop: (id: string) => setDrafts((d) => without(d, id)),
    /** These words are on their way as this line. */
    sending: (id: string, text: string, line: string) => setDrafts((d) => (d[id]?.text.trim() === text ? { ...d, [id]: { ...d[id]!, sent: line } } : d)),
    /** They landed: what was typed after them stays. */
    landed: (id: string, text: string) =>
      setDrafts((d) => {
        const now = d[id]?.text.trim();
        if (now === undefined) return d;
        const more = now.startsWith(text) ? now.slice(text.length).trim() : now;
        return more ? { ...d, [id]: { text: more } } : without(d, id);
      }),
    takeFocus: useCallback((id: string) => {
      const mine = opening.current === id;
      if (mine) opening.current = null;
      return mine;
    }, []),
  };
}
