'use client';

import type { ChMessagesApi } from './types';
import type { MessagesApiCtx } from './ctx';
import { blockGolfUser, moderateDeleteGolfMessage, reportGolfMessage, unblockGolfUser } from '@/app/golf/actions/message-safety';
import { firstName } from '../model';
import { haptic } from '../../../lib/haptics';

/**
 * App Store 1.2: Report, Block and a coach's Remove message. Part of the `ChMessagesApi` literal that Messages.tsx
 * composes (docs/clubhouse/messages-v2/SEAMS.md). Every write goes through `attempt` (offline, slow and failure the
 * same as every Messages change); a refusal the server words (the demo, the filter, "not in this conversation") is the
 * toast's body.
 */
export function useSafetyApi(ctx: MessagesApiCtx): Pick<ChMessagesApi, 'safety'> {
  const { attempt, data, msgs, refetch, safety, toast } = ctx;
  const answer = (res: { success: boolean; error?: string }, failed: string) => {
    if (!res.success) throw new Error(res.error ?? failed);
  };
  return {
    safety: {
      available: safety.state.available,
      canRemove: data.role === 'coach',
      isBlocked: (userId) => safety.state.blocked.has(userId),
      report: (messageId, reason, note) =>
        attempt('report', { failed: 'Couldn’t send the report', hint: 'Try again.', code: 'CH-7032' }, async () => {
          answer(await reportGolfMessage(messageId, reason, note || null), 'Couldn’t send the report');
          safety.addReported(messageId);
          haptic('success');
        }),
      block: (userId, name) =>
        attempt('block', { failed: `Couldn’t block ${firstName(name)}`, hint: 'Try again.', code: 'CH-7033' }, async () => {
          answer(await blockGolfUser(userId), 'Couldn’t block');
          safety.setBlocked(userId, true);
          haptic('warning');
          toast({ title: `${firstName(name)} is blocked`, body: 'You won’t see their messages. Unblock them in Settings › Account.' });
        }),
      unblock: (userId, name) =>
        attempt('unblock', { failed: `Couldn’t unblock ${firstName(name)}`, hint: 'Try again.', code: 'CH-7033' }, async () => {
          answer(await unblockGolfUser(userId), 'Couldn’t unblock');
          safety.setBlocked(userId, false);
          haptic('success');
          toast({ title: `${firstName(name)} is unblocked` });
        }),
      removeAsCoach: (messageId) =>
        attempt('removeAsCoach', { failed: 'Couldn’t remove the message', hint: 'Try again.', code: 'CH-7034' }, async () => {
          answer(await moderateDeleteGolfMessage(messageId), 'Couldn’t remove the message');
          haptic('warning');
          toast({ title: 'Message removed for everyone' });
          void msgs.refetch();
          void refetch().catch(() => undefined);
        }),
    },
  };
}
