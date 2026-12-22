'use client';

/**
 * CoachTable: the one list of coaches. It pages through them, or groups them by school or by conference with the same
 * rows, menus and columns. On a phone the columns fold into the row, so there is one table at every width.
 */
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { IconChevronDown, IconStar, IconUsers } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/native-select';
import { EmptyState, SkeletonList } from '@/components/fairway';
import type { CoachEnrollmentSummary } from '@/app/golf/actions/crm-sequences';
import { useMediaQuery } from '@/hooks/use-media-query';
import { cn } from '@/lib/utils';
import { PRIORITY_CONFIG, STATUS_CONFIG, type Coach } from '../crm-config';
import type { CoachEngagement } from '../types/foundations';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../page-contracts';
import { EngagementBadge } from './badges/EngagementBadge';
import { SequenceEnrollmentBadge } from './badges/SequenceEnrollmentBadge';
import { CoachRowMenu, type CoachRowActions } from './coaches/CoachRowMenu';
import { daysAgo, divisionWords, roleWords } from './coaches/coach-words';
import { StageMenu, StageWord } from './coaches/StageMenu';
import { DEFAULT_VIEW, TABLE_COLUMNS, type ColumnId, type TableView } from './coaches/table-view';
import { EmailStatusBadge } from './EmailStatusBadge';
import { groupBy } from './group-coaches';
import { nextStepLabel } from './next-step-label';
import { CrmAvatar } from './shell/parts';

type SortField = 'name' | ColumnId;
type SortDir = 'asc' | 'desc';

const PAGE_SIZES = [25, 50, 100];
/** Columns with an order worth sorting by. */
const SORTABLE = new Set<SortField>(['name', 'stage', 'contacted', 'next', 'conference', 'priority']);
const WIDTH: Record<ColumnId, string> = {
  stage: 'w-36', interest: 'w-24', contacted: 'w-36', next: 'w-32', sequence: 'w-32', conference: 'w-44', priority: 'w-24', owner: 'w-24', email: 'w-36',
};
const WHO_FIRST: Record<string, number> = { head_coach: 0, associate_head_coach: 1, director: 2, assistant_coach: 3, volunteer: 4 };
const PROGRAM_ORDER: Record<string, number> = { mens: 0, womens: 1, both: 2 };

const time = (iso: string | null) => (iso ? Date.parse(iso) : null);

/** Sorted copy. A coach with no value for the column goes last in both directions. */
export function sortCoaches(coaches: readonly Coach[], field: SortField, dir: SortDir): Coach[] {
  const value = (c: Coach): string | number | null => {
    switch (field) {
      case 'name': return c.name.toLowerCase();
      case 'stage': return STATUS_CONFIG[c.status]?.order ?? null;
      case 'contacted': return time(c.last_contacted_at);
      case 'next': return time(c.next_follow_up_at);
      case 'conference': return c.conference?.trim().toLowerCase() || null;
      case 'priority': return c.priority;
      default: return null;
    }
  };
  const flip = dir === 'asc' ? 1 : -1;
  return [...coaches].sort((a, b) => {
    const [x, y] = [value(a), value(b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    return x < y ? -flip : x > y ? flip : 0;
  });
}

/** A decision-maker, never an assistant or a volunteer: who a school's Gmail button writes to. */
function isDecisionMaker(c: Coach): boolean {
  const role = (c.role_level ?? '').toLowerCase();
  if (role === 'assistant_coach' || role === 'volunteer') return false;
  return role === 'head_coach' || role === 'director' || role === 'associate_head_coach' || c.is_primary_contact === true;
}

/** Null once that contact has been emailed, so the button goes instead of falling back to an assistant. */
export function schoolGmailTarget(coaches: readonly Coach[]): Coach | null {
  const open = coaches.filter((c) => c.email && c.status === 'new_lead' && isDecisionMaker(c));
  return open.find((c) => c.is_primary_contact) ?? open[0] ?? null;
}

export interface CoachTableProps {
  coaches: Coach[];
  loading: boolean;
  /** The coach list could not be read, which is not the same as nothing matching. */
  error?: boolean;
  /** Group under a header that opens and closes. Paged when left out. */
  group?: 'school' | 'conference' | null;
  view?: TableView;
  selectedIds: Set<string>;
  onSelectionChange: (ids: Set<string>) => void;
  onCoachClick: (coach: Coach) => void;
  actions: CoachRowActions;
  engagement?: Record<string, CoachEngagement>;
  enrollments?: Record<string, CoachEnrollmentSummary>;
  /** A Gmail compose link for a coach, when a template is picked. */
  getGmailHref?: (coach: Coach) => string | null;
  onGmailTouch?: (coach: Coach) => void;
}

export function CoachTable({
  coaches, loading, error = false, group = null, view = DEFAULT_VIEW, selectedIds, onSelectionChange, onCoachClick,
  actions, engagement, enrollments, getGmailHref, onGmailTouch,
}: CoachTableProps) {
  const wide = useMediaQuery('(min-width: 1024px)');
  const widest = useMediaQuery('(min-width: 1280px)');
  const [sort, setSort] = useState<{ field: SortField; dir: SortDir } | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  // Moved by j and k only. Hover is CSS, so moving the mouse never re-renders the table.
  const [focused, setFocused] = useState<number | null>(null);

  useEffect(() => { setPage(1); }, [coaches.length, pageSize]);
  useEffect(() => { setOpen(new Set()); setFocused(null); }, [group]);

  const sorted = useMemo(() => (sort ? sortCoaches(coaches, sort.field, sort.dir) : coaches), [coaches, sort]);
  const pages = Math.max(1, Math.ceil(sorted.length / pageSize));
  const groups = useMemo(() => {
    if (!group) return null;
    return groupBy(sorted, (c) => c[group], {
      emptyLabel: group === 'school' ? 'No School' : 'No Conference',
      sort: (a, b) => b.items.length - a.items.length,
    }).map((g) => ({
      label: g.label,
      // The table's own sort wins. Without one: who to write to first at a school, who matters most in a conference.
      coaches: sort ? g.items : [...g.items].sort((a, b) =>
        group === 'school'
          ? (WHO_FIRST[a.role_level ?? ''] ?? 5) - (WHO_FIRST[b.role_level ?? ''] ?? 5)
            || (PROGRAM_ORDER[a.program] ?? 3) - (PROGRAM_ORDER[b.program] ?? 3)
            || a.name.localeCompare(b.name)
          : Number(b.is_starred) - Number(a.is_starred) || b.priority - a.priority || a.name.localeCompare(b.name)),
    }));
  }, [group, sorted, sort]);
  const visible = useMemo(
    () => (groups ? groups.flatMap((g) => (open.has(g.label) ? g.coaches : [])) : sorted.slice((page - 1) * pageSize, page * pageSize)),
    [groups, open, sorted, page, pageSize],
  );

  const toggle = useCallback((id: string) => {
    const next = new Set(selectedIds);
    if (!next.delete(id)) next.add(id);
    onSelectionChange(next);
  }, [selectedIds, onSelectionChange]);
  const toggleMany = (list: readonly Coach[]) => {
    const next = new Set(selectedIds);
    const all = list.every((c) => next.has(c.id));
    for (const c of list) if (all) next.delete(c.id); else next.add(c.id);
    onSelectionChange(next);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Letters belong to a field, a menu or a dialog when one has focus.
      const target = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || !visible.length) return;
      if (target.closest('input, textarea, select, [contenteditable="true"], [role="menu"], [role="dialog"]')) return;
      const coach = focused === null ? undefined : visible[focused];
      if (e.key === 'j') setFocused((n) => (n === null ? 0 : Math.min(n + 1, visible.length - 1)));
      else if (e.key === 'k') setFocused((n) => (n === null ? 0 : Math.max(n - 1, 0)));
      else if (e.key === 'Escape') setFocused(null);
      else if (e.key === 's' && coach) actions.onToggleStar(coach.id, coach.is_starred);
      else if (e.key === 'x' && coach) toggle(coach.id);
      // Enter on a focused button already does that button's work.
      else if (e.key === 'Enter' && coach && !target.closest('button, a')) onCoachClick(coach);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, focused, actions, toggle, onCoachClick]);

  if (loading) return <div className="p-4"><SkeletonList rows={8} label="Loading coaches" /></div>;
  if (coaches.length === 0) {
    return (
      <EmptyState
        variant={error ? 'subtle' : 'search'}
        icon={<IconUsers size={24} />}
        title={error ? 'Couldn’t load the coaches' : 'Nobody matches'}
        description={error ? 'Something went wrong while reading the list. Try again.' : 'Change the search or the filters.'}
      />
    );
  }

  // Every row under a conference is in that conference.
  const columns = TABLE_COLUMNS.filter((c) => view.columns.includes(c.id) && !(group === 'conference' && c.id === 'conference'));
  // A group's row spans the columns on screen. Counting a hidden one adds an empty column, and on a phone those took the names' room.
  const shownColumns = columns.filter((c) => (c.id === 'conference' ? widest : wide)).length;
  const head = groups ? coaches : visible;
  const allHere = head.length > 0 && head.every((c) => selectedIds.has(c.id));
  const allMatching = sorted.every((c) => selectedIds.has(c.id));
  const setSortField = (field: SortField) =>
    setSort((prev) => ({ field, dir: prev?.field === field && prev.dir === 'asc' ? 'desc' : 'asc' }));
  const rows = (list: readonly Coach[]) => list.map((coach) => (
    <CoachRow
      key={coach.id}
      coach={coach}
      columns={columns}
      selected={selectedIds.has(coach.id)}
      focused={focused !== null && visible[focused] === coach}
      engagement={engagement?.[coach.id]}
      enrollment={enrollments?.[coach.id]}
      actions={actions}
      onOpen={onCoachClick}
      onToggle={toggle}
    />
  ));

  return (
    <>
      {groups && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3">
          <p className="text-sm text-text-secondary">
            {groups.length.toLocaleString()} {group === 'school' ? (groups.length === 1 ? 'school' : 'schools') : (groups.length === 1 ? 'conference' : 'conferences')}, {coaches.length.toLocaleString()} coaches
          </p>
          <div className="-mr-2 flex items-center">
            <Button variant="ghost" onClick={() => toggleMany(coaches)} className={CRM_TERTIARY_ACTION_CLASS}>{allMatching ? 'Clear selection' : `Select all ${coaches.length.toLocaleString()}`}</Button>
            <Button variant="ghost" onClick={() => setOpen(open.size ? new Set() : new Set(groups.map((g) => g.label)))} className={CRM_TERTIARY_ACTION_CLASS}>
              {open.size ? 'Close all' : 'Open all'}
            </Button>
          </div>
        </div>
      )}
      {!groups && allHere && sorted.length > visible.length && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 border-b border-border-subtle bg-accent-50 px-4 text-sm text-text-primary">
          {allMatching ? `All ${sorted.length} coaches are selected.` : `The ${visible.length} on this page are selected.`}
          <Button
            variant="ghost"
            onClick={() => onSelectionChange(allMatching ? new Set() : new Set([...selectedIds, ...sorted.map((c) => c.id)]))}
            className={cn(CRM_TERTIARY_ACTION_CLASS, 'px-2')}
          >
            {allMatching ? 'Clear' : `Select all ${sorted.length}`}
          </Button>
        </div>
      )}
      <table className={cn('crm-table', view.compact && 'is-compact', groups && !open.size && 'is-closed')}>
        <thead>
          <tr>
            <th scope="col" className="w-12 max-lg:w-11">
              <Check label={groups ? 'Select every coach' : 'Select this page'} checked={allHere} onChange={() => toggleMany(head)} />
            </th>
            <Heading field="name" label="Coach" sort={sort} onSort={setSortField} />
            {columns.map((c) => <Heading key={c.id} field={c.id} label={c.label} sort={sort} onSort={setSortField} className={cn(columnClass(c.id), WIDTH[c.id])} />)}
            <th scope="col" className="w-14"><span className="sr-only">Actions</span></th>
          </tr>
        </thead>
        {groups ? groups.map((g) => {
          const isOpen = open.has(g.label);
          const some = g.coaches.some((c) => selectedIds.has(c.id));
          const every = g.coaches.every((c) => selectedIds.has(c.id));
          return (
            <tbody key={g.label}>
              <tr className="crm-table__group">
                <td>
                  <Check label={`Select everyone in ${g.label}`} checked={every} partly={some && !every} onChange={() => toggleMany(g.coaches)} />
                </td>
                <th scope="rowgroup" colSpan={shownColumns + 2}>
                  <div className="flex items-center gap-2 pr-3">
                    <Button
                      variant="ghost"
                      aria-expanded={isOpen}
                      onClick={() => setOpen((prev) => { const next = new Set(prev); if (!next.delete(g.label)) next.add(g.label); return next; })}
                      className="min-h-14 min-w-0 flex-1 justify-start gap-3 rounded-none p-0 text-left hover:bg-transparent"
                    >
                      <IconChevronDown size={16} aria-hidden className={cn('shrink-0 text-text-tertiary transition-transform', !isOpen && '-rotate-90')} />
                      <span className="min-w-0 flex-1">
                        <h3 className="crm-row-name">{g.label}</h3>
                        <GroupLine coaches={g.coaches} byConference={group === 'conference'} />
                      </span>
                    </Button>
                    {group === 'school' && (
                      <SchoolActions label={g.label} coaches={g.coaches} actions={actions} getGmailHref={getGmailHref} onGmailTouch={onGmailTouch} />
                    )}
                  </div>
                </th>
              </tr>
              {isOpen && rows(g.coaches)}
            </tbody>
          );
        }) : <tbody>{rows(visible)}</tbody>}
      </table>
      {!groups && (
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-subtle px-4 py-3">
          <p className="text-sm tabular-nums text-text-secondary">
            {(page - 1) * pageSize + 1} to {Math.min(page * pageSize, sorted.length)} of {sorted.length.toLocaleString()}
          </p>
          <div className="flex items-center gap-2">
            <NativeSelect aria-label="Coaches per page" value={pageSize} onChange={(e) => setPageSize(Number(e.target.value))} className="crm-select">
              {PAGE_SIZES.map((n) => <option key={n} value={n}>{n} a page</option>)}
            </NativeSelect>
            <Button variant="ghost" disabled={page === 1} onClick={() => setPage((p) => p - 1)} className={CRM_SECONDARY_ACTION_CLASS}>Back</Button>
            <Button variant="ghost" disabled={page >= pages} onClick={() => setPage((p) => p + 1)} className={CRM_SECONDARY_ACTION_CLASS}>Next</Button>
          </div>
        </div>
      )}
    </>
  );
}

/** Below 1024px the row itself says the stage and the last contact, so the columns go; the widest one waits for room. */
const columnClass = (id: ColumnId) => (id === 'conference' ? 'max-xl:hidden' : 'max-lg:hidden');

function Check({ label, checked, partly = false, onChange }: { label: string; checked: boolean; partly?: boolean; onChange: () => void }) {
  return (
    <label className="crm-checkkey">
      <span className="sr-only">{label}</span>
      <input type="checkbox" checked={checked} ref={(el) => { if (el) el.indeterminate = partly; }} onChange={onChange} className="crm-check" />
    </label>
  );
}

function Heading({ field, label, sort, onSort, className }: {
  field: SortField;
  label: string;
  sort: { field: SortField; dir: SortDir } | null;
  onSort: (field: SortField) => void;
  className?: string;
}) {
  if (!SORTABLE.has(field)) return <th scope="col" className={className}>{label}</th>;
  const dir = sort?.field === field ? sort.dir : null;
  return (
    <th scope="col" aria-sort={dir === null ? undefined : dir === 'asc' ? 'ascending' : 'descending'} className={className}>
      <Button variant="ghost" onClick={() => onSort(field)} className="crm-table__sort">
        {label}
        {dir && <IconChevronDown size={14} aria-hidden className={cn(dir === 'asc' && 'rotate-180')} />}
      </Button>
    </th>
  );
}

function GroupLine({ coaches, byConference }: { coaches: readonly Coach[]; byConference: boolean }) {
  const divisions = new Map<string, number>();
  for (const c of coaches) divisions.set(c.division || 'Unknown', (divisions.get(c.division || 'Unknown') ?? 0) + 1);
  const inPlay = coaches.filter((c) => !['new_lead', 'lost', 'nurture'].includes(c.status)).length;
  return (
    <span className="crm-row-line">
      <span>{coaches.length === 1 ? '1 coach' : `${coaches.length} coaches`}</span>
      {inPlay > 0 && <span>, {inPlay} in play</span>}
      {byConference
        ? [...divisions].sort(([, a], [, b]) => b - a).map(([d, n]) => <span key={d}> · <span>{`${divisionWords(d)}: ${n}`}</span></span>)
        : <span> · {[...divisions.keys()].map(divisionWords).join(', ')}</span>}
    </span>
  );
}

function SchoolActions({ label, coaches, actions, getGmailHref, onGmailTouch }: {
  label: string;
  coaches: readonly Coach[];
  actions: CoachRowActions;
  getGmailHref?: (coach: Coach) => string | null;
  onGmailTouch?: (coach: Coach) => void;
}) {
  const target = getGmailHref ? schoolGmailTarget(coaches) : null;
  const href = target && !actions.gmailDirectSend ? getGmailHref!(target) : null;
  const look = cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 px-3');
  return (
    <>
      {target && actions.gmailDirectSend && (
        <Button variant="ghost" onClick={() => onGmailTouch?.(target)} aria-label={`Send Gmail to ${target.name} at ${label}`} className={look}>Send</Button>
      )}
      {target && href && (
        // A real link, so the compose tab opens in every browser; the click logs the email.
        <Button asChild variant="ghost" className={look}>
          <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => onGmailTouch?.(target)} aria-label={`Open Gmail to ${target.name} at ${label}`}>Gmail</a>
        </Button>
      )}
      {actions.onSchoolClick && coaches[0]?.school && (
        <Button variant="ghost" onClick={() => actions.onSchoolClick!(coaches[0]!.school)} aria-label={`Open ${label}`} className={cn(look, 'max-lg:hidden')}>Open</Button>
      )}
    </>
  );
}

const CoachRow = memo(function CoachRow({ coach, columns, selected, focused, engagement, enrollment, actions, onOpen, onToggle }: {
  coach: Coach;
  columns: ReadonlyArray<(typeof TABLE_COLUMNS)[number]>;
  selected: boolean;
  focused: boolean;
  engagement?: CoachEngagement;
  enrollment?: CoachEnrollmentSummary;
  actions: CoachRowActions;
  onOpen: (coach: Coach) => void;
  onToggle: (id: string) => void;
}) {
  const contacted = daysAgo(coach.last_contacted_at);
  const cell = (id: ColumnId) => {
    switch (id) {
      case 'stage': return <StageMenu stage={coach.status} who={coach.name} onChange={(s) => actions.onStatusChange(coach.id, s)} className="-ml-2" />;
      case 'interest': return <EngagementBadge engagement={engagement} />;
      case 'contacted': return <span className={coach.last_contacted_at ? 'text-text-secondary' : 'text-text-tertiary'}>{contacted}</span>;
      case 'next': {
        const { text, tone } = nextStepLabel(coach.next_follow_up_at);
        return tone === 'none' ? <span className="sr-only">None</span> : <span className={tone === 'future' ? 'text-text-secondary' : 'crm-late'}>{text}</span>;
      }
      case 'sequence': return <SequenceEnrollmentBadge summary={enrollment} />;
      case 'conference': return <span className="block truncate text-text-secondary">{coach.conference}</span>;
      case 'priority': return coach.priority > 0 ? PRIORITY_CONFIG[Math.min(coach.priority, 2)]!.label : <span className="sr-only">Normal</span>;
      case 'owner': return coach.assigned_to ?? <span className="sr-only">Nobody</span>;
      case 'email': return <EmailStatusBadge email_status={coach.email_status} last_email_event_type={coach.last_email_event_type} last_email_event_at={coach.last_email_event_at} />;
    }
  };
  return (
    // The name is the button; a press anywhere else on the row is a shortcut to it.
    <tr aria-selected={selected} data-focused={focused || undefined} onClick={() => onOpen(coach)} className="crm-table__row">
      <td onClick={(e) => e.stopPropagation()}><Check label={`Select ${coach.name}`} checked={selected} onChange={() => onToggle(coach.id)} /></td>
      <td className="crm-table__who">
        <span className="flex min-w-0 items-center gap-3">
          <CrmAvatar name={coach.name} />
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <Button variant="ghost" onClick={(e) => { e.stopPropagation(); onOpen(coach); }} className="crm-table__name crm-row-name">{coach.name}</Button>
              {coach.is_starred && <IconStar size={14} role="img" aria-label="Starred" className="crm-star shrink-0" />}
            </span>
            <span className="crm-row-line">
              {[coach.school, divisionWords(coach.division)].filter(Boolean).join(' · ')}
              {roleWords(coach) && <span className="max-lg:hidden"> · {roleWords(coach)}</span>}
            </span>
            <span className="mt-0.5 flex items-center gap-2 lg:hidden">
              <StageWord stage={coach.status} className="shrink-0 crm-card__note" />
              <span className="crm-row-line"><span className="sr-only">last contacted </span>{contacted === 'Never' ? 'Never contacted' : contacted}</span>
            </span>
          </span>
        </span>
      </td>
      {columns.map((c) => (
        <td key={c.id} className={columnClass(c.id)} onClick={c.id === 'stage' ? (e) => e.stopPropagation() : undefined}>{cell(c.id)}</td>
      ))}
      <td onClick={(e) => e.stopPropagation()}><CoachRowMenu coach={coach} actions={actions} /></td>
    </tr>
  );
});
