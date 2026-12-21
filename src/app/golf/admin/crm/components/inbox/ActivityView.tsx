'use client';

/**
 * ActivityView — Inbox → All activity. Every email, call, reply, demo request
 * and demo visit in one list. A mass email is one row that opens to show who
 * got it; any other row opens the coach.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { IconChevronDown, IconMail, IconMessage, IconPhone, IconPlay, IconSend } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { EmptyState, InlineNotice, SkeletonList, Surface } from '@/components/fairway';
import { cn } from '@/lib/utils';
import { getActivity } from '@/app/golf/actions/crm-activity';
import type { ActivityDirection, ActivityRow } from '@/lib/crm/activity-model';
import { CRM_CHOICE_GROUP_CLASS, CRM_RADIX_CHOICE_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import type { InboxCoach } from './NeedsYouView';
import { errorText } from '../error-text';

type Filter = 'all' | ActivityDirection;

const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Everything' },
  { id: 'sent', label: 'Sent' },
  { id: 'received', label: 'Received' },
  { id: 'demo', label: 'Demos' },
];

const PAGE = 50;

const VERB: Record<string, string> = {
  email: 'Emailed', call: 'Called', demo: 'Demo with', meeting: 'Met', text: 'Texted',
  reply: 'Reply from', mail: 'Mail from', request: 'Demo request from', visit: 'Demo visit by',
};

function RowIcon({ row }: { row: ActivityRow }) {
  const Icon = row.direction === 'received' ? IconMail
    : row.type === 'request' ? IconMessage
    : row.type === 'visit' ? IconPlay
    : row.type === 'call' ? IconPhone
    : IconSend;
  return <Icon size={16} aria-hidden className="mt-0.5 shrink-0 text-text-tertiary" />;
}

export function ActivityView({ coaches, onOpenCoach, refreshKey }: {
  coaches: InboxCoach[];
  onOpenCoach: (coachId: string) => void;
  refreshKey?: number;
}) {
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const load = useCallback(() => {
    setError(null);
    getActivity().then(setRows, (err) => setError(errorText(err)));
  }, []);
  useEffect(load, [load, refreshKey]);
  useEffect(() => setLimit(PAGE), [filter, query]);

  const coachById = useMemo(() => new Map(coaches.map((c) => [c.id, c] as const)), [coaches]);
  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (rows ?? []).filter((row) => {
      if (filter !== 'all' && row.direction !== filter) return false;
      if (!q) return true;
      if (`${row.subject ?? ''} ${row.from ?? ''}`.toLowerCase().includes(q)) return true;
      return row.coachIds.some((id) => {
        const c = coachById.get(id);
        return c && `${c.name} ${c.school} ${c.email ?? ''}`.toLowerCase().includes(q);
      });
    });
  }, [rows, filter, query, coachById]);

  if (error) {
    return (
      <InlineNotice
        tone="danger"
        title="Couldn’t load the activity"
        action={<Button variant="ghost" onClick={load} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
      >
        {error}
      </InlineNotice>
    );
  }

  return (
    <div className="max-w-4xl space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <ToggleGroup
          type="single"
          value={filter}
          onValueChange={(value) => { if (value) setFilter(value as Filter); }}
          aria-label="Show"
          className={CRM_CHOICE_GROUP_CLASS}
        >
          {FILTERS.map((f) => (
            <ToggleGroupItem key={f.id} value={f.id} className={CRM_RADIX_CHOICE_CLASS}>{f.label}</ToggleGroupItem>
          ))}
        </ToggleGroup>
        <div className="min-w-0 flex-1 basis-64">
          <Input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search activity"
            placeholder="Search a coach, school or subject"
          />
        </div>
      </div>
      {!rows ? (
        <SkeletonList rows={8} label="Loading activity" />
      ) : matching.length === 0 ? (
        <Surface>
          <EmptyState variant="subtle" icon={<IconMail size={20} />} title={rows.length === 0 ? 'Nothing sent or received yet' : 'Nothing matches'} />
        </Surface>
      ) : (
        <>
          <Surface padding="none" className="overflow-hidden">
            <ul className="divide-y divide-border-subtle">
              {matching.slice(0, limit).map((row) => (
                <ActivityItem key={row.id} row={row} coachById={coachById} onOpenCoach={onOpenCoach} />
              ))}
            </ul>
          </Surface>
          {matching.length > limit && (
            <Button variant="ghost" onClick={() => setLimit((n) => n + PAGE)} className={cn(CRM_SECONDARY_ACTION_CLASS, 'w-full')}>
              Show more ({matching.length - limit} left)
            </Button>
          )}
        </>
      )}
    </div>
  );
}

function ActivityItem({ row, coachById, onOpenCoach }: {
  row: ActivityRow;
  coachById: ReadonlyMap<string, InboxCoach>;
  onOpenCoach: (coachId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const many = row.coachIds.length > 1;
  const coach = many ? undefined : coachById.get(row.coachIds[0] ?? '');
  const hidden = row.coachIds.filter((id) => !coachById.has(id)).length;
  const who = many ? `${row.coachIds.length} coaches` : coach?.name ?? row.from ?? 'a deleted coach';
  const body = (
    <>
      <RowIcon row={row} />
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-normal text-text-secondary">
          {VERB[row.type] ?? 'Contacted'} <span className="font-semibold text-text-primary">{who}</span>
          {coach && <> · {coach.school}</>}
        </span>
        {row.subject && <span className="block truncate text-sm font-normal text-text-secondary">{row.subject}</span>}
      </span>
      <time dateTime={row.at} className="shrink-0 text-xs font-normal tabular-nums text-text-tertiary">{format(new Date(row.at), 'MMM d, yyyy')}</time>
      {many && <IconChevronDown size={16} aria-hidden className={cn('mt-0.5 shrink-0 text-text-tertiary transition-transform', open && 'rotate-180')} />}
    </>
  );
  const line = 'flex min-h-11 w-full items-start justify-start gap-3 rounded-none px-4 py-3 text-left whitespace-normal';

  if (!many && !coach) return <li className={line}>{body}</li>;
  return (
    <li>
      <Button
        variant="ghost"
        aria-expanded={many ? open : undefined}
        onClick={() => (many ? setOpen((v) => !v) : onOpenCoach(coach!.id))}
        className={cn(line, 'hover:bg-surface-tint active:bg-surface-tint')}
      >
        {body}
      </Button>
      {open && (
        <ul className="grid max-h-80 gap-x-4 overflow-y-auto border-t border-border-subtle bg-surface-tint px-2 py-2 sm:grid-cols-2">
          {row.coachIds.map((id) => {
            const c = coachById.get(id);
            return c && (
              <li key={id}>
                <Button variant="ghost" onClick={() => onOpenCoach(id)} className="min-h-11 w-full justify-start rounded-fw-sm px-2 text-left">
                  <span className="min-w-0 truncate text-sm font-normal text-text-secondary">
                    <span className="font-medium text-text-primary">{c.name}</span> · {c.school}
                  </span>
                </Button>
              </li>
            );
          })}
          {hidden > 0 && <li className="px-2 py-3 text-sm text-text-tertiary">{hidden} more, archived since</li>}
        </ul>
      )}
    </li>
  );
}
