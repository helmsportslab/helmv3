/** Which coaches the filters pick. Pure: the page uses it for the list, and every list in the side menu for its count. */
import type { CoachEnrollmentSummary } from '@/app/golf/actions/crm-sequences';
import { isInterested, type SignsByCoach } from '@/lib/crm/coach-signs';
import { usePicked, type CompetitorIndex } from '@/lib/crm/competitors';
import type { Coach, CoachStatus, CrmAssignee } from '../../crm-config';
import type { Filters } from '../filters';
import { nextStepLabel } from '../next-step-label';

export type OwnerScope = 'all' | 'unassigned' | CrmAssignee;

export interface KnownAbout {
  signs: SignsByCoach;
  enrollments: Record<string, CoachEnrollmentSummary>;
  /** Null until it is in: then a list that asks for it has nobody on it, and never everybody. */
  competitors?: CompetitorIndex | null;
}

/** Won or lost: nobody has to chase them. */
const CLOSED: ReadonlySet<CoachStatus> = new Set(['won', 'lost']);
/** Contacted and not closed, so something should happen next. */
const WORKED: ReadonlySet<CoachStatus> = new Set(['contacted', 'engaged', 'proposal']);

/** The filters need what coaches did, which loads on its own. */
export const needsSigns = (filters: Filters) => (filters.interest ?? 'all') !== 'all';
/** The filters need what schools use, which loads on its own too. */
export const needsUses = (filters: Filters) => (filters.uses ?? 'all') !== 'all';

/** A test for one coach. Made once per list, so the dates are the same for everyone on it. */
export function coachFits(filters: Filters, { signs, enrollments, competitors }: KnownAbout, now = new Date()): (coach: Coach) => boolean {
  // Due by the end of today, as on Today.
  const endOfToday = new Date(now).setHours(23, 59, 59, 999);
  const monthAgo = new Date(now);
  monthAgo.setDate(monthAgo.getDate() - 30);
  const cutoff = monthAgo.toISOString();
  const typed = filters.search.toLowerCase();
  const priority = filters.priority === 'all' ? null : Number(filters.priority);
  const interest = filters.interest ?? 'all';
  const queue = filters.queueStatus ?? 'all';
  const uses = filters.uses ?? 'all';

  return (c) => {
    if (filters.status !== 'all' && c.status !== filters.status) return false;
    if (filters.division !== 'all' && c.division !== filters.division) return false;
    if (filters.conference !== 'all' && c.conference !== filters.conference) return false;
    if (filters.program !== 'all' && c.program !== filters.program) return false;
    if (priority !== null && c.priority !== priority) return false;
    if (typed) {
      // Worked out once when the coaches load. A coach added since has none.
      const text = (c as Coach & { _searchBlob?: string })._searchBlob ?? [c.name, c.school, c.email, c.conference].filter(Boolean).join('\n').toLowerCase();
      if (!text.includes(typed)) return false;
    }
    if (interest !== 'all') {
      // Somebody to follow up, so a closed deal is left out, unless that stage was asked for.
      if (filters.status === 'all' && CLOSED.has(c.status)) return false;
      const did = signs[c.id];
      if (interest === 'interested' ? !isInterested(did) : !did?.opened_at || isInterested(did)) return false;
    }
    if (uses !== 'all' && !competitors?.bySchool.get(competitors.keyOf(c.school))?.some((u) => usePicked(u, uses, filters.usesUnsure ?? false))) return false;
    if (filters.followUpDue && !(c.next_follow_up_at && Date.parse(c.next_follow_up_at) <= endOfToday)) return false;
    // By the day, as the Next step column says it.
    if (filters.overdueFollowUp && nextStepLabel(c.next_follow_up_at, now).tone !== 'overdue') return false;
    if (filters.noNextStep && !(WORKED.has(c.status) && !c.next_follow_up_at)) return false;
    if (filters.neverContacted && c.last_contacted_at) return false;
    if (filters.noContact30Days && c.last_contacted_at && c.last_contacted_at >= cutoff) return false;
    if (filters.starred && !c.is_starred) return false;
    if (filters.hasNotes && !c.notes) return false;
    if (filters.hasPhone && !c.phone?.trim() && !c.cell_phone?.trim()) return false;
    if (filters.hasCell && !c.cell_phone?.trim()) return false;
    if (filters.primaryOnly && !c.is_primary_contact) return false;
    if (queue !== 'all') {
      const on = enrollments[c.id];
      const started = (on?.current_step ?? 0) > 0;
      if (queue === 'queued' && !(on?.status === 'active' && !started)) return false;
      if (queue === 'sent' && !(on?.status === 'active' && started)) return false;
      if (queue === 'done' && on?.status !== 'completed') return false;
    }
    return true;
  };
}

/** The coaches to show: starred first, then by priority, then the last one changed. */
export function pickCoaches(coaches: readonly Coach[], filters: Filters, owner: OwnerScope, known: KnownAbout): Coach[] {
  const fits = coachFits(filters, known);
  return coaches
    .filter((c) => (owner === 'all' || (owner === 'unassigned' ? !c.assigned_to : c.assigned_to === owner)) && fits(c))
    .sort((a, b) => Number(b.is_starred) - Number(a.is_starred) || b.priority - a.priority || (b.updated_at || '').localeCompare(a.updated_at || ''));
}
