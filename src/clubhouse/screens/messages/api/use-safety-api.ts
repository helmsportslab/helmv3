'use client';

import type { ChMessagesApi } from './types';
import type { MessagesApiCtx } from './ctx';
import { blockGolfUser, moderateDeleteGolfMessage, reportGolfMessage, unblockGolfUser } from '@/app/golf/actions/message-safety';
import { firstName } from '../model';
import { visibilityFor } from '../safety';
import { haptic } from '../../../lib/haptics';

/**
 * App Store 1.2: Report, Block and a coach's Remove message. Part of the `ChMessagesApi` literal that Messages.tsx
 * composes (docs/clubhouse/messages-v2/SEAMS.md). Every write goes through `attempt` (offline, slow and failure the
 * same as every Messages change); a refusal the server words (the demo, the filter, "not in this conversation") is the
 * toast's body.
 */
export function useSafetyApi(ctx: MessagesApiCtx): Pick<ChMessagesApi, 'safety'> {
  const { attempt, data, msgs, refetch, safety, showCovered, toast } = ctx;
  const isCoach = (userId: string) => data.directory.some((p) => p.userId === userId && p.role === 'coach');
  const answer = (res: { success: boolean; error?: string }, failed: string) => {
    if (!res.success) throw new Error(res.error ?? failed);
  };
  return {
    safety: {
      available: safety.state.available,
      status: safety.state.status,
      canRemove: data.role === 'coach',
      isBlocked: (userId) => safety.state.blocked.has(userId),
      visibility: (m, conv) => visibilityFor(m, safety.state, { channel: !!conv.channel, senderIsCoach: isCoach(m.senderId) }),
      showCovered,
      report: (messageId, reason, note) =>
        attempt('report', { failed: 'Couldn’t send the report', hint: 'Try again.', code: 'CH-7032' }, async () => {
          answer(await reportGolfMessage(messageId, reason, note || null), 'Couldn’t send the report');
          safety.addReported(messageId);
          haptic('success');
          // The inbox row may be quoting it: its last line and count come from the database, which now leaves it out.
          void refetch().catch(() => undefined);
        }),
      block: (userId, name) =>
        attempt('block', { failed: `Couldn’t block ${firstName(name)}`, hint: 'Try again.', code: 'CH-7033' }, async () => {
          answer(await blockGolfUser(userId), 'Couldn’t block');
          safety.setBlocked(userId, true);
          haptic('warning');
          toast({ title: `${firstName(name)} is blocked`, body: isCoach(userId) ? 'Their Team Channel posts stay, covered until you tap them. Unblock in Settings › Account.' : 'You won’t see their messages. Unblock them in Settings › Account.' });
          void refetch().catch(() => undefined);
        }),
      unblock: (userId, name) =>
        attempt('unblock', { failed: `Couldn’t unblock ${firstName(name)}`, hint: 'Try again.', code: 'CH-7033' }, async () => {
          answer(await unblockGolfUser(userId), 'Couldn’t unblock');
          safety.setBlocked(userId, false);
          haptic('success');
          void refetch().catch(() => undefined);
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
