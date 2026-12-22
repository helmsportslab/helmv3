'use client';

import { useCallback, useEffect, useState } from 'react';
import { formatDistanceToNowStrict } from 'date-fns';
import { toast } from '@/components/ui/sonner';
import { addLeadToCrm, getWaiting, markHandled, restoreCoach, stopEmailingSender } from '@/app/golf/actions/crm-activity';
import type { WaitingItem, WaitingKind } from '@/lib/crm/activity-model';
import { ownWords } from '@/lib/crm/opt-out';
import { errorText } from '../error-text';
import { orderWaiting } from '../today/today-plan';

export interface InboxCoach {
  id: string;
  name: string;
  school: string;
  email: string | null;
}

const WAITING_WORDS: Record<WaitingKind, string> = {
  request: 'Asked for a demo',
  reply: 'Wrote back',
  visit: 'Toured the demo',
};

/** "Wrote back", or what they asked for. */
export const askOf = (item: WaitingItem) => (item.stop ? 'Asked you to stop' : WAITING_WORDS[item.kind]);

/** What they wrote, on one line, without the email they answered. */
export const saidBy = (item: WaitingItem) => ownWords(item.text).own.replace(/\s+/g, ' ');

export const waitingKey = (item: WaitingItem) => `${item.kind}-${item.id}`;

/** "3 days", for "Waiting 3 days" and for a row's age. */
export const age = (iso: string) => formatDistanceToNowStrict(new Date(iso));

export function whoIs(item: WaitingItem, coach: InboxCoach | undefined) {
  return { name: coach?.name ?? item.name ?? item.email, school: coach?.school ?? item.school };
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
    stopEmailing: (item: WaitingItem) =>
      run(item, async () => {
        await stopEmailingSender(item.id);
        await markHandled(item.kind, item.id, 'not_a_lead');
        setWaiting((prev) => (prev ?? []).filter((w) => waitingKey(w) !== waitingKey(item)));
        onCoachAdded?.();
      }, 'They’re on the do-not-email list'),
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

/** The one button for somebody who asked us to stop. */
export const stopButton = (item: WaitingItem, list: WaitingList) =>
  item.unlisted
    ? { label: 'Stop emailing them', run: () => void list.stopEmailing(item) }
    : { label: 'Done', run: () => void list.handle(item, 'not_a_lead') };
