'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { formatDistanceToNow } from 'date-fns';
import { cn } from '@/lib/utils';
import {
  IconMail,
  IconCheckCircle2,
} from '@/components/icons';
import { getInboxFeed, type CrmReply } from '@/app/golf/actions/crm-replies';
import { completeCrmTask } from '@/app/golf/actions/crm-foundations';
import type { CrmTask } from '@/app/golf/admin/crm/types/foundations';
import {
  INBOX_SECTIONS,
  SEGMENTED_TABLIST_CLASS,
  segmentedTabClass,
  segmentedTabIconClass,
  type InboxSectionId,
} from '@/app/golf/admin/crm/page-contracts';
import { ReplyThread } from './ReplyThread';
import { InboundLeadsView } from '../InboundLeadsView';
import { OtherMailView, type LinkableCoach } from './OtherMailView';
import type { InboxCounts } from '@/app/golf/actions/crm-unmatched';
import { Button } from '@/components/ui/button';

// ============================================================================
// InboxView — everything INCOMING, in one destination:
//  · "Replies & tasks": three-column layout (replies left, tasks right,
//    selected thread/task center; stacks vertically on mobile)
//  · "Demo requests": landing-page demo_requests (InboundLeadsView), moved
//    here from the Outreach sub-tabs in the 2026-07-20 nav consolidation.
// ============================================================================

type Selection =
  | { kind: 'reply'; reply: CrmReply }
  | { kind: 'task'; task: CrmTask }
  | null;

function relTime(iso: string | null): string {
  if (!iso) return '';
  try {
    return formatDistanceToNow(new Date(iso), { addSuffix: true });
  } catch {
    return '';
  }
}

interface InboxViewProps {
  /** Optional handler invoked when the user clicks "Open coach" inside a
      reply's action row (forwarded to ReplyThread). Hidden entirely when
      omitted. Wiring for the integrator: page.tsx already has
      handleCoachClick(coach: Coach) + a coaches list in scope — pass
      `onCoachClick={(coachId) => { const c = coaches.find(x => x.id ===
      coachId); if (c) handleCoachClick(c); }}` at the `<InboxView />`
      call site. */
  onCoachClick?: (coachId: string) => void;
  /** Names the sender of a reply, and lists who other mail can be filed under. */
  coaches?: LinkableCoach[];
  counts?: InboxCounts | null;
  /** Something was read, filed or cleared, so `counts` is stale. */
  onChanged?: () => void;
}

const NO_COACHES: LinkableCoach[] = [];

export function InboxView({ onCoachClick, coaches = NO_COACHES, counts = null, onChanged }: InboxViewProps = {}) {
  const [section, setSection] = useState<InboxSectionId>('replies');
  const [replies, setReplies] = useState<CrmReply[]>([]);
  const [dueTasks, setDueTasks] = useState<CrmTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selection, setSelection] = useState<Selection>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const feed = await getInboxFeed({ limit: 100 });
      setReplies(feed.replies);
      setDueTasks(feed.dueTasks);
      // Auto-select the most recent unread reply, or the first reply, or first task.
      setSelection((current) => {
        if (current) return current;
        const firstUnread = feed.replies.find((r) => !r.is_read);
        if (firstUnread) return { kind: 'reply', reply: firstUnread };
        if (feed.replies.length > 0) return { kind: 'reply', reply: feed.replies[0]! };
        if (feed.dueTasks.length > 0) return { kind: 'task', task: feed.dueTasks[0]! };
        return null;
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to load inbox';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const coachById = useMemo(() => new Map(coaches.map((c) => [c.id, c] as const)), [coaches]);
  const sectionCount: Record<InboxSectionId, number> = {
    replies: replies.filter((r) => !r.is_read).length + dueTasks.length,
    demos: counts?.demos ?? 0,
    other: counts?.other ?? 0,
  };

  const handleReplyRead = useCallback((updated: CrmReply) => {
    setReplies((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
    onChanged?.();
  }, [onChanged]);

  const handleCompleteTask = async (task: CrmTask) => {
    try {
      const updated = await completeCrmTask(task.id);
      setDueTasks((prev) => prev.filter((t) => t.id !== updated.id));
      // If the completed task was selected, clear the selection.
      setSelection((cur) => (cur?.kind === 'task' && cur.task.id === task.id ? null : cur));
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to complete task';
      setError(msg);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="sr-only">Inbox</h2>
        <div
          role="tablist"
          aria-label="Inbox sections"
          className={SEGMENTED_TABLIST_CLASS}
        >
          {INBOX_SECTIONS.map((s) => {
            const isActive = section === s.id;
            const SectionIcon = s.Icon;
            return (
              <Button variant="ghost"
                key={s.id}
                role="tab"
                aria-selected={isActive}
                onClick={() => setSection(s.id)}
                className={cn(segmentedTabClass(isActive), 'px-2 sm:px-3')}
              >
                <SectionIcon size={15} className={cn('hidden sm:block', segmentedTabIconClass(isActive))} aria-hidden />
                {s.label}
                {sectionCount[s.id] > 0 && (
                  <span className="rounded-full bg-accent-650 px-1.5 text-xs font-semibold leading-5 tabular-nums text-text-on-accent">
                    {sectionCount[s.id]}
                    <span className="sr-only"> waiting</span>
                  </span>
                )}
              </Button>
            );
          })}
        </div>
      </div>

      {section === 'demos' && <InboundLeadsView onOpenCoach={onCoachClick} />}
      {section === 'other' && <OtherMailView coaches={coaches} onChanged={onChanged} />}

      {section === 'replies' && error && (
        <div className="text-xs text-fw-danger-ink bg-fw-danger-bg border border-fw-danger/25 rounded-fw-md px-3 py-2">
          {error}
        </div>
      )}

      {section === 'replies' && (loading ? (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr_280px] gap-4">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-96 rounded-card border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)] skeleton-shimmer" />
          ))}
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-[280px_1fr_280px] gap-4 min-h-[480px]">
          {/* Replies column — pinned height + internal scroll below lg so a
              long list can't push the (visually second, on mobile) Detail
              column off-screen. */}
          <aside className="rounded-card border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)] overflow-hidden flex flex-col max-h-64 lg:max-h-none order-2 lg:order-0">
            <header className="px-4 py-3 border-b border-border-subtle">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                <IconMail size={12} /> Replies
              </h3>
            </header>
            {replies.length === 0 ? (
              <p className="px-4 py-8 text-caption text-text-tertiary text-center leading-relaxed">
                No replies yet. When a coach answers an email, it shows here
                within the hour.
              </p>
            ) : (
              <ul className="divide-y divide-border-subtle overflow-y-auto flex-1">
                {replies.map((r) => {
                  const active =
                    selection?.kind === 'reply' && selection.reply.id === r.id;
                  return (
                    <li key={r.id}>
                      <Button variant="ghost"
                        type="button"
                        onClick={() => setSelection({ kind: 'reply', reply: r })}
                        className={cn(
                          'block w-full rounded-none text-left px-4 py-3 transition-colors',
                          active
                            ? 'bg-accent-50/60'
                            : 'hover:bg-surface-sunken/60',
                        )}
                      >
                        <div className="flex min-w-0 items-center gap-2 mb-0.5">
                          {!r.is_read && (
                            <span className="w-2 h-2 rounded-full bg-accent-500 shrink-0" />
                          )}
                          <span
                            className={cn(
                              'text-sm truncate',
                              r.is_read ? 'text-text-secondary font-medium' : 'font-semibold text-text-primary',
                            )}
                          >
                            {(r.coach_id && coachById.get(r.coach_id)?.name) || r.from_address}
                          </span>
                        </div>
                        <p className="truncate text-xs font-normal text-text-secondary">
                          {[r.coach_id && coachById.get(r.coach_id)?.school, r.subject].filter(Boolean).join(' · ')}
                        </p>
                        <p className="text-caption text-text-tertiary mt-0.5">
                          {relTime(r.received_at)}
                        </p>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>

          {/* Detail column — order-1 on mobile so the selected reply/task is
              visible immediately below the tab header, ahead of both list
              columns; reverts to natural (source) order at lg. */}
          <section className="rounded-card border border-border-subtle bg-surface-tint border-border-subtle overflow-hidden flex flex-col order-1 lg:order-0">
            <header className="px-4 py-3 border-b border-border-subtle">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                Detail
              </h3>
            </header>
            <div className="flex-1 overflow-y-auto p-4">
              {!selection && (
                <div className="h-full flex items-center justify-center text-center">
                  <div>
                    <span className="inline-flex w-10 h-10 rounded-full bg-surface-sunken items-center justify-center mb-2">
                      <IconMail size={18} className="text-text-tertiary" />
                    </span>
                    <p className="text-sm text-text-secondary">Select an item to view details.</p>
                  </div>
                </div>
              )}
              {selection?.kind === 'reply' && (
                <ReplyThread reply={selection.reply} onRead={handleReplyRead} onOpenCoach={onCoachClick} />
              )}
              {selection?.kind === 'task' && (
                <article className="rounded-fw-md border border-border-subtle border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)] px-4 py-3">
                  <header className="flex items-start justify-between gap-3 mb-2">
                    <div className="min-w-0 flex-1">
                      <h4 className="text-sm font-semibold text-text-primary">
                        {selection.task.title}
                      </h4>
                      <p className="text-caption text-text-tertiary mt-0.5">
                        Due {relTime(selection.task.due_at)} · {selection.task.priority}
                      </p>
                    </div>
                    <Button variant="primary"
                      type="button"
                      onClick={() => handleCompleteTask(selection.task)}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-fw-sm bg-accent-650 text-text-on-accent text-xs font-semibold hover:bg-accent-750 transition-colors"
                    >
                      <IconCheckCircle2 size={12} /> Complete
                    </Button>
                  </header>
                  {selection.task.description && (
                    <p className="text-sm text-text-secondary whitespace-pre-wrap mt-2">
                      {selection.task.description}
                    </p>
                  )}
                </article>
              )}
            </div>
          </section>

          {/* Tasks column — same bounded-height + reorder treatment as the
              Replies column above. */}
          <aside className="rounded-card border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)] overflow-hidden flex flex-col max-h-64 lg:max-h-none order-3 lg:order-0">
            <header className="px-4 py-3 border-b border-border-subtle">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-secondary flex items-center gap-1.5">
                <IconCheckCircle2 size={12} /> Due today
              </h3>
            </header>
            {dueTasks.length === 0 ? (
              <p className="px-4 py-8 text-xs text-text-tertiary text-center">
                No tasks due today.
              </p>
            ) : (
              <ul className="divide-y divide-border-subtle overflow-y-auto flex-1">
                {dueTasks.map((t) => {
                  const active =
                    selection?.kind === 'task' && selection.task.id === t.id;
                  return (
                    <li key={t.id}>
                      <Button variant="ghost"
                        type="button"
                        onClick={() => setSelection({ kind: 'task', task: t })}
                        className={cn(
                          'block w-full rounded-none text-left px-4 py-3 transition-colors',
                          active ? 'bg-accent-50/60' : 'hover:bg-surface-sunken/60',
                        )}
                      >
                        <p className="text-sm font-medium text-text-primary truncate">
                          {t.title}
                        </p>
                        <p className="text-caption text-text-tertiary mt-0.5">
                          {t.due_at ? `Due ${relTime(t.due_at)}` : 'No due date'} · {t.priority}
                        </p>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </aside>
        </div>
      ))}
    </div>
  );
}
