'use client';

import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { cn } from '@/lib/utils';
import { IconStar, IconMoreHorizontal, IconMessageSquare, IconArrowRight, IconChevronDown, IconChevronRight, IconMail, IconSend, IconExternalLink, IconPhone, IconUpload, IconUserPlus, IconUser, IconUsers, IconUserX, IconCheck, IconFlame, IconZap, IconSchool, IconX } from '@/components/icons';
import { STATUS_COLORS, CRM_ASSIGNEES } from '../crm-config';
import type { Coach, CoachStatus, CrmAssignee } from '../crm-config';
import { setCoachAssignee } from '@/app/golf/actions/crm-assignee';
import type { CrmSegment } from '@/app/golf/admin/crm/types/foundations';
import { EmailStatusBadge } from './EmailStatusBadge';
import { SegmentBadge } from './segments/SegmentBadge';
import { EngagementBadge } from './badges/EngagementBadge';
import { SequenceEnrollmentBadge } from './badges/SequenceEnrollmentBadge';
import type { CoachEngagement } from '../types/foundations';
import type { CoachEnrollmentSummary } from '@/app/golf/actions/crm-sequences';
import { Button, IconButton } from '@/components/ui/button';
import { NativeSelect } from '@/components/ui/select';
import { nextStepLabel } from './next-step-label';
import { groupBy } from './group-coaches';
import { EmptyState } from '@/components/fairway';
import { CRM_PRIMARY_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';

// Row-density modes. Comfortable keeps the original generous vertical rhythm;
// Compact tightens cell padding + line height so ~2x as many rows fit a
// viewport. Purely presentational — does not change any data or behavior.
type Density = 'comfortable' | 'compact';

// Fixed per-density cell padding for the desktop <td>/<th> cells. Keeping these
// as constants (not inline) lets the row + header + card share identical
// spacing so columns line up exactly.
const DENSITY_CELL_PADDING: Record<Density, string> = {
  comfortable: 'px-4 py-3',
  compact: 'px-4 py-1.5',
};
// Tighter padding for the narrow leading checkbox / star / action columns.
const DENSITY_EDGE_PADDING: Record<Density, string> = {
  comfortable: 'py-3',
  compact: 'py-1.5',
};

// Short display labels for role_level values
const ROLE_LABELS: Record<string, string> = {
  head_coach: 'Head',
  assistant_coach: 'Asst',
  associate_head_coach: 'Assoc HC',
  director: 'Dir',
  volunteer: 'Vol',
};

// Short display labels for program values
const PROGRAM_LABELS: Record<string, string> = {
  mens: 'M',
  womens: 'W',
  both: 'M/W',
};

// Builds the single muted secondary line under the coach name: "School · Title".
// Either part may be missing; we join only the present parts with a middot.
function coachSecondaryLine(coach: Coach): string {
  return [coach.school, coach.title].filter(Boolean).join(' · ');
}

// Compact contact header rendered at the top of a row's hover action menu.
// Surfaces the email / phone / role / program that were moved out of the
// over-stacked name cell, so the data is one tap away without crowding the row.
/** School · title. The school opens everyone there and their history. */
function SchoolLine({ coach, onSchoolClick }: { coach: Coach; onSchoolClick?: (school: string) => void }) {
  if (!onSchoolClick || !coach.school) {
    const line = coachSecondaryLine(coach);
    return line ? <p className="text-microlabel text-text-tertiary truncate">{line}</p> : null;
  }
  return (
    // On a phone the button is 44px tall, over the empty space below the line.
    <div className="flex min-w-0 items-start text-microlabel text-text-tertiary max-md:-mb-7">
      <Button
        variant="ghost"
        onClick={(e) => { e.stopPropagation(); onSchoolClick(coach.school); }}
        onKeyDown={(e) => e.stopPropagation()}
        aria-label={`Everyone at ${coach.school}`}
        className="-mx-1 min-h-0 min-w-0 shrink items-start justify-start px-1 py-0 text-microlabel font-normal text-text-secondary hover:text-accent-700 hover:underline max-md:min-h-11 md:-my-1 md:py-1"
      >
        <span className="truncate">{coach.school}</span>
      </Button>
      {coach.title && <span className="min-w-0 truncate whitespace-pre"> · {coach.title}</span>}
    </div>
  );
}

function RowContactHeader({ coach }: { coach: Coach }) {
  const roleLabel = coach.role_level ? (ROLE_LABELS[coach.role_level] ?? coach.role_level) : null;
  const programLabel = PROGRAM_LABELS[coach.program] ?? null;
  const hasMeta = coach.email || coach.phone || roleLabel || programLabel;
  if (!hasMeta) return null;
  return (
    <div className="px-3 pt-2 pb-2 mb-1 border-b border-border-subtle/70">
      <p className="text-sm font-semibold text-text-primary truncate">{coach.name}</p>
      {coach.email && (
        <p className="mt-0.5 flex items-center gap-1 text-xs text-text-tertiary min-w-0" title={coach.email}>
          <IconMail size={11} className="shrink-0 opacity-60" />
          <span className="truncate">{coach.email}</span>
        </p>
      )}
      {coach.phone && (
        <p className="flex items-center gap-1 text-xs text-text-tertiary min-w-0" title={coach.phone}>
          <IconPhone size={11} className="shrink-0 opacity-60" />
          <span className="truncate">{coach.phone}</span>
        </p>
      )}
      {(roleLabel || programLabel) && (
        <div className="mt-1 flex items-center flex-wrap gap-1">
          {roleLabel && (
            <span className="text-microlabel font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-surface-sunken text-text-secondary">
              {roleLabel}
            </span>
          )}
          {programLabel && (
            <span className="text-microlabel font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-surface-sunken text-accent-700">
              {programLabel}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

// Per-label tint for the assignee chip. Each of the (currently three) work-
// division labels gets a distinct soft pill so the book split reads at a glance.
// Unknown labels fall through to a neutral warm tint. Purely presentational.
const ASSIGNEE_TINT: Record<string, string> = {
  Nick: 'bg-accent-50 text-accent-700 ring-1 ring-accent-200',
  Ben: 'bg-surface-sunken text-text-secondary ring-1 ring-border-subtle',
  Leah: 'bg-accent-50 text-fw-success-ink ring-1 ring-accent-200',
};

// Small tinted badge shown in the row / card when a coach has been assigned to
// one of the work-division labels (Nick/Ben/Leah). Renders the label uppercased.
function AssigneeChip({ assignee }: { assignee: string }) {
  return (
    <span
      className={cn(
        'shrink-0 inline-flex items-center gap-1 text-microlabel font-bold uppercase tracking-wider px-1.5 py-0.5 rounded',
        ASSIGNEE_TINT[assignee] ?? 'bg-surface-sunken text-text-secondary ring-1 ring-border-subtle',
      )}
      title={`Assigned to ${assignee}`}
    >
      <IconUser size={9} className="opacity-70" aria-hidden="true" />
      {assignee}
    </span>
  );
}

// Renders the "Assign ▾" submenu inside the row/card action menu: lists the
// CRM_ASSIGNEES labels + "Unassign", calls setCoachAssignee, and reflects the
// choice optimistically via onAssigneeChange (parent state) when provided. The
// write is fire-and-forget through the server action (it revalidates the route).
interface AssigneeSubmenuProps {
  coach: Coach;
  isOpen: boolean;
  onToggle: () => void;
  onCloseMenu: () => void;
  onAssigneeChange?: (coachId: string, assignee: string | null) => void;
  // Card variant flips the flyout to the left so it doesn't clip off-screen.
  flyoutSide?: 'left' | 'right';
}

function AssigneeSubmenu({
  coach,
  isOpen,
  onToggle,
  onCloseMenu,
  onAssigneeChange,
  flyoutSide = 'left',
}: AssigneeSubmenuProps) {
  const apply = (assignee: CrmAssignee | null) => {
    onAssigneeChange?.(coach.id, assignee);
    void setCoachAssignee({ coach_id: coach.id, assignee });
    onCloseMenu();
  };
  return (
    <div className="relative">
      <Button variant="ghost"
        onClick={e => { e.stopPropagation(); onToggle(); }}
        className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center justify-between"
      >
        <span className="flex items-center gap-2">
          <IconUserPlus size={16} className="text-text-tertiary" /> Assign
        </span>
        <IconChevronRight size={12} className="text-text-tertiary" />
      </Button>
      {isOpen && (
        <div className={cn(
          'absolute top-0 z-50 w-36 py-1 bg-elevated shadow-raise rounded-fw-md shadow-raise',
          flyoutSide === 'left' ? 'left-full ml-1' : 'right-full mr-1',
        )}>
          {CRM_ASSIGNEES.map(label => (
            <Button variant="ghost"
              key={label}
              onClick={() => apply(label)}
              className={cn(
                'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
                coach.assigned_to === label ? 'bg-accent-50 font-semibold text-accent-700' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
              )}
            >
              <IconUser size={14} className={coach.assigned_to === label ? 'text-accent-ink' : 'text-text-tertiary'} />
              <span className="flex-1">{label}</span>
              {coach.assigned_to === label && <IconCheck size={13} className="text-accent-700" />}
            </Button>
          ))}
          <div className="my-1 h-px bg-surface-sunken" />
          <Button variant="ghost"
            onClick={() => apply(null)}
            disabled={!coach.assigned_to}
            className={cn(
              'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
              coach.assigned_to ? 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken' : 'text-text-tertiary cursor-default',
            )}
          >
            <IconUserX size={14} className="text-text-tertiary" /> Unassign
          </Button>
        </div>
      )}
    </div>
  );
}

type StatusConfig = Record<CoachStatus, { label: string; color: string; bgColor: string; icon: React.ReactNode; order: number }>;
type PriorityConfig = Record<number, { label: string; color: string; bgColor: string; icon: React.ReactNode; iconLabel: React.ReactNode }>;

interface CoachTableProps {
  coaches: Coach[];
  loading: boolean;
  selectedIds: Set<string>;
  onSelectionChange: (ids: Set<string>) => void;
  onStatusChange: (coachId: string, status: CoachStatus) => void;
  onPriorityChange?: (coachId: string, priority: number) => void;
  // Optional: parent updates its own coach list when an assignee changes so the
  // chip reflects instantly. When omitted, the table tracks the override locally.
  onAssigneeChange?: (coachId: string, assignee: string | null) => void;
  onToggleStar: (coachId: string, currentStarred: boolean) => void;
  onCoachClick: (coach: Coach) => void;
  /** Opens one school: its coaches and every contact with them. */
  onSchoolClick?: (school: string) => void;
  onLogContact: (coach: Coach) => void;
  onImport?: () => void;
  onAddCoach?: () => void;
  statusConfig: StatusConfig;
  priorityConfig: PriorityConfig;
  // Engagement map keyed by coach.id; rendered in the leftmost data column
  // as a Hot/Warm/Cold pill. Optional — when omitted, no badge column shows.
  coachEngagement?: Record<string, CoachEngagement>;
  // coach_id -> sequence enrollment summary, for the queue badge on the list
  coachEnrollments?: Record<string, CoachEnrollmentSummary>;
  // Segment-membership map keyed by coach.id. Each entry is the list of
  // segments this coach belongs to (computed in the parent — see
  // SavedSegmentsRail integration). Stream C owns this prop & rightmost
  // column; do NOT touch the left side of the table.
  coachSegments?: Record<string, CrmSegment[]>;
  // "Open in Gmail" manual-send. When both are set (a template is armed) and a
  // coach has an email, the row/card action menus surface a "Gmail" item that
  // opens a pre-filled Gmail compose window for that coach. Optional so other
  // callers compile unchanged.
  onOpenInGmail?: (coach: Coach) => void;
  manualTemplateArmed?: boolean;
  // School-group header "Gmail" action: a real <a href> built from the armed
  // template (subject + body merged) so it opens reliably under automation.
  // getGmailHref builds the compose URL for a coach; onGmailTouch logs the touch.
  getGmailHref?: (coach: Coach) => string | null;
  onGmailTouch?: (coach: Coach) => void;
  // When true, the Gmail actions SEND directly via the Gmail API (a <button>,
  // no compose tab). Changes the menu-item label to "Send via Gmail" and turns
  // the school-group header into a direct-send button.
  gmailDirectSend?: boolean;
}

const ALL_STATUSES: CoachStatus[] = [
  'new_lead', 'contacted', 'engaged', 'proposal', 'won', 'lost', 'nurture',
];

type SortField = 'name' | 'school' | 'conference' | 'division' | 'status' | 'priority' | 'last_contacted_at' | 'next_follow_up_at';
type SortDir = 'asc' | 'desc';

const PAGE_SIZES = [25, 50, 100];

function formatRelativeDate(dateStr: string | null): string {
  if (!dateStr) return 'Never';
  const days = Math.floor((Date.now() - new Date(dateStr).getTime()) / (1000 * 60 * 60 * 24));
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 7) return `${days}d ago`;
  if (days < 30) return `${Math.floor(days / 7)}w ago`;
  return `${Math.floor(days / 30)}mo ago`;
}

// Tailwind classes per nextStepLabel() tone. Kept as a lookup (rather than
// inline in each render site) so the desktop <td>, mobile card meta line, and
// any future consumer render byte-identical styling for the same tone.
const NEXT_STEP_TONE_CLASS: Record<ReturnType<typeof nextStepLabel>['tone'], string> = {
  none: 'text-caption text-text-tertiary',
  future: 'text-caption text-text-secondary',
  today: 'text-xs text-fw-warning-ink font-medium',
  overdue: 'text-xs text-fw-danger-ink font-medium',
};

// "Next step" cell/line — shared between the desktop <td> and the mobile card
// so both read next_follow_up_at through the same pure derivation.
function NextStepValue({ coach }: { coach: Coach }) {
  const { text, tone } = nextStepLabel(coach.next_follow_up_at);
  return <span className={cn('tabular-nums', NEXT_STEP_TONE_CLASS[tone])}>{text}</span>;
}

// ============================================================================
// MEMOIZED ROW COMPONENT
// ============================================================================
// Every row subscribes to shared state (sort, pagination, dropdown open state)
// via its parent. Extracting into a memoized component keeps hover/small
// updates cheap: rows only re-render when their own data / selection /
// focus / own-dropdown state changes. Callbacks from the parent must be
// stable (wrap in useCallback on the caller side).
// ============================================================================
interface CoachTableRowProps {
  coach: Coach;
  isSelected: boolean;
  isFocused: boolean;
  isStatusOpen: boolean;
  isActionOpen: boolean;
  isPriorityOpen: boolean;
  isAssigneeOpen: boolean;
  onClick: (coach: Coach) => void;
  onSchoolClick?: (school: string) => void;
  onToggleSelect: (id: string) => void;
  onToggleStar: (coachId: string, currentStarred: boolean) => void;
  onStatusChange: (coachId: string, status: CoachStatus) => void;
  onPriorityChange?: (coachId: string, priority: number) => void;
  onAssigneeChange?: (coachId: string, assignee: string | null) => void;
  onLogContact: (coach: Coach) => void;
  onOpenStatus: (id: string | null) => void;
  onOpenAction: (id: string | null) => void;
  onOpenPriority: (id: string | null) => void;
  onOpenAssignee: (id: string | null) => void;
  statusConfig: StatusConfig;
  priorityConfig: PriorityConfig;
  engagement?: CoachEngagement;
  enrollment?: CoachEnrollmentSummary | null;
  segments?: CrmSegment[];
  density: Density;
  // "Open in Gmail" — only rendered when a template is armed AND the coach has
  // an email (the parent CoachTable gates on both before passing the handler).
  onOpenInGmail?: (coach: Coach) => void;
  manualTemplateArmed?: boolean;
  // Direct Gmail-API send mode — relabels the menu item "Send via Gmail".
  gmailDirectSend?: boolean;
}

const CoachTableRow = React.memo(
  function CoachTableRow({
    coach,
    isSelected,
    isFocused,
    isStatusOpen,
    isActionOpen,
    isPriorityOpen,
    isAssigneeOpen,
    onClick,
    onSchoolClick,
    onToggleSelect,
    onToggleStar,
    onStatusChange,
    onPriorityChange,
    onAssigneeChange,
    onLogContact,
    onOpenStatus,
    onOpenAction,
    onOpenPriority,
    onOpenAssignee,
    statusConfig,
    priorityConfig,
    engagement,
    enrollment,
    segments,
    density,
    onOpenInGmail,
    manualTemplateArmed,
    gmailDirectSend,
  }: CoachTableRowProps) {
    const handleRowClick = () => onClick(coach);
    const handleCheckbox = () => onToggleSelect(coach.id);
    const handleStar = () => onToggleStar(coach.id, coach.is_starred);
    const cellPad = DENSITY_CELL_PADDING[density];
    const edgePad = DENSITY_EDGE_PADDING[density];

    return (
      <tr
        className={cn(
          'border-b border-border-subtle cursor-pointer group transition-colors duration-150',
          isSelected && 'bg-accent-50/50',
          !isSelected && isFocused && 'bg-canvas',
          !isSelected && !isFocused && 'hover:bg-surface-tint',
        )}
        onClick={handleRowClick}
      >
        {/* Checkbox — always shown */}
        <td className={cn('px-4', edgePad)} onClick={e => e.stopPropagation()}>
          <input
            type="checkbox"
            checked={isSelected}
            onChange={handleCheckbox}
            aria-label={`Select ${coach.name}`}
            className="w-4 h-4 rounded-fw-sm border-border-strong text-accent-700 focus:ring-border-focus/20 cursor-pointer"
          />
        </td>

        {/* Star — always shown */}
        <td className={cn('px-2', edgePad)} onClick={e => e.stopPropagation()}>
          <IconButton variant="default" aria-label="Favorite"
            onClick={handleStar}
            className={cn('transition duration-200 hover:scale-110 active:scale-95', coach.is_starred ? 'opacity-100' : 'opacity-20 group-hover:opacity-50')}
          >
            <IconStar size={14} className={cn('transition-colors duration-200', coach.is_starred ? 'fill-fw-warning text-fw-warning' : 'text-text-tertiary hover:text-fw-warning/80')} />
          </IconButton>
        </td>

        {/* Coach name + ONE muted secondary line (school · title) + a small
            division chip. The over-stacked email/phone/role/program have moved
            into the row's hover action menu (and remain in the detail panel) so
            rows stay one clean line per field. Always shown. */}
        <td className={cellPad}>
          <div className="flex items-center gap-2 min-w-0">
            <p className="text-sm font-medium text-text-primary leading-tight truncate">{coach.name}</p>
            <span className={cn(
              'shrink-0 text-microlabel font-bold uppercase tracking-wider px-1.5 py-0.5 rounded',
              'bg-surface-tint text-text-secondary ring-1 ring-border-subtle',
            )}>
              {coach.division}
            </span>
            {coach.is_primary_contact && (
              <span className="shrink-0 text-microlabel font-bold px-1.5 py-0.5 rounded bg-accent-50 text-accent-700 border border-accent-200/60">★</span>
            )}
            {coach.assigned_to && <AssigneeChip assignee={coach.assigned_to} />}
          </div>
          <SchoolLine coach={coach} onSchoolClick={onSchoolClick} />
        </td>

        {/* Engagement (Hot / Warm / Cold) — visible at lg+.
            Stream B owns this column; do not move it without coordinating. */}
        <td className={cn('hidden lg:table-cell', cellPad)}>
          <div className="flex flex-col items-start gap-1">
            <EngagementBadge coachId={coach.id} engagement={engagement} size="sm" />
            <SequenceEnrollmentBadge summary={enrollment} />
          </div>
        </td>

        {/* Status dropdown — always shown */}
        <td className={cellPad} onClick={e => e.stopPropagation()}>
          <div className="relative">
            <Button variant="ghost"
              onClick={e => { e.stopPropagation(); onOpenStatus(isStatusOpen ? null : coach.id); }}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition',
                STATUS_COLORS[coach.status]?.bg, STATUS_COLORS[coach.status]?.text, STATUS_COLORS[coach.status]?.border,
                'hover:ring-1 hover:ring-border-subtle',
              )}
            >
              <span className="flex items-center">{statusConfig[coach.status]?.icon}</span>
              <span>{statusConfig[coach.status]?.label}</span>
              <IconChevronDown size={12} className="opacity-50" />
            </Button>
            {isStatusOpen && (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stopPropagation-only wrapper prevents row click from closing dropdown
              <div className="absolute z-50 mt-1 py-1 min-w-[160px] max-h-[320px] overflow-y-auto bg-elevated shadow-raise rounded-fw-md shadow-raise" onClick={e => e.stopPropagation()}>
                {ALL_STATUSES.map(status => (
                  <Button variant="primary"
                    key={status}
                    onClick={() => { onStatusChange(coach.id, status); onOpenStatus(null); }}
                    className={cn(
                      'w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 transition-colors',
                      coach.status === status ? 'bg-accent-50 font-semibold text-accent-700' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                    )}
                  >
                    <span className="flex items-center">{statusConfig[status]?.icon}</span>
                    <span>{statusConfig[status]?.label}</span>
                  </Button>
                ))}
              </div>
            )}
          </div>
        </td>

        {/* Email status — visible at 2xl+ */}
        <td className={cn('hidden 2xl:table-cell', cellPad)}>
          <EmailStatusBadge
            email_status={coach.email_status}
            last_email_event_type={coach.last_email_event_type}
            last_email_event_at={coach.last_email_event_at}
            compact
          />
        </td>

        {/* Priority — visible at xl+ */}
        <td className={cn('hidden xl:table-cell', cellPad)}>
          {coach.priority > 0 ? (
            <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded-full', priorityConfig[coach.priority]?.bgColor, priorityConfig[coach.priority]?.color)}>
              <span className={cn('w-1.5 h-1.5 rounded-full', coach.priority >= 2 ? 'bg-fw-danger' : 'bg-fw-warning')} />
              <span className="flex items-center">{priorityConfig[coach.priority]?.iconLabel}</span>
              {priorityConfig[coach.priority]?.label}
            </span>
          ) : (
            <span className="text-microlabel text-text-tertiary">&mdash;</span>
          )}
        </td>

        {/* Conference — visible at xl+ */}
        <td className={cn('hidden xl:table-cell', cellPad)}>
          <p className="text-xs text-text-tertiary truncate">{coach.conference}</p>
        </td>

        {/* Last Contact — visible whenever the table shows (md+); right-aligned
            recency with tabular-nums. "Never" is muted: most of the list has never
            been contacted, so colouring it red marked nearly every row as a problem. */}
        <td className={cn('hidden md:table-cell text-right', cellPad)}>
          <span className={cn(
            'text-xs tabular-nums',
            coach.last_contacted_at ? 'text-text-secondary' : 'text-text-tertiary',
          )}>
            {formatRelativeDate(coach.last_contacted_at)}
          </span>
        </td>

        {/* Next step — visible whenever the table shows (md+); right-aligned,
            derived from next_follow_up_at via nextStepLabel(). */}
        <td className={cn('hidden md:table-cell text-right', cellPad)}>
          <NextStepValue coach={coach} />
        </td>

        {/* Segments — visible at 2xl+. Stream C owns this. Renders one
            mini chip per saved-segment this coach belongs to. */}
        <td className={cn('hidden 2xl:table-cell', cellPad)}>
          {segments && segments.length > 0 ? (
            <div className="flex flex-wrap gap-1 max-w-[180px]">
              {segments.slice(0, 3).map((seg) => (
                <SegmentBadge key={seg.id} segment={seg} variant="chip" />
              ))}
              {segments.length > 3 && (
                <span className="text-caption text-text-tertiary self-center">+{segments.length - 3}</span>
              )}
            </div>
          ) : (
            <span className="text-microlabel text-text-tertiary">&mdash;</span>
          )}
        </td>

        {/* Three-dot action menu — always shown */}
        <td className={cn('px-4', edgePad)} onClick={e => e.stopPropagation()}>
          <div className="relative">
            <IconButton variant="default" aria-label="More options"
              onClick={e => { e.stopPropagation(); onOpenAction(isActionOpen ? null : coach.id); }}
              className={cn(
                'p-1.5 rounded-fw-sm text-text-tertiary hover:text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                'opacity-0 group-hover:opacity-100 transition duration-200',
              )}
            >
              <IconMoreHorizontal size={16} />
            </IconButton>
            {isActionOpen && (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stopPropagation-only wrapper prevents row click from closing action menu
              <div className="absolute right-0 top-full mt-1 z-50 w-56 py-1 bg-elevated shadow-raise rounded-fw-md shadow-raise" onClick={e => e.stopPropagation()}>
                {/* Contact detail header — the email / phone / role / program that
                    used to over-stack the name cell now live here (still in the
                    detail panel too). */}
                <RowContactHeader coach={coach} />
                <Button variant="ghost"
                  onClick={() => { onLogContact(coach); onOpenAction(null); }}
                  className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken transition-colors flex items-center gap-2"
                >
                  <IconMessageSquare size={16} className="text-text-tertiary" /> Log Contact
                </Button>
                {coach.email && (
                  <a
                    href={`mailto:${coach.email}`}
                    onClick={() => onOpenAction(null)}
                    className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                  >
                    <IconMail size={16} className="text-text-tertiary" /> Send Email
                  </a>
                )}
                {manualTemplateArmed && onOpenInGmail && coach.email && (
                  <Button variant="ghost"
                    onClick={e => { e.stopPropagation(); onOpenInGmail(coach); onOpenAction(null); }}
                    className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                  >
                    {gmailDirectSend
                      ? <><IconMail size={16} className="text-accent-ink" /> Send via Gmail</>
                      : <><IconExternalLink size={16} className="text-accent-ink" /> Open in Gmail</>}
                  </Button>
                )}
                {coach.phone && (
                  <a
                    href={`tel:${coach.phone}`}
                    onClick={() => onOpenAction(null)}
                    className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                  >
                    <IconPhone size={16} className="text-text-tertiary" /> Call
                  </a>
                )}
                <Button variant="ghost"
                  onClick={() => { onStatusChange(coach.id, 'contacted' as CoachStatus); onOpenAction(null); }}
                  className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                >
                  <IconArrowRight size={16} className="text-text-tertiary" /> Move to Contacted
                </Button>
                <Button variant="ghost"
                  onClick={() => { onToggleStar(coach.id, coach.is_starred); onOpenAction(null); }}
                  className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                >
                  <IconStar size={16} className="text-text-tertiary" /> {coach.is_starred ? 'Unstar' : 'Star'}
                </Button>

                {/* Set Priority submenu */}
                <div className="relative">
                  <Button variant="ghost"
                    onClick={e => { e.stopPropagation(); onOpenPriority(isPriorityOpen ? null : coach.id); }}
                    className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center justify-between"
                  >
                    <span className="flex items-center gap-2">
                      <IconFlame size={16} className="text-text-tertiary" /> Set Priority
                    </span>
                    <IconChevronRight size={12} className="text-text-tertiary" />
                  </Button>
                  {isPriorityOpen && (
                    <div className="absolute left-full top-0 ml-1 z-50 w-36 py-1 bg-elevated shadow-raise rounded-fw-md shadow-raise">
                      <Button variant="ghost"
                        onClick={() => { onPriorityChange?.(coach.id, 0); onOpenAction(null); onOpenPriority(null); }}
                        className={cn(
                          'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
                          coach.priority === 0 ? 'bg-surface-sunken font-semibold text-text-primary' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                        )}
                      >
                        Normal
                      </Button>
                      <Button variant="ghost"
                        onClick={() => { onPriorityChange?.(coach.id, 1); onOpenAction(null); onOpenPriority(null); }}
                        className={cn(
                          'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
                          coach.priority === 1 ? 'bg-fw-warning-bg font-semibold text-fw-warning-ink' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                        )}
                      >
                        <IconZap size={16} className="text-fw-warning" /> High
                      </Button>
                      <Button variant="ghost"
                        onClick={() => { onPriorityChange?.(coach.id, 2); onOpenAction(null); onOpenPriority(null); }}
                        className={cn(
                          'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
                          coach.priority >= 2 ? 'bg-fw-warning-bg font-semibold text-fw-warning-ink' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                        )}
                      >
                        <IconFlame size={16} className="text-fw-warning" /> Hot
                      </Button>
                    </div>
                  )}
                </div>

                {/* Assign submenu — work-division labels (Nick/Ben/Leah) */}
                <AssigneeSubmenu
                  coach={coach}
                  isOpen={isAssigneeOpen}
                  onToggle={() => onOpenAssignee(isAssigneeOpen ? null : coach.id)}
                  onCloseMenu={() => { onOpenAction(null); onOpenAssignee(null); }}
                  onAssigneeChange={onAssigneeChange}
                  flyoutSide="left"
                />
              </div>
            )}
          </div>
        </td>
      </tr>
    );
  },
  (prev, next) => {
    // Row only re-renders when its own data / selection / focus / own-dropdown
    // state changes, or when a callback reference changes (callers should
    // stabilize these with useCallback). Unrelated coach updates in the same
    // page no longer re-render this row.
    return (
      prev.coach === next.coach &&
      // Explicit nested-field check (belt-and-suspenders alongside the coach
      // reference check above): guards the new "Next step" column against a
      // future caller that mutates next_follow_up_at in place instead of
      // producing a new coach object, which would otherwise leave this row
      // showing a stale value.
      prev.coach.next_follow_up_at === next.coach.next_follow_up_at &&
      prev.enrollment === next.enrollment &&
      prev.isSelected === next.isSelected &&
      prev.isFocused === next.isFocused &&
      prev.isStatusOpen === next.isStatusOpen &&
      prev.isActionOpen === next.isActionOpen &&
      prev.isPriorityOpen === next.isPriorityOpen &&
      prev.isAssigneeOpen === next.isAssigneeOpen &&
      prev.statusConfig === next.statusConfig &&
      prev.priorityConfig === next.priorityConfig &&
      prev.engagement === next.engagement &&
      prev.segments === next.segments &&
      prev.density === next.density &&
      prev.manualTemplateArmed === next.manualTemplateArmed &&
      prev.gmailDirectSend === next.gmailDirectSend &&
      prev.onOpenInGmail === next.onOpenInGmail &&
      prev.onClick === next.onClick &&
      prev.onSchoolClick === next.onSchoolClick &&
      prev.onToggleSelect === next.onToggleSelect &&
      prev.onToggleStar === next.onToggleStar &&
      prev.onStatusChange === next.onStatusChange &&
      prev.onPriorityChange === next.onPriorityChange &&
      prev.onAssigneeChange === next.onAssigneeChange &&
      prev.onLogContact === next.onLogContact &&
      prev.onOpenStatus === next.onOpenStatus &&
      prev.onOpenAction === next.onOpenAction &&
      prev.onOpenPriority === next.onOpenPriority &&
      prev.onOpenAssignee === next.onOpenAssignee
    );
  },
);

// ============================================================================
// MEMOIZED MOBILE CARD COMPONENT
// ============================================================================
// The <md companion to CoachTableRow. Carries EVERY column, value and action
// the desktop row exposes (checkbox, star, name + title, school, division,
// conference, engagement, status dropdown, email status, priority, last
// contact, segments, three-dot action menu) — laid out vertically as a card so
// nothing is hidden behind a horizontal scroll on phones. Shares the exact same
// props / handlers / memo contract as CoachTableRow.
// ============================================================================
const CoachTableCard = React.memo(
  function CoachTableCard({
    coach,
    isSelected,
    isFocused,
    isStatusOpen,
    isActionOpen,
    isPriorityOpen,
    isAssigneeOpen,
    onClick,
    onToggleSelect,
    onToggleStar,
    onStatusChange,
    onPriorityChange,
    onAssigneeChange,
    onLogContact,
    onOpenStatus,
    onOpenAction,
    onOpenPriority,
    onOpenAssignee,
    statusConfig,
    priorityConfig,
    engagement,
    enrollment,
    segments,
    onOpenInGmail,
    manualTemplateArmed,
    gmailDirectSend,
    onSchoolClick,
  }: CoachTableRowProps) {
    const handleCardClick = () => onClick(coach);
    const handleCheckbox = () => onToggleSelect(coach.id);
    const handleStar = () => onToggleStar(coach.id, coach.is_starred);

    return (
      <div
        role="button"
        tabIndex={0}
        className={cn(
          'flex flex-col items-stretch justify-start rounded-none min-h-0',
          'cursor-pointer group transition-colors duration-150 px-3 py-3.5 w-full text-left',
          'focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent-500',
          isSelected && 'bg-accent-50/50',
          !isSelected && isFocused && 'bg-canvas',
          !isSelected && !isFocused && 'hover:bg-surface-tint',
        )}
        onClick={handleCardClick}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault();
            handleCardClick();
          }
        }}
        aria-label={`Open ${coach.name} at ${coach.school}`}
      >
        {/* Top row: checkbox + name/title + star + action menu */}
        <div className="flex items-start gap-3">
          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stopPropagation-only wrapper prevents card click when interacting with checkbox */}
          <div className="pt-0.5" onClick={e => e.stopPropagation()}>
            <input
              type="checkbox"
              checked={isSelected}
              onChange={handleCheckbox}
              className="w-4 h-4 rounded-fw-sm border-border-strong text-accent-700 focus:ring-border-focus/20 cursor-pointer"
            />
          </div>

          <div className="min-w-0 flex-1">
            {/* Name + division chip (+ primary marker). The over-stacked
                email/phone/role moved into this card's action menu + detail panel. */}
            <div className="flex items-center gap-2 min-w-0">
              <p className="text-sm font-medium text-text-primary leading-tight truncate">{coach.name}</p>
              <span className={cn(
                'shrink-0 text-microlabel font-bold uppercase tracking-wider px-1.5 py-0.5 rounded',
                'bg-surface-tint text-text-secondary ring-1 ring-border-subtle',
              )}>
                {coach.division}
              </span>
              {coach.is_primary_contact && (
                <span className="shrink-0 text-microlabel font-bold px-1.5 py-0.5 rounded bg-accent-50 text-accent-700 border border-accent-200/60">★</span>
              )}
              {coach.assigned_to && <AssigneeChip assignee={coach.assigned_to} />}
            </div>
            <SchoolLine coach={coach} onSchoolClick={onSchoolClick} />
          </div>

          {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stopPropagation-only wrapper prevents card click when interacting with action buttons */}
          <div className="flex items-center gap-1 shrink-0" onClick={e => e.stopPropagation()}>
            {/* Star */}
            <IconButton variant="default" aria-label="Favorite"
              onClick={handleStar}
              className={cn('transition duration-200 hover:scale-110 active:scale-95', coach.is_starred ? 'opacity-100' : 'opacity-40')}
            >
              <IconStar size={14} className={cn('transition-colors duration-200', coach.is_starred ? 'fill-fw-warning text-fw-warning' : 'text-text-tertiary hover:text-fw-warning/80')} />
            </IconButton>

            {/* Three-dot action menu */}
            <div className="relative">
              <IconButton variant="default" aria-label="More options"
                onClick={e => { e.stopPropagation(); onOpenAction(isActionOpen ? null : coach.id); }}
                className="p-1.5 rounded-fw-sm text-text-tertiary hover:text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken transition duration-200"
              >
                <IconMoreHorizontal size={16} />
              </IconButton>
              {isActionOpen && (
                // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stopPropagation-only wrapper prevents card click from closing action menu
                <div className="absolute right-0 top-full mt-1 z-50 w-56 py-1 bg-elevated shadow-raise rounded-fw-md shadow-raise" onClick={e => e.stopPropagation()}>
                  {/* Contact detail header — email / phone / role / program. */}
                  <RowContactHeader coach={coach} />
                  <Button variant="ghost"
                    onClick={() => { onLogContact(coach); onOpenAction(null); }}
                    className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken transition-colors flex items-center gap-2"
                  >
                    <IconMessageSquare size={16} className="text-text-tertiary" /> Log Contact
                  </Button>
                  {coach.email && (
                    <a
                      href={`mailto:${coach.email}`}
                      onClick={() => onOpenAction(null)}
                      className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                    >
                      <IconMail size={16} className="text-text-tertiary" /> Send Email
                    </a>
                  )}
                  {manualTemplateArmed && onOpenInGmail && coach.email && (
                    <Button variant="ghost"
                      onClick={e => { e.stopPropagation(); onOpenInGmail(coach); onOpenAction(null); }}
                      className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                    >
                      {gmailDirectSend
                        ? <><IconMail size={16} className="text-accent-ink" /> Send via Gmail</>
                        : <><IconExternalLink size={16} className="text-accent-ink" /> Open in Gmail</>}
                    </Button>
                  )}
                  {coach.phone && (
                    <a
                      href={`tel:${coach.phone}`}
                      onClick={() => onOpenAction(null)}
                      className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                    >
                      <IconPhone size={16} className="text-text-tertiary" /> Call
                    </a>
                  )}
                  <Button variant="ghost"
                    onClick={() => { onStatusChange(coach.id, 'contacted' as CoachStatus); onOpenAction(null); }}
                    className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                  >
                    <IconArrowRight size={16} className="text-text-tertiary" /> Move to Contacted
                  </Button>
                  <Button variant="ghost"
                    onClick={() => { onToggleStar(coach.id, coach.is_starred); onOpenAction(null); }}
                    className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center gap-2"
                  >
                    <IconStar size={16} className="text-text-tertiary" /> {coach.is_starred ? 'Unstar' : 'Star'}
                  </Button>

                  {/* Set Priority submenu */}
                  <div className="relative">
                    <Button variant="ghost"
                      onClick={e => { e.stopPropagation(); onOpenPriority(isPriorityOpen ? null : coach.id); }}
                      className="w-full px-3 py-2 text-left text-sm text-text-secondary hover:bg-surface-sunken transition-colors active:bg-surface-sunken flex items-center justify-between"
                    >
                      <span className="flex items-center gap-2">
                        <IconFlame size={16} className="text-text-tertiary" /> Set Priority
                      </span>
                      <IconChevronRight size={12} className="text-text-tertiary" />
                    </Button>
                    {isPriorityOpen && (
                      <div className="absolute right-full top-0 mr-1 z-50 w-36 py-1 bg-elevated shadow-raise rounded-fw-md shadow-raise">
                        <Button variant="ghost"
                          onClick={() => { onPriorityChange?.(coach.id, 0); onOpenAction(null); onOpenPriority(null); }}
                          className={cn(
                            'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
                            coach.priority === 0 ? 'bg-surface-sunken font-semibold text-text-primary' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                          )}
                        >
                          Normal
                        </Button>
                        <Button variant="ghost"
                          onClick={() => { onPriorityChange?.(coach.id, 1); onOpenAction(null); onOpenPriority(null); }}
                          className={cn(
                            'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
                            coach.priority === 1 ? 'bg-fw-warning-bg font-semibold text-fw-warning-ink' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                          )}
                        >
                          <IconZap size={16} className="text-fw-warning" /> High
                        </Button>
                        <Button variant="ghost"
                          onClick={() => { onPriorityChange?.(coach.id, 2); onOpenAction(null); onOpenPriority(null); }}
                          className={cn(
                            'w-full px-3 py-2 text-left text-sm flex items-center gap-2 transition-colors',
                            coach.priority >= 2 ? 'bg-fw-warning-bg font-semibold text-fw-warning-ink' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                          )}
                        >
                          <IconFlame size={16} className="text-fw-warning" /> Hot
                        </Button>
                      </div>
                    )}
                  </div>

                  {/* Assign submenu — work-division labels (Nick/Ben/Leah) */}
                  <AssigneeSubmenu
                    coach={coach}
                    isOpen={isAssigneeOpen}
                    onToggle={() => onOpenAssignee(isAssigneeOpen ? null : coach.id)}
                    onCloseMenu={() => { onOpenAction(null); onOpenAssignee(null); }}
                    onAssigneeChange={onAssigneeChange}
                    flyoutSide="right"
                  />
                </div>
              )}
            </div>

            {/* Chevron — affordance that tapping the card opens the detail panel */}
            <IconChevronRight size={16} className="text-text-tertiary shrink-0" aria-hidden="true" />
          </div>
        </div>

        {/* Meta row: interactive status chip + the primary engagement signal,
            then the outreach-queue / email-status / priority badges. Wraps
            gracefully on narrow phones; conference + contact details live in the
            action menu / detail panel to keep the card uncluttered. */}
        {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stopPropagation-only wrapper prevents card click while interacting with meta chips/dropdowns */}
        <div className="mt-3 flex flex-wrap items-center gap-2 pl-7" onClick={e => e.stopPropagation()}>
          {/* Status dropdown */}
          <div className="relative">
            <Button variant="ghost"
              onClick={e => { e.stopPropagation(); onOpenStatus(isStatusOpen ? null : coach.id); }}
              className={cn(
                'inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium border transition',
                STATUS_COLORS[coach.status]?.bg, STATUS_COLORS[coach.status]?.text, STATUS_COLORS[coach.status]?.border,
                'hover:ring-1 hover:ring-border-subtle',
              )}
            >
              <span className="flex items-center">{statusConfig[coach.status]?.icon}</span>
              <span>{statusConfig[coach.status]?.label}</span>
              <IconChevronDown size={12} className="opacity-50" />
            </Button>
            {isStatusOpen && (
              // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- stopPropagation-only wrapper prevents card click from closing status dropdown
              <div className="absolute z-50 mt-1 py-1 min-w-[160px] max-h-[320px] overflow-y-auto bg-elevated shadow-raise rounded-fw-md shadow-raise" onClick={e => e.stopPropagation()}>
                {ALL_STATUSES.map(status => (
                  <Button variant="primary"
                    key={status}
                    onClick={() => { onStatusChange(coach.id, status); onOpenStatus(null); }}
                    className={cn(
                      'w-full text-left px-3 py-1.5 text-sm flex items-center gap-2 transition-colors',
                      coach.status === status ? 'bg-accent-50 font-semibold text-accent-700' : 'text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken',
                    )}
                  >
                    <span className="flex items-center">{statusConfig[status]?.icon}</span>
                    <span>{statusConfig[status]?.label}</span>
                  </Button>
                ))}
              </div>
            )}
          </div>

          {/* The ONE primary signal on the card */}
          <EngagementBadge coachId={coach.id} engagement={engagement} size="sm" />

          {/* Outreach-queue status */}
          <SequenceEnrollmentBadge summary={enrollment} />

          {/* Email status */}
          <EmailStatusBadge
            email_status={coach.email_status}
            last_email_event_type={coach.last_email_event_type}
            last_email_event_at={coach.last_email_event_at}
            compact
          />

          {/* Priority */}
          {coach.priority > 0 ? (
            <span className={cn('inline-flex items-center gap-1 text-xs font-medium px-1.5 py-0.5 rounded-full', priorityConfig[coach.priority]?.bgColor, priorityConfig[coach.priority]?.color)}>
              <span className={cn('w-1.5 h-1.5 rounded-full', coach.priority >= 2 ? 'bg-fw-danger' : 'bg-fw-warning')} />
              <span className="flex items-center">{priorityConfig[coach.priority]?.iconLabel}</span>
              {priorityConfig[coach.priority]?.label}
            </span>
          ) : null}
        </div>

        {/* Footer: last contact + next step + segments */}
        <div className="mt-2 flex items-center justify-between gap-2 pl-7">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-xs tabular-nums text-text-tertiary">
              {coach.last_contacted_at ? formatRelativeDate(coach.last_contacted_at) : 'Never contacted'}
            </span>
            <span className="flex items-center gap-1 text-xs text-text-tertiary min-w-0">
              Next step: <NextStepValue coach={coach} />
            </span>
          </div>
          {segments && segments.length > 0 && (
            <div className="flex flex-wrap gap-1 justify-end max-w-[180px]">
              {segments.slice(0, 3).map((seg) => (
                <SegmentBadge key={seg.id} segment={seg} variant="chip" />
              ))}
              {segments.length > 3 && (
                <span className="text-caption text-text-tertiary self-center">+{segments.length - 3}</span>
              )}
            </div>
          )}
        </div>
      </div>
    );
  },
  (prev, next) => {
    // Identical memo contract to CoachTableRow.
    return (
      prev.coach === next.coach &&
      // Explicit nested-field check (belt-and-suspenders alongside the coach
      // reference check above): guards the new "Next step" column against a
      // future caller that mutates next_follow_up_at in place instead of
      // producing a new coach object, which would otherwise leave this row
      // showing a stale value.
      prev.coach.next_follow_up_at === next.coach.next_follow_up_at &&
      prev.enrollment === next.enrollment &&
      prev.isSelected === next.isSelected &&
      prev.isFocused === next.isFocused &&
      prev.isStatusOpen === next.isStatusOpen &&
      prev.isActionOpen === next.isActionOpen &&
      prev.isPriorityOpen === next.isPriorityOpen &&
      prev.isAssigneeOpen === next.isAssigneeOpen &&
      prev.statusConfig === next.statusConfig &&
      prev.priorityConfig === next.priorityConfig &&
      prev.engagement === next.engagement &&
      prev.segments === next.segments &&
      prev.manualTemplateArmed === next.manualTemplateArmed &&
      prev.gmailDirectSend === next.gmailDirectSend &&
      prev.onOpenInGmail === next.onOpenInGmail &&
      prev.onClick === next.onClick &&
      prev.onToggleSelect === next.onToggleSelect &&
      prev.onToggleStar === next.onToggleStar &&
      prev.onStatusChange === next.onStatusChange &&
      prev.onPriorityChange === next.onPriorityChange &&
      prev.onAssigneeChange === next.onAssigneeChange &&
      prev.onLogContact === next.onLogContact &&
      prev.onOpenStatus === next.onOpenStatus &&
      prev.onOpenAction === next.onOpenAction &&
      prev.onOpenPriority === next.onOpenPriority &&
      prev.onOpenAssignee === next.onOpenAssignee
    );
  },
);

// ============================================================================
// SCHOOL GROUP VIEW
// ============================================================================
// Groups coaches by school, ordered within each group: head_coach first, then
// by program (mens → womens → both), then alphabetically. Mirrors the
// ConferenceGroupView expand/collapse + group-checkbox UX.
// ============================================================================
const HEAD_ROLE_ORDER: Record<string, number> = {
  head_coach: 0,
  associate_head_coach: 1,
  director: 2,
  assistant_coach: 3,
  volunteer: 4,
};

const PROGRAM_ORDER: Record<string, number> = {
  mens: 0,
  womens: 1,
  both: 2,
};

interface SchoolGroup {
  school: string;
  coaches: Coach[];
  division: string;
  count: number;
}

interface SchoolGroupViewProps {
  coaches: Coach[];
  selectedIds: Set<string>;
  onSelectionChange: (ids: Set<string>) => void;
  onCoachClick: (coach: Coach) => void;
  onSchoolClick?: (school: string) => void;
  statusConfig: StatusConfig;
  manualTemplateArmed?: boolean;
  getGmailHref?: (coach: Coach) => string | null;
  onGmailTouch?: (coach: Coach) => void;
  // Direct Gmail-API send — the school header button SENDS instead of opening
  // a compose tab (a <button> calling onGmailTouch, no href).
  gmailDirectSend?: boolean;
}

// A decision-maker target for outreach — never an assistant/volunteer (mirrors
// the Today-queue rule). Head / director / associate head, or an explicit
// primary contact, qualify.
function isDecisionMaker(c: Coach): boolean {
  const r = (c.role_level ?? '').toLowerCase();
  if (r === 'assistant_coach' || r === 'volunteer') return false;
  if (r === 'head_coach' || r === 'director' || r === 'associate_head_coach') return true;
  return c.is_primary_contact === true;
}

// The school's target for the group-level Gmail button: the head/primary
// decision-maker who is still an actionable NEW LEAD with an email (groups are
// sorted head-first; the explicit primary contact wins). Returns null once that
// contact has been emailed (status flips off 'new_lead') — so the button
// disappears after you hit Gmail rather than falling back to an assistant.
function schoolGmailTarget(coaches: Coach[]): Coach | null {
  const eligible = coaches.filter(
    (c) => c.email && c.status === 'new_lead' && isDecisionMaker(c),
  );
  return eligible.find((c) => c.is_primary_contact) ?? eligible[0] ?? null;
}

function SchoolGroupView({
  coaches,
  selectedIds,
  onSelectionChange,
  onCoachClick,
  onSchoolClick,
  statusConfig,
  manualTemplateArmed,
  getGmailHref,
  onGmailTouch,
  gmailDirectSend = false,
}: SchoolGroupViewProps) {
  const [expandedSchools, setExpandedSchools] = useState<Set<string>>(new Set());

  // Groups on a NORMALIZED key (trim, collapse internal whitespace, case-fold)
  // via the shared groupBy() helper — "UNC Chapel Hill" and "unc chapel hill "
  // land in ONE group instead of two (prod has 25 duplicate school+name pairs
  // caused by exactly this kind of whitespace/casing drift). The displayed
  // header is the first-seen raw school string; null/blank schools pool into
  // a "No School" group that always sorts last, never floating to the top
  // just because it happens to be the largest bucket. Group membership and
  // counts come ONLY from the `coaches` prop, which is already the
  // caller's filtered list — so switching filters shrinks/grows groups
  // correctly with no separate re-derivation.
  const schoolGroups = useMemo((): SchoolGroup[] => {
    return groupBy(coaches, (c) => c.school, {
      emptyLabel: 'No School',
      sort: (a, b) => b.items.length - a.items.length,
    }).map((group) => ({
      school: group.label,
      division: group.items[0]?.division ?? 'D3',
      count: group.items.length,
      coaches: [...group.items].sort((a, b) => {
        // head-most role first
        const aRole = HEAD_ROLE_ORDER[a.role_level ?? ''] ?? 5;
        const bRole = HEAD_ROLE_ORDER[b.role_level ?? ''] ?? 5;
        if (aRole !== bRole) return aRole - bRole;
        // then by program
        const aProg = PROGRAM_ORDER[a.program] ?? 3;
        const bProg = PROGRAM_ORDER[b.program] ?? 3;
        if (aProg !== bProg) return aProg - bProg;
        return a.name.localeCompare(b.name);
      }),
    }));
  }, [coaches]);

  const toggleSchool = (school: string) => {
    setExpandedSchools(prev => {
      const next = new Set(prev);
      if (next.has(school)) next.delete(school); else next.add(school);
      return next;
    });
  };

  const expandAll = () => setExpandedSchools(new Set(schoolGroups.map(g => g.school)));
  const collapseAll = () => setExpandedSchools(new Set());

  const allFilteredSelected = coaches.length > 0 && coaches.every(c => selectedIds.has(c.id));
  const toggleSelectAllFiltered = () => {
    onSelectionChange(allFilteredSelected ? new Set() : new Set(coaches.map(c => c.id)));
  };

  const toggleGroupSelection = (group: SchoolGroup) => {
    const allSelected = group.coaches.every(c => selectedIds.has(c.id));
    const next = new Set(selectedIds);
    if (allSelected) {
      group.coaches.forEach(c => next.delete(c.id));
    } else {
      group.coaches.forEach(c => next.add(c.id));
    }
    onSelectionChange(next);
  };

  return (
    <div className="space-y-3">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <p className="text-sm text-text-tertiary">
          <span className="font-semibold text-text-secondary">{schoolGroups.length}</span> schools &middot;{' '}
          <span className="font-semibold text-text-secondary">{coaches.length}</span> coaches
        </p>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="ghost" type="button" onClick={toggleSelectAllFiltered}
            className={cn('px-3 py-1.5 text-xs font-semibold rounded-fw-sm transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-border-focus/30',
              allFilteredSelected ? 'text-accent-700 bg-accent-50 hover:bg-accent-100' : 'text-accent-700 hover:bg-accent-50'
            )}>
            {allFilteredSelected ? 'Clear selection' : `Select all ${coaches.length}`}
          </Button>
          <Button variant="ghost" type="button" onClick={expandAll}
            className="px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface-sunken active:bg-surface-sunken rounded-fw-sm transition-colors">
            Expand All
          </Button>
          <Button variant="ghost" type="button" onClick={collapseAll}
            className="px-3 py-1.5 text-xs font-medium text-text-secondary hover:text-text-primary hover:bg-surface-sunken active:bg-surface-sunken rounded-fw-sm transition-colors">
            Collapse All
          </Button>
        </div>
      </div>

      {schoolGroups.map((group) => {
        const isExpanded = expandedSchools.has(group.school);
        const allSelected = group.coaches.every(c => selectedIds.has(c.id));
        const someSelected = group.coaches.some(c => selectedIds.has(c.id));
        const panelId = `school-panel-${group.school.replace(/\s+/g, '-')}`;

        return (
          <div key={group.school} className="rounded-card border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)] overflow-clip">
            {/* School Header */}
            <div className="flex items-center gap-3 p-4">
              <input
                type="checkbox"
                aria-label={`Select all coaches at ${group.school}`}
                checked={allSelected}
                ref={el => { if (el) el.indeterminate = someSelected && !allSelected; }}
                onChange={() => toggleGroupSelection(group)}
                className="w-4 h-4 rounded-fw-sm border-border-strong text-accent-700 focus:ring-border-focus/20 cursor-pointer"
              />
              <IconButton
                variant="default"
                type="button"
                onClick={() => toggleSchool(group.school)}
                aria-expanded={isExpanded}
                aria-controls={panelId}
                aria-label={`${isExpanded ? 'Hide' : 'Show'} coaches at ${group.school}`}
                className="flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-fw-sm text-text-tertiary hover:bg-surface-sunken"
              >
                {isExpanded ? <IconChevronDown size={16} aria-hidden /> : <IconChevronRight size={16} aria-hidden />}
              </IconButton>
              <Button variant="ghost" type="button"
                onClick={() => (onSchoolClick ? onSchoolClick(group.school) : toggleSchool(group.school))}
                className="flex-1 min-w-0 flex items-center gap-3 -m-2 p-2 rounded-fw-sm hover:bg-surface-sunken/60 focus:outline-hidden focus-visible:ring-2 focus-visible:ring-border-focus/30 transition-colors text-left"
              >
                <span className="flex-1 min-w-0 flex items-center gap-2">
                  <h3 className="text-sm font-semibold text-text-primary truncate">{group.school}</h3>
                  <span className="shrink-0 px-2 py-0.5 rounded-full bg-surface-sunken text-microlabel font-bold text-text-secondary tabular-nums">
                    {group.count}
                  </span>
                </span>
                <span className="hidden sm:flex items-center gap-1.5 shrink-0">
                  <span className={cn(
                    'px-2 py-0.5 rounded-fw-sm text-microlabel font-bold tabular-nums',
                    'bg-surface-tint text-text-secondary ring-1 ring-border-subtle'
                  )}>
                    {group.division}
                  </span>
                </span>
              </Button>

              {/* Group-level Gmail action — emails the school's primary/head
                  contact. Compose mode: a real <a href> (opens reliably under
                  automation; the click logs the touch). Direct mode: a <button>
                  that SENDS straight through the Gmail API. */}
              {(() => {
                if (!manualTemplateArmed || !getGmailHref) return null;
                const main = schoolGmailTarget(group.coaches);
                if (!main) return null;
                const roleLabel = main.is_primary_contact
                  ? 'primary contact'
                  : main.role_level === 'head_coach'
                    ? 'head coach'
                    : 'main contact';
                if (gmailDirectSend) {
                  return (
                    <Button
                      variant="ghost"
                      type="button"
                      onClick={(e) => { e.stopPropagation(); onGmailTouch?.(main); }}
                      aria-label={`Send Gmail to ${main.name} (${roleLabel}) at ${group.school}`}
                      title={`Send to ${main.name} — ${roleLabel}`}
                      className="shrink-0 inline-flex items-center gap-1.5 rounded-fw-sm px-2.5 py-1.5 text-xs font-semibold bg-accent-650 text-text-on-accent hover:bg-accent-750 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-border-focus/30"
                    >
                      <IconSend size={13} aria-hidden="true" /> Send
                    </Button>
                  );
                }
                const href = getGmailHref(main);
                if (!href) return null;
                return (
                  <a
                    href={href}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(e) => { e.stopPropagation(); onGmailTouch?.(main); }}
                    aria-label={`Open Gmail to ${main.name} (${roleLabel}) at ${group.school}`}
                    title={`Email ${main.name} — ${roleLabel}`}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-fw-sm px-2.5 py-1.5 text-xs font-medium bg-accent-50 text-accent-700 hover:bg-accent-100 transition-colors focus:outline-hidden focus-visible:ring-2 focus-visible:ring-border-focus/30"
                  >
                    <IconMail size={13} aria-hidden="true" /> Gmail
                  </a>
                );
              })()}
            </div>

            {/* Expanded Coach List */}
            {isExpanded && (
              <div id={panelId} role="region" aria-label={`${group.school} coaches`} className="border-t border-border-subtle">
                <table className="w-full table-fixed">
                  <thead>
                    <tr className="border-b border-border-subtle">
                      <th className="w-10 px-4 py-2" />
                      <th className="text-left px-4 py-2 text-microlabel font-semibold text-text-tertiary uppercase tracking-wider">Coach</th>
                      <th className="text-left px-4 py-2 text-microlabel font-semibold text-text-tertiary uppercase tracking-wider w-28">Role</th>
                      <th className="text-left px-4 py-2 text-microlabel font-semibold text-text-tertiary uppercase tracking-wider">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {group.coaches.map(coach => {
                      const isSelected = selectedIds.has(coach.id);
                      const roleLabel = coach.role_level ? (ROLE_LABELS[coach.role_level] ?? coach.role_level) : '—';
                      const programLabel = PROGRAM_LABELS[coach.program] ?? '';
                      return (
                        <tr
                          key={coach.id}
                          className={cn(
                            'border-b border-border-subtle/50 transition duration-150 cursor-pointer group',
                            isSelected && 'bg-accent-50/50',
                            !isSelected && 'hover:bg-accent-50/20'
                          )}
                          onClick={() => onCoachClick(coach)}
                        >
                          <td className="px-4 py-2.5" onClick={e => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Select ${coach.name}`}
                              checked={isSelected}
                              onChange={() => {
                                const next = new Set(selectedIds);
                                if (next.has(coach.id)) next.delete(coach.id); else next.add(coach.id);
                                onSelectionChange(next);
                              }}
                              className="w-4 h-4 rounded-fw-sm border-border-strong text-accent-700 focus:ring-border-focus/20 cursor-pointer"
                            />
                          </td>
                          <td className="px-4 py-2.5">
                            <p className="text-sm font-medium text-text-primary truncate">{coach.name}</p>
                            {coach.email && <p className="text-xs text-text-tertiary truncate">{coach.email}</p>}
                            <p className="text-microlabel tabular-nums text-text-tertiary">
                              Last contacted: {formatRelativeDate(coach.last_contacted_at)}
                            </p>
                            {coach.is_primary_contact && (
                              <span className="text-microlabel font-bold px-1 py-0.5 rounded bg-accent-50 text-accent-700 border border-accent-200/60">★ Primary</span>
                            )}
                          </td>
                          <td className="px-4 py-2.5">
                            <div className="flex items-center gap-1">
                              <span className="text-microlabel font-semibold uppercase tracking-wider px-1.5 py-0.5 rounded bg-surface-sunken text-text-secondary">{roleLabel}</span>
                              {programLabel && (
                                <span className="text-microlabel font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-surface-sunken text-accent-700">{programLabel}</span>
                              )}
                            </div>
                          </td>
                          <td className="px-4 py-2.5">
                            <span className={cn(
                              'inline-flex items-center gap-1 px-2 py-0.5 rounded-fw-sm text-microlabel font-medium',
                              statusConfig[coach.status]?.bgColor,
                              statusConfig[coach.status]?.color,
                            )}>
                              {statusConfig[coach.status]?.icon}
                              <span>{statusConfig[coach.status]?.label}</span>
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ============================================================================
// MAIN TABLE COMPONENT
// ============================================================================
export function CoachTable({
  coaches,
  loading,
  selectedIds,
  onSelectionChange,
  onStatusChange,
  onPriorityChange,
  onAssigneeChange,
  onToggleStar,
  onCoachClick,
  onSchoolClick,
  onLogContact,
  onImport,
  onAddCoach,
  statusConfig,
  priorityConfig,
  coachEngagement,
  coachEnrollments,
  coachSegments,
  onOpenInGmail,
  manualTemplateArmed,
  getGmailHref,
  onGmailTouch,
  gmailDirectSend = false,
}: CoachTableProps) {
  const [openStatusDropdown, setOpenStatusDropdown] = useState<string | null>(null);
  const [openActionMenu, setOpenActionMenu] = useState<string | null>(null);
  const [openPrioritySubmenu, setOpenPrioritySubmenu] = useState<string | null>(null);
  const [openAssigneeSubmenu, setOpenAssigneeSubmenu] = useState<string | null>(null);
  // Local optimistic assignee overrides — only used when the parent does NOT
  // pass onAssigneeChange (i.e. it isn't managing the chip itself). Keyed by
  // coach.id; the value (label or null) wins over coach.assigned_to for display.
  const [assigneeOverrides, setAssigneeOverrides] = useState<Record<string, string | null>>({});
  const [sortField, setSortField] = useState<SortField | null>(null);
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);
  const [groupBySchool, setGroupBySchool] = useState(false);
  // Row density: Comfortable (default) vs Compact (~2x rows per screen). Local
  // presentational state only — does not alter data, selection, or callbacks.
  const [density, setDensity] = useState<Density>('comfortable');
  // focusedIndex is only set by keyboard nav (j/k) — NOT on mouse hover.
  // Hover state is now pure CSS (`hover:bg-surface-tint` on the row) which
  // avoids re-rendering the table on every mouse traversal.
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);

  useEffect(() => { setPage(1); }, [coaches.length]);

  // Close dropdowns on outside click
  useEffect(() => {
    if (!openStatusDropdown && !openActionMenu) return;
    const handler = () => { setOpenStatusDropdown(null); setOpenActionMenu(null); setOpenPrioritySubmenu(null); setOpenAssigneeSubmenu(null); };
    document.addEventListener('click', handler);
    return () => document.removeEventListener('click', handler);
  }, [openStatusDropdown, openActionMenu]);

  // Sort
  const sortedCoaches = useMemo(() => {
    if (!sortField) return coaches;
    return [...coaches].sort((a, b) => {
      let aVal: string | number | null = null;
      let bVal: string | number | null = null;
      switch (sortField) {
        case 'name': aVal = a.name.toLowerCase(); bVal = b.name.toLowerCase(); break;
        case 'school': aVal = a.school.toLowerCase(); bVal = b.school.toLowerCase(); break;
        case 'conference': aVal = a.conference.toLowerCase(); bVal = b.conference.toLowerCase(); break;
        case 'division': aVal = a.division; bVal = b.division; break;
        case 'status': aVal = statusConfig[a.status]?.order || 0; bVal = statusConfig[b.status]?.order || 0; break;
        case 'priority': aVal = a.priority; bVal = b.priority; break;
        case 'last_contacted_at':
          aVal = a.last_contacted_at ? new Date(a.last_contacted_at).getTime() : 0;
          bVal = b.last_contacted_at ? new Date(b.last_contacted_at).getTime() : 0;
          break;
        case 'next_follow_up_at': {
          // Infinity sentinel for a null next_follow_up_at — but nulls must
          // sort LAST in BOTH asc and desc, so short-circuit here rather than
          // falling through to the sortDir-aware comparison below (which
          // would otherwise flip Infinity to "first" when descending).
          const aTime = a.next_follow_up_at ? new Date(a.next_follow_up_at).getTime() : Infinity;
          const bTime = b.next_follow_up_at ? new Date(b.next_follow_up_at).getTime() : Infinity;
          if (aTime === Infinity || bTime === Infinity) {
            if (aTime === bTime) return 0;
            return aTime === Infinity ? 1 : -1;
          }
          aVal = aTime; bVal = bTime;
          break;
        }
      }
      if (aVal === null || bVal === null) return 0;
      if (aVal < bVal) return sortDir === 'asc' ? -1 : 1;
      if (aVal > bVal) return sortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }, [coaches, sortField, sortDir, statusConfig]);

  const totalPages = Math.ceil(sortedCoaches.length / pageSize);
  const paginatedCoaches = useMemo(() => {
    const start = (page - 1) * pageSize;
    return sortedCoaches.slice(start, start + pageSize);
  }, [sortedCoaches, page, pageSize]);

  const toggleSelection = useCallback((id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id); else next.add(id);
    onSelectionChange(next);
  }, [selectedIds, onSelectionChange]);

  // Stable setters for the memoized row component
  const handleOpenStatus = useCallback((id: string | null) => {
    setOpenStatusDropdown(id);
    if (id !== null) setOpenActionMenu(null);
  }, []);
  const handleOpenAction = useCallback((id: string | null) => {
    setOpenActionMenu(id);
    if (id !== null) {
      setOpenStatusDropdown(null);
      setOpenPrioritySubmenu(null);
      setOpenAssigneeSubmenu(null);
    }
  }, []);
  const handleOpenPriority = useCallback((id: string | null) => {
    setOpenPrioritySubmenu(id);
    if (id !== null) setOpenAssigneeSubmenu(null);
  }, []);
  const handleOpenAssignee = useCallback((id: string | null) => {
    setOpenAssigneeSubmenu(id);
    if (id !== null) setOpenPrioritySubmenu(null);
  }, []);

  // Optimistic assignee update. If the parent owns the data it gets the call and
  // updates its own list; otherwise we record a local override so the chip
  // reflects the change immediately. The server write happens in AssigneeSubmenu.
  const handleAssigneeChange = useCallback((coachId: string, assignee: string | null) => {
    if (onAssigneeChange) {
      onAssigneeChange(coachId, assignee);
    } else {
      setAssigneeOverrides(prev => ({ ...prev, [coachId]: assignee }));
    }
  }, [onAssigneeChange]);

  // Apply any local override on top of the incoming coach so the row/card and
  // its action menu render the optimistic assignee. No-op when the parent owns
  // the data (no overrides are ever written in that path).
  const coachWithAssignee = useCallback((coach: Coach): Coach => {
    if (!(coach.id in assigneeOverrides)) return coach;
    const override = assigneeOverrides[coach.id] ?? null;
    if (override === coach.assigned_to) return coach;
    return { ...coach, assigned_to: override };
  }, [assigneeOverrides]);

  // Keyboard nav
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (!paginatedCoaches.length) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
    switch (e.key) {
      case 'j': e.preventDefault(); setFocusedIndex(prev => prev === null ? 0 : Math.min(prev + 1, paginatedCoaches.length - 1)); break;
      case 'k': e.preventDefault(); setFocusedIndex(prev => prev === null ? 0 : Math.max(prev - 1, 0)); break;
      case 's':
        if (focusedIndex !== null && paginatedCoaches[focusedIndex]) {
          e.preventDefault();
          const c = paginatedCoaches[focusedIndex];
          onToggleStar(c.id, c.is_starred);
        }
        break;
      case 'Enter':
        if (focusedIndex !== null && paginatedCoaches[focusedIndex]) { e.preventDefault(); onCoachClick(paginatedCoaches[focusedIndex]); }
        break;
      case 'x':
        if (focusedIndex !== null && paginatedCoaches[focusedIndex]) { e.preventDefault(); toggleSelection(paginatedCoaches[focusedIndex].id); }
        break;
      case 'Escape': setFocusedIndex(null); setOpenStatusDropdown(null); setOpenActionMenu(null); setOpenPrioritySubmenu(null); setOpenAssigneeSubmenu(null); break;
    }
  }, [paginatedCoaches, focusedIndex, onToggleStar, onCoachClick, toggleSelection]);

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const handleSort = (field: SortField) => {
    if (sortField === field) setSortDir(prev => prev === 'asc' ? 'desc' : 'asc');
    else { setSortField(field); setSortDir('asc'); }
  };

  const toggleAll = () => {
    if (paginatedCoaches.every(c => selectedIds.has(c.id))) {
      const next = new Set(selectedIds);
      paginatedCoaches.forEach(c => next.delete(c.id));
      onSelectionChange(next);
    } else {
      const next = new Set(selectedIds);
      paginatedCoaches.forEach(c => next.add(c.id));
      onSelectionChange(next);
    }
  };

  // Select-all-across-pages (Gmail style). The header checkbox only toggles the
  // current page; this selects every coach matching the active filter/search so
  // you can bulk-email the whole filtered set, not just one page.
  const pageAllSelected = paginatedCoaches.length > 0 && paginatedCoaches.every(c => selectedIds.has(c.id));
  const allFilteredSelected = sortedCoaches.length > 0 && sortedCoaches.every(c => selectedIds.has(c.id));
  const selectAllFiltered = () => {
    const next = new Set(selectedIds);
    sortedCoaches.forEach(c => next.add(c.id));
    onSelectionChange(next);
  };
  const clearSelection = () => onSelectionChange(new Set());

  const SortArrow = ({ field }: { field: SortField }) => (
    <span className="ml-0.5 text-microlabel">{sortField === field ? (sortDir === 'asc' ? '↑' : '↓') : ''}</span>
  );

  // Loading skeleton
  if (loading) {
    return (
      <div className="p-6 space-y-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="flex items-center gap-4 py-3">
            <div className="w-4 h-4 rounded bg-surface-sunken skeleton-shimmer" />
            <div className="w-4 h-4 rounded bg-surface-sunken skeleton-shimmer" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3.5 w-36 bg-surface-sunken rounded skeleton-shimmer" />
              <div className="h-2.5 w-24 bg-surface-sunken rounded skeleton-shimmer" />
            </div>
            <div className="h-3 w-32 bg-surface-sunken rounded skeleton-shimmer" />
            <div className="h-5 w-10 bg-surface-sunken rounded-full skeleton-shimmer" />
            <div className="h-5 w-20 bg-surface-sunken rounded-full skeleton-shimmer" />
            <div className="h-4 w-14 bg-surface-sunken rounded-full skeleton-shimmer" />
            <div className="h-3 w-16 bg-surface-sunken rounded skeleton-shimmer" />
          </div>
        ))}
      </div>
    );
  }

  if (coaches.length === 0) {
    return (
      <EmptyState
        variant="search"
        icon={<IconUsers size={24} />}
        title="No coaches found"
        description="Try adjusting your filters, or import some coaches to get started."
        action={
          <div className="flex flex-wrap items-center justify-center gap-2">
            {onImport && (
              <Button variant="ghost" onClick={onImport} className={cn(CRM_SECONDARY_ACTION_CLASS, 'gap-2')}>
                <IconUpload size={16} /> Import coaches
              </Button>
            )}
            {onAddCoach && (
              <Button variant="primary" onClick={onAddCoach} className={cn(CRM_PRIMARY_ACTION_CLASS, 'gap-2')}>
                <IconUserPlus size={16} /> Add coach
              </Button>
            )}
          </div>
        }
      />
    );
  }

  // Group-by-school mode — render SchoolGroupView in place of the table
  if (groupBySchool) {
    return (
      <div className="p-4 space-y-3">
        {/* Grouping toggle */}
        <div className="flex justify-end">
          <Button variant="ghost" type="button"
            onClick={() => setGroupBySchool(false)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium border bg-accent-50 border-accent-200 text-accent-700 hover:bg-accent-100 transition-colors"
          >
            <IconX size={13} aria-hidden="true" /> Exit School View
          </Button>
        </div>
        <SchoolGroupView
          coaches={coaches}
          selectedIds={selectedIds}
          onSelectionChange={onSelectionChange}
          onCoachClick={onCoachClick}
          onSchoolClick={onSchoolClick}
          statusConfig={statusConfig}
          manualTemplateArmed={manualTemplateArmed}
          getGmailHref={getGmailHref}
          onGmailTouch={onGmailTouch}
          gmailDirectSend={gmailDirectSend}
        />
      </div>
    );
  }

  return (
    <div className="overflow-x-clip">
      {/* Toolbar — density toggle + group-by-school, above the select-all banner */}
      <div className="flex items-center justify-between md:justify-end gap-2 px-3 sm:px-4 pt-3 pb-2">
        {/* Density toggle (Comfortable / Compact) — desktop table only; the
            mobile card layout is fixed. */}
        <div className="hidden md:inline-flex items-center rounded-full border border-border-subtle bg-surface-tint p-0.5" role="group" aria-label="Row density">
          <Button variant="ghost" type="button"
            onClick={() => setDensity('comfortable')}
            aria-pressed={density === 'comfortable'}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs font-medium transition-colors',
              density === 'comfortable' ? 'bg-accent-50 text-accent-700 ring-1 ring-accent-200' : 'text-text-tertiary hover:text-text-secondary',
            )}
          >
            Comfortable
          </Button>
          <Button variant="ghost" type="button"
            onClick={() => setDensity('compact')}
            aria-pressed={density === 'compact'}
            className={cn(
              'px-2.5 py-1 rounded-full text-xs font-medium transition-colors',
              density === 'compact' ? 'bg-accent-50 text-accent-700 ring-1 ring-accent-200' : 'text-text-tertiary hover:text-text-secondary',
            )}
          >
            Compact
          </Button>
        </div>
        <Button variant="ghost" type="button"
          onClick={() => setGroupBySchool(true)}
          className="flex items-center gap-1.5 min-h-10 px-3 py-1.5 rounded-fw-md text-xs font-medium border border-border-subtle bg-surface-tint text-text-secondary hover:bg-surface-sunken active:bg-surface-sunken transition-colors"
        >
          <IconSchool size={13} aria-hidden="true" />
          <span className="md:hidden">By school</span>
          <span className="hidden md:inline">Group by School</span>
        </Button>
      </div>

      {/* Select-all-filtered banner — act on every coach matching the current
          filter/search, not just the current page. Feeds the bulk Email action. */}
      {pageAllSelected && sortedCoaches.length > paginatedCoaches.length && (
        <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-1 px-4 py-2 bg-accent-50/70 border-b border-accent-100 text-sm text-fw-success-ink">
          {allFilteredSelected ? (
            <>
              <span>All <strong className="tabular-nums">{sortedCoaches.length}</strong> coaches matching this filter are selected.</span>
              <Button variant="ghost" onClick={clearSelection} className="px-2 py-0.5 rounded-fw-sm font-semibold text-accent-700 hover:bg-accent-100 transition-colors">
                Clear selection
              </Button>
            </>
          ) : (
            <>
              <span><strong className="tabular-nums">{paginatedCoaches.length}</strong> on this page selected.</span>
              <Button variant="ghost" onClick={selectAllFiltered} className="px-2 py-0.5 rounded-fw-sm font-semibold text-accent-700 hover:bg-accent-100 transition-colors">
                Select all {sortedCoaches.length} coaches
              </Button>
            </>
          )}
        </div>
      )}

      {/* Desktop table — hidden on <md. Tiered columns keep it within the
          viewport (no horizontal scroll at 1440px): table-fixed + w-full means
          columns compress + truncate rather than overflowing. Heavy columns are
          gated to lg/xl so the laptop view stays uncramped. */}
      <table className="hidden md:table w-full table-fixed">
        <thead>
          <tr className="border-b border-border-subtle bg-surface-sunken/60">
            {/* Checkbox — always */}
            <th className={cn('w-10 px-4', DENSITY_EDGE_PADDING[density])}>
              <input type="checkbox" checked={paginatedCoaches.length > 0 && paginatedCoaches.every(c => selectedIds.has(c.id))} onChange={toggleAll}
                className="w-4 h-4 rounded-fw-sm border-border-strong text-accent-700 focus:ring-border-focus/20 cursor-pointer" />
            </th>
            {/* Star — always */}
            <th className={cn('w-10 px-2', DENSITY_EDGE_PADDING[density])} />
            {/* Coach (name + school·title + division chip) — always */}
            <TH field="name" label="Coach" onSort={handleSort} padding={DENSITY_CELL_PADDING[density]}><SortArrow field="name" /></TH>
            {/* Engagement — lg+ */}
            <th className={cn('hidden lg:table-cell text-left text-xs font-medium text-text-tertiary uppercase tracking-wide w-24', DENSITY_CELL_PADDING[density])}>Engagement</th>
            {/* Status — always */}
            <TH field="status" label="Status" onSort={handleSort} padding={DENSITY_CELL_PADDING[density]} className="w-36"><SortArrow field="status" /></TH>
            {/* Email — 2xl+ */}
            <th className={cn('hidden 2xl:table-cell text-left text-xs font-medium text-text-tertiary uppercase tracking-wide w-24', DENSITY_CELL_PADDING[density])}>Email</th>
            {/* Priority — xl+ */}
            <TH field="priority" label="Priority" onSort={handleSort} padding={DENSITY_CELL_PADDING[density]} className="hidden xl:table-cell w-20"><SortArrow field="priority" /></TH>
            {/* Conference — xl+ */}
            <TH field="conference" label="Conference" onSort={handleSort} padding={DENSITY_CELL_PADDING[density]} className="hidden xl:table-cell w-40"><SortArrow field="conference" /></TH>
            {/* Last Contact — md+ (matches the cell), right-aligned numeric */}
            <TH field="last_contacted_at" label="Last Contact" onSort={handleSort} padding={DENSITY_CELL_PADDING[density]} className="hidden md:table-cell text-right! w-28"><SortArrow field="last_contacted_at" /></TH>
            {/* Next step — md+ (next_follow_up_at), right-aligned like Last Contact */}
            <TH field="next_follow_up_at" label="Next step" onSort={handleSort} padding={DENSITY_CELL_PADDING[density]} className="hidden md:table-cell text-right! w-28"><SortArrow field="next_follow_up_at" /></TH>
            {/* Segments — 2xl+. Stream C owns. */}
            <th className={cn('hidden 2xl:table-cell text-left text-xs font-medium text-text-tertiary uppercase tracking-wide w-[180px]', DENSITY_CELL_PADDING[density])}>Segments</th>
            {/* Actions — always */}
            <th className={cn('w-12 px-4', DENSITY_EDGE_PADDING[density])} />
          </tr>
        </thead>
        <tbody>
          {paginatedCoaches.map((coach, index) => (
            <CoachTableRow
              key={coach.id}
              coach={coachWithAssignee(coach)}
              isSelected={selectedIds.has(coach.id)}
              isFocused={focusedIndex === index}
              isStatusOpen={openStatusDropdown === coach.id}
              isActionOpen={openActionMenu === coach.id}
              isPriorityOpen={openPrioritySubmenu === coach.id}
              isAssigneeOpen={openAssigneeSubmenu === coach.id}
              onClick={onCoachClick}
              onSchoolClick={onSchoolClick}
              onToggleSelect={toggleSelection}
              onToggleStar={onToggleStar}
              onStatusChange={onStatusChange}
              onPriorityChange={onPriorityChange}
              onAssigneeChange={handleAssigneeChange}
              onLogContact={onLogContact}
              onOpenStatus={handleOpenStatus}
              onOpenAction={handleOpenAction}
              onOpenPriority={handleOpenPriority}
              onOpenAssignee={handleOpenAssignee}
              statusConfig={statusConfig}
              priorityConfig={priorityConfig}
              engagement={coachEngagement?.[coach.id]}
              enrollment={coachEnrollments?.[coach.id]}
              segments={coachSegments?.[coach.id]}
              density={density}
              onOpenInGmail={onOpenInGmail}
              manualTemplateArmed={manualTemplateArmed}
              gmailDirectSend={gmailDirectSend}
            />
          ))}
        </tbody>
      </table>

      {/* Mobile card list — shown only on <md. One card per coach: name +
          division chip, the muted school·title line, an interactive status chip,
          the primary engagement signal, and a chevron affordance. Selection
          checkbox, star toggle, and the full action menu (which surfaces
          email / phone / role / priority + last-contact + segments) are all
          preserved — tapping the card opens the detail panel. */}
      <div className="md:hidden divide-y divide-border-subtle">
        {paginatedCoaches.map((coach, index) => (
          <CoachTableCard
            key={coach.id}
            coach={coachWithAssignee(coach)}
            isSelected={selectedIds.has(coach.id)}
            isFocused={focusedIndex === index}
            isStatusOpen={openStatusDropdown === coach.id}
            isActionOpen={openActionMenu === coach.id}
            isPriorityOpen={openPrioritySubmenu === coach.id}
            isAssigneeOpen={openAssigneeSubmenu === coach.id}
            onClick={onCoachClick}
            onToggleSelect={toggleSelection}
            onToggleStar={onToggleStar}
            onStatusChange={onStatusChange}
            onPriorityChange={onPriorityChange}
            onAssigneeChange={handleAssigneeChange}
            onLogContact={onLogContact}
            onOpenStatus={handleOpenStatus}
            onOpenAction={handleOpenAction}
            onOpenPriority={handleOpenPriority}
            onOpenAssignee={handleOpenAssignee}
            statusConfig={statusConfig}
            priorityConfig={priorityConfig}
            engagement={coachEngagement?.[coach.id]}
            enrollment={coachEnrollments?.[coach.id]}
            segments={coachSegments?.[coach.id]}
            density={density}
            onOpenInGmail={onOpenInGmail}
            manualTemplateArmed={manualTemplateArmed}
            gmailDirectSend={gmailDirectSend}
            onSchoolClick={onSchoolClick}
          />
        ))}
      </div>

      {/* Pagination */}
      <div className="bg-surface-tint/50 border-t border-border-subtle px-3 sm:px-4 py-3">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-sm text-text-secondary">
            <span className="font-medium tabular-nums">
              {((page - 1) * pageSize) + 1}&ndash;{Math.min(page * pageSize, sortedCoaches.length)} of {sortedCoaches.length}
            </span>
            {selectedIds.size > 0 && (
              <span className="px-2 py-0.5 bg-accent-100 text-accent-700 rounded-fw-sm text-xs font-semibold tabular-nums">
                {selectedIds.size} selected
              </span>
            )}
          </div>
          <div className="flex w-full sm:w-auto items-center justify-between gap-2">
            <NativeSelect
              value={String(pageSize)}
              onChange={e => { setPageSize(Number(e.target.value)); setPage(1); }}
              options={PAGE_SIZES.map(s => ({ value: String(s), label: `${s}/page` }))}
              className="min-h-0 text-sm px-2.5 py-1.5 rounded-fw-sm bg-surface/90 border-border-subtle focus:ring-2 focus:ring-border-focus/30 focus:border-accent-300 transition duration-200"
            />
            <div className="flex items-center gap-1">
              <PaginationButton onClick={() => setPage(1)} disabled={page === 1}>&laquo;</PaginationButton>
              <PaginationButton onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}>&lsaquo;</PaginationButton>
              <span className="px-3 text-sm font-semibold text-text-secondary tabular-nums">{page} / {totalPages}</span>
              <PaginationButton onClick={() => setPage(p => Math.min(totalPages, p + 1))} disabled={page === totalPages}>&rsaquo;</PaginationButton>
              <PaginationButton onClick={() => setPage(totalPages)} disabled={page === totalPages}>&raquo;</PaginationButton>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// HELPER COMPONENTS
// ============================================================================
function TH({ field, label, onSort, children, className, padding = 'px-4 py-3' }: {
  field: SortField; label: string; onSort: (f: SortField) => void; children: React.ReactNode; className?: string; padding?: string;
}) {
  return (
    <th
      className={cn('text-left text-xs font-medium text-text-tertiary uppercase tracking-wide cursor-pointer hover:text-text-secondary transition-colors', padding, className)}
      onClick={() => onSort(field)}
    >
      {label}{children}
    </th>
  );
}

function PaginationButton({ onClick, disabled, children }: { onClick: () => void; disabled: boolean; children: React.ReactNode }) {
  return (
    <Button variant="ghost" onClick={onClick} disabled={disabled}
      className="px-2 py-1 rounded-fw-sm hover:bg-surface-tint disabled:opacity-40 text-sm font-medium transition-colors">
      {children}
    </Button>
  );
}
