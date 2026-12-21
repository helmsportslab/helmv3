'use client';

/**
 * InboxView — the one place for what came in and what went out:
 *  · Needs you: people with no personal answer yet, and today's tasks
 *  · All activity: every email, call, reply, demo request and demo visit
 *  · Other mail: messages from addresses that match no coach
 */
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { InboxCounts } from '@/app/golf/actions/crm-unmatched';
import {
  INBOX_SECTIONS,
  SEGMENTED_TABLIST_CLASS,
  segmentedTabClass,
  segmentedTabIconClass,
  type InboxSectionId,
} from '../../page-contracts';
import { OtherMailView } from '../replies/OtherMailView';
import { ActivityView } from './ActivityView';
import { NeedsYouView, type InboxCoach } from './NeedsYouView';

interface InboxViewProps {
  section: InboxSectionId;
  onSectionChange: (section: InboxSectionId) => void;
  coaches: InboxCoach[];
  counts: InboxCounts | null;
  onCoachClick: (coachId: string) => void;
  /** Something was answered, filed or cleared, so `counts` is stale. */
  onChanged?: () => void;
  onCoachAdded?: () => void;
  /** Bump to reload the lists, for example after a call was logged in the coach panel. */
  refreshKey?: number;
}

export function InboxView({ section, onSectionChange, coaches, counts, onCoachClick, onChanged, onCoachAdded, refreshKey }: InboxViewProps) {
  const badge: Record<InboxSectionId, number> = {
    needs: counts ? counts.waiting + counts.tasks : 0,
    activity: 0,
    other: counts?.other ?? 0,
  };
  return (
    <div className="space-y-4">
      <h2 className="sr-only">Inbox</h2>
      <div role="tablist" aria-label="Inbox sections" className={SEGMENTED_TABLIST_CLASS}>
        {INBOX_SECTIONS.map(({ id, label, Icon }) => {
          const isActive = section === id;
          return (
            <Button
              variant="ghost"
              key={id}
              role="tab"
              aria-selected={isActive}
              onClick={() => onSectionChange(id)}
              className={cn(segmentedTabClass(isActive), 'px-2 sm:px-3')}
            >
              <Icon size={15} className={cn('hidden sm:block', segmentedTabIconClass(isActive))} aria-hidden />
              {label}
              {badge[id] > 0 && (
                <span className="rounded-full bg-accent-650 px-1.5 text-xs font-semibold leading-5 tabular-nums text-text-on-accent">
                  {badge[id]}
                  <span className="sr-only"> waiting</span>
                </span>
              )}
            </Button>
          );
        })}
      </div>
      {section === 'needs' && (
        <NeedsYouView coaches={coaches} onOpenCoach={onCoachClick} onChanged={onChanged} onCoachAdded={onCoachAdded} refreshKey={refreshKey} />
      )}
      {section === 'activity' && <ActivityView coaches={coaches} onOpenCoach={onCoachClick} refreshKey={refreshKey} />}
      {section === 'other' && <OtherMailView coaches={coaches} onChanged={onChanged} />}
    </div>
  );
}
