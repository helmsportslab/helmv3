import {
  IconActivity,
  IconCalendar,
  IconChartBar,
  IconClock3,
  IconFileText,
  IconFlag,
  IconMessageSquare,
  IconSettings,
  IconUsers,
} from '@/components/icons';
import type { Coach } from './crm-config';

// ============================================================================
// CRM SHELL PAGE CONTRACTS
// ============================================================================
// Module-level contracts for the CRM shell (`./page.tsx`): sidebar tab
// definitions, outreach sub-tabs, the mobile bar/more split, and the
// suppression gate. They live in this leaf module — NOT in page.tsx — because
// a Next.js App Router page may only export the page component plus reserved
// fields; any other named export fails `next build`'s page type validation.
// Colocated tests (`./page.test.ts`) import these directly without rendering
// the full client page.

// ── Sidebar tabs ──
// Every destination, with a STABLE id, a fixed keyboard shortcut and the
// sidebar group it sits in. Shortcuts are bound to ids
// (not array position) so regrouping/reordering never silently re-points a
// key.
//
// 2026-07-20 consolidation: the CRM had three top-level tabs rendering the
// SAME coach list (list/pipeline/conferences) and inbound demo requests
// hidden under Outreach while replies lived in Inbox. Now: 'list' is the one
// coach destination with an internal view switcher (see COACH_VIEWS), and
// Inbox owns everything incoming (replies, demo requests, tasks). Legacy ids
// keep working via LEGACY_TAB_ALIASES below.
//
// 2026-12-21, the Clubhouse pass: 'dashboard' and 'outreach' showed the same
// email numbers on four screens, so they are one destination, Results, with one
// toggle (see OUTREACH_SUBTABS). The id stays 'outreach' so ?tab=outreach links
// keep working; ?tab=dashboard and the 2 key go to its Overview.
export const TABS = [
  { id: 'today', label: 'Today', Icon: IconClock3, shortcut: '1', description: 'Who to contact next, in order', section: 'work' },
  { id: 'inbox', label: 'Inbox', Icon: IconMessageSquare, shortcut: '4', description: 'Who is waiting, and everything sent and received', section: 'work' },
  { id: 'list', label: 'Coaches', Icon: IconUsers, shortcut: '3', description: 'Every coach you know, by list, stage or conference', section: 'work' },
  { id: 'competitors', label: 'Competitors', Icon: IconFlag, shortcut: '8', description: 'What schools use now, and the proof', section: 'work' },
  // Shortcut is the mnemonic 'C' rather than a digit on purpose: the digits are
  // bound to existing ids, and renumbering would silently re-point a key.
  { id: 'calendar', label: 'Calendar', Icon: IconCalendar, shortcut: 'C', description: 'Demos, calls and follow-ups', section: 'work' },
  { id: 'templates', label: 'Templates', Icon: IconFileText, shortcut: '7', description: 'The emails you reuse', section: 'email' },
  { id: 'sequences', label: 'Sequences', Icon: IconActivity, shortcut: '6', description: 'A few emails with days between them. They go when you send them', section: 'email' },
  { id: 'outreach', label: 'Results', Icon: IconChartBar, shortcut: '5', description: 'What your outreach is getting back', section: 'email' },
  { id: 'settings', label: 'Settings', Icon: IconSettings, shortcut: 'S', description: 'Your details, sending, sync and who opted out', section: 'admin' },
] as const;

export type TabId = (typeof TABS)[number]['id'];

/** Keys that opened a destination which now lives inside another one. */
export const LEGACY_SHORTCUTS: Record<string, { tab: TabId; outreach?: OutreachSubTabId }> = {
  '2': { tab: 'outreach', outreach: 'overview' },
};

// ── Coach views ──
// The three ways to look at the one coach list, switched INSIDE the 'list'
// destination (segmented control). Same filters, same selection, same data —
// only the presentation changes. These were previously separate top-level
// tabs, which fragmented filter state and tripled the nav surface.
export const COACH_VIEWS = [
  { id: 'table', label: 'List' },
  { id: 'board', label: 'Stages' },
  { id: 'conferences', label: 'Conferences' },
  { id: 'updates', label: 'Updates' },
] as const;

export type CoachViewId = (typeof COACH_VIEWS)[number]['id'];

// ── Legacy deep-link aliases ──
// Old bookmarkable ids (?tab=pipeline etc.) from before the consolidation.
// Every alias maps to a live destination plus the state that recreates the
// old surface. Applied in page.tsx's URL-sync effect.
export const LEGACY_TAB_ALIASES: Record<
  string,
  { tab: TabId; view?: CoachViewId; outreach?: OutreachSubTabId }
> = {
  dashboard: { tab: 'outreach', outreach: 'overview' },
  pipeline: { tab: 'list', view: 'board' },
  conferences: { tab: 'list', view: 'conferences' },
  email: { tab: 'outreach', outreach: 'email' },
  resend: { tab: 'outreach', outreach: 'resend' },
  insights: { tab: 'outreach', outreach: 'email' },
  // Demo requests moved from an Outreach sub-tab into Inbox → Needs you.
  inbound: { tab: 'inbox' },
};

// ── Results ──
// Three questions about how outreach is doing, behind one toggle: where does everyone stand, did the emails work, did
// they arrive. The ids are the old ones, so a saved ?outreach= link still opens. People waiting for an answer aren't
// here: they are in the Inbox.
export const OUTREACH_SUBTABS = [
  { id: 'overview', label: 'Pipeline' },
  { id: 'email', label: 'Email' },
  { id: 'resend', label: 'Delivery' },
] as const;

/** Old ?outreach= ids that became part of another. Trends is the lower half of Email. */
export const LEGACY_OUTREACH: Record<string, OutreachSubTabId> = { insights: 'email', dashboard: 'overview' };

export type OutreachSubTabId = (typeof OUTREACH_SUBTABS)[number]['id'];

// ── Inbox sections ──
// One place for incoming and outgoing. `needs` is who has no answer yet,
// `activity` is every email, call, reply, demo request and demo visit in one
// list, `other` is mail from addresses that match no coach.
export const INBOX_SECTIONS = [
  { id: 'needs', label: 'Waiting' },
  { id: 'activity', label: 'All' },
  { id: 'other', label: 'Other' },
] as const;

export type InboxSectionId = (typeof INBOX_SECTIONS)[number]['id'];

// ── Phone tab bar ──
// Below `lg` the sidebar gives way to a tab bar with the four things done every
// day, in the sidebar's order, and More for the rest. Every TABS id must be on
// one list or the other, or it can't be reached on a phone (page.test.ts).
export const MOBILE_BAR_TABS = ['today', 'inbox', 'list', 'calendar'] as const;
export const MOBILE_MORE_TABS = ['competitors', 'templates', 'sequences', 'outreach', 'settings'] as const;

// ── The one toggle ──
// Clubhouse has one: a recessed linen well with a raised green pill. Every tab
// list, filter and form choice in the CRM uses it. The look is in
// crm-clubhouse.css (.crm-seg) and follows the control's own ARIA state, so the
// Radix and the plain controls can't drift. Use <CrmSegmented> for a new one.
export const SEGMENTED_TABLIST_CLASS = 'crm-seg';

export function segmentedTabClass(isActive: boolean): string {
  return `crm-seg__b min-h-11${isActive ? ' is-on' : ''}`;
}

export const CRM_RADIX_TAB_CLASS = 'crm-seg__b min-h-11 before:hidden';

// ── Buttons ──
// One green key per screen; everything beside it is an ivory key or plain words.
export const CRM_PRIMARY_ACTION_CLASS =
  'crm-key min-h-11 py-0 lg:min-h-9 rounded-fw-md bg-accent-650 px-4 text-sm font-semibold text-text-on-accent hover:bg-accent-750 focus-visible:ring-border-focus';

export const CRM_SECONDARY_ACTION_CLASS =
  'min-h-11 py-0 lg:min-h-9 rounded-fw-md border border-border-subtle bg-elevated px-4 text-sm font-semibold text-text-secondary shadow-soft hover:border-border-strong hover:bg-surface-tint hover:text-text-primary';

export const CRM_TERTIARY_ACTION_CLASS =
  'min-h-11 py-0 lg:min-h-9 rounded-fw-md bg-transparent px-3 text-sm font-semibold text-accent-700 hover:bg-surface-tint hover:text-accent-800';

export const CRM_DANGER_ACTION_CLASS =
  'min-h-11 py-0 lg:min-h-9 rounded-fw-md border border-border-subtle bg-elevated px-4 text-sm font-semibold text-fw-danger-ink shadow-soft hover:bg-fw-danger-bg';

export const CRM_ICON_ACTION_CLASS =
  'size-11 p-0 lg:size-9 min-h-0 min-w-0 rounded-fw-md bg-transparent text-text-secondary hover:bg-surface-tint hover:text-text-primary';

export const CRM_RADIX_CHOICE_CLASS = 'crm-seg__b min-h-11';

// Email statuses that must never receive a manual Gmail send. Mirrors the
// email_status/suppression gate that already exists server-side for the
// direct-send path (crm-gmail-send.ts skips non-'valid' status), extended to the compose-tab path — the only
// channel reachable while direct-send is unconfigured (the current default).
export function isSuppressedEmailStatus(status: Coach['email_status'] | null | undefined): boolean {
  return status === 'bounced' || status === 'complained' || status === 'unsubscribed' || status === 'blocked';
}

/**
 * A coach's email status with the do-not-email list laid over it. An address added by hand leaves no mark on the coach.
 * `listed` holds lower-case addresses. A reason already on the coach says more, so it stays.
 */
export function withDoNotEmail(coach: { email?: string | null; email_status?: Coach['email_status'] | null }, listed: ReadonlySet<string>): Coach['email_status'] {
  if (!isSuppressedEmailStatus(coach.email_status) && coach.email && listed.has(coach.email.trim().toLowerCase())) return 'blocked';
  return coach.email_status ?? 'unknown';
}
