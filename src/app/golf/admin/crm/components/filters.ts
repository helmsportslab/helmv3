import type { CoachStatus } from '../crm-config';

/** What the coach list can be narrowed by. `SegmentDefinition` in types/foundations.ts keeps the same fields. */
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
  hasPhone?: boolean;
  hasCell?: boolean;
  // Outreach-queue state (from sequence enrollment): queued = not emailed yet,
  // sent = in sequence, done = sequence complete.
  queueStatus?: 'all' | 'queued' | 'sent' | 'done';
  // Next-step follow-up tracking quick filters (mirror types/foundations.ts
  // SegmentDefinition in lockstep — see that file's header comment).
  overdueFollowUp?: boolean;
  noNextStep?: boolean;
  /** `interested`: asked for a demo, wrote back or toured it. `opened`: opened or clicked an email and did none of those. */
  interest?: 'all' | 'interested' | 'opened';
  neverContacted?: boolean;
  /** What their school uses: a product's id, `app` for any golf app, or 'all'. Confirmed and likely count. */
  uses?: string;
  /** Count the unsure ones too. */
  usesUnsure?: boolean;
}

export const DEFAULT_FILTERS: Filters = {
  status: 'all', division: 'all', conference: 'all', program: 'all', priority: 'all', search: '',
  followUpDue: false, starred: false, hasNotes: false, noContact30Days: false,
  primaryOnly: false, hasPhone: false, hasCell: false, queueStatus: 'all', overdueFollowUp: false, noNextStep: false,
  interest: 'all', neverContacted: false, uses: 'all', usesUnsure: false,
};
