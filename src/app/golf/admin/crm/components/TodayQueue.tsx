'use client';

// ============================================================================
// TodayQueue: Today's "Reach out" card, the new leads to write to next
// ============================================================================
// A ranked, client-side-computed shortlist (top ~40) of SCHOOLS due a manual
// touch today, ONE main contact per school. It mirrors the intent of
// scripts/crm/coach-priority.mjs (customer-like first) without a server round-trip:
//   • include only status === 'new_lead' with a valid email
//   • exclude anyone contacted in the last 7 days (frequency cap mirror)
//   • GROUP BY SCHOOL → show only the highest-level "main contact" per school
//       (primary contact, then head_coach > director > associate > assistant >
//        volunteer > unknown), so a school never lines up multiple coaches
//   • HIDE any school a sequence is about to email (the two channels are
//       mutually exclusive); a stalled enrollment does not count
//   • rank the per-school mains by an explainable fit score: conferences with
//       customers first, then division (D3 > NAIA/D2 > JUCO > D1)
// A row's one button is Gmail; logging a call, assigning and opening sit in its menu.
// ============================================================================

import { useMemo, useState, type ReactNode } from 'react';
import { IconMoreHorizontal } from '@/components/icons';
import { cn } from '@/lib/utils';
import { Button, IconButton } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { SkeletonList } from '@/components/fairway';
import { type Coach, CRM_ASSIGNEES, type CrmAssignee } from '../crm-config';
import { CRM_ICON_ACTION_CLASS, CRM_SECONDARY_ACTION_CLASS } from '../page-contracts';
import { isEnrollmentWorking, type EnrollmentState } from './enrollment-state';
import { CrmAvatar, CrmCard } from './shell/parts';

/** Rows before "Show all": this list sits under the people already waiting. */
const SHOWN = 5;
const MAX_ROWS = 40;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

// A very small, dependency-free email sanity check (matches the bar used
// elsewhere in the CRM: a single @ with a dotted domain).
function hasValidEmail(email: string | null | undefined): email is string {
  if (!email) return false;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// +30 per priority level — the one operator-controlled ranking input.
// Hot (priority 2) = +60, which outranks even the strongest conference bonus
// (ODAC's 40), so an operator manually flagging a coach Hot always surfaces
// them above the conference/division heuristics below.
const PRIORITY_WEIGHT = 30;

// Where the current customers play, counted from the coach list itself so the
// ranking and its wording stay true as customers are won or lost.
interface CustomerMix {
  total: number;
  byConference: Map<string, number>;
  byDivision: Map<string, number>;
}

function customerMix(coaches: Coach[]): CustomerMix {
  const schools = new Map<string, Coach>();
  for (const c of coaches) if (c.status === 'won') schools.set(normSchool(c.school) || c.id, c);
  const byConference = new Map<string, number>();
  const byDivision = new Map<string, number>();
  for (const c of schools.values()) {
    const conf = normConference(c.conference);
    const div = normDivision(c.division);
    if (conf) byConference.set(conf, (byConference.get(conf) ?? 0) + 1);
    if (div) byDivision.set(div, (byDivision.get(div) ?? 0) + 1);
  }
  return { total: schools.size, byConference, byDivision };
}

function normConference(conference: string | null | undefined): string {
  return (conference ?? '').trim().toLowerCase();
}
function normDivision(division: string | null | undefined): string {
  return (division ?? '').toString().trim().toUpperCase();
}

// Small-program fit when nobody in the coach's conference is a customer yet.
const DIVISION_FIT: Record<string, number> = { D3: 15, NAIA: 12, D2: 12, JUCO: 8, D1: 5 };

// Conference/division component of the fit score — customer-like first. One
// customer in the conference is worth 25, four or more 40, so a conference
// always outranks a division.
function baseFitScore(coach: Coach, mix: CustomerMix): number {
  const inConference = mix.byConference.get(normConference(coach.conference)) ?? 0;
  if (inConference > 0) return 20 + 5 * Math.min(inConference, 4);
  return DIVISION_FIT[normDivision(coach.division)] ?? 0;
}

// Full fit score — conference/division heuristic plus the operator's manual
// priority flag (see PRIORITY_WEIGHT above).
function fitScore(coach: Coach, mix: CustomerMix): number {
  return baseFitScore(coach, mix) + coach.priority * PRIORITY_WEIGHT;
}

// Conference/division component of the human-readable reason.
function baseFitReason(coach: Coach, mix: CustomerMix): string {
  const inConference = mix.byConference.get(normConference(coach.conference)) ?? 0;
  if (inConference > 0) {
    return `${coach.conference} · ${inConference} customer${inConference === 1 ? '' : 's'} in this conference`;
  }
  const div = normDivision(coach.division);
  if (!div) return 'New lead';
  const inDivision = mix.byDivision.get(div) ?? 0;
  return inDivision > 0 ? `${div} · ${inDivision} of ${mix.total} customers` : `${div} · no customers yet`;
}

// Short, human reason shown under each row so the ranking is explainable.
// When the priority weighting dominates the conference/division component,
// "High priority" leads the reason so the operator sees WHY the row jumped.
function fitReason(coach: Coach, mix: CustomerMix): string {
  const base = baseFitReason(coach, mix);
  const priorityWeight = coach.priority * PRIORITY_WEIGHT;
  if (priorityWeight > 0 && priorityWeight >= baseFitScore(coach, mix)) {
    return `High priority · ${base}`;
  }
  return base;
}

// Normalize a school name for grouping (trim + lowercase).
function normSchool(s: string | null | undefined): string {
  return (s ?? '').trim().toLowerCase();
}

// Role seniority ranking — higher = more senior = preferred as the school's
// "main contact". Mirrors the crm_coaches.role_level values.
const ROLE_RANK: Record<string, number> = {
  head_coach: 5,
  director: 4,
  associate_head_coach: 3,
  assistant_coach: 2,
  volunteer: 1,
  unknown: 0,
};
function roleRank(c: Coach): number {
  return ROLE_RANK[(c.role_level ?? '').toLowerCase()] ?? 0;
}

// Whether a coach is a valid "main contact" target for the manual worklist.
// Assistant coaches and volunteers are NEVER queued — the queue is for a
// program's decision-maker (head / director / associate head). `unknown` is
// allowed only when the row is explicitly flagged the primary contact (many
// real head coaches have an unparsed title but carry is_primary_contact).
function isTargetableRole(c: Coach): boolean {
  const r = (c.role_level ?? '').toLowerCase();
  if (r === 'assistant_coach' || r === 'volunteer') return false;
  if (r === 'head_coach' || r === 'director' || r === 'associate_head_coach') return true;
  return c.is_primary_contact === true;
}

// Is `cand` a better "main contact" for a school than the current pick?
// primary-contact flag wins, then role seniority, then fit, then name (stable).
function isBetterContact(cand: Coach, cur: Coach, mix: CustomerMix): boolean {
  if (cand.is_primary_contact !== cur.is_primary_contact) return cand.is_primary_contact;
  const rr = roleRank(cand) - roleRank(cur);
  if (rr !== 0) return rr > 0;
  const fs = fitScore(cand, mix) - fitScore(cur, mix);
  if (fs !== 0) return fs > 0;
  return (cand.name || '').localeCompare(cur.name || '') < 0;
}

interface TodayQueueProps {
  coaches: Coach[];
  onCoachClick: (coach: Coach) => void;
  /** Called when the Gmail link is clicked — logs the touch (the <a href> opens the tab). */
  onOpenInGmail: (coach: Coach) => void;
  /** Builds the Gmail compose URL for a coach (subject + body merged), or null if not armed. */
  getGmailHref?: (coach: Coach) => string | null;
  onLogTouch: (coach: Coach) => void;
  /** Set/clear the manual work-division label on a coach. Optional. */
  onSetAssignee?: (coachId: string, assignee: CrmAssignee | null) => void;
  /** Whether a Gmail template is armed (enables the "Gmail" quick action). */
  manualTemplateArmed: boolean;
  /**
   * When true, the Gmail button SENDS directly via the Gmail API (a real
   * <button> that calls onOpenInGmail) instead of opening a compose tab.
   */
  gmailDirectSend?: boolean;
  /**
   * coach_id -> sequence enrollment summary. A school with an enrollment that is
   * still sending is HIDDEN from this manual worklist (the two channels are
   * mutually exclusive). See enrollment-state.ts.
   */
  enrollmentMap?: Record<string, EnrollmentState>;
  /**
   * True while the parent's coach list is still loading. When set, the
   * "All caught up" empty state is suppressed so an empty `coaches` prop
   * (the initial pre-fetch state) doesn't read as "no work today" before
   * the real data has arrived.
   */
  loading?: boolean;
  /** Coaches already placed higher up the page, left out so nobody is listed twice. */
  exclude?: ReadonlySet<string>;
  /** The Gmail template picker, which decides what the Gmail button writes. */
  picker?: ReactNode;
}

const NOBODY: ReadonlySet<string> = new Set();

export function TodayQueue({
  coaches,
  onCoachClick,
  onOpenInGmail,
  getGmailHref,
  onLogTouch,
  onSetAssignee,
  manualTemplateArmed,
  gmailDirectSend = false,
  enrollmentMap,
  loading = false,
  exclude = NOBODY,
  picker,
}: TodayQueueProps) {
  const [all, setAll] = useState(false);
  const mix = useMemo(() => customerMix(coaches), [coaches]);

  const { queue, total } = useMemo(() => {
    const cutoff = Date.now() - SEVEN_DAYS_MS;

    // Schools a sequence is about to email — the whole school is hidden from the
    // manual queue so it isn't double-touched. An enrollment whose send date
    // passed weeks ago is not working anybody and must not hide the school:
    // 1,188 of those once emptied this list.
    const enrolledSchools = new Set<string>();
    if (enrollmentMap) {
      for (const c of coaches) {
        if (isEnrollmentWorking(enrollmentMap[c.id])) {
          const s = normSchool(c.school);
          if (s) enrolledSchools.add(s);
        }
      }
    }

    // Collapse to ONE main contact per school (highest level).
    const bySchool = new Map<string, Coach>();
    for (const c of coaches) {
      if (c.status !== 'new_lead' || exclude.has(c.id)) continue;
      if (!hasValidEmail(c.email)) continue;
      // Never queue a coach whose email is known-bad — mirrors the send gate in
      // crm-gmail-send.ts (sendCoachViaGmail/sendNextBatchViaGmail), which skips
      // any non-'valid' email_status. Legacy rows with no email_status set yet
      // are treated as eligible (null/unknown-unset, not a known bounce).
      if (c.email_status && c.email_status !== 'valid') continue;
      // The manual worklist targets a program's DECISION-MAKER only — never line
      // up assistant/volunteer coaches. So if a school's head is already worked
      // (contacted / sequence-enrolled) or has no email, we DON'T fall back to an
      // assistant — the school simply drops off the list rather than queue an
      // assistant. (This is why assistants were piling up before.)
      if (!isTargetableRole(c)) continue;
      // Excluded if contacted within the last 7 days; null = never contacted = eligible.
      if (c.last_contacted_at) {
        const t = Date.parse(c.last_contacted_at);
        if (!Number.isNaN(t) && t >= cutoff) continue;
      }
      const school = normSchool(c.school);
      if (!school) continue;
      if (enrolledSchools.has(school)) continue; // worked by Resend → not manual
      const cur = bySchool.get(school);
      if (!cur || isBetterContact(c, cur, mix)) bySchool.set(school, c);
    }

    // Warmest fit first; cluster league-mates by conference; then name for stability.
    const mains = Array.from(bySchool.values());
    mains.sort(
      (a, b) =>
        fitScore(b, mix) - fitScore(a, mix) ||
        (a.conference || '').localeCompare(b.conference || '') ||
        (a.name || '').localeCompare(b.name || ''),
    );
    return { queue: mains.slice(0, MAX_ROWS), total: mains.length };
  }, [coaches, enrollmentMap, mix, exclude]);

  const gmailAction = (coach: Coach) => {
    const ready = manualTemplateArmed && !!coach.email;
    const look = cn(CRM_SECONDARY_ACTION_CLASS, 'shrink-0 px-3');
    // Direct mode sends through the Gmail API; onOpenInGmail is wired to that send.
    if (gmailDirectSend) {
      return (
        <Button
          variant="ghost"
          type="button"
          disabled={!ready}
          onClick={() => onOpenInGmail(coach)}
          aria-label={`Send via Gmail to ${coach.name}`}
          title={ready ? 'Send via Gmail' : 'Pick a template first'}
          className={look}
        >
          Send
        </Button>
      );
    }
    const href = ready ? getGmailHref?.(coach) ?? null : null;
    // A real link, not window.open, so the compose tab opens under every browser; the click logs the email.
    return href ? (
      <Button asChild variant="ghost" className={look}>
        <a href={href} target="_blank" rel="noopener noreferrer" onClick={() => onOpenInGmail(coach)} aria-label={`Open Gmail for ${coach.name}`}>
          Gmail
        </a>
      </Button>
    ) : (
      <Button variant="ghost" type="button" disabled aria-label={`Open Gmail for ${coach.name}`} title="Pick a template first" className={look}>
        Gmail
      </Button>
    );
  };

  const note =
    queue.length === 0 ? undefined
    : total > queue.length ? `Best ${queue.length} of ${total} schools, one contact each`
    : `${total} school${total === 1 ? '' : 's'}, one contact each`;

  return (
    <CrmCard title="Reach out" note={note} action={queue.length > 0 ? picker : undefined}>
      {queue.length === 0 ? (
        loading ? (
          <div className="px-4 pb-4"><SkeletonList rows={4} label="Loading who to reach out to" /></div>
        ) : (
          <div className="crm-card__empty">
            <h3 className="font-semibold text-text-primary">All caught up</h3>
            <p>There are no new leads to write to today.</p>
          </div>
        )
      ) : (
        <ol className="crm-rows">
          {(all ? queue : queue.slice(0, SHOWN)).map((coach) => (
            <li key={coach.id} className="crm-person-row">
              <Button variant="ghost" type="button" onClick={() => onCoachClick(coach)} className="crm-person">
                <CrmAvatar name={coach.name} size={32} />
                <span className="min-w-0 flex-1">
                  <span className="crm-row-name">{coach.name}</span>
                  <span className="crm-row-line">{[coach.school, coach.title].filter(Boolean).join(' · ')}</span>
                  <span className="crm-row-line">
                    {fitReason(coach, mix)}
                    {coach.assigned_to ? ` · ${coach.assigned_to}` : ''}
                  </span>
                </span>
              </Button>
              {gmailAction(coach)}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <IconButton variant="default" aria-label={`More for ${coach.name}`} className={cn(CRM_ICON_ACTION_CLASS, 'shrink-0')}>
                    <IconMoreHorizontal size={18} aria-hidden />
                  </IconButton>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="crm-menu">
                  <DropdownMenuItem onSelect={() => onLogTouch(coach)}>Log a contact</DropdownMenuItem>
                  <DropdownMenuItem onSelect={() => onCoachClick(coach)}>Open coach</DropdownMenuItem>
                  {onSetAssignee && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuLabel>Assigned to</DropdownMenuLabel>
                      {[null, ...CRM_ASSIGNEES].map((who) => (
                        <DropdownMenuItem key={who ?? 'none'} selected={(coach.assigned_to ?? null) === who} onSelect={() => onSetAssignee(coach.id, who)}>
                          {who ?? 'Nobody'}
                        </DropdownMenuItem>
                      ))}
                    </>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </li>
          ))}
        </ol>
      )}
      {queue.length > SHOWN && (
        <Button variant="ghost" type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className="crm-more">
          {all ? 'Show fewer' : `Show all ${queue.length}`}
        </Button>
      )}
    </CrmCard>
  );
}
