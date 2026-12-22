'use client';

/**
 * NeedsYouView — Inbox → Needs you. Everyone who asked for a demo, wrote back
 * or toured the demo and never got a personal answer, plus today's tasks.
 * Someone leaves the list when a personal email or call to them is on record.
 */
import { useCallback, useEffect, useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { IconCheck, IconExternalLink } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { EmptyState, InlineNotice, SkeletonList, StatusPill, Surface } from '@/components/fairway';
import { addLeadToCrm, getWaiting, markHandled, restoreCoach } from '@/app/golf/actions/crm-activity';
import { completeCrmTask, listMyDueTasks } from '@/app/golf/actions/crm-foundations';
import type { WaitingItem, WaitingKind } from '@/lib/crm/activity-model';
import type { CrmTask } from '@/app/golf/admin/crm/types/foundations';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../../page-contracts';
import { gmailLink } from './gmail-link';
import { errorText } from '../error-text';

export interface InboxCoach {
  id: string;
  name: string;
  school: string;
  email: string | null;
}

interface NeedsYouViewProps {
  coaches: InboxCoach[];
  onOpenCoach: (coachId: string) => void;
  /** Someone was answered, dismissed or added, so the badges are stale. */
  onChanged?: () => void;
  /** A coach was created here, so the page's coach list is stale. */
  onCoachAdded?: () => void;
  /** Bump to reload, for example after a call was logged in the coach panel. */
  refreshKey?: number;
}

const KIND: Record<WaitingKind, { label: string; tone: 'accent' | 'warning' | 'neutral' }> = {
  request: { label: 'Asked for a demo', tone: 'warning' },
  reply: { label: 'Wrote back', tone: 'accent' },
  visit: { label: 'Toured the demo', tone: 'neutral' },
};

const keyOf = (item: WaitingItem) => `${item.kind}-${item.id}`;

export function NeedsYouView({ coaches, onOpenCoach, onChanged, onCoachAdded, refreshKey }: NeedsYouViewProps) {
  const [waiting, setWaiting] = useState<WaitingItem[] | null>(null);
  const [tasks, setTasks] = useState<CrmTask[] | null>(null);
  const [errors, setErrors] = useState<{ waiting?: string; tasks?: string }>({});
  const [busy, setBusy] = useState<string | null>(null);

  // Loaded apart, so a failure in one never reads as "nothing waiting".
  const load = useCallback(() => {
    setErrors({});
    getWaiting().then(setWaiting, (err) => setErrors((e) => ({ ...e, waiting: errorText(err) })));
    listMyDueTasks({ byEod: true }).then(setTasks, (err) => setErrors((e) => ({ ...e, tasks: errorText(err) })));
  }, []);
  useEffect(load, [load, refreshKey]);

  const run = async (key: string, work: () => Promise<void>, done: string) => {
    setBusy(key);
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

  const handle = (item: WaitingItem, outcome: 'answered' | 'not_a_lead') =>
    run(keyOf(item), async () => {
      await markHandled(item.kind, item.id, outcome);
      setWaiting((prev) => (prev ?? []).filter((w) => keyOf(w) !== keyOf(item)));
    }, outcome === 'answered' ? 'Marked as answered' : 'Taken off the list');

  const add = (item: WaitingItem) =>
    run(keyOf(item), async () => {
      if (item.kind === 'reply') return;
      const coachId = await addLeadToCrm(item.kind, item.id);
      setWaiting((prev) => (prev ?? []).map((w) => (keyOf(w) === keyOf(item) ? { ...w, coachId } : w)));
      onCoachAdded?.();
    }, 'Added to the CRM');

  const restore = (item: WaitingItem) =>
    run(keyOf(item), async () => {
      await restoreCoach(item.coachId!);
      setWaiting((prev) => (prev ?? []).map((w) => (keyOf(w) === keyOf(item) ? { ...w, archived: false } : w)));
      onCoachAdded?.();
    }, 'Back in the CRM');

  const complete = (task: CrmTask) =>
    run(task.id, async () => {
      await completeCrmTask(task.id);
      setTasks((prev) => (prev ?? []).filter((t) => t.id !== task.id));
    }, 'Task done');

  const retry = <Button variant="ghost" onClick={load} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>;

  return (
    <div className="max-w-4xl space-y-6">
      <section aria-labelledby="waiting-heading" className="space-y-3">
        <div>
          <h3 id="waiting-heading" className="text-base font-semibold text-text-primary">Waiting for an answer</h3>
          <p className="mt-1 max-w-prose text-sm text-text-secondary">
            People who got in touch and have no personal email or call from you since. Mass emails don&rsquo;t count.
            Answer someone in the CRM from Gmail and they leave this list within the hour.
          </p>
        </div>
        {errors.waiting ? (
          <InlineNotice tone="danger" title="Couldn’t work out who is waiting" action={retry}>{errors.waiting}</InlineNotice>
        ) : !waiting ? (
          <SkeletonList rows={4} label="Loading who is waiting" />
        ) : waiting.length === 0 ? (
          <Surface>
            <EmptyState variant="subtle" icon={<IconCheck size={20} />} title="Everyone has an answer" description="New requests, replies and demo visits show here." />
          </Surface>
        ) : (
          <ul className="space-y-2">
            {waiting.map((item) => (
              <WaitingRow
                key={keyOf(item)}
                item={item}
                coach={coaches.find((c) => c.id === item.coachId)}
                busy={busy === keyOf(item)}
                onOpenCoach={onOpenCoach}
                onAdd={() => add(item)}
                onRestore={() => restore(item)}
                onHandled={(outcome) => handle(item, outcome)}
              />
            ))}
          </ul>
        )}
      </section>

      {errors.tasks && (
        <InlineNotice tone="danger" title="Couldn’t load your tasks" action={retry}>{errors.tasks}</InlineNotice>
      )}
      {tasks && tasks.length > 0 && (
        <section aria-labelledby="tasks-heading" className="space-y-3">
          <h3 id="tasks-heading" className="text-base font-semibold text-text-primary">Your tasks due today</h3>
          <Surface padding="none">
            <ul className="divide-y divide-border-subtle">
              {tasks.map((task) => (
                <li key={task.id} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium text-text-primary">{task.title}</p>
                    {task.description && <p className="mt-0.5 line-clamp-2 text-sm text-text-secondary">{task.description}</p>}
                    {task.due_at && <p className="mt-0.5 text-xs text-text-tertiary">Due {ago(task.due_at)}</p>}
                  </div>
                  <Button variant="ghost" disabled={busy === task.id} onClick={() => complete(task)} className={CRM_SECONDARY_ACTION_CLASS}>
                    <IconCheck size={16} aria-hidden /> Done
                  </Button>
                </li>
              ))}
            </ul>
          </Surface>
        </section>
      )}
    </div>
  );
}

function ago(iso: string): string {
  return formatDistanceToNow(new Date(iso), { addSuffix: true });
}

function WaitingRow({ item, coach, busy, onOpenCoach, onAdd, onRestore, onHandled }: {
  item: WaitingItem;
  coach: InboxCoach | undefined;
  busy: boolean;
  onOpenCoach: (coachId: string) => void;
  onAdd: () => void;
  onRestore: () => void;
  onHandled: (outcome: 'answered' | 'not_a_lead') => void;
}) {
  const kind = KIND[item.kind];
  const name = coach?.name ?? item.name ?? item.email;
  const school = coach?.school ?? item.school;
  const gmail = gmailLink(item.messageId);
  return (
    <li>
      <Surface padding="none" className="px-4 py-3">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-text-primary">{name}</p>
            <p className="text-sm text-text-secondary wrap-anywhere">{[school, item.email].filter(Boolean).join(' · ')}</p>
          </div>
          <StatusPill tone={kind.tone} size="sm" dot={false}>{kind.label}</StatusPill>
        </div>
        {item.text && <p className="mt-2 line-clamp-3 max-w-prose whitespace-pre-line text-sm text-text-primary wrap-anywhere">{item.text.trim().replace(/\n\s*\n+/g, '\n')}</p>}
        <p className="mt-2 text-xs text-text-tertiary">
          {format(new Date(item.at), 'MMM d, yyyy')} ({ago(item.at)})
          {item.massEmailSince
            ? `. Only a mass email since, on ${format(new Date(item.massEmailSince), 'MMM d')}.`
            : '. Nothing sent since.'}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {item.archived ? (
            <Button variant="ghost" disabled={busy} onClick={onRestore} className={CRM_SECONDARY_ACTION_CLASS}>Bring back from the archive</Button>
          ) : item.coachId ? (
            <Button variant="ghost" disabled={busy} onClick={() => onOpenCoach(item.coachId!)} className={CRM_SECONDARY_ACTION_CLASS}>
              Open coach
            </Button>
          ) : item.kind !== 'reply' && (
            <Button variant="ghost" disabled={busy} onClick={onAdd} className={CRM_SECONDARY_ACTION_CLASS}>Add to CRM</Button>
          )}
          {gmail && (
            <Button asChild variant="ghost" className={CRM_TERTIARY_ACTION_CLASS}>
              <a href={gmail} target="_blank" rel="noreferrer">Open in Gmail <IconExternalLink size={14} aria-hidden /></a>
            </Button>
          )}
          {item.kind !== 'visit' && (
            <Button variant="ghost" disabled={busy} onClick={() => onHandled('answered')} className={CRM_TERTIARY_ACTION_CLASS}>Already answered</Button>
          )}
          {item.kind !== 'reply' && (
            <Button variant="ghost" disabled={busy} onClick={() => onHandled('not_a_lead')} className={CRM_TERTIARY_ACTION_CLASS}>Not a lead</Button>
          )}
        </div>
      </Surface>
    </li>
  );
}
