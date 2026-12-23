'use client';

import { ChevronUp, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { restoreUIMessages } from '@/lib/coachhelm/v3/chat/restore';
import { stampCreated } from '../../../data/coachhelm-chat-days';
import type { ChatMessage } from '@/lib/coachhelm/v3/chat/types';
import type { ChatUIMessage } from '@/lib/coachhelm/v3/chat/engine/protocol';
import { Button } from '../../../ui/Button';

/** One page of older messages, as the conversation route serves it (`GET ?limit&before`). */
const PAGE = 200;

/**
 * R8 (audit 2026-12-02): a long chat opens at its newest page. This is the way to the rest: one quiet key at the top of the
 * thread that reads the page before the oldest shown and puts it above, until there is none. A read that fails says so in its
 * place, with Try again; it never claims the chat began here.
 */
export function EarlierMessages({
  conversationId,
  before,
  onLoaded,
}: {
  conversationId: string;
  /** The oldest shown message's time; null: the chat starts here. */
  before: string | null;
  /** Puts the page above the thread; false when it was refused (an answer is on its way), so the page was not shown. `next` is where the page before it begins. */
  onLoaded: (messages: ChatUIMessage[], next: string | null) => boolean;
}) {
  const [cursor, setCursor] = useState(before);
  const [state, setState] = useState<'idle' | 'loading' | 'failed'>('idle');
  if (!cursor) return null;
  const load = async () => {
    if (state === 'loading') return;
    setState('loading');
    try {
      const res = await fetch(`/api/coachhelm/v3/chat/conversations/${encodeURIComponent(conversationId)}?limit=${PAGE}&before=${encodeURIComponent(cursor)}`, { headers: { accept: 'application/json' } });
      if (!res.ok) throw new Error(`earlier ${res.status}`);
      const body = (await res.json()) as { messages?: ChatMessage[]; has_more?: boolean; next_before?: string | null };
      // A page the thread refused (an answer started meanwhile) was never shown: the cursor stays on it, so the key reads it again.
      const next = body.has_more && body.next_before ? body.next_before : null;
      if (onLoaded(stampCreated(restoreUIMessages(body.messages ?? [], { steps: true }), body.messages ?? []), next)) setCursor(next);
      setState('idle');
    } catch {
      setState('failed');
    }
  };
  return (
    <div className="ch-ask-earlier" data-ch-code="CH-13947">
      {state === 'failed' ? (
        <>
          <p role="alert">Earlier messages didn’t load.</p>
          <Button data-ctl="CTL-P013-305" size="sm" variant="ghost" leftIcon={RotateCw} onClick={() => void load()}>
            Try again
          </Button>
        </>
      ) : (
        <Button data-ctl="CTL-P013-306" size="sm" variant="ghost" leftIcon={ChevronUp} disabled={state === 'loading'} onClick={() => void load()}>
          {state === 'loading' ? 'Loading earlier messages' : 'Earlier messages'}
        </Button>
      )}
    </div>
  );
}
