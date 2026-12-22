import { useLayoutEffect, useRef } from 'react';
import type { UseCoachHelmChatResult } from '@/hooks/coachhelm/useCoachHelmChat';

/**
 * Quick chat was still answering when "Open in Ask" was tapped (05 S-PANEL.full). Its run lives across the route, so the page draws the
 * thread from that run for as long as it goes on. When it ends, the page's own chat takes the thread over as it then stands, a failure
 * included, before the next paint: the answer the coach is reading never leaves the screen. Returns the one of the two to draw.
 */
export function useJoinedRun(run: UseCoachHelmChatResult | null, own: UseCoachHelmChatResult, threadId: string | null): UseCoachHelmChatResult {
  const same = !!run && threadId !== null && run.conversationId === threadId;
  const joined = useRef(false);
  if (same && run.busy) joined.current = true;
  const ended = joined.current && same && !run.busy;
  useLayoutEffect(() => {
    if (!ended) return;
    joined.current = false;
    own.restore?.({ conversationId: threadId, messages: run!.messages, error: run!.error });
  });
  return joined.current && same ? run : own;
}
