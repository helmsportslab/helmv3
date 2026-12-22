'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { IconFilter, IconLoader, IconSearch, IconX } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ANY_APP, type CompetitorIndex } from '@/lib/crm/competitors';
import { cn } from '@/lib/utils';
import { CRM_ASSIGNEES, type CoachStatus } from '../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../page-contracts';
import { divisionWords, programWords } from './coaches/coach-words';
import type { OwnerScope } from './coaches/pick-coaches';
import { ProductOptions } from './competitors/AnswerDialog';
import { DEFAULT_FILTERS, type Filters } from './filters';
import { isApplied, SavedListMenu, type CoachList } from './segments/SavedSegmentsRail';
import type { SavedLists } from './segments/use-saved-lists';

export type { Filters };

// Every value crm_coaches.division holds. A bare JUCO matches no JUCO D1 row, so the sub-divisions are here too.
const DIVISIONS = ['D1', 'D2', 'D3', 'NAIA', 'JUCO', 'JUCO_D1', 'JUCO_D2', 'JUCO_D3', 'CCCAA'] as const;
const PROGRAMS = ['mens', 'womens', 'both'] as const;
const PRIORITIES: Record<string, string> = { '0': 'Normal priority', '1': 'High priority', '2': 'Hot priority' };
const INTEREST: Record<string, string> = { interested: 'Asked, wrote back or toured', opened: 'Opened, no reply' };
const QUEUE: Record<string, string> = { queued: 'Queued, nothing sent yet', sent: 'In a sequence', done: 'Sequence finished' };
const SWITCHES = [
  ['followUpDue', 'Follow-up due'],
  ['overdueFollowUp', 'Follow-up overdue'],
  ['noNextStep', 'No next step'],
  ['neverContacted', 'Never contacted'],
  ['noContact30Days', 'No contact in 30 days'],
  ['starred', 'Starred'],
  ['hasNotes', 'Has notes'],
  ['primaryOnly', 'Main contacts only'],
  ['hasPhone', 'Has a phone number'],
  ['hasCell', 'Has a cell number'],
] as const;

interface CoachFiltersProps {
  filters: Filters;
  setFilters: React.Dispatch<React.SetStateAction<Filters>>;
  conferences: string[];
  statusConfig: Record<CoachStatus, { label: string; icon: ReactNode }>;
  owner?: OwnerScope;
  onOwnerChange?: (owner: OwnerScope) => void;
  /** The ready-made and the saved lists. A phone has no side menu, so it finds them in Filters. */
  lists?: readonly CoachList[];
  saved?: SavedLists;
  /** Keep what is on now as a list. */
  onSave?: () => void;
  /** What schools use. Null until it is in. */
  competitors?: CompetitorIndex | null;
  /** How the list looks: it sits at the end of the same row. */
  children?: ReactNode;
}

/** One row: search, filters, and how the list looks. What is filtering it is listed under the row, each with its own way out. */
export function CoachFilters({ filters, setFilters, conferences, statusConfig, owner = 'all', onOwnerChange, lists = [], saved, onSave, competitors, children }: CoachFiltersProps) {
  const [search, setSearch] = useState(filters.search);
  const set = (next: Partial<Filters>) => setFilters((f) => ({ ...f, ...next }));
  const pending = search !== filters.search;

  useEffect(() => {
    if (search === filters.search) return;
    const wait = setTimeout(() => setFilters((f) => ({ ...f, search })), 300);
    return () => clearTimeout(wait);
  }, [search, filters.search, setFilters]);

  // Cleared from outside: only a search that WAS set and now isn't, never one still waiting to be applied.
  const before = useRef(filters.search);
  useEffect(() => {
    if (before.current !== '' && filters.search === '') setSearch('');
    before.current = filters.search;
  }, [filters.search]);

  const queue = filters.queueStatus ?? 'all';
  const interest = filters.interest ?? 'all';
  const uses = filters.uses ?? 'all';
  // Only what a school of theirs has: any other product would find nobody.
  const found = useMemo(() => {
    const ids = new Set([...(competitors?.bySchool.values() ?? [])].flatMap((some) => some.map((u) => u.productId)));
    return [...(competitors?.products.values() ?? [])].filter((p) => ids.has(p.id));
  }, [competitors]);
  const active: Array<{ key: string; label: string; off: () => void }> = [];
  if (filters.division !== 'all') active.push({ key: 'division', label: divisionWords(filters.division)!, off: () => set({ division: 'all' }) });
  if (filters.program !== 'all') active.push({ key: 'program', label: programWords(filters.program) ?? filters.program, off: () => set({ program: 'all' }) });
  if (filters.status !== 'all') active.push({ key: 'status', label: statusConfig[filters.status]?.label ?? filters.status, off: () => set({ status: 'all' }) });
  if (filters.conference !== 'all') active.push({ key: 'conference', label: filters.conference, off: () => set({ conference: 'all' }) });
  if (filters.priority !== 'all') active.push({ key: 'priority', label: PRIORITIES[filters.priority] ?? filters.priority, off: () => set({ priority: 'all' }) });
  if (interest !== 'all') active.push({ key: 'interest', label: INTEREST[interest] ?? interest, off: () => set({ interest: 'all' }) });
  if (queue !== 'all') active.push({ key: 'queue', label: QUEUE[queue] ?? queue, off: () => set({ queueStatus: 'all' }) });
  if (uses !== 'all') {
    const product = uses === ANY_APP ? 'any golf app' : competitors?.products.get(uses)?.shortName ?? 'one product';
    active.push({ key: 'uses', label: `Uses: ${product}${filters.usesUnsure ? ', unsure too' : ''}`, off: () => set({ uses: 'all', usesUnsure: false }) });
  }
  for (const [key, label] of SWITCHES) if (filters[key]) active.push({ key, label, off: () => set({ [key]: false }) });
  const saveable = active.length > 0;
  if (owner !== 'all') active.push({ key: 'owner', label: owner === 'unassigned' ? 'No owner' : `Owned by ${owner}`, off: () => onOwnerChange?.('all') });

  const clear = () => {
    setSearch('');
    setFilters(DEFAULT_FILTERS);
    onOwnerChange?.('all');
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1 sm:w-80 sm:flex-none">
          <Input
            type="text"
            aria-label="Search coaches or schools"
            placeholder="Search coaches or schools"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            clearable
            onClear={() => { setSearch(''); set({ search: '' }); }}
            leftIcon={pending ? <IconLoader size={16} className="animate-spin" /> : <IconSearch size={16} />}
          />
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'min-w-11 gap-2 px-3')}>
              <IconFilter size={16} aria-hidden /> <span className="max-sm:sr-only">Filters</span>{active.length > 0 && <span className="tabular-nums text-accent-700">{active.length}</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" collisionPadding={16} aria-label="Filter coaches" className="crm-filters">
            {lists.length > 0 && (
              <div className="lg:hidden" role="group" aria-label="Lists">
                <p className="crm-label">Lists</p>
                <ul>
                  {lists.map((list) => {
                    const on = isApplied(list.filters, filters);
                    return (
                      <li key={list.id} className="flex items-center gap-2">
                        <Button variant="ghost" aria-pressed={on} onClick={() => { setSearch(''); setFilters(on ? DEFAULT_FILTERS : list.filters); onOwnerChange?.('all'); }} className={cn(CRM_TERTIARY_ACTION_CLASS, '-mx-3 min-w-0 flex-1 justify-start')}>
                          <span className="min-w-0 flex-1 truncate text-left">{list.name}</span>
                          {list.count !== null && <span className="font-normal tabular-nums text-text-tertiary">{list.count.toLocaleString()}</span>}
                        </Button>
                        {list.saved && saved && <SavedListMenu saved={saved} list={list.saved} className={CRM_ICON_ACTION_CLASS} />}
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
            <Choices label="Division" options={DIVISIONS.map((d) => [d, divisionWords(d)!])} value={filters.division} onChange={(v) => set({ division: v as Filters['division'] })} />
            <Choices label="Program" options={PROGRAMS.map((p) => [p, programWords(p)!])} value={filters.program} onChange={(v) => set({ program: v as Filters['program'] })} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Pick label="Stage" value={filters.status} onChange={(v) => set({ status: v as Filters['status'] })}
                options={(Object.keys(statusConfig) as CoachStatus[]).map((s) => [s, statusConfig[s].label])} />
              <Pick label="Interest" value={interest} onChange={(v) => set({ interest: v as Filters['interest'] })} options={Object.entries(INTEREST)} />
              <Pick label="Conference" value={filters.conference} onChange={(v) => set({ conference: v })} options={conferences.map((c) => [c, c])} />
              <Pick label="Priority" value={filters.priority} onChange={(v) => set({ priority: v })} options={Object.entries(PRIORITIES)} />
              <Pick label="Sequence" value={queue} onChange={(v) => set({ queueStatus: v as Filters['queueStatus'] })} options={Object.entries(QUEUE)} />
              <Pick label="Uses" value={uses} onChange={(v) => set({ uses: v, ...(v === 'all' && { usesUnsure: false }) })} options={[[ANY_APP, 'Any golf app']]}>
                <ProductOptions products={found} />
              </Pick>
              {onOwnerChange && (
                <Pick label="Owner" value={owner} onChange={(v) => onOwnerChange(v as OwnerScope)} options={[...CRM_ASSIGNEES.map((a) => [a, a] as const), ['unassigned', 'No owner']]} />
              )}
            </div>
            {uses !== 'all' && <div><Chip on={filters.usesUnsure ?? false} onClick={() => set({ usesUnsure: !filters.usesUnsure })}>Count unsure uses too</Chip></div>}
            <fieldset>
              <legend className="crm-label">Only show</legend>
              <div className="flex flex-wrap gap-2">
                {SWITCHES.map(([key, label]) => (
                  <Chip key={key} on={Boolean(filters[key])} onClick={() => set({ [key]: !filters[key] })}>{label}</Chip>
                ))}
              </div>
            </fieldset>
          </PopoverContent>
        </Popover>
        {children}
      </div>

      {active.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          {active.map((f) => (
            <Button key={f.key} variant="ghost" aria-label={`Remove ${f.label} filter`} onClick={f.off} className="crm-chip gap-1.5">
              {f.label} <IconX size={14} aria-hidden />
            </Button>
          ))}
          <Button variant="ghost" onClick={clear} className={CRM_TERTIARY_ACTION_CLASS}>Clear all</Button>
          {saveable && onSave && <Button variant="ghost" onClick={onSave} className={CRM_TERTIARY_ACTION_CLASS}>Save as a list</Button>}
        </div>
      )}
    </div>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: ReactNode }) {
  return <Button variant="ghost" aria-pressed={on} onClick={onClick} className="crm-chip">{children}</Button>;
}

/** Pressing the chosen one again clears it, so there is no "All" to pick. */
function Choices({ label, options, value, onChange }: {
  label: string;
  options: ReadonlyArray<readonly [string, string]>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="crm-label">{label}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map(([id, words]) => <Chip key={id} on={value === id} onClick={() => onChange(value === id ? 'all' : id)}>{words}</Chip>)}
      </div>
    </fieldset>
  );
}

function Pick({ label, options, value, onChange, children }: {
  label: string;
  options: ReadonlyArray<readonly [string, string]>;
  value: string;
  onChange: (value: string) => void;
  /** More options, in groups. */
  children?: ReactNode;
}) {
  return (
    <label className="block min-w-0">
      <span className="crm-label">{label}</span>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} className="crm-select w-full">
        <option value="all">Any</option>
        {options.map(([id, words]) => <option key={id} value={id}>{words}</option>)}
        {children}
      </NativeSelect>
    </label>
  );
}
