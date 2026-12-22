'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { toast } from '@/components/ui/sonner';
import { addLeadToCrm, getWaiting, markHandled, restoreCoach } from '@/app/golf/actions/crm-activity';
import { buildGmailComposeUrl } from '@/lib/crm/gmail-compose';
import type { WaitingItem, WaitingKind } from '@/lib/crm/activity-model';
import { errorText } from '../error-text';
import { orderWaiting } from '../today/today-plan';
import { gmailLink } from './gmail-link';

export interface InboxCoach {
  id: string;
  name: string;
  school: string;
  email: string | null;
}

export const WAITING_WORDS: Record<WaitingKind, string> = {
  request: 'Asked for a demo',
  reply: 'Wrote back',
  visit: 'Toured the demo',
};

export const waitingKey = (item: WaitingItem) => `${item.kind}-${item.id}`;

/** "3 days", for "Waiting 3 days" and for a row's age. */
export const age = (iso: string) => formatDistanceToNowStrict(new Date(iso));

export function whoIs(item: WaitingItem, coach: InboxCoach | undefined) {
  return { name: coach?.name ?? item.name ?? item.email, school: coach?.school ?? item.school };
}

/** Their message in Gmail, or a new one to them when they asked through the site and there is no message to reply to. */
export function answerHref(item: WaitingItem): string {
  return gmailLink(item.messageId) ?? buildGmailComposeUrl({ to: item.email, subject: 'Your GolfHelm demo', body: '' });
}

/**
 * Everyone with no personal answer, and what can be done about each. Today and the Inbox both read this, so they can't
 * disagree. `waiting` is null until it loads and stays null when it fails: a failed read never says nobody is waiting.
 */
export function useWaiting({ refreshKey, onChanged, onCoachAdded }: {
  refreshKey?: number;
  onChanged?: () => void;
  onCoachAdded?: () => void;
}) {
  const [waiting, setWaiting] = useState<WaitingItem[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const reload = useCallback(() => {
    setError(null);
    getWaiting().then((rows) => setWaiting(orderWaiting(rows)), (err) => setError(errorText(err)));
  }, []);
  useEffect(reload, [reload, refreshKey]);

  const patch = (item: WaitingItem, change: Partial<WaitingItem>) =>
    setWaiting((prev) => (prev ?? []).map((w) => (waitingKey(w) === waitingKey(item) ? { ...w, ...change } : w)));

  const run = async (item: WaitingItem, work: () => Promise<void>, done: string) => {
    setBusy(waitingKey(item));
    try {
      await work();
      toast.success(done);
      onChanged?.();
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    } finally {
      setBusy(null);
    }
  };

  return {
    waiting,
    error,
    busy,
    reload,
    handle: (item: WaitingItem, outcome: 'answered' | 'not_a_lead') =>
      run(item, async () => {
        await markHandled(item.kind, item.id, outcome);
        setWaiting((prev) => (prev ?? []).filter((w) => waitingKey(w) !== waitingKey(item)));
      }, outcome === 'answered' ? 'Marked as answered' : 'Taken off the list'),
    add: (item: WaitingItem) =>
      run(item, async () => {
        if (item.kind === 'reply') return;
        patch(item, { coachId: await addLeadToCrm(item.kind, item.id) });
        onCoachAdded?.();
      }, 'Added to the CRM'),
    restore: (item: WaitingItem) =>
      run(item, async () => {
        await restoreCoach(item.coachId!);
        patch(item, { archived: false });
        onCoachAdded?.();
      }, 'Back in the CRM'),
  };
}

export type WaitingList = ReturnType<typeof useWaiting>;
