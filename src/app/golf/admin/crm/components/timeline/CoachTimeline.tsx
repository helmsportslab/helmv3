'use client';

/**
 * CoachTimeline — every contact with one coach, or with everyone at a school:
 * totals first, then what happened, newest first.
 */
import { useEffect, useMemo, useState } from 'react';
import { format, formatDistanceToNow } from 'date-fns';
import { IconMessageSquare } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { EmptyState, InlineNotice, SkeletonList } from '@/components/fairway';
import { getCoachHistory, type CoachHistory } from '@/app/golf/actions/crm-timeline';
import { CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { buildHistory, summarizeHistory } from './build-history';
import { TimelineItem } from './TimelineItem';
import { errorText } from '../error-text';

interface CoachTimelineProps {
  coachId?: string;
  /** A school's coaches. Rows then say which coach they belong to. */
  coaches?: ReadonlyArray<{ id: string; name: string }>;
  /** Rows shown before "Show all". */
  initialRows?: number;
  /** Bump to refetch, for example after logging a contact. */
  refreshKey?: number;
}

export function CoachTimeline({ coachId, coaches, initialRows = 8, refreshKey }: CoachTimelineProps) {
  const ids = (coaches?.map((c) => c.id) ?? (coachId ? [coachId] : [])).join(',');
  const [history, setHistory] = useState<CoachHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);
  const [showAll, setShowAll] = useState(false);

  useEffect(() => { setHistory(null); setShowAll(false); }, [ids]);
  useEffect(() => {
    let cancelled = false;
    setError(null);
    getCoachHistory(ids.split(',').filter(Boolean))
      .then((result) => { if (!cancelled) setHistory(result); })
      .catch((err) => { if (!cancelled) setError(errorText(err)); });
    return () => { cancelled = true; };
  }, [ids, refreshKey, retry]);

  const entries = useMemo(() => buildHistory(history?.items ?? []), [history]);
  const names = useMemo(() => new Map(coaches?.map((c) => [c.id, c.name] as const)), [coaches]);
  const tryAgain = (
    <Button variant="ghost" onClick={() => setRetry((n) => n + 1)} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>
  );

  if (error) {
    return <InlineNotice tone="danger" title="Couldn’t load the history" action={tryAgain}>{error}</InlineNotice>;
  }
  if (!history) return <SkeletonList rows={3} label="Loading contact history" />;

  const visible = showAll ? entries : entries.slice(0, initialRows);
  return (
    <div className="space-y-4">
      {history.failedSources.length > 0 && (
        <InlineNotice tone="warning" title="Part of this history is missing" action={tryAgain}>
          Couldn&rsquo;t load {history.failedSources.join(', ')}.
        </InlineNotice>
      )}
      {entries.length === 0 ? (
        history.failedSources.length === 0 && (
          <EmptyState
            variant="subtle"
            icon={<IconMessageSquare size={18} />}
            title="Never contacted"
            description="No email, call, reply or demo visit is on record."
          />
        )
      ) : (
        <>
          <Summary history={history} />
          <ul className="relative pl-6">
            <span aria-hidden="true" className="absolute bottom-0 left-[11px] top-0 w-px bg-surface-sunken" />
            {visible.map(({ item, outcome }) => (
              <TimelineItem key={item.id} item={item} outcome={outcome} who={item.coach_id ? names.get(item.coach_id) : undefined} />
            ))}
          </ul>
          {entries.length > initialRows && (
            <Button
              variant="ghost"
              aria-expanded={showAll}
              onClick={() => setShowAll((v) => !v)}
              className="min-h-11 w-full rounded-fw-md text-sm font-medium text-accent-700 hover:bg-surface-tint"
            >
              {showAll ? 'Show fewer' : `Show all ${entries.length}`}
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function when(iso: string | null): string {
  if (!iso) return 'Never';
  return `${format(new Date(iso), 'MMM d, yyyy')} (${formatDistanceToNow(new Date(iso), { addSuffix: true })})`;
}

function count(n: number, one: string, many: string): string | null {
  return n > 0 ? `${n} ${n === 1 ? one : many}` : null;
}

function Summary({ history }: { history: CoachHistory }) {
  const s = summarizeHistory(history.items);
  const totals = [
    count(s.emails, 'email', 'emails'),
    count(s.conversations, 'call or meeting', 'calls or meetings'),
    count(s.replies, 'reply', 'replies'),
    count(s.demoVisits, 'demo visit', 'demo visits'),
  ].filter(Boolean);
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 rounded-fw-md bg-surface-tint px-3 py-2.5 text-sm">
      <dt className="text-text-secondary">Last contacted</dt>
      <dd className="font-medium text-text-primary">{when(s.lastContactAt)}</dd>
      <dt className="text-text-secondary">Last reply</dt>
      <dd className="font-medium text-text-primary">{when(s.lastReplyAt)}</dd>
      {totals.length > 0 && (
        <>
          <dt className="text-text-secondary">In total</dt>
          <dd className="font-medium text-text-primary">{totals.join(', ')}</dd>
        </>
      )}
    </dl>
  );
}
