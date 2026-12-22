'use client';

/**
 * ActivityView: Inbox, All. Every email, call, reply, demo request and demo visit in one list, newest first. Pick one to
 * see the coach's whole history beside it; a mass email shows who got it.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format, isThisYear } from 'date-fns';
import { IconMail } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { EmptyState, SkeletonList } from '@/components/fairway';
import { getActivity } from '@/app/golf/actions/crm-activity';
import type { ActivityDirection, ActivityRow } from '@/lib/crm/activity-model';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../../page-contracts';
import { errorText } from '../error-text';
import { CrmAvatar } from '../shell/parts';
import { CoachHistory } from '../timeline/CoachHistory';
import { MailFrame, MailRow, PaneHead } from './MailFrame';
import type { InboxCoach } from './use-waiting';
import { CrmNotice } from '../shell/CrmNotice';

type Filter = 'all' | ActivityDirection;

const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Everything' },
  { id: 'sent', label: 'Sent' },
  { id: 'received', label: 'Received' },
  { id: 'demo', label: 'Demos' },
];

const PAGE = 50;

const WHAT: Record<string, string> = {
  email: 'You emailed', call: 'You called', demo: 'Demo call', meeting: 'You met', text: 'You texted',
  reply: 'Wrote back', mail: 'Wrote to you', request: 'Asked for a demo', visit: 'Toured the demo',
};

/** What a row says when there is nothing to quote. Anything else is an email. */
const NOTHING: Record<string, string> = { request: 'No message', visit: 'No message', call: 'No note', demo: 'No note', meeting: 'No note', text: 'No note' };

const shortDate = (iso: string) => format(new Date(iso), isThisYear(new Date(iso)) ? 'MMM d' : 'MMM d, yyyy');

export function ActivityView({ coaches, onOpenCoach, onLogContact, refreshKey }: {
  coaches: InboxCoach[];
  onOpenCoach: (coachId: string) => void;
  onLogContact?: (coachId: string) => void;
  refreshKey?: number;
}) {
  const [rows, setRows] = useState<ActivityRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const [chosen, setChosen] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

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
      <CrmNotice
        tone="danger"
        title="Couldn’t load the activity"
        action={<Button variant="ghost" onClick={load} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}
      >
        {error}
      </CrmNotice>
    );
  }
  if (!rows) return <div className="crm-card p-4"><SkeletonList rows={8} label="Loading activity" /></div>;

  const nameOf = (row: ActivityRow) =>
    row.coachIds.length > 1
      ? `${row.coachIds.length} coaches`
      : coachById.get(row.coachIds[0] ?? '')?.name ?? row.from ?? 'A deleted coach';
  const selected = matching.find((r) => r.id === chosen) ?? matching[0];

  return (
    <MailFrame
      label="All activity"
      title={selected ? nameOf(selected) : ''}
      onClose={() => setOpen(false)}
      open={open && selected !== undefined}
      list={
        <>
          <div className="crm-mail__tools">
            <Input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              aria-label="Search activity"
              placeholder="Coach, school or subject"
              className="min-w-0 flex-1"
            />
            <NativeSelect aria-label="Show" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} className="crm-select">
              {FILTERS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
            </NativeSelect>
          </div>
          {matching.length === 0 ? (
            <EmptyState variant="subtle" icon={<IconMail size={20} />} title={rows.length === 0 ? 'Nothing sent or received yet' : 'Nothing matches'} />
          ) : (
            <ul>
              {matching.slice(0, limit).map((row) => {
                const school = row.coachIds.length === 1 ? coachById.get(row.coachIds[0]!)?.school : undefined;
                return (
                  <MailRow
                    key={row.id}
                    name={nameOf(row)}
                    when={shortDate(row.at)}
                    selected={row === selected}
                    line={
                      <>
                        <span className="block truncate">{[WHAT[row.type] ?? 'You contacted', school].filter(Boolean).join(' · ')}</span>
                        <span className="block truncate text-text-primary">{row.subject ?? NOTHING[row.type] ?? 'No subject'}</span>
                      </>
                    }
                    onSelect={() => { setChosen(row.id); setOpen(true); }}
                  />
                );
              })}
            </ul>
          )}
          {matching.length > limit && (
            <Button variant="ghost" onClick={() => setLimit((n) => n + PAGE)} className="crm-more">
              Show more ({matching.length - limit} left)
            </Button>
          )}
        </>
      }
      pane={
        selected ? (
          <ActivityPane
            key={selected.id}
            row={selected}
            name={nameOf(selected)}
            coachById={coachById}
            refreshKey={refreshKey}
            onOpenCoach={onOpenCoach}
            onLogContact={onLogContact}
          />
        ) : (
          <p className="crm-card__empty">Change the search or the filter to see something here.</p>
        )
      }
    />
  );
}

function ActivityPane({ row, name, coachById, refreshKey, onOpenCoach, onLogContact }: {
  row: ActivityRow;
  name: string;
  coachById: ReadonlyMap<string, InboxCoach>;
  refreshKey?: number;
  onOpenCoach: (coachId: string) => void;
  onLogContact?: (coachId: string) => void;
}) {
  const many = row.coachIds.length > 1;
  const coach = many ? undefined : coachById.get(row.coachIds[0] ?? '');
  const hidden = row.coachIds.filter((id) => !coachById.has(id)).length;
  const summary = (
    <p className="text-sm text-text-secondary">
      {WHAT[row.type] ?? 'You contacted'} on <time dateTime={row.at}>{format(new Date(row.at), "MMM d, yyyy 'at' h:mm a")}</time>
      {row.subject && <>, <span className="font-medium text-text-primary">{row.subject}</span></>}
    </p>
  );

  if (coach) {
    return (
      <>
        <PaneHead name={coach.name} line={[coach.school, coach.email].filter(Boolean).join(' · ')}>
          <Button variant="ghost" onClick={() => onOpenCoach(coach.id)} className={CRM_PRIMARY_ACTION_CLASS}>Open coach</Button>
          {onLogContact && (
            <Button variant="ghost" onClick={() => onLogContact(coach.id)} className={CRM_SECONDARY_ACTION_CLASS}>Log a contact</Button>
          )}
        </PaneHead>
        <div className="crm-mail__body">
          {summary}
          <CoachHistory coachId={coach.id} refreshKey={refreshKey} />
        </div>
      </>
    );
  }
  // Archived since. They are in no list, but what was said to them still opens.
  const archivedId = many ? undefined : row.coachIds[0];
  return (
    <>
      <PaneHead name={many ? row.subject ?? name : name} line={many ? name : undefined} avatar={!many}>
        {archivedId && <Button variant="ghost" onClick={() => onOpenCoach(archivedId)} className={CRM_PRIMARY_ACTION_CLASS}>Open coach</Button>}
      </PaneHead>
      <div className="crm-mail__body">
        {summary}
        {archivedId && <CoachHistory coachId={archivedId} refreshKey={refreshKey} />}
        {many && (
          <ul className="crm-rows -mx-4">
            {row.coachIds.map((id) => {
              const c = coachById.get(id);
              return c && (
                <li key={id}>
                  <Button variant="ghost" onClick={() => onOpenCoach(id)} className="crm-person">
                    <CrmAvatar name={c.name} size={32} />
                    <span className="min-w-0 flex-1">
                      <span className="crm-row-name">{c.name}</span>
                      <span className="crm-row-line">{c.school}</span>
                    </span>
                  </Button>
                </li>
              );
            })}
            {hidden > 0 && <li className="px-4 py-3 text-sm text-text-tertiary">{hidden} more, archived since</li>}
          </ul>
        )}
      </div>
    </>
  );
}
