'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { respondToEvent } from '@/app/golf/actions/calendar-events';
import { addToOutbox, readOutbox } from '@/lib/golf/message-outbox';
import { PUSH_ANSWER_EVENT, takePushAnswer, type PushAnswer } from '@/lib/native/push-answers';
import { acceptResult } from '../screens/calendar/accept-result';
import { useAction } from '../lib/use-action';
import { useToast } from '../ui/Toast';

/**
 * Does what was tapped on a notification, **Accept** on an event or **Reply** to a message (lib/native/push-answers.ts),
 * with the signed-in person's own session and the same writes the screens use. Nothing happens for a push that was sent
 * to someone else: the phone may have changed hands since.
 */
export function PushAnswers({ userId }: { userId: string }) {
  const toast = useToast();
  const router = useRouter();
  const accept = useAction(
    'push.accept',
    async (eventId: string) => {
      const res = acceptResult(await respondToEvent(eventId, 'accepted'));
      if (res.success) router.refresh();
      return res;
    },
    { done: 'Accepted', failed: 'Couldn’t accept that event', hint: 'Open it on Calendar to see why.', code: 'CH-6010' },
  );
  const run = accept.run;

  useEffect(() => {
    const reply = async ({ conversationId, text }: Extract<PushAnswer, { kind: 'reply' }>) => {
      // Through the outbox (MSG-1): sent once, under this writer, and kept if the signal or the server says no.
      const id = crypto.randomUUID();
      const kept = addToOutbox(userId, { id, conversationId, content: text, replyToId: null, createdAt: new Date().toISOString() });
      if (!kept) {
        toast({ tone: 'error', title: 'Couldn’t send your reply', body: 'Type it again in the conversation.' });
        return;
      }
      const { drainMessageOutbox } = await import('@/hooks/golf/use-golf-messages');
      await drainMessageOutbox(userId);
      const left = readOutbox(userId, conversationId).find((e) => e.id === id);
      if (!left) toast({ title: 'Reply sent' });
      else if (left.state) toast({ tone: 'error', title: 'Your reply wasn’t delivered', body: 'It’s kept in the conversation.' });
      else toast({ title: 'Your reply is waiting', body: 'It sends when you’re back online.' });
    };
    const take = () => {
      const answer = takePushAnswer();
      if (!answer) return;
      if (answer.forUser !== userId) {
        toast({ tone: 'error', title: 'Nothing was sent', body: 'That notification was for a different account.' });
        return;
      }
      if (answer.kind === 'accept') void run(answer.eventId);
      // A chunk that would not load: the message is already in the outbox, which the shell sends later.
      else void reply(answer).catch(() => undefined);
    };
    take();
    window.addEventListener(PUSH_ANSWER_EVENT, take);
    return () => window.removeEventListener(PUSH_ANSWER_EVENT, take);
  }, [userId, run, toast, router]);

  return null;
}
