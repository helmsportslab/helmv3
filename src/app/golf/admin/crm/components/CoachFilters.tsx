'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { IconFilter, IconLoader, IconSearch, IconX } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { NativeSelect } from '@/components/ui/native-select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';
import { CRM_ASSIGNEES, type CoachStatus, type CrmAssignee } from '../crm-config';
import { CRM_SECONDARY_ACTION_CLASS, CRM_TERTIARY_ACTION_CLASS } from '../page-contracts';
import { divisionWords, programWords } from './coaches/coach-words';
import { SaveSegmentDialog } from './segments/SaveSegmentDialog';

export interface Filters {
  status: CoachStatus | 'all';
  // Mirrors the full ncaa_division DB enum (D1/D2/D3/NAIA/JUCO plus the
  // JUCO_D1/JUCO_D2/JUCO_D3/CCCAA sub-divisions) — not just the 5-value
  // Division app type — so every coach in the table is reachable by an
  // exact-match division filter.
  division: 'all' | 'D1' | 'D2' | 'D3' | 'NAIA' | 'JUCO' | 'JUCO_D1' | 'JUCO_D2' | 'JUCO_D3' | 'CCCAA';
  conference: string;
  program: 'all' | 'mens' | 'womens' | 'both';
  priority: string;
  search: string;
  followUpDue: boolean;
  starred: boolean;
  hasNotes: boolean;
  noContact30Days: boolean;
  primaryOnly?: boolean;
  // Outreach-queue state (from sequence enrollment): queued = not emailed yet,
  // sent = in sequence, done = sequence complete.
  queueStatus?: 'all' | 'queued' | 'sent' | 'done';
  // Next-step follow-up tracking quick filters (mirror types/foundations.ts
  // SegmentDefinition in lockstep — see that file's header comment).
  overdueFollowUp?: boolean;
  noNextStep?: boolean;
}

export type OwnerScope = 'all' | 'unassigned' | CrmAssignee;

const NO_FILTERS: Filters = {
  status: 'all', division: 'all', conference: 'all', program: 'all', priority: 'all', search: '',
  followUpDue: false, starred: false, hasNotes: false, noContact30Days: false,
  primaryOnly: false, queueStatus: 'all', overdueFollowUp: false, noNextStep: false,
};

// Every value crm_coaches.division holds. A bare JUCO matches no JUCO D1 row, so the sub-divisions are here too.
const DIVISIONS = ['D1', 'D2', 'D3', 'NAIA', 'JUCO', 'JUCO_D1', 'JUCO_D2', 'JUCO_D3', 'CCCAA'] as const;
const PROGRAMS = ['mens', 'womens', 'both'] as const;
const PRIORITIES: Record<string, string> = { '0': 'Normal priority', '1': 'High priority', '2': 'Hot priority' };
const QUEUE: Record<string, string> = { queued: 'Queued, nothing sent yet', sent: 'In a sequence', done: 'Sequence finished' };
const SWITCHES = [
  ['followUpDue', 'Follow-up due'],
  ['overdueFollowUp', 'Follow-up overdue'],
  ['noNextStep', 'No next step'],
  ['noContact30Days', 'No contact in 30 days'],
  ['starred', 'Starred'],
  ['hasNotes', 'Has notes'],
  ['primaryOnly', 'Main contacts only'],
] as const;

interface CoachFiltersProps {
  filters: Filters;
  setFilters: React.Dispatch<React.SetStateAction<Filters>>;
  conferences: string[];
  statusConfig: Record<CoachStatus, { label: string; icon: ReactNode }>;
  owner?: OwnerScope;
  onOwnerChange?: (owner: OwnerScope) => void;
  /** How the list looks: it sits at the end of the same row. */
  children?: ReactNode;
}

/** One row: search, filters, and how the list looks. What is filtering it is listed under the row, each with its own way out. */
export function CoachFilters({ filters, setFilters, conferences, statusConfig, owner = 'all', onOwnerChange, children }: CoachFiltersProps) {
  const [search, setSearch] = useState(filters.search);
  const [saving, setSaving] = useState(false);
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
  const active: Array<{ key: string; label: string; off: () => void }> = [];
  if (filters.division !== 'all') active.push({ key: 'division', label: divisionWords(filters.division)!, off: () => set({ division: 'all' }) });
  if (filters.program !== 'all') active.push({ key: 'program', label: programWords(filters.program) ?? filters.program, off: () => set({ program: 'all' }) });
  if (filters.status !== 'all') active.push({ key: 'status', label: statusConfig[filters.status]?.label ?? filters.status, off: () => set({ status: 'all' }) });
  if (filters.conference !== 'all') active.push({ key: 'conference', label: filters.conference, off: () => set({ conference: 'all' }) });
  if (filters.priority !== 'all') active.push({ key: 'priority', label: PRIORITIES[filters.priority] ?? filters.priority, off: () => set({ priority: 'all' }) });
  if (queue !== 'all') active.push({ key: 'queue', label: QUEUE[queue] ?? queue, off: () => set({ queueStatus: 'all' }) });
  for (const [key, label] of SWITCHES) if (filters[key]) active.push({ key, label, off: () => set({ [key]: false }) });
  const saveable = active.length > 0;
  if (owner !== 'all') active.push({ key: 'owner', label: owner === 'unassigned' ? 'No owner' : `Owned by ${owner}`, off: () => onOwnerChange?.('all') });

  const clear = () => {
    setSearch('');
    setFilters(NO_FILTERS);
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
            <Button variant="ghost" className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-2 px-3')}>
              <IconFilter size={16} aria-hidden /> <span className="max-sm:sr-only">Filters</span>{active.length > 0 && <span className="tabular-nums text-accent-700">{active.length}</span>}
            </Button>
          </PopoverTrigger>
          <PopoverContent align="start" aria-label="Filter coaches" className="crm-filters">
            <Choices label="Division" options={DIVISIONS.map((d) => [d, divisionWords(d)!])} value={filters.division} onChange={(v) => set({ division: v as Filters['division'] })} />
            <Choices label="Program" options={PROGRAMS.map((p) => [p, programWords(p)!])} value={filters.program} onChange={(v) => set({ program: v as Filters['program'] })} />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Pick label="Stage" value={filters.status} onChange={(v) => set({ status: v as Filters['status'] })}
                options={(Object.keys(statusConfig) as CoachStatus[]).map((s) => [s, statusConfig[s].label])} />
              <Pick label="Conference" value={filters.conference} onChange={(v) => set({ conference: v })} options={conferences.map((c) => [c, c])} />
              <Pick label="Priority" value={filters.priority} onChange={(v) => set({ priority: v })} options={Object.entries(PRIORITIES)} />
              <Pick label="Sequence" value={queue} onChange={(v) => set({ queueStatus: v as Filters['queueStatus'] })} options={Object.entries(QUEUE)} />
              {onOwnerChange && (
                <Pick label="Owner" value={owner} onChange={(v) => onOwnerChange(v as OwnerScope)} options={[...CRM_ASSIGNEES.map((a) => [a, a] as const), ['unassigned', 'No owner']]} />
              )}
            </div>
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
            <Button key={f.key} variant="ghost" aria-label={`Remove ${f.label} filter`} onClick={f.off} className="crm-chip gap-1.5 pr-2.5">
              {f.label} <IconX size={14} aria-hidden />
            </Button>
          ))}
          <Button variant="ghost" onClick={clear} className={CRM_TERTIARY_ACTION_CLASS}>Clear all</Button>
          {saveable && <Button variant="ghost" onClick={() => setSaving(true)} className={CRM_TERTIARY_ACTION_CLASS}>Save as a list</Button>}
        </div>
      )}
      <SaveSegmentDialog open={saving} onOpenChange={setSaving} filters={filters} />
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

function Pick({ label, options, value, onChange }: {
  label: string;
  options: ReadonlyArray<readonly [string, string]>;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="block min-w-0">
      <span className="crm-label">{label}</span>
      <NativeSelect value={value} onChange={(e) => onChange(e.target.value)} className="crm-select w-full">
        <option value="all">Any</option>
        {options.map(([id, words]) => <option key={id} value={id}>{words}</option>)}
      </NativeSelect>
    </label>
  );
}
