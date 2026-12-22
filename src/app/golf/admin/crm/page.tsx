'use client';

import { describeError } from '@/lib/utils/describe-error';
import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import { useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { buildCsv } from '@/lib/csv/safe-cell';
import { fetchAllRowsResult } from '@/lib/supabase/fetch-all-rows';
import { chunkIds } from '@/lib/supabase/chunk-ids';
import {
  IconChevronRight,
  IconPlus,
  IconUpload,
  IconDownload,
  IconUsers,
  IconTrendingUp,
  IconClock,
  IconFlame,
  IconTarget,
  IconWarning,
  IconMail,
  IconSend,
  IconArrowLeft as ArrowLeft,
  IconChevronLeft as ChevronLeft,
  IconMoreHorizontal,
  IconX,
  IconUser,
} from '@/components/icons';
import { cn } from '@/lib/utils';
import {
  type CoachStatus,
  type Coach,
  PIPELINE_STAGES,
  STATUS_CONFIG,
  PRIORITY_CONFIG,
  AUTO_FOLLOWUP_DAYS,
  CRM_ASSIGNEES,
  type CrmAssignee,
} from './crm-config';
import {
  TABS,
  OUTREACH_SUBTABS,
  INBOX_SECTIONS,
  COACH_VIEWS,
  LEGACY_TAB_ALIASES,
  MOBILE_BAR_TABS,
  MOBILE_MORE_TABS,
  isSuppressedEmailStatus,
  SEGMENTED_TABLIST_CLASS,
  CRM_PRIMARY_ACTION_CLASS,
  CRM_SECONDARY_ACTION_CLASS,
  segmentedTabClass,
  segmentedTabIconClass,
  type TabId,
  type OutreachSubTabId,
  type InboxSectionId,
  type CoachViewId,
} from './page-contracts';
import { CRMDashboard } from './components/CRMDashboard';
import { TodayQueue } from './components/TodayQueue';
import { IntentRankingPanel } from './components/IntentRankingPanel';
import { CoachTable } from './components/CoachTable';
import { SchoolPanel } from './components/school/SchoolPanel';
import { PipelineView } from './components/PipelineView';
import { ConferenceGroupView } from './components/ConferenceGroupView';
import { CoachFilters, type Filters } from './components/CoachFilters';
import { AddCoachModal } from './components/AddCoachModal';
import { CoachDetailPanel } from './components/CoachDetailPanel';
import { CrmCommandPalette } from './components/CrmCommandPalette';
import { ImportModal } from './components/ImportModal';
import { BulkActionsBar } from './components/BulkActionsBar';
import { BulkEmailModal } from './components/BulkEmailModal';
import { EmailTrackingView } from './components/EmailTrackingView';
import { ResendActivityView } from './components/resend/ResendActivityView';
// FAB removed — actions available via sidebar buttons
import { QuickActionsPanel } from './components/QuickActionsPanel';
import { ScheduleEventModal } from './components/ScheduleEventModal';
import { EventDetailModal } from './components/EventDetailModal';
import { SavedSegmentsRail } from './components/segments/SavedSegmentsRail';
import { InboxView } from './components/inbox/InboxView';
import { SequencesList } from './components/sequences/SequencesList';
import { SequenceBuilder } from './components/sequences/SequenceBuilder';
import { TemplateManager } from './components/TemplateManager';
import { AutomationsList } from './components/automations/AutomationsList';
import { SuppressionsAdminPanel } from './components/suppressions/SuppressionsAdminPanel';
import { SyncStatusPanel } from './components/sync/SyncStatusPanel';
import { CalendarView, type CRMEvent } from './components/CalendarView';
import { getCoachEngagement } from '@/app/golf/actions/crm-engagement';
import { getCalendarConnection } from '@/app/golf/actions/crm-sync-health';
import { getInboxCounts, type InboxCounts } from '@/app/golf/actions/crm-unmatched';
import {
  connectGoogleCalendar,
  googleConnectErrorMessage,
  pushPendingEventsToGoogle,
} from '@/lib/crm/google-calendar-client';
import {
  getCoachSequenceEnrollmentStatuses,
  type CoachEnrollmentSummary,
  listSequences,
  getSequence,
  getSequenceEnrollmentCounts,
} from '@/app/golf/actions/crm-sequences';
import { logManualGmailTouch } from '@/app/golf/actions/crm-manual-send';
import {
  getGmailSendStatus,
  getDomainAuthStatus,
  sendCoachViaGmail,
  sendNextBatchViaGmail,
} from '@/app/golf/actions/crm-gmail-send';
import { scoreColdEmail } from '@/lib/crm/spam-score';
import type { DomainAuthResult } from '@/lib/crm/domain-auth-check';
import { setCoachAssignee } from '@/app/golf/actions/crm-assignee';
import { mergeTemplate, buildGmailComposeUrl } from '@/lib/crm/gmail-compose';
import { htmlToText } from '@/lib/crm/html-to-text';
import type { CoachEngagement } from './types/foundations';
import { Button, IconButton } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { logError } from '@/lib/error-logging';
import { NativeSelect } from '@/components/ui/native-select';
// Fairway primitives — the CRM shell paints on the Fairway design system
// (bg-canvas + `.fairway-ds` scope below), so chrome comes from here rather
// than the pre-Fairway `@/components/ui` shells.
import { Skeleton, EmptyState, InlineNotice, StatusPill, Surface } from '@/components/fairway';
import { nextStepLabel } from './components/next-step-label';
import { getUserResilient } from '@/lib/auth/resilient-get-user';
import { fairwayScope } from '@/lib/redesign/flag';
import styles from './crm-shell.module.css';

// ============================================================================
// SIDEBAR TABS + shell contracts
// ============================================================================
// TABS / OUTREACH_SUBTABS / MOBILE_BAR_TABS / MOBILE_MORE_TABS and the
// suppression gate live in ./page-contracts (a page.tsx may only export the
// page component — extra named exports fail next build's page validation).

// Recharts (~100KB gz) backs the Outreach → Analytics sub-tab only. Loading
// it statically put the whole library in the shell's initial bundle even
// though most sessions never open that sub-tab. next/dynamic + ssr:false
// keeps it out of the first paint and off the server render entirely.
// Mirrors the BusinessIntelligenceTab pattern in /golf/admin/page.tsx.
const InsightsDashboard = dynamic(
  () => import('./components/insights/InsightsDashboard').then((m) => ({ default: m.InsightsDashboard })),
  { loading: () => <InsightsDashboardSkeleton />, ssr: false },
);

// Labeled sidebar sections, rendered in this order with an uppercase eyebrow.
const NAV_SECTIONS = [
  { id: 'work', label: 'Work' },
  { id: 'automate', label: 'Automate' },
  { id: 'admin', label: 'Admin' },
] as const;

// ── "Open in Gmail" manual-send ──
// The minimal shape we need from a crm_email_templates row to merge + compose.
type ManualGmailTemplate = {
  id: string;
  name: string;
  subject: string;
  body: string;
  /** crm_email_templates.format — 'html' bodies are sent multipart via the
   *  direct-Gmail path instead of as literal markup in text/plain. */
  format: string | null;
};
// localStorage key for the currently-armed Gmail template (survives reloads).
const MANUAL_GMAIL_TEMPLATE_KEY = 'crm_manual_gmail_template';

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export default function CRMPage() {
  const searchParams = useSearchParams();

  // coaches state removed — using filteredCoaches (client-side) from allCoaches instead
  const [allCoaches, setAllCoaches] = useState<Coach[]>([]);
  const [loading, setLoading] = useState(true);
  // loading is set to false after first fetchAllCoaches completes
  const [error, setError] = useState<string | null>(null);

  // Tab state lives in local React state. URL is kept in sync via
  // history.replaceState so deep links still work, but we don't pay the
  // cost of a router.replace() soft navigation on every tab click.
  //
  // IMPORTANT: useState initializer must NOT read window.location — doing so
  // produced SSR/CSR drift (React error #418) when the URL had `?tab=X`:
  // server rendered 'dashboard', client initial render wanted X. The
  // searchParams sync effect below runs on mount and promotes the URL tab
  // post-hydration, so deep links still work.
  const [activeTab, setActiveTabState] = useState<TabId>('today');
  const [coachView, setCoachViewState] = useState<CoachViewId>('table');

  // Active sub-tab within the merged Outreach panel. Kept in local state and
  // mirrored to the URL via ?outreach= (same history.replaceState pattern as
  // the main tab) so deep links land on the right surface.
  const [outreachSubTab, setOutreachSubTabState] = useState<OutreachSubTabId>('email');
  /** Mirrored to ?inbox=, like ?outreach=. */
  const [inboxSection, setInboxSectionState] = useState<InboxSectionId>('needs');

  const [filters, setFilters] = useState<Filters>({
    status: 'all',
    division: 'all',
    conference: 'all',
    program: 'all',
    priority: 'all',
    search: '',
    followUpDue: false,
    starred: false,
    hasNotes: false,
    noContact30Days: false,
    primaryOnly: false,
    queueStatus: 'all',
    overdueFollowUp: false,
    noNextStep: false,
  });

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [conferences, setConferences] = useState<string[]>([]);
  // Compact "Assignee" scope for the Coaches toolbar. 'all' = no filter,
  // 'unassigned' = assigned_to is null, otherwise an exact assignee-label match.
  // Held in local state only; CoachFilters' contract is unchanged.
  const [assigneeScope, setAssigneeScope] = useState<'all' | 'unassigned' | CrmAssignee>('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  // Mobile "More" sheet (lists the destinations not on the bottom tab bar).
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  // ⌘K / Ctrl+K command palette.
  const [cmdkOpen, setCmdkOpen] = useState(false);

  // Modals & Panels
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  // Holds only the id. `selectedCoach` itself is DERIVED from allCoaches
  // below so every mutation path (single update, bulk update, assignee
  // change, optimistic "contacted" flip) keeps the open detail panel in sync
  // automatically — no path needs its own explicit setSelectedCoach(...) call
  // anymore. CoachDetailPanel hydrates its own heavy/rarely-fetched columns
  // keyed off the id independently (see its `hydratedCoach` state), so
  // swapping the base coach reference here doesn't disturb that.
  const [selectedCoachId, setSelectedCoachId] = useState<string | null>(null);
  // Derived — see the comment on selectedCoachId above. Recomputes only when
  // allCoaches or the selected id actually changes.
  const selectedCoach = useMemo(
    () => allCoaches.find((c) => c.id === selectedCoachId) ?? null,
    [allCoaches, selectedCoachId],
  );
  const [detailPanelOpen, setDetailPanelOpen] = useState(false);
  const [selectedSchool, setSelectedSchool] = useState<string | null>(null);
  const [quickActionsCoach, setQuickActionsCoach] = useState<Coach | null>(null);
  const [scheduleModalCoach, setScheduleModalCoach] = useState<Coach | null>(null);
  const [scheduleModalDate, setScheduleModalDate] = useState<Date | undefined>(undefined);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CRMEvent | null>(null);
  const [editingEvent, setEditingEvent] = useState<CRMEvent | null>(null);
  const [showBulkEmailModal, setShowBulkEmailModal] = useState(false);
  const [bulkEmailCoaches, setBulkEmailCoaches] = useState<Coach[]>([]);
  const [followupRecipients, setFollowupRecipients] = useState<
    Array<{ email: string; name?: string | null; coach_id?: string | null }>
  >([]);

  // Engagement map (coach_id -> CoachEngagement), populated by a one-shot
  // post-load effect. Surfaced as Hot/Warm/Cold pills in CoachTable. Stream B.
  const [engagementMap, setEngagementMap] = useState<Record<string, CoachEngagement>>({});
  const [sequenceEnrollmentMap, setSequenceEnrollmentMap] = useState<Record<string, CoachEnrollmentSummary>>({});

  // ── "Open in Gmail" manual-send ──
  // The operator arms ONE email template; it's then merged per-coach and opened
  // in a Gmail compose window when they click "Gmail" on a row / in the detail
  // panel. The armed template persists across reloads via localStorage (read in
  // an effect, NOT the initializer, to avoid SSR/CSR hydration drift).
  const [activeManualTemplate, setActiveManualTemplate] = useState<ManualGmailTemplate | null>(null);
  const [emailTemplates, setEmailTemplates] = useState<ManualGmailTemplate[]>([]);
  const manualTemplateHydrated = useRef(false);

  // ── Direct Gmail-API send ──
  // When the Workspace service-account env is configured on the server
  // (isGmailSendConfigured), the "Gmail" button SENDS the email straight through
  // the real mailbox (Gmail API) instead of opening a compose tab. Detected once
  // on mount; until it's true the whole flow stays on the compose-link path, so
  // nothing changes for an unconfigured deploy. See crm-gmail-send.ts.
  const [gmailDirectEnabled, setGmailDirectEnabled] = useState(false);
  const [gmailSendStatus, setGmailSendStatus] = useState<{ sentToday: number; dailyCap: number } | null>(null);
  const [gmailBatchSending, setGmailBatchSending] = useState(false);
  // SPF/DKIM/DMARC self-check for the sending domain (fetched once when direct
  // send is configured) — surfaced as an "email auth" indicator in the bar.
  const [domainAuth, setDomainAuth] = useState<DomainAuthResult | null>(null);

  // Google Calendar connection of the signed-in admin; null until known.
  const [calendarConnected, setCalendarConnected] = useState<boolean | null>(null);
  const [eventsVersion, setEventsVersion] = useState(0);
  // What is waiting in the Inbox, for the navigation badge.
  const [inboxCounts, setInboxCounts] = useState<InboxCounts | null>(null);
  const [inboxVersion, setInboxVersion] = useState(0);

  const [supabase] = useState(() => createClient());
  // Starts TRUE. /golf/admin/layout.tsx has already verified the session and
  // the admin role for the request that produced this page, so the first
  // paint is the real shell and the coach/template fetches start at once. It
  // flips to false only on a definitive sign-out (below) — the long-mounted
  // tab case this gate exists for. It used to start false and wait for a
  // second, client-side getUserResilient round trip, which put a
  // "Checking admin session…" spinner in front of every CRM open and delayed
  // the first data request by that round trip; opened in a background tab,
  // that wait did not even begin until the tab was viewed, because React
  // reveals streamed content on the next animation frame and hidden tabs get
  // none (see crm/loading.tsx).
  const [sessionReady, setSessionReady] = useState(true);

  const redirectToLogin = useCallback(() => {
    const returnTo = `${window.location.pathname}${window.location.search}`;
    window.location.assign(`/golf/login?returnTo=${encodeURIComponent(returnTo)}`);
  }, []);

  // The server layouts protect the initial request, but this page can remain
  // mounted for hours. Once its refresh token expires, direct browser queries
  // otherwise continue as `anon` and generate a burst of crm_coaches 42501s.
  // Re-verify in the background without gating the render (the server just
  // did this check for this request), and leave the stale tab as soon as the
  // auth server definitively rejects the session or Supabase reports a
  // sign-out. getUserResilient only returns `user: null` for a real rejection
  // or a missing local session — never for a transiently unreachable auth
  // server — so a network blip no longer bounces a signed-in admin to login.
  useEffect(() => {
    let active = true;

    void getUserResilient(supabase)
      .then(({ user }) => {
        if (!active || user) return;
        setSessionReady(false);
        redirectToLogin();
      })
      .catch(() => {
        // Transient failure of a background re-check. The server-side gate
        // already admitted this request; a 42501 from the first data query
        // (fetchAllCoaches) or a SIGNED_OUT event still redirects.
      });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (!active) return;
      if (event === 'SIGNED_OUT') {
        setSessionReady(false);
        redirectToLogin();
      } else if (session?.user) {
        setSessionReady(true);
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [redirectToLogin, supabase]);

  // ============================================================================
  // TAB NAVIGATION
  // ============================================================================
  // Stable id→tab lookup so the mobile bar / More sheet can resolve a TabId to
  // its label + Icon without re-scanning TABS on every render.
  const tabsById = useMemo(
    () => new Map(TABS.map((t) => [t.id, t] as const)),
    [],
  );

  const setActiveTab = useCallback((tab: TabId) => {
    setActiveTabState(tab);
    // Keep URL in sync for bookmarkability WITHOUT triggering a Next.js
    // soft navigation / server re-eval.
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('tab', tab);
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, '', newUrl);
    }
  }, []);

  // Switch the active Outreach sub-tab and mirror it to ?outreach= so deep
  // links to a specific email surface still work.
  const setOutreachSubTab = useCallback((sub: OutreachSubTabId) => {
    setOutreachSubTabState(sub);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('outreach', sub);
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, '', newUrl);
    }
  }, []);

  const setInboxSection = useCallback((section: InboxSectionId) => {
    setInboxSectionState(section);
    const params = new URLSearchParams(window.location.search);
    params.set('inbox', section);
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
  }, []);

  // Switch the coach view (table / board / conferences) inside the 'list'
  // destination, mirrored to ?view= for deep links.
  const setCoachView = useCallback((view: CoachViewId) => {
    setCoachViewState(view);
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      params.set('view', view);
      const newUrl = `${window.location.pathname}?${params.toString()}`;
      window.history.replaceState(null, '', newUrl);
    }
  }, []);

  // Register the keyboard shortcut once, using a ref so we don't churn
  // listeners on every tab change. Shortcuts bind to STABLE tab ids via a
  // key→id lookup (not array index) so regrouping never re-points a key.
  const activeTabRef = useRef(activeTab);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);

  // Whether any modal/overlay is currently open. The shortcut listener below
  // is registered once (empty-ish dep array) so it reads this via a ref
  // rather than re-subscribing on every modal toggle. Needed because none of
  // these overlays stop keydown propagation for non-Escape/Tab keys
  // (useFocusTrap only intercepts those two) — without this guard, pressing
  // e.g. "3" while a modal is focused silently switches the tab underneath it.
  const anyModalOpenRef = useRef(false);
  useEffect(() => {
    anyModalOpenRef.current =
      showAddModal ||
      showImportModal ||
      detailPanelOpen ||
      !!selectedSchool ||
      !!quickActionsCoach ||
      showScheduleModal ||
      !!selectedEvent ||
      showBulkEmailModal ||
      cmdkOpen ||
      moreSheetOpen;
  }, [
    showAddModal,
    showImportModal,
    detailPanelOpen,
    selectedSchool,
    quickActionsCoach,
    showScheduleModal,
    selectedEvent,
    showBulkEmailModal,
    cmdkOpen,
    moreSheetOpen,
  ]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (anyModalOpenRef.current) return;
      // ⌘C, ⌘S and ⌘1 belong to the browser, not to the tab shortcuts.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Match against each tab's declared shortcut (case-insensitive for the
      // letter shortcut, e.g. "S" for Settings).
      const match = TABS.find((t) => t.shortcut.toLowerCase() === e.key.toLowerCase());
      if (match) {
        setActiveTab(match.id);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTab]);

  // ⌘K / Ctrl+K toggles the command palette globally (works from any field).
  useEffect(() => {
    function handleCmdK(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCmdkOpen((o) => !o);
      }
    }
    window.addEventListener('keydown', handleCmdK);
    return () => window.removeEventListener('keydown', handleCmdK);
  }, []);

  // If searchParams (deep-link) changes to a different tab — e.g. the user
  // uses back/forward — sync local state to match. This does not trigger
  // for the normal setActiveTab path since we only use history.replaceState.
  useEffect(() => {
    const rawTab = searchParams.get('tab');
    // Pre-consolidation ids (?tab=pipeline, ?tab=inbound, …) resolve through
    // the alias map to a live destination + the state that recreates them.
    const alias = rawTab ? LEGACY_TAB_ALIASES[rawTab] : undefined;
    if (alias) {
      if (alias.tab !== activeTabRef.current) setActiveTabState(alias.tab);
      if (alias.view) setCoachViewState(alias.view);
      if (alias.outreach) setOutreachSubTabState(alias.outreach);
      // Canonicalize the address bar so the legacy id doesn't linger.
      if (typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        params.set('tab', alias.tab);
        if (alias.view) params.set('view', alias.view);
        if (alias.outreach) params.set('outreach', alias.outreach);
        window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
      }
    } else {
      const urlTab = rawTab as TabId | null;
      if (urlTab && TABS.some((t) => t.id === urlTab) && urlTab !== activeTabRef.current) {
        setActiveTabState(urlTab);
      }
    }
    // Promote a deep-linked Outreach sub-tab / coach view as well.
    const urlSub = searchParams.get('outreach') as OutreachSubTabId | null;
    if (urlSub && OUTREACH_SUBTABS.some((s) => s.id === urlSub)) {
      setOutreachSubTabState(urlSub);
    }
    const urlInbox = INBOX_SECTIONS.find((s) => s.id === searchParams.get('inbox'));
    if (urlInbox) setInboxSectionState(urlInbox.id);
    const urlView = searchParams.get('view') as CoachViewId | null;
    if (urlView && COACH_VIEWS.some((v) => v.id === urlView)) {
      setCoachViewState(urlView);
    }
  }, [searchParams]);

  // ============================================================================
  // DATA FETCHING
  // ============================================================================
  // Narrowed column list for the list/pipeline/conferences/dashboard views.
  // Heavy/rarely-used columns (internal_comments, highlight_color,
  // best_contact_method, best_contact_time, budget_range, timezone, source,
  // archived_*, created_by, athletics_url) are dropped from the list payload
  // and fetched on-demand by CoachDetailPanel / BulkEmailModal on open.
  //
  // Columns kept because they're used by: CoachTable, filteredCoaches,
  // stats, CSV export, CoachDetailPanel (via prop), BulkEmailModal (via prop).
  const CRM_COACHES_LIST_COLUMNS = [
    'id',
    'name',
    'title',
    'email',
    'phone',
    'school',
    'conference',
    'division',
    'program',
    'status',
    'priority',
    'is_starred',
    'notes',
    'tags',
    'team_size',
    'current_software',
    'decision_timeline',
    'pain_points',
    'last_contacted_at',
    'next_follow_up_at',
    'email_status',
    'last_email_event_type',
    'last_email_event_at',
    'role_level',
    'is_primary_contact',
    'assigned_to',
    'created_at',
    'updated_at',
  ].join(', ');

  const fetchAllCoaches = useCallback(async () => {
    if (!sessionReady) return;
    try {
      // Paginate: PostgREST caps a single response at 1000 rows, so the old
      // unbounded .select() silently returned only the first 1000 of ~2,300
      // coaches (and the lowest-priority cold leads at that), making every
      // count/funnel/list wrong. fetchAllRowsResult pages through all rows.
      // A final .order('id') tiebreaker keeps pagination deterministic.
      const { data, error: coachesError } = await fetchAllRowsResult((from, to) =>
        supabase
          .from('crm_coaches')
          .select(CRM_COACHES_LIST_COLUMNS)
          // Hide archived rows from the main list. NULL-safe: legacy rows with
          // is_archived = NULL must still appear, so we match NULL OR false
          // explicitly. (Do NOT use .neq('is_archived', true) — Postgres
          // three-valued logic evaluates NULL <> true as UNKNOWN and would
          // wrongly drop the NULL rows.)
          .or('is_archived.is.null,is_archived.eq.false')
          .order('is_starred', { ascending: false })
          .order('priority', { ascending: false })
          .order('updated_at', { ascending: false })
          .order('id', { ascending: true })
          .range(from, to));
      if (coachesError) {
        if (coachesError.code === '42501' || /permission denied|jwt/i.test(coachesError.message)) {
          redirectToLogin();
          return;
        }
        throw new Error(coachesError.message);
      }
      // Precompute a lowercased search blob once at fetch time so we don't
      // call toLowerCase() 4x per row per keystroke in filteredCoaches.
      // The dropped columns (internal_comments, highlight_color, etc.) are
      // filled with nulls / defaults so callers still match the Coach shape.
      const rows = (data || []) as Partial<Coach>[];
      const coachData: Array<Coach & { _searchBlob: string }> = rows.map(c => ({
        // fields we fetched
        id: c.id!,
        name: c.name ?? '',
        title: c.title ?? null,
        email: c.email ?? null,
        phone: c.phone ?? null,
        school: c.school ?? '',
        conference: c.conference ?? '',
        division: (c.division ?? 'D3') as Coach['division'],
        program: (c.program ?? 'mens') as Coach['program'],
        status: (c.status ?? 'new_lead') as Coach['status'],
        priority: c.priority ?? 0,
        is_starred: c.is_starred ?? false,
        notes: c.notes ?? null,
        tags: c.tags ?? null,
        team_size: c.team_size ?? null,
        current_software: c.current_software ?? null,
        decision_timeline: c.decision_timeline ?? null,
        pain_points: c.pain_points ?? null,
        last_contacted_at: c.last_contacted_at ?? null,
        next_follow_up_at: c.next_follow_up_at ?? null,
        email_status: (c.email_status ?? 'unknown') as Coach['email_status'],
        last_email_event_type: c.last_email_event_type ?? null,
        last_email_event_at: c.last_email_event_at ?? null,
        created_at: c.created_at ?? '',
        updated_at: c.updated_at ?? '',
        // fields we deliberately didn't fetch — null/default them.
        // CoachDetailPanel and BulkEmailModal lazy-load these when needed.
        highlight_color: null,
        internal_comments: null,
        budget_range: null,
        best_contact_method: null,
        best_contact_time: null,
        timezone: null,
        source: null,
        is_archived: false,
        archived_at: null,
        archived_by: null,
        athletics_url: null,
        role_level: c.role_level ?? null,
        is_primary_contact: c.is_primary_contact ?? false,
        assigned_to: c.assigned_to ?? null,
        _searchBlob: `${c.name ?? ''} ${c.school ?? ''} ${c.email ?? ''} ${c.conference ?? ''}`.toLowerCase(),
      }));
      setAllCoaches(coachData);
      const uniqueConferences = [...new Set(coachData.map(c => c.conference))].sort();
      setConferences(uniqueConferences);
    } catch (err) {
      console.error('Failed to fetch all coaches:', describeError(err));
      toast.error('Failed to load coaches', err instanceof Error ? err.message : 'Please refresh and try again.');
      // Populate the dedicated full-page error screen (below) — previously
      // only the toast fired, so a failed initial load rendered `allCoaches`
      // as an empty [] indistinguishable from a genuinely empty CRM.
      setError(err instanceof Error ? err.message : 'Failed to load coaches');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'fetch-all-coaches', sport: 'golf' },
        'medium'
      );
    } finally {
      setLoading(false);
    }
    // CRM_COACHES_LIST_COLUMNS is a stable string literal.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [redirectToLogin, sessionReady, supabase]);

  // Client-side filtering from allCoaches — eliminates server round-trips on every keystroke
  // and fixes the search bar flicker/reset bug caused by the fetch→re-render→state-reset loop.
  // Single-pass loop over allCoaches to avoid 10 intermediate array allocations per recompute.
  const filteredCoaches = useMemo(() => {
    const now = new Date().toISOString();
    // Shared with the overdueFollowUp filter below so it agrees with
    // nextStepLabel()'s calendar-day-granular "overdue" tone (the same
    // source of truth the CoachTable "Next step" badge uses) — computed once
    // per recompute, not once per coach.
    const nowDate = new Date();
    const thirtyDaysAgo = new Date();
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
    const cutoff = thirtyDaysAgo.toISOString();

    const q = filters.search ? filters.search.toLowerCase() : null;
    const priorityNum = filters.priority !== 'all' ? parseInt(filters.priority) : null;
    const hasStatus = filters.status !== 'all';
    const hasDivision = filters.division !== 'all';
    const hasConference = filters.conference !== 'all';
    const hasProgram = filters.program !== 'all';

    const result: Coach[] = [];
    for (const c of allCoaches) {
      if (assigneeScope !== 'all') {
        if (assigneeScope === 'unassigned') {
          if (c.assigned_to != null) continue;
        } else if (c.assigned_to !== assigneeScope) {
          continue;
        }
      }
      if (hasStatus && c.status !== filters.status) continue;
      if (hasDivision && c.division !== filters.division) continue;
      if (hasConference && c.conference !== filters.conference) continue;
      if (hasProgram && c.program !== filters.program) continue;
      if (priorityNum !== null && c.priority !== priorityNum) continue;
      if (q) {
        const blob = (c as Coach & { _searchBlob?: string })._searchBlob;
        if (blob !== undefined) {
          if (!blob.includes(q)) continue;
        } else if (
          !(
            c.name?.toLowerCase().includes(q) ||
            c.school?.toLowerCase().includes(q) ||
            c.email?.toLowerCase().includes(q) ||
            c.conference?.toLowerCase().includes(q)
          )
        ) {
          continue;
        }
      }
      if (filters.followUpDue && !(c.next_follow_up_at && c.next_follow_up_at <= now)) continue;
      if (filters.starred && !c.is_starred) continue;
      if (filters.hasNotes && !c.notes) continue;
      if (filters.noContact30Days && c.last_contacted_at && c.last_contacted_at >= cutoff) continue;
      if (filters.primaryOnly && !c.is_primary_contact) continue;
      // Overdue follow-up: same day-granularity "overdue" tone as the
      // Next-step badge (nextStepLabel) — previously this used a raw
      // millisecond comparison while the badge used calendar-day comparison,
      // so a coach due earlier "today" could show the overdue-red badge
      // while being excluded here (or the reverse), depending on time of day.
      if (filters.overdueFollowUp && nextStepLabel(c.next_follow_up_at, nowDate).tone !== 'overdue') continue;
      // No next step: an actively-worked coach (contacted/engaged/proposal)
      // with no follow-up scheduled at all — the gap this column surfaces.
      if (filters.noNextStep && !(['contacted', 'engaged', 'proposal'].includes(c.status) && !c.next_follow_up_at)) continue;
      if (filters.queueStatus && filters.queueStatus !== 'all') {
        const enr = sequenceEnrollmentMap[c.id];
        if (filters.queueStatus === 'queued' && !(enr && enr.status === 'active' && (enr.current_step ?? 0) === 0)) continue;
        if (filters.queueStatus === 'sent' && !(enr && enr.status === 'active' && (enr.current_step ?? 0) >= 1)) continue;
        if (filters.queueStatus === 'done' && !(enr && enr.status === 'completed')) continue;
      }
      result.push(c);
    }

    // Sort: starred first, then by priority desc, then by updated_at desc
    result.sort((a, b) => {
      if (a.is_starred !== b.is_starred) return a.is_starred ? -1 : 1;
      if (a.priority !== b.priority) return b.priority - a.priority;
      return (b.updated_at || '').localeCompare(a.updated_at || '');
    });

    return result;
  }, [allCoaches, filters, sequenceEnrollmentMap, assigneeScope]);

  useEffect(() => { fetchAllCoaches(); }, [fetchAllCoaches]);

  // After coaches load, fetch their engagement scores from the
  // crm_coach_engagement materialized view. One round-trip per coach-list
  // load — refreshed in the background by /api/cron/refresh-engagement.
  // Stream B owns this block; Stream C edits a different region (sidebar).
  useEffect(() => {
    if (!allCoaches.length) {
      setEngagementMap({});
      return;
    }
    let cancelled = false;
    const ids = allCoaches.map((c) => c.id);
    getCoachEngagement(ids)
      .then((map) => {
        if (!cancelled) setEngagementMap(map);
      })
      .catch((err) => {
        // Non-fatal: badges fall back to "—" placeholder when the map is empty.
        console.warn('[crm] engagement fetch failed:', describeError(err));
        logError(
          err instanceof Error ? err : new Error(String(err)),
          { component: 'CRMPage', action: 'fetch-coach-engagement', sport: 'golf' },
          'medium'
        );
      });
    return () => {
      cancelled = true;
    };
  }, [allCoaches]);

  // Per-coach sequence enrollment status -> the "Queued / Step N / Done" badge on
  // the Coaches + Conferences lists, so teammates working the list by hand don't
  // double-touch anyone. Mirrors the engagement fetch above.
  useEffect(() => {
    if (!allCoaches.length) {
      setSequenceEnrollmentMap({});
      return;
    }
    let cancelled = false;
    const ids = allCoaches.map((c) => c.id);
    getCoachSequenceEnrollmentStatuses(ids)
      .then((map) => {
        if (!cancelled) setSequenceEnrollmentMap(map);
      })
      .catch((err) => {
        console.warn('[crm] enrollment fetch failed:', describeError(err));
        logError(
          err instanceof Error ? err : new Error(String(err)),
          { component: 'CRMPage', action: 'fetch-coach-sequence-enrollment', sport: 'golf' },
          'medium'
        );
      });
    return () => {
      cancelled = true;
    };
  }, [allCoaches]);

  // ── "Open in Gmail": hydrate the armed template from localStorage on mount ──
  // Read in an effect (not the useState initializer) so server + first client
  // render agree; the ref guards the persist effect below from clobbering
  // localStorage with `null` before this hydration runs.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(MANUAL_GMAIL_TEMPLATE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<ManualGmailTemplate>;
        if (parsed && parsed.id && typeof parsed.subject === 'string' && typeof parsed.body === 'string') {
          setActiveManualTemplate({
            id: parsed.id,
            name: parsed.name ?? 'Template',
            subject: parsed.subject,
            body: parsed.body,
            format: parsed.format ?? null,
          });
        }
      }
    } catch {
      /* corrupt / unavailable storage — start unarmed */
    }
    manualTemplateHydrated.current = true;
  }, []);

  // Persist the armed template whenever it changes (after hydration).
  useEffect(() => {
    if (!manualTemplateHydrated.current) return;
    try {
      if (activeManualTemplate) {
        window.localStorage.setItem(MANUAL_GMAIL_TEMPLATE_KEY, JSON.stringify(activeManualTemplate));
      } else {
        window.localStorage.removeItem(MANUAL_GMAIL_TEMPLATE_KEY);
      }
    } catch {
      /* storage unavailable — non-fatal, template just won't persist */
    }
  }, [activeManualTemplate]);

  // Fetch the email templates once (id/name/subject/body) for the Gmail-template
  // selector. Reuses the page's supabase client. text + html formats both work
  // for a Gmail compose body (the body is plain text either way).
  useEffect(() => {
    if (!sessionReady) return;
    let cancelled = false;
    (async () => {
      const { data, error: tplError } = await supabase
        .from('crm_email_templates')
        .select('id, name, subject, body, format')
        .order('name', { ascending: true });
      if (cancelled) return;
      if (tplError) {
        console.warn('[crm] email template fetch failed:', tplError.message);
        logError(
          new Error(tplError.message),
          { component: 'CRMPage', action: 'fetch-email-templates', sport: 'golf' },
          'medium'
        );
        return;
      }
      const rows = (data ?? []) as Array<{ id: string; name: string | null; subject: string | null; body: string | null; format: string | null }>;
      setEmailTemplates(
        rows.map((t) => ({
          id: t.id,
          name: t.name ?? 'Untitled template',
          subject: t.subject ?? '',
          body: t.body ?? '',
          format: t.format ?? null,
        })),
      );
    })();
    return () => { cancelled = true; };
  }, [sessionReady, supabase]);

  // Keep the armed template in sync with the latest DB content. The armed copy is
  // hydrated from localStorage (and may be stale if the template was edited after
  // arming, now that templates are editable in the Template Manager). When the
  // fresh list loads, refresh the armed template's subject/body/name by id so
  // "Open in Gmail" always composes from the current template. The equality guard
  // prevents a render loop.
  useEffect(() => {
    if (!activeManualTemplate || emailTemplates.length === 0) return;
    const fresh = emailTemplates.find((t) => t.id === activeManualTemplate.id);
    if (!fresh) return; // template deleted — keep the last-known copy usable
    if (
      fresh.subject !== activeManualTemplate.subject ||
      fresh.body !== activeManualTemplate.body ||
      fresh.name !== activeManualTemplate.name ||
      fresh.format !== activeManualTemplate.format
    ) {
      setActiveManualTemplate(fresh);
    }
  }, [emailTemplates, activeManualTemplate]);

  // Detect once whether direct Gmail-API send is configured on the server. When
  // false (default), the "Gmail" surfaces keep the compose-link behavior. When
  // configured, also run the SPF/DKIM/DMARC self-check so the bar can warn if
  // the sending domain isn't authenticated (the #1 deliverability miss).
  useEffect(() => {
    if (!sessionReady) return;
    let cancelled = false;
    getGmailSendStatus()
      .then((r) => {
        if (cancelled) return;
        setGmailDirectEnabled(r.configured);
        if (r.configured && typeof r.sentToday === 'number' && typeof r.dailyCap === 'number') {
          setGmailSendStatus({ sentToday: r.sentToday, dailyCap: r.dailyCap });
        }
        if (r.configured) {
          getDomainAuthStatus()
            .then((d) => { if (!cancelled && d.checked && d.result) setDomainAuth(d.result); })
            .catch((err) => {
              logError(
                err instanceof Error ? err : new Error(String(err)),
                { component: 'CRMPage', action: 'fetch-domain-auth-status', sport: 'golf' },
                'medium'
              );
            });
        }
      })
      .catch((err) => {
        logError(
          err instanceof Error ? err : new Error(String(err)),
          { component: 'CRMPage', action: 'fetch-gmail-send-status', sport: 'golf' },
          'medium'
        );
      });
    return () => { cancelled = true; };
  }, [sessionReady]);

  // Inbox badge: loaded once, then again when the Inbox is opened, left or acted on.
  const inboxOpen = activeTab === 'inbox';
  const refreshInboxCounts = useCallback(() => {
    getInboxCounts().then(setInboxCounts).catch(() => {
      // Logged by the action. No badge is better than a wrong one.
      setInboxCounts(null);
    });
  }, []);
  useEffect(() => {
    if (sessionReady) refreshInboxCounts();
  }, [sessionReady, inboxOpen, refreshInboxCounts]);
  // A call or email logged in the coach panel answers someone on these lists.
  const refreshInboxBehindPanel = () => {
    if (activeTab !== 'inbox' && activeTab !== 'today') return;
    refreshInboxCounts();
    setInboxVersion((n) => n + 1);
  };

  useEffect(() => {
    if (!sessionReady || activeTab !== 'calendar') return;
    let cancelled = false;
    getCalendarConnection()
      .then((c) => { if (!cancelled) setCalendarConnected(c.connected); })
      .catch(() => { /* logged by the action; the button stays available */ });
    return () => { cancelled = true; };
  }, [sessionReady, activeTab]);

  // Google returns here with ?gcal_connected=true or ?gcal_error=<code>.
  const calendarReturnHandled = useRef(false);
  useEffect(() => {
    const failed = searchParams.get('gcal_error');
    if (calendarReturnHandled.current || (!failed && !searchParams.get('gcal_connected'))) return;
    calendarReturnHandled.current = true;
    const params = new URLSearchParams(window.location.search);
    params.delete('gcal_error');
    params.delete('gcal_connected');
    window.history.replaceState(null, '', `${window.location.pathname}?${params.toString()}`);
    setActiveTab('calendar');
    if (failed) {
      toast.error('Google Calendar', googleConnectErrorMessage(failed));
      return;
    }
    setCalendarConnected(true);
    toast.success('Google Calendar connected');
    pushPendingEventsToGoogle().then(
      ({ failed: refused }) => {
        if (refused > 0) toast.error('Google Calendar', `${refused} upcoming event${refused === 1 ? '' : 's'} could not be sent.`);
      },
      (err) => toast.error('Google Calendar', err instanceof Error ? err.message : 'Upcoming events were not sent.'),
    );
  }, [searchParams, setActiveTab]);

  const handleConnectGoogle = useCallback(() => {
    connectGoogleCalendar().catch((err) => {
      toast.error('Google Calendar', err instanceof Error ? err.message : 'Please try again.');
    });
  }, []);

  // ============================================================================
  // ACTIONS
  // ============================================================================
  const updateCoach = async (coachId: string, updates: Partial<Coach>) => {
    let finalUpdates = updates.status
      ? { ...updates, updated_at: new Date().toISOString() }
      : updates;

    // Auto follow-up: if status changed and new status has an auto follow-up rule, set next_follow_up_at
    if (updates.status && !updates.next_follow_up_at) {
      const followUpDays = AUTO_FOLLOWUP_DAYS[updates.status];
      if (followUpDays) {
        const followUpDate = new Date();
        followUpDate.setDate(followUpDate.getDate() + followUpDays);
        finalUpdates = { ...finalUpdates, next_follow_up_at: followUpDate.toISOString() };
      }
    }

    try {
      // `assigned_to` lives on the Coach type (lane A) but isn't in the
      // generated crm_coaches Update type until its migration regenerates the
      // DB types; these paths never set it, so strip it for the typed update.
      const { error: updateError } = await supabase
        .from('crm_coaches')
        .update(finalUpdates as Omit<Partial<Coach>, 'assigned_to'>)
        .eq('id', coachId);
      if (updateError) throw updateError;
      setAllCoaches(prev => prev.map(c => {
        if (c.id !== coachId) return c;
        const merged = { ...c, ...finalUpdates } as Coach & { _searchBlob?: string };
        // If a searchable field changed, recompute the search blob
        if (
          'name' in finalUpdates ||
          'school' in finalUpdates ||
          'email' in finalUpdates ||
          'conference' in finalUpdates
        ) {
          merged._searchBlob =
            `${merged.name ?? ''} ${merged.school ?? ''} ${merged.email ?? ''} ${merged.conference ?? ''}`.toLowerCase();
        }
        return merged;
      }));
      // selectedCoach is DERIVED from allCoaches (see selectedCoachId above),
      // so the setAllCoaches call above already keeps an open detail panel
      // in sync — no separate setSelectedCoach(...) needed here.
    } catch (err) {
      console.error('Failed to update coach:', describeError(err));
      toast.error('Failed to update coach', err instanceof Error ? err.message : 'Please try again.');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'update-coach', sport: 'golf', coachId },
        'high'
      );
      fetchAllCoaches();
    }
  };

  const bulkUpdateCoaches = async (ids: string[], updates: Partial<Coach>) => {
    let finalUpdates = updates.status
      ? { ...updates, updated_at: new Date().toISOString() }
      : updates;

    // Same auto-follow-up rule as the single-coach path (updateCoach above) —
    // without this, bulk-promoting via Pipeline's "Research Top N" silently
    // skipped next_follow_up_at while the identical status change via
    // drag-and-drop (single-coach path) set it.
    if (updates.status && !updates.next_follow_up_at) {
      const followUpDays = AUTO_FOLLOWUP_DAYS[updates.status];
      if (followUpDays) {
        const followUpDate = new Date();
        followUpDate.setDate(followUpDate.getDate() + followUpDays);
        finalUpdates = { ...finalUpdates, next_follow_up_at: followUpDate.toISOString() };
      }
    }

    try {
      for (const batch of chunkIds(ids)) {
        const { error: updateError } = await supabase
          .from('crm_coaches')
          .update(finalUpdates as Omit<Partial<Coach>, 'assigned_to'>)
          .in('id', batch);
        if (updateError) throw updateError;
      }
      const idSet = new Set(ids);
      const touchesSearchable =
        'name' in finalUpdates ||
        'school' in finalUpdates ||
        'email' in finalUpdates ||
        'conference' in finalUpdates;
      setAllCoaches(prev => prev.map(c => {
        if (!idSet.has(c.id)) return c;
        const merged = { ...c, ...finalUpdates } as Coach & { _searchBlob?: string };
        if (touchesSearchable) {
          merged._searchBlob =
            `${merged.name ?? ''} ${merged.school ?? ''} ${merged.email ?? ''} ${merged.conference ?? ''}`.toLowerCase();
        }
        return merged;
      }));
    } catch (err) {
      console.error('Failed to bulk update:', describeError(err));
      toast.error('Failed to update coaches', err instanceof Error ? err.message : 'Please try again.');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'bulk-update-coaches', sport: 'golf', coachIds: ids },
        'high'
      );
      fetchAllCoaches();
    }
  };

  const toggleStar = useCallback(async (coachId: string, currentStarred: boolean) => {
    await updateCoach(coachId, { is_starred: !currentStarred });
    // updateCoach captures current state via closures but its signature is
    // stable; intentionally omitting from deps for a stable function ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleCoachClick = useCallback((coach: Coach) => {
    setSelectedSchool(null);
    setSelectedCoachId(coach.id);
    setDetailPanelOpen(true);
  }, []);
  // One side panel at a time: a school replaces the coach it was opened from.
  const handleSchoolClick = useCallback((school: string) => {
    setDetailPanelOpen(false);
    setSelectedCoachId(null);
    setSelectedSchool(school);
  }, []);

  // Stable handlers for list/pipeline/conferences views — avoid creating
  // new function refs on every CRMPage render (which would defeat the
  // React.memo on CoachTableRow).
  const handleStatusChange = useCallback((id: string, status: CoachStatus) => {
    updateCoach(id, { status });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const handleLogContact = useCallback((coach: Coach) => {
    setQuickActionsCoach(coach);
  }, []);

  // ── "Open in Gmail" ──
  // Merge the armed template for this coach, open a pre-filled Gmail compose
  // window, then optimistically log the touch (last_contacted_at = now; promote
  // new_lead → contacted) and fire the server-side log so the contact-log row +
  // 7-day cap stay consistent with the automated batch.
  // Build the Gmail compose URL (subject + body merged from the armed template).
  // Returned as a real URL so the Gmail action can be a true <a href> — a link
  // navigates reliably even under browser automation (e.g. Claude for Chrome),
  // whereas a programmatic window.open() is dropped/blanked by the popup blocker
  // when the click isn't a trusted user gesture, so the personalized params
  // never reach the compose tab.
  const getGmailHref = useCallback((coach: Coach): string | null => {
    if (!activeManualTemplate || !coach.email) return null;
    // Never build a send link for a suppressed coach — this compose-tab path
    // is the only currently-reachable Gmail send channel (direct-send is
    // inert until GMAIL_SA_* env is configured), so it needs the same
    // email_status gate that already protects the direct-send path.
    if (isSuppressedEmailStatus(coach.email_status)) return null;
    const subject = mergeTemplate(activeManualTemplate.subject, coach);
    let body = mergeTemplate(activeManualTemplate.body, coach);
    // {unsubscribe_url} is a SERVER_TOKEN resolved only inside server-side
    // send paths (applyUnsubTag) — this client-side compose path has no
    // server round-trip to resolve a real per-coach link, so leaving it
    // would put the literal "{unsubscribe_url}" text in a real inbox.
    body = body.replace(/\{unsubscribe_url\}/g, 'Reply STOP to unsubscribe');
    // html-format templates must not be dumped as raw markup into Gmail's
    // body= param — mirrors toSendParts()'s isHtml check in crm-gmail-send.ts
    // (the direct-send path), which already guards against this bug for the
    // other channel.
    const isHtml = activeManualTemplate.format === 'html' || /^\s*(<!DOCTYPE|<html)/i.test(body);
    if (isHtml) body = htmlToText(body);
    return buildGmailComposeUrl({ to: coach.email, subject, body });
  }, [activeManualTemplate]);

  // Optimistically mark a coach contacted locally (last_contacted_at = now;
  // promote new_lead → contacted) in the list. selectedCoach (the open detail
  // panel) is DERIVED from allCoaches, so updating the list here is
  // sufficient to keep it in sync too. Shared by the compose-log path and the
  // direct-send path so the UI updates identically whichever channel fired.
  const markCoachContactedLocally = useCallback((coachId: string) => {
    const nowIso = new Date().toISOString();
    const apply = (c: Coach): Coach => ({
      ...c,
      last_contacted_at: nowIso,
      updated_at: nowIso,
      status: c.status === 'new_lead' ? ('contacted' as Coach['status']) : c.status,
    });
    setAllCoaches((prev) => prev.map((c) => (c.id === coachId ? apply(c) : c)));
  }, []);

  // Direct send: push the merged email straight through the Workspace mailbox
  // (Gmail API) — no compose tab. Optimistic flip on success; toast either way.
  // Only reachable when gmailDirectEnabled (server has the service-account env).
  const sendViaGmail = useCallback(async (coach: Coach) => {
    if (!activeManualTemplate) { toast('Arm a Gmail template first'); return; }
    if (!coach.email) { toast('No email on file'); return; }
    if (isSuppressedEmailStatus(coach.email_status)) {
      toast.error(`${coach.name}'s email is ${coach.email_status} — send blocked`);
      return;
    }
    const subject = mergeTemplate(activeManualTemplate.subject, coach);
    const body = mergeTemplate(activeManualTemplate.body, coach);
    const tid = toast.loading(`Sending to ${coach.name}…`);
    try {
      const res = await sendCoachViaGmail({
        coach_id: coach.id,
        subject,
        body,
        format: activeManualTemplate.format ?? null,
        template_id: activeManualTemplate.id,
      });
      toast.dismiss(tid);
      if (res.ok) {
        markCoachContactedLocally(coach.id);
        toast.success(`Sent to ${coach.name} — marked contacted`);
      } else {
        toast.error(res.error ?? 'Gmail send failed');
        logError(
          new Error(res.error ?? 'Gmail send failed'),
          { component: 'CRMPage', action: 'send-coach-via-gmail', sport: 'golf', coachId: coach.id },
          'high'
        );
      }
    } catch (err) {
      toast.dismiss(tid);
      toast.error(err instanceof Error ? err.message : 'Gmail send failed');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'send-coach-via-gmail', sport: 'golf', coachId: coach.id },
        'high'
      );
    }
  }, [activeManualTemplate, markCoachContactedLocally]);

  // Log a Gmail touch (contact-log + optimistic status flip + toast). In
  // compose mode the <a href> opens the compose tab and this just logs; in
  // direct mode the surfaces render buttons and this SENDS via the Gmail API.
  const logGmailTouch = useCallback((coach: Coach) => {
    if (!activeManualTemplate || !coach.email) return;
    if (isSuppressedEmailStatus(coach.email_status)) {
      toast.error(`${coach.name}'s email is ${coach.email_status} — send blocked`);
      return;
    }
    if (gmailDirectEnabled) { void sendViaGmail(coach); return; }
    const subject = mergeTemplate(activeManualTemplate.subject, coach);
    logManualGmailTouch({ coach_id: coach.id, subject }).catch((err) => {
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'log-manual-gmail-touch', sport: 'golf', coachId: coach.id },
        'medium'
      );
    });
    markCoachContactedLocally(coach.id);
    toast.success(`Opened Gmail for ${coach.name} — logged as contacted`);
  }, [activeManualTemplate, gmailDirectEnabled, sendViaGmail, markCoachContactedLocally]);

  // Button fallback for surfaces still using a <button> (CoachTable menu /
  // detail panel). Direct mode → send; compose mode → window.open + log.
  const openInGmail = useCallback((coach: Coach) => {
    if (!activeManualTemplate) { toast('Arm a Gmail template first'); return; }
    if (!coach.email) { toast('No email on file'); return; }
    if (gmailDirectEnabled) { void sendViaGmail(coach); return; }
    const href = getGmailHref(coach);
    if (href) window.open(href, '_blank', 'noopener');
    logGmailTouch(coach);
  }, [activeManualTemplate, gmailDirectEnabled, sendViaGmail, getGmailHref, logGmailTouch]);

  // ── Assignee labels ──
  // Set (or clear) the manual work-division label on a coach. Optimistic local
  // update; the server action persists assigned_to + the frequency cap still
  // owns double-touch prevention. On failure we re-fetch to resync truth.
  const handleSetAssignee = useCallback(
    async (coachId: string, assignee: CrmAssignee | null) => {
      // selectedCoach is DERIVED from allCoaches (see selectedCoachId above),
      // so updating the list here also keeps an open detail panel in sync —
      // no separate setSelectedCoach(...) call needed.
      setAllCoaches((prev) =>
        prev.map((c) => (c.id === coachId ? { ...c, assigned_to: assignee } : c)),
      );
      const { ok } = await setCoachAssignee({ coach_id: coachId, assignee });
      if (!ok) {
        toast.error('Failed to update assignee');
        logError(
          new Error('Failed to update coach assignee'),
          { component: 'CRMPage', action: 'set-coach-assignee', sport: 'golf', coachId },
          'high'
        );
        fetchAllCoaches();
      }
    },
    [fetchAllCoaches],
  );

  const handleSendFollowup = (
    recipients: Array<{ email: string; name?: string | null; coach_id?: string | null }>,
  ) => {
    if (recipients.length === 0) return;
    // Hydrate any matching CRM coach rows so merge-tag data is available.
    const matched: Coach[] = [];
    const seen = new Set<string>();
    for (const r of recipients) {
      const hit =
        (r.coach_id && allCoaches.find(c => c.id === r.coach_id)) ||
        (r.email && allCoaches.find(c => c.email?.toLowerCase() === r.email.toLowerCase())) ||
        null;
      if (hit && !seen.has(hit.id)) {
        seen.add(hit.id);
        matched.push(hit);
      }
    }
    setBulkEmailCoaches(matched);
    setFollowupRecipients(recipients);
    setShowBulkEmailModal(true);
  };

  const handleBulkAction = async (action: string, value?: unknown) => {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    if (action === 'email') {
      const selected = allCoaches.filter(c => ids.includes(c.id));
      setBulkEmailCoaches(selected);
      setShowBulkEmailModal(true);
      return;
    }

    try {
      if (action === 'status') await bulkUpdateCoaches(ids, { status: value as CoachStatus });
      else if (action === 'priority') await bulkUpdateCoaches(ids, { priority: value as number });
      else if (action === 'star') await bulkUpdateCoaches(ids, { is_starred: true });
      else if (action === 'unstar') await bulkUpdateCoaches(ids, { is_starred: false });
      else if (action === 'delete') {
        // Soft archive (recoverable) instead of a hard delete. Admin-only
        // surface (behind admin/layout.tsx role check), so window.confirm is
        // acceptable here — no demo accounts reach this code path.
        const confirmed = window.confirm(
          `Archive ${ids.length} selected coach${ids.length === 1 ? '' : 'es'}? ` +
            `This hides them from the list but does NOT permanently delete them — ` +
            `archived coaches can be recovered.`,
        );
        if (!confirmed) return;
        for (const batch of chunkIds(ids)) {
          const { error: archiveError } = await supabase
            .from('crm_coaches')
            .update({ is_archived: true, archived_at: new Date().toISOString() })
            .in('id', batch);
          if (archiveError) {
            // Earlier batches are already archived, so the list must show that.
            void fetchAllCoaches();
            throw archiveError;
          }
        }
        fetchAllCoaches();
      }
      setSelectedIds(new Set());
    } catch (err) {
      console.error('Bulk action failed:', describeError(err));
      toast.error('Bulk action failed', err instanceof Error ? err.message : 'Please try again.');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'bulk-action', sport: 'golf', bulkAction: action, coachIds: ids },
        'high'
      );
    }
  };

  const exportToCSV = () => {
    const headers = ['Name', 'Email', 'School', 'Conference', 'Division', 'Program', 'Status', 'Priority', 'Starred', 'Last Contact', 'Notes'];
    const rows = filteredCoaches.map((c: Coach) => [
      c.name, c.email || '', c.school, c.conference, c.division, c.program,
      STATUS_CONFIG[c.status]?.label || c.status,
      PRIORITY_CONFIG[c.priority]?.label || 'Normal',
      c.is_starred ? 'Yes' : 'No',
      c.last_contacted_at || '',
      c.notes || '',
    ]);
    // buildCsv, not hand-rolled quoting. These fields come from the bulk CSV
    // importer (externally scraped coach lists), so a name or notes value can
    // legitimately begin with `=` — which Excel/Sheets evaluate as a FORMULA
    // even inside quotes, because quoting is stripped before interpretation
    // (CWE-1236, security scan finding F15). The previous version also doubled
    // embedded quotes on `notes` ALONE, so a `"` in any other field silently
    // terminated it early and shifted every following column.
    const csvContent = buildCsv(headers, rows);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = `golfhelm-crm-${new Date().toISOString().split('T')[0]}.csv`;
    link.click();
  };

  const refreshData = () => { fetchAllCoaches(); };
  // An event was saved, completed or deleted: reload the schedule as well, or
  // the calendar keeps showing the old one until its month changes.
  const refreshEvents = () => {
    fetchAllCoaches();
    setEventsVersion((v) => v + 1);
  };

  // Paced batch send via Gmail (head/primary decision-maker, one-per-school,
  // capped server-side). Confirmed first because it sends several real cold
  // emails at once. Defined after refreshData so it can resync on success.
  const sendBatchViaGmail = useCallback(async () => {
    if (!activeManualTemplate) { toast('Arm a Gmail template first'); return; }
    if (gmailBatchSending) return;
    const n = 10;
    if (typeof window !== 'undefined' &&
        !window.confirm(`Send the next ${n} cold emails via Gmail (one per school, head/primary contact)? This sends real emails immediately.`)) {
      return;
    }
    setGmailBatchSending(true);
    const tid = toast.loading(`Sending up to ${n} via Gmail…`);
    try {
      const res = await sendNextBatchViaGmail({ limit: n, templateId: activeManualTemplate.id });
      toast.dismiss(tid);
      if (!res.ok) {
        toast.error(res.error ?? 'Batch send failed');
        logError(
          new Error(res.error ?? 'Batch send failed'),
          { component: 'CRMPage', action: 'send-batch-via-gmail', sport: 'golf' },
          'high'
        );
      } else if (res.capped && res.sent === 0) {
        toast('Daily Gmail send cap reached — try again tomorrow');
      } else {
        toast.success(
          `Sent ${res.sent}${res.skipped ? `, skipped ${res.skipped}` : ''}${res.failed ? `, ${res.failed} failed` : ''}`,
        );
        fetchAllCoaches(); // resync truth after server-side sends
        // Refresh the sent-today counter shown in the template bar.
        getGmailSendStatus()
          .then((r) => {
            if (r.configured && typeof r.sentToday === 'number' && typeof r.dailyCap === 'number') {
              setGmailSendStatus({ sentToday: r.sentToday, dailyCap: r.dailyCap });
            }
          })
          .catch(() => {});
      }
    } catch (err) {
      toast.dismiss(tid);
      toast.error(err instanceof Error ? err.message : 'Batch send failed');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'send-batch-via-gmail', sport: 'golf' },
        'high'
      );
    } finally {
      setGmailBatchSending(false);
    }
  }, [activeManualTemplate, gmailBatchSending, fetchAllCoaches]);

  // ============================================================================
  // COMPUTED
  // ============================================================================
  const stats = useMemo(() => {
    const byStatus = Object.fromEntries(
      Object.keys(STATUS_CONFIG).map(k => [k, 0]),
    ) as Record<CoachStatus, number>;
    const byStage = Object.fromEntries(
      PIPELINE_STAGES.map(s => [s.id, 0]),
    ) as Record<string, number>;

    const s = {
      total: allCoaches.length,
      byStatus,
      byStage,
      starred: 0,
      hot: 0,
      followUpsDue: 0,
      contacted: 0,
      inPipeline: 0,
    };

    // "Due" means due TODAY (end-of-day cutoff) — must match CRMDashboard's
    // followUpsDueToday so the header pill and the dashboard agree on one number.
    const endOfToday = new Date();
    endOfToday.setHours(23, 59, 59, 999);
    const dueCutoff = endOfToday.getTime();
    const notInPipeline = new Set<CoachStatus>(['new_lead', 'won', 'lost', 'nurture']);

    for (const c of allCoaches) {
      s.byStatus[c.status] = (s.byStatus[c.status] ?? 0) + 1;
      for (const stage of PIPELINE_STAGES) {
        if (stage.statuses.includes(c.status)) {
          s.byStage[stage.id] = (s.byStage[stage.id] ?? 0) + 1;
          break;
        }
      }
      if (c.is_starred) s.starred++;
      if (c.priority >= 2) s.hot++;
      if (c.next_follow_up_at && Date.parse(c.next_follow_up_at) <= dueCutoff) s.followUpsDue++;
      if (c.status !== 'new_lead') s.contacted++;
      if (!notInPipeline.has(c.status)) s.inPipeline++;
    }

    return s;
  }, [allCoaches]);

  // What is waiting on the operator, shown beside the destination that holds it.
  const navBadge = (id: TabId): number => {
    if (id === 'today') return stats.followUpsDue;
    if (id === 'inbox' && inboxCounts) return inboxCounts.waiting + inboxCounts.tasks + inboxCounts.other;
    return 0;
  };

  // Error state is NOT an early return anymore — it used to blank the entire
  // shell (sidebar, mobile bar, every tab) whenever the initial crm_coaches
  // fetch failed, even though most tabs (Inbox, Outreach, Sequences,
  // Templates, Settings) don't read allCoaches at all. It's now rendered as
  // the CONTENT of just the coach-dependent tabs (Today / Dashboard /
  // Coaches) below, via <CoachLoadErrorCard>, so the rest of the shell stays
  // usable.

  // ============================================================================
  // RENDER
  // ============================================================================
  if (!sessionReady) {
    return (
      <div className="min-h-dvh bg-canvas flex items-center justify-center">
        <div className="flex items-center gap-3 text-sm text-text-secondary" role="status">
          <span className="h-4 w-4 rounded-full border-2 border-border-strong border-t-accent-500 animate-spin" />
          Checking admin session…
        </div>
      </div>
    );
  }

  return (
    <div className={fairwayScope(styles.shell, 'min-h-dvh bg-canvas font-fw-sans text-text-primary flex')}>
      {/* ═══════════════════ Mobile Header ═══════════════════ */}
      {/* Below lg the dark sidebar is hidden; navigation moves to the fixed
          bottom tab bar (see below). This standard action header keeps one
          leading control, the active destination, useful queue meta, and one
          primary action. Low-frequency data tools live in More. */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-50 bg-nav-bg/95 backdrop-blur-xl border-b border-nav-text/10">
        <div className="flex items-center gap-3 px-3 h-14">
          <a
            href="/admin"
            aria-label="Back to Helm Bridge"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-fw-md text-nav-text-dim hover:bg-nav-surface hover:text-nav-text focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-nav-accent transition-colors"
          >
            <ArrowLeft size={18} />
          </a>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold leading-tight text-nav-text">
              {tabsById.get(activeTab)?.label}
            </p>
            <p className="mt-0.5 truncate text-caption leading-none text-nav-text-dim">
              {loading ? 'Updating…' : `${stats.total} coaches · ${stats.followUpsDue} due`}
            </p>
          </div>
          <Button
            variant="primary"
            aria-label="Add coach"
            onClick={() => setShowAddModal(true)}
            className="min-h-10 shrink-0 gap-1.5 rounded-fw-md bg-accent-650 px-3 text-sm font-semibold text-text-on-accent hover:bg-accent-750 focus-visible:ring-2 focus-visible:ring-nav-accent"
          >
            <IconPlus size={16} />
            Add
          </Button>
        </div>
      </header>

      {/* ═══════════════════ Desktop Sidebar ═══════════════════ */}
      <aside className={cn(
        'fixed left-0 top-0 bottom-0 z-50 flex flex-col',
        'bg-nav-bg border-r border-nav-text/10',
        'transition-[width] duration-300 ease-in-out',
        sidebarCollapsed ? 'w-[72px]' : 'w-[260px]',
        'hidden lg:flex'
      )}>
        {/* Logo */}
        <div className={cn('flex items-center gap-3 px-4 h-16', sidebarCollapsed && 'justify-center px-0')}>
          <div className="w-9 h-9 rounded-fw-sm bg-accent-650 flex items-center justify-center shadow-soft">
            <IconTarget size={18} className="text-text-on-accent" />
          </div>
          {!sidebarCollapsed && <span className="font-semibold text-lg text-nav-text tracking-tight">Fairway CRM</span>}
        </div>

        {/* Back to Helm Bridge — the admin dashboard. Not `/golf/admin`, which
            is the retired console and now redirects here anyway. */}
        <div className="px-3 mb-2">
          <a href="/admin" className={cn(
            'flex items-center gap-3 px-3 py-2 rounded-fw-sm',
            'text-nav-text-dim hover:bg-nav-surface hover:text-nav-text transition duration-200',
            sidebarCollapsed && 'justify-center'
          )}>
            <ArrowLeft size={16} className="shrink-0" />
            {!sidebarCollapsed && <span className="text-sm font-medium">Helm Bridge</span>}
          </a>
        </div>

        {/* Section Divider */}
        <div className="mx-3 border-t border-nav-text/10" />

        {/* Navigation Tabs — grouped into labeled sections (WORK / AUTOMATE /
            ADMIN). Each section renders an uppercase eyebrow above its items
            (hidden when the sidebar is collapsed, where icons stand alone). */}
        <nav className="flex-1 overflow-y-auto px-3 py-2">
          {NAV_SECTIONS.map((sectionDef, sectionIdx) => {
            const sectionTabs = TABS.filter((t) => t.section === sectionDef.id);
            if (sectionTabs.length === 0) return null;
            return (
              <div key={sectionDef.id} className={cn(sectionIdx > 0 && 'mt-4')}>
                {!sidebarCollapsed ? (
                  <div className="px-3 mb-1.5 text-caption font-semibold text-nav-text-dim">
                    {sectionDef.label}
                  </div>
                ) : (
                  sectionIdx > 0 && <div className="mx-1 mb-2 border-t border-nav-text/10" />
                )}
                <div className="space-y-1">
                  {sectionTabs.map((tab) => {
                    const isActive = activeTab === tab.id;
                    const TabIcon = tab.Icon;
                    return (
                      <Button variant="ghost"
                        key={tab.id}
                        onClick={() => setActiveTab(tab.id)}
                        aria-label={tab.label}
                        aria-current={isActive ? 'page' : undefined}
                        title={sidebarCollapsed ? tab.label : undefined}
                        className={cn(
                          'group relative flex items-center gap-3 w-full rounded-fw-sm transition duration-200',
                          sidebarCollapsed ? 'justify-center p-3' : 'px-3 py-2.5',
                          isActive ? 'bg-nav-surface text-nav-text' : 'text-nav-text-dim hover:bg-nav-surface hover:text-nav-text'
                        )}
                      >
                        {isActive && <div className="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-nav-accent rounded-r-full" />}
                        <TabIcon size={20} className={cn('shrink-0', isActive ? 'text-nav-accent' : 'text-nav-text-dim group-hover:text-nav-text')} />
                        {!sidebarCollapsed && <span className="text-sm font-medium flex-1 text-left">{tab.label}</span>}
                        {!sidebarCollapsed && navBadge(tab.id) > 0 && (
                          <span
                            aria-label={`${navBadge(tab.id)} waiting`}
                            className="rounded-full bg-accent-500/20 px-2 py-0.5 text-xs font-semibold tabular-nums text-nav-accent"
                          >
                            {navBadge(tab.id)}
                          </span>
                        )}
                        {!sidebarCollapsed && (
                          <kbd aria-hidden className="font-sans text-xs text-nav-text-dim opacity-0 transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100">
                            {tab.shortcut}
                          </kbd>
                        )}
                        {sidebarCollapsed && (
                          <div aria-hidden className="absolute left-full ml-3 px-3 py-1.5 bg-nav-bg text-nav-text text-sm rounded-fw-sm opacity-0 invisible group-hover:opacity-100 group-hover:visible transition-[opacity,visibility] duration-200 whitespace-nowrap z-50 shadow-raise">
                            {tab.label}
                          </div>
                        )}
                      </Button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* Saved segments rail (Stream C) */}
        <SavedSegmentsRail
          filters={filters}
          setFilters={setFilters}
          collapsed={sidebarCollapsed}
        />

        {/* Action Buttons */}
        <div className="p-3 border-t border-nav-text/10 space-y-2">
          <Button variant="primary"
            onClick={() => setShowAddModal(true)}
            aria-label="Add coach"
            title={sidebarCollapsed ? 'Add coach' : undefined}
            className={cn(
              'w-full flex items-center justify-center gap-2 py-2.5 rounded-fw-sm font-medium transition duration-200',
              'bg-accent-650 text-text-on-accent hover:bg-accent-750'
            )}
          >
            <IconPlus size={16} className="shrink-0" />
            {!sidebarCollapsed && <span>Add Coach</span>}
          </Button>
          {!sidebarCollapsed && (
            <div className="flex gap-2">
              <Button variant="ghost" onClick={() => setShowImportModal(true)} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-fw-sm text-sm font-medium bg-nav-surface hover:bg-nav-surface/70 text-nav-text-dim transition duration-200">
                <IconUpload size={14} /> Import
              </Button>
              <Button variant="ghost" onClick={exportToCSV} className="flex-1 flex items-center justify-center gap-1.5 py-2 rounded-fw-sm text-sm font-medium bg-nav-surface hover:bg-nav-surface/70 text-nav-text-dim transition duration-200">
                <IconDownload size={14} /> Export
              </Button>
            </div>
          )}
        </div>

        {/* Collapse Toggle */}
        <Button variant="ghost"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-expanded={!sidebarCollapsed}
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="absolute -right-3 top-20 h-6 min-h-0 w-6 min-w-0 rounded-full border border-nav-text/20 bg-nav-bg p-0 flex items-center justify-center text-nav-text-dim hover:text-nav-text transition duration-200 shadow-soft"
        >
          {sidebarCollapsed ? <IconChevronRight size={14} /> : <ChevronLeft size={14} />}
        </Button>
      </aside>

      {/* ═══════════════════ Main Content ═══════════════════ */}
      <main className={cn(
        // min-w-0 is REQUIRED: as a flex child, <main> defaults to min-width:auto
        // and won't shrink below its content's intrinsic width, so a wide
        // descendant (tables, charts, long subjects) pushed the whole panel past
        // the mobile viewport — the right-edge clipping seen on phones.
        'flex-1 min-w-0 flex flex-col min-h-dvh transition-[margin] duration-300',
        'pt-14 lg:pt-0',
        sidebarCollapsed ? 'lg:ml-[72px]' : 'lg:ml-[260px]'
      )}>
        {/* Top Bar */}
        {/* A sticky top bar IS on the §4.3 glass allow-list — the warm cream
            material reads through it while the page scrolls under. Matte
            `bg-surface` fallback where backdrop-filter is unsupported. The
            meta cluster uses the ONE Fairway StatusPill so these counters
            can't drift from every other status chip in the product. */}
        <header className="hidden lg:block sticky top-0 z-30 border-b border-border-subtle bg-surface/85 backdrop-blur-xl supports-backdrop-filter:bg-surface/75 px-6 py-3">
          <div className="flex items-center justify-between gap-6">
            <div className="min-w-0">
              <h2 className="font-fw-display text-h3 font-semibold tracking-[-0.015em] text-text-primary">
                {tabsById.get(activeTab)?.label}
              </h2>
              <p className="mt-0.5 hidden text-body-sm text-text-secondary sm:block">
                {tabsById.get(activeTab)?.description}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <StatusPill tone="neutral" dot={false}>
                <IconUsers size={13} className="text-text-tertiary" aria-hidden />
                <span className="font-semibold tabular-nums text-text-primary">{stats.total}</span>
                <span className="hidden sm:inline">coaches</span>
              </StatusPill>
              <StatusPill tone="accent" dot={false} className="hidden sm:inline-flex">
                <IconTrendingUp size={13} aria-hidden />
                <span className="font-semibold tabular-nums">{stats.inPipeline}</span>
                <span>in pipeline</span>
              </StatusPill>
              {stats.followUpsDue > 0 && (
                <StatusPill tone="warning" dot={false}>
                  <IconClock size={13} aria-hidden />
                  <span className="font-semibold tabular-nums">{stats.followUpsDue}</span>
                  <span className="hidden sm:inline">due</span>
                </StatusPill>
              )}
              {stats.hot > 0 && (
                <StatusPill tone="warning" dot={false} className="hidden sm:inline-flex">
                  <IconFlame size={13} aria-hidden />
                  <span className="font-semibold tabular-nums">{stats.hot}</span>
                  <span>high priority</span>
                </StatusPill>
              )}
            </div>
          </div>
        </header>

        {/* Content Area — extra bottom padding below lg so the fixed mobile
            bottom tab bar (~64px + safe-area inset) never covers content. */}
        <div className="flex-1 overflow-auto p-3 sm:p-5 lg:p-6 bg-canvas pb-[calc(5rem+env(safe-area-inset-bottom))] lg:pb-6">
          {/* ── Today Work Queue (DEFAULT) ── */}
          {activeTab === 'today' && (
            error ? (
              <CoachLoadErrorCard error={error} onRetry={() => { setError(null); fetchAllCoaches(); }} />
            ) : (
              <div className="space-y-4">
                {inboxCounts && inboxCounts.waiting > 0 && (
                  <InlineNotice
                    tone="warning"
                    title={inboxCounts.waiting === 1 ? '1 person is waiting for an answer' : `${inboxCounts.waiting} people are waiting for an answer`}
                    action={
                      <Button
                        variant="ghost"
                        onClick={() => { setInboxSection('needs'); setActiveTab('inbox'); }}
                        className={CRM_SECONDARY_ACTION_CLASS}
                      >
                        See who
                      </Button>
                    }
                  >
                    They asked for a demo, wrote back or toured the demo, and got nothing personal since.
                  </InlineNotice>
                )}
                <ManualGmailTemplateBar
                  templates={emailTemplates}
                  active={activeManualTemplate}
                  onChange={setActiveManualTemplate}
                  directEnabled={gmailDirectEnabled}
                  onSendBatch={sendBatchViaGmail}
                  batchSending={gmailBatchSending}
                  domainAuth={domainAuth}
                  sendStatus={gmailSendStatus}
                />
                <IntentRankingPanel
                  onCoachClick={(coachId) => {
                    const coach = allCoaches.find((c) => c.id === coachId);
                    if (coach) handleCoachClick(coach);
                  }}
                />
                <TodayQueue
                  loading={loading}
                  coaches={allCoaches}
                  onCoachClick={handleCoachClick}
                  onOpenInGmail={logGmailTouch}
                  getGmailHref={getGmailHref}
                  onLogTouch={handleLogContact}
                  onSetAssignee={handleSetAssignee}
                  manualTemplateArmed={!!activeManualTemplate}
                  gmailDirectSend={gmailDirectEnabled}
                  enrollmentMap={sequenceEnrollmentMap}
                  onFollowUpSet={(coachId, followUpAt) => {
                    setAllCoaches((prev) =>
                      prev.map((c) => (c.id === coachId ? { ...c, next_follow_up_at: followUpAt } : c)),
                    );
                  }}
                />
              </div>
            )
          )}

          {/* ── Dashboard Tab ── */}
          {activeTab === 'dashboard' && (
            error ? (
              <CoachLoadErrorCard error={error} onRetry={() => { setError(null); fetchAllCoaches(); }} />
            ) : (
              <CRMDashboard
                loading={loading}
                allCoaches={allCoaches}
                stats={stats}
                pipelineStages={PIPELINE_STAGES}
                statusConfig={STATUS_CONFIG}
                onBulkUpdate={bulkUpdateCoaches}
                onRefresh={refreshData}
                onNavigate={(tab, view) => {
                  setActiveTab(tab);
                  if (view) setCoachView(view);
                }}
                onCoachClick={handleCoachClick}
              />
            )
          )}

          {/* ── Coaches Tab ── ONE destination for the coach list, with a
              segmented view switcher (Table / Board / Conferences). The three
              views share the same filters, selection, and Gmail template bar —
              previously these were three top-level tabs with fragmented
              state (the board ignored filters entirely). */}
          {activeTab === 'list' && (
            error ? (
              <CoachLoadErrorCard error={error} onRetry={() => { setError(null); fetchAllCoaches(); }} />
            ) : (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center gap-2">
                  <ManualGmailTemplateBar
                    templates={emailTemplates}
                    active={activeManualTemplate}
                    onChange={setActiveManualTemplate}
                    directEnabled={gmailDirectEnabled}
                    onSendBatch={sendBatchViaGmail}
                    batchSending={gmailBatchSending}
                    domainAuth={domainAuth}
                    sendStatus={gmailSendStatus}
                  />
                  <AssigneeScopeBar scope={assigneeScope} onChange={setAssigneeScope} />
                  <div
                    role="tablist"
                    aria-label="Coach views"
                    className={cn('sm:ml-auto', SEGMENTED_TABLIST_CLASS)}
                  >
                    {COACH_VIEWS.map((v) => {
                      const isActive = coachView === v.id;
                      const ViewIcon = v.Icon;
                      return (
                        <Button variant="ghost"
                          key={v.id}
                          role="tab"
                          aria-selected={isActive}
                          onClick={() => setCoachView(v.id)}
                          className={segmentedTabClass(isActive)}
                        >
                          <ViewIcon size={15} className={segmentedTabIconClass(isActive)} aria-hidden />
                          {v.label}
                        </Button>
                      );
                    })}
                  </div>
                </div>
                <CoachFilters
                  filters={filters}
                  setFilters={setFilters}
                  conferences={conferences}
                  statusConfig={STATUS_CONFIG}
                />
                {coachView === 'table' && (
                  <div className="rounded-card border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)]">
                    <CoachTable
                      coaches={filteredCoaches}
                      loading={loading}
                      selectedIds={selectedIds}
                      onSelectionChange={setSelectedIds}
                      onStatusChange={handleStatusChange}
                      onToggleStar={toggleStar}
                      onCoachClick={handleCoachClick}
                      onSchoolClick={handleSchoolClick}
                      onLogContact={handleLogContact}
                      statusConfig={STATUS_CONFIG}
                      priorityConfig={PRIORITY_CONFIG}
                      coachEngagement={engagementMap}
                      coachEnrollments={sequenceEnrollmentMap}
                      onOpenInGmail={openInGmail}
                      manualTemplateArmed={!!activeManualTemplate}
                      getGmailHref={getGmailHref}
                      onGmailTouch={logGmailTouch}
                      gmailDirectSend={gmailDirectEnabled}
                    />
                  </div>
                )}
                {coachView === 'board' && (
                  <PipelineView
                    loading={loading}
                    coaches={filteredCoaches}
                    onCoachClick={handleCoachClick}
                    onStatusChange={handleStatusChange}
                    onToggleStar={toggleStar}
                    statusConfig={STATUS_CONFIG}
                    priorityConfig={PRIORITY_CONFIG}
                    pipelineStages={PIPELINE_STAGES}
                    stats={stats}
                    onBulkUpdate={bulkUpdateCoaches}
                    onRefresh={refreshData}
                    selectedIds={selectedIds}
                    onSelectionChange={setSelectedIds}
                  />
                )}
                {coachView === 'conferences' && (
                  <ConferenceGroupView
                    coaches={filteredCoaches}
                    loading={loading}
                    selectedIds={selectedIds}
                    onSelectionChange={setSelectedIds}
                    onCoachClick={handleCoachClick}
                    onSchoolClick={handleSchoolClick}
                    onStatusChange={handleStatusChange}
                    onToggleStar={toggleStar}
                    onLogContact={handleLogContact}
                    statusConfig={STATUS_CONFIG}
                    priorityConfig={PRIORITY_CONFIG}
                    coachEnrollments={sequenceEnrollmentMap}
                  />
                )}
              </div>
            )
          )}

          {/* ── Outreach Tab ── the email observability surfaces (Tracking /
              Deliverability / Analytics) behind a horizontal sub-tab
              switcher. Demo requests moved to Inbox in the 2026-07-20
              consolidation — Outreach is about email YOU send. */}
          {activeTab === 'outreach' && (
            <div className="space-y-4">
              <div
                role="tablist"
                aria-label="Outreach views"
                className={cn('overflow-x-auto scrollbar-hide', SEGMENTED_TABLIST_CLASS)}
              >
                {OUTREACH_SUBTABS.map((sub) => {
                  const isActive = outreachSubTab === sub.id;
                  const SubIcon = sub.Icon;
                  return (
                    <Button variant="ghost"
                      key={sub.id}
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setOutreachSubTab(sub.id)}
                      className={segmentedTabClass(isActive)}
                    >
                      <SubIcon size={15} className={segmentedTabIconClass(isActive)} aria-hidden />
                      {sub.label}
                    </Button>
                  );
                })}
              </div>
              {outreachSubTab === 'email' && <EmailTrackingView />}
              {outreachSubTab === 'resend' && <ResendActivityView onSendFollowup={handleSendFollowup} />}
              {outreachSubTab === 'insights' && <InsightsDashboard />}
            </div>
          )}

          {/* ── Inbox Tab ── who is waiting, and everything sent and received. */}
          {activeTab === 'inbox' && (
            <InboxView
              section={inboxSection}
              onSectionChange={setInboxSection}
              onCoachAdded={() => { void fetchAllCoaches(); }}
              coaches={allCoaches}
              counts={inboxCounts}
              onChanged={refreshInboxCounts}
              refreshKey={inboxVersion}
              onCoachClick={(coachId) => {
                const coach = allCoaches.find((c) => c.id === coachId);
                if (coach) handleCoachClick(coach);
              }}
            />
          )}

          {/* ── Calendar Tab ── the schedule surface for crm_events.

              The CRM had no calendar before this. Events could be created
              (QuickActionsPanel inserts them from a coach row) and read one coach
              at a time (getCoachTimeline unions them as source='crm_event'), but
              nothing rendered the schedule itself, and the two event modals below
              — though mounted — had no external opener: on main the only code
              setting showScheduleModal/selectedEvent lived inside those modals.

              Clicking an event opens the same EventDetailModal the rest of the
              CRM uses; clicking an empty slot opens ScheduleEventModal pre-filled
              with that date. This is what makes both modals reachable. It reuses
              the existing state rather than adding a parallel path — `refreshData`
              is already the onSuccess for both, and CalendarView refetches on its
              own range changes. */}
          {activeTab === 'calendar' && (
            <CalendarView
              refreshKey={eventsVersion}
              googleConnected={calendarConnected === true}
              onConnectGoogle={handleConnectGoogle}
              onEventClick={(event) => setSelectedEvent(event)}
              onSlotClick={(date) => {
                setScheduleModalDate(date);
                setShowScheduleModal(true);
              }}
            />
          )}

          {/* ── Sequences Tab (NEW — Phase 2) ── */}
          {activeTab === 'sequences' && <SequencesTabWrapper />}

          {/* ── Templates Tab — in-app email template lifecycle ── */}
          {activeTab === 'templates' && <TemplateManager />}

          {/* ── Settings Tab (NEW — Phase 1.5 + Phase 4) ──
              Sync status, automation rules and the suppression list. */}
          {activeTab === 'settings' && (
            <div className="space-y-6">
              <SyncStatusPanel
                onOpenCoach={(coachId) => {
                  const coach = allCoaches.find((c) => c.id === coachId);
                  if (coach) handleCoachClick(coach);
                }}
              />
              <AutomationsList />
              <SuppressionsAdminPanel />
            </div>
          )}
        </div>
      </main>

      {/* ═══════════════════ Mobile Bottom Tab Bar ═══════════════════ */}
      {/* Hidden at lg+ (desktop uses the sidebar). Fixed to the bottom, glass,
          safe-area-inset aware. Surfaces the four core destinations plus a
          "More" entry that opens a sheet for the rest. Tapping a bar item calls
          setActiveTab exactly like the sidebar. */}
      <nav
        aria-label="Primary"
        className={cn(
          'lg:hidden fixed bottom-0 left-0 right-0 z-40',
          'bg-elevated/95 backdrop-blur-xl border-t border-border-subtle rounded-t-card shadow-flat',
          'pb-safe',
        )}
      >
        <div className="flex items-stretch justify-around h-16 px-1">
          {MOBILE_BAR_TABS.map((id) => {
            const tab = tabsById.get(id);
            if (!tab) return null;
            const isActive = activeTab === id;
            const TabIcon = tab.Icon;
            return (
              <Button
                variant="ghost"
                key={id}
                onClick={() => setActiveTab(id)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-fw-md px-1 transition-colors duration-200',
                  isActive ? 'bg-accent-50 text-accent-700' : 'text-text-tertiary hover:text-text-primary',
                )}
              >
                <span className="relative">
                  <TabIcon size={22} className="shrink-0" />
                  {navBadge(id) > 0 && (
                    <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-accent-650 px-1 text-center text-caption font-semibold leading-4 tabular-nums text-text-on-accent">
                      {navBadge(id) > 99 ? '99+' : navBadge(id)}
                      <span className="sr-only"> waiting</span>
                    </span>
                  )}
                </span>
                <span className="text-caption font-medium leading-none">{tab.label}</span>
              </Button>
            );
          })}
          {/* More — opens the sheet listing the remaining destinations. Active
              when any "More" destination is the current tab. */}
          {(() => {
            const moreActive = (MOBILE_MORE_TABS as readonly string[]).includes(activeTab);
            return (
              <Button
                variant="ghost"
                onClick={() => setMoreSheetOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={moreSheetOpen}
                className={cn(
                  'flex-1 flex flex-col items-center justify-center gap-0.5 min-h-[44px] rounded-fw-md px-1 transition-colors duration-200',
                  moreActive || moreSheetOpen ? 'bg-accent-50 text-accent-700' : 'text-text-tertiary hover:text-text-primary',
                )}
              >
                <IconMoreHorizontal size={22} className="shrink-0" />
                <span className="text-caption font-medium leading-none">More</span>
              </Button>
            );
          })()}
        </div>
      </nav>

      {/* Mobile "More" sheet — lists the destinations not on the bottom bar so
          every sidebar destination stays reachable on mobile. */}
      {moreSheetOpen && (
        <div className="lg:hidden fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label="More destinations">
          <IconButton
            variant="default"
            type="button"
            aria-label="Close menu"
            onClick={() => setMoreSheetOpen(false)}
            className="absolute inset-0 bg-nav-bg/45 backdrop-blur-sm cursor-default"
          >
            <span className="sr-only">Close menu</span>
          </IconButton>
          <div className="absolute bottom-0 left-0 right-0 rounded-t-card bg-elevated shadow-raise pb-safe animate-in slide-in-from-bottom-4 duration-200">
            <div className="flex items-center justify-between px-4 pt-4 pb-2">
              <h2 className="text-sm font-semibold text-text-primary">More</h2>
              <IconButton
                variant="default"
                aria-label="Close menu"
                onClick={() => setMoreSheetOpen(false)}
                className="p-1.5 rounded-fw-md text-text-tertiary hover:text-text-primary hover:bg-surface-sunken transition-colors duration-200"
              >
                <IconX size={18} />
              </IconButton>
            </div>
            <div className="px-3 pb-3 grid grid-cols-2 gap-2">
              {MOBILE_MORE_TABS.map((id) => {
                const tab = tabsById.get(id);
                if (!tab) return null;
                const isActive = activeTab === id;
                const TabIcon = tab.Icon;
                return (
                  <Button
                    variant="ghost"
                    key={id}
                    onClick={() => { setActiveTab(id); setMoreSheetOpen(false); }}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'flex items-center gap-3 min-h-[44px] px-3 py-2.5 rounded-fw-md text-sm font-medium text-left transition-colors duration-200',
                      isActive
                        ? 'bg-accent-50 text-accent-700 ring-1 ring-accent-200'
                        : 'text-text-secondary hover:bg-surface-sunken',
                    )}
                  >
                    <TabIcon size={20} className={cn('shrink-0', isActive ? 'text-accent-700' : 'text-text-tertiary')} />
                    <span className="flex-1 min-w-0 truncate">{tab.label}</span>
                  </Button>
                );
              })}
            </div>
            <div className="mx-3 border-t border-border-subtle px-1 py-3">
              <p className="mb-2 px-2 text-caption font-semibold text-text-tertiary">
                Data tools
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant="ghost"
                  onClick={() => { setMoreSheetOpen(false); setShowImportModal(true); }}
                  className="min-h-11 justify-start gap-2 rounded-fw-md bg-surface-tint px-3 text-sm font-medium text-text-secondary"
                >
                  <IconUpload size={17} /> Import
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => { setMoreSheetOpen(false); exportToCSV(); }}
                  className="min-h-11 justify-start gap-2 rounded-fw-md bg-surface-tint px-3 text-sm font-medium text-text-secondary"
                >
                  <IconDownload size={17} /> Export CSV
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ═══════════════════ Overlays ═══════════════════ */}

      {/* ⌘K / Ctrl+K command palette */}
      <CrmCommandPalette
        open={cmdkOpen}
        onOpenChange={setCmdkOpen}
        destinations={TABS.map((t) => ({ id: t.id, label: t.label }))}
        onNavigate={(id) => setActiveTab(id as TabId)}
        onNewCoach={() => setShowAddModal(true)}
        onCompose={() => {
          // Only ever the coaches the operator picked. This used to open the
          // bulk composer addressed to the whole CRM.
          if (selectedIds.size === 0) {
            setCoachView('table');
            setActiveTab('list');
            toast('Select the coaches to email, then choose Email');
            return;
          }
          setBulkEmailCoaches(allCoaches.filter((c) => selectedIds.has(c.id)));
          setShowBulkEmailModal(true);
        }}
        onImport={() => setShowImportModal(true)}
        coaches={allCoaches.map((c) => ({ id: c.id, name: c.name, school: c.school, email: c.email }))}
        onSelectCoach={(id) => {
          const c = allCoaches.find((x) => x.id === id);
          if (c) handleCoachClick(c);
        }}
      />

      {/* Bulk Actions Bar */}
      {selectedIds.size > 0 && (
        <BulkActionsBar
          selectedCount={selectedIds.size}
          onAction={handleBulkAction}
          onClear={() => setSelectedIds(new Set())}
          statusConfig={STATUS_CONFIG}
        />
      )}

      {/* Detail Panel */}
      {detailPanelOpen && selectedCoach && (
        <CoachDetailPanel
          coach={selectedCoach}
          onClose={() => { setDetailPanelOpen(false); setSelectedCoachId(null); refreshInboxBehindPanel(); }}
          onUpdate={(updates) => updateCoach(selectedCoach.id, updates)}
          statusConfig={STATUS_CONFIG}
          priorityConfig={PRIORITY_CONFIG}
          onOpenInGmail={openInGmail}
          gmailDirectSend={gmailDirectEnabled}
          onOpenSchool={handleSchoolClick}
        />
      )}
      {selectedSchool && (
        <SchoolPanel
          school={selectedSchool}
          coaches={allCoaches}
          onClose={() => setSelectedSchool(null)}
          onCoachClick={handleCoachClick}
        />
      )}

      {/* Quick Actions Panel */}
      {quickActionsCoach && (
        <QuickActionsPanel
          coach={quickActionsCoach}
          onClose={() => { setQuickActionsCoach(null); refreshInboxBehindPanel(); }}
          onUpdate={(updates) => updateCoach(quickActionsCoach.id, updates)}
          onRefreshEvents={refreshEvents}
          statusConfig={STATUS_CONFIG}
        />
      )}

      {/* FAB removed — actions available via sidebar + toolbar */}

      {/* Modals */}
      {showScheduleModal && (
        <ScheduleEventModal
          coach={scheduleModalCoach}
          event={editingEvent}
          initialDate={scheduleModalDate}
          onClose={() => { setShowScheduleModal(false); setScheduleModalCoach(null); setScheduleModalDate(undefined); setEditingEvent(null); }}
          onSuccess={refreshEvents}
        />
      )}
      {selectedEvent && !editingEvent && (
        <EventDetailModal
          event={selectedEvent}
          onClose={() => setSelectedEvent(null)}
          onEdit={() => { setEditingEvent(selectedEvent); setShowScheduleModal(true); setSelectedEvent(null); }}
          onRefresh={refreshEvents}
        />
      )}
      {showAddModal && (
        <AddCoachModal
          onClose={() => setShowAddModal(false)}
          onSuccess={() => { setShowAddModal(false); refreshData(); }}
          statusConfig={STATUS_CONFIG}
        />
      )}
      {showImportModal && (
        <ImportModal
          onClose={() => setShowImportModal(false)}
          onSuccess={() => { setShowImportModal(false); refreshData(); }}
        />
      )}
      {showBulkEmailModal && (bulkEmailCoaches.length > 0 || followupRecipients.length > 0) && (
        <BulkEmailModal
          coaches={bulkEmailCoaches}
          prefilledRecipients={followupRecipients}
          onClose={() => {
            setShowBulkEmailModal(false);
            setBulkEmailCoaches([]);
            setFollowupRecipients([]);
          }}
          onSuccess={() => { setSelectedIds(new Set()); refreshData(); }}
        />
      )}
    </div>
  );
}

// ============================================================================
// CoachLoadErrorCard — inline error content for the coach-dependent tabs
// (Today / Dashboard / Coaches) when the initial crm_coaches fetch fails.
// ============================================================================
// Scoped to just the tab's CONTENT area — not a full-page early return — so
// the sidebar, mobile bar, and the tabs that don't read allCoaches (Inbox,
// Outreach, Sequences, Templates, Settings) stay fully usable even while the
// coach fetch is broken.
// ============================================================================
function CoachLoadErrorCard({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <Surface padding="lg" className="mx-auto max-w-md">
      <EmptyState
        variant="subtle"
        icon={<IconWarning size={20} className="text-fw-danger" />}
        title="Couldn’t load coaches"
        description={error}
        action={
          <Button variant="primary" onClick={onRetry} className={CRM_PRIMARY_ACTION_CLASS}>
            Try again
          </Button>
        }
      />
    </Surface>
  );
}

// ============================================================================
// SequencesTabWrapper — local state holder for the Sequences tab. Mirrors the
// layout of /golf/admin/crm/sequences/page.tsx (selectable list + inline
// builder) without forcing a separate route. The dedicated /sequences route
// stays as a deep-link target.
// ============================================================================
function SequencesTabWrapper() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  // SequencesList only lists sequences — it never computes per-sequence step
  // counts or active-enrollment counts itself (stepCounts/activeEnrollmentCounts
  // are optional props it just forwards to SequenceCard, which falls back to
  // `?? 0` when they're absent). Fetch and own them here so every row shows
  // real numbers instead of always "0 steps / 0 active".
  const [stepCounts, setStepCounts] = useState<Record<string, number>>({});
  const [activeEnrollmentCounts, setActiveEnrollmentCounts] = useState<Record<string, number>>({});
  const [stalledCounts, setStalledCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const sequences = await listSequences();
        const results = await Promise.all(
          sequences.map(async (seq) => {
            const [detail, counts] = await Promise.all([
              getSequence(seq.id).catch(() => null),
              getSequenceEnrollmentCounts(seq.id).catch(() => null),
            ]);
            return { id: seq.id, steps: detail?.steps.length ?? 0, active: counts?.active ?? 0, stalled: counts?.stalled ?? 0 };
          }),
        );
        if (cancelled) return;
        const nextSteps: Record<string, number> = {};
        const nextActive: Record<string, number> = {};
        const nextStalled: Record<string, number> = {};
        for (const r of results) {
          nextSteps[r.id] = r.steps;
          nextActive[r.id] = r.active;
          nextStalled[r.id] = r.stalled;
        }
        setStepCounts(nextSteps);
        setActiveEnrollmentCounts(nextActive);
        setStalledCounts(nextStalled);
      } catch (err) {
        logError(
          err instanceof Error ? err : new Error(String(err)),
          { component: 'SequencesTabWrapper', action: 'load-sequence-counts', sport: 'golf' },
          'low',
        );
      }
    })();
    return () => { cancelled = true; };
    // refreshKey is bumped after step edits (which change counts) or on
    // create/delete inside SequencesList — refetch counts alongside the list.
  }, [refreshKey]);

  return (
    <div className="space-y-6">
      <SequencesList
        selectedId={selectedId}
        onSelect={setSelectedId}
        stepCounts={stepCounts}
        activeEnrollmentCounts={activeEnrollmentCounts}
        stalledCounts={stalledCounts}
        refreshKey={refreshKey}
      />
      {selectedId && (
        <SequenceBuilder
          sequenceId={selectedId}
          onChange={() => setRefreshKey((k) => k + 1)}
        />
      )}
    </div>
  );
}

// ============================================================================
// InsightsDashboardSkeleton — loading fallback for the dynamic()-imported
// InsightsDashboard (Outreach → Analytics). Referenced by the dynamic()
// call up top; function declarations hoist, so definition order here vs.
// there doesn't matter.
// ============================================================================
function InsightsDashboardSkeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
        {[1, 2, 3, 4, 5].map((i) => (
          <Surface key={i} padding="sm">
            <Skeleton className="mb-3 h-3 w-2/3" />
            <Skeleton className="h-7 w-1/2" />
          </Surface>
        ))}
      </div>
      <Surface>
        <Skeleton className="h-56 w-full rounded-fw-md" />
      </Surface>
    </div>
  );
}

// ============================================================================
// ManualGmailTemplateBar — arm ONE template for the "Open in Gmail" flow
// ============================================================================
// Compact glass toolbar shown above the Coaches / Conferences lists. Picking a
// template arms it (merged per-coach on "Gmail" click in the row / detail
// panel); the active name is shown with a clear (×) affordance. Selecting and
// clearing both 44px-tall for touch. Persistence is handled by the parent.
//
// NOTE for integrator: `sendStatus` is optional and unwired here — no caller
// currently passes it. To surface it: (1) add page.tsx state seeded from
// getGmailSendStatus()'s extended { sentToday, dailyCap } (already returned
// when configured — see crm-gmail-send.ts), and (2) re-fetch it inside
// sendBatchViaGmail's success branch (same place it already calls
// fetchAllCoaches() to resync after a batch completes) so the count stays
// live after a send.
// ============================================================================
function ManualGmailTemplateBar({
  templates,
  active,
  onChange,
  directEnabled = false,
  onSendBatch,
  batchSending = false,
  domainAuth = null,
  sendStatus = null,
}: {
  templates: ManualGmailTemplate[];
  active: ManualGmailTemplate | null;
  onChange: (tpl: ManualGmailTemplate | null) => void;
  // When true, the Gmail buttons SEND directly via the Gmail API (no compose
  // tab). Surfaces a "Send next 10" batch button + a "Direct send" badge.
  directEnabled?: boolean;
  onSendBatch?: () => void;
  batchSending?: boolean;
  // SPF/DKIM/DMARC self-check result for the sending domain (direct send only).
  domainAuth?: DomainAuthResult | null;
  // Today's direct-send usage vs the daily cap (direct send only) — from
  // getGmailSendStatus()'s extended shape. Optional so this bar renders
  // unchanged until a caller wires it up.
  sendStatus?: { sentToday: number; dailyCap: number } | null;
}) {
  const handleSelect = (id: string) => {
    if (!id) { onChange(null); return; }
    const found = templates.find((t) => t.id === id);
    onChange(found ?? null);
  };

  // Spam score of the armed template (authoring guidance, never blocks).
  const spam = active ? scoreColdEmail({ subject: active.subject, body: active.body }) : null;

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-card border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)] px-3 py-2">
      <span className="flex items-center gap-1.5 text-sm font-medium text-text-secondary">
        <IconMail size={15} className="text-accent-ink" />
        Gmail template:
      </span>
      <div className="relative inline-flex items-center">
        <NativeSelect
          aria-label="Armed Gmail template"
          value={active?.id ?? ''}
          onChange={(e) => handleSelect(e.target.value)}
          disabled={templates.length === 0}
          className={cn(
            'appearance-none cursor-pointer min-h-[44px] rounded-fw-md border pl-3 pr-9 py-2 text-sm font-medium transition-colors',
            'focus:outline-hidden focus:ring-2 focus:ring-border-focus/30 disabled:opacity-50 disabled:cursor-not-allowed',
            active
              ? 'bg-accent-50 border-accent-200 text-accent-700'
              : 'bg-surface/80 border-border-subtle text-text-secondary hover:bg-surface/90',
          )}
        >
          <option value="">
            {templates.length === 0 ? 'No templates' : 'Select a template…'}
          </option>
          {templates.map((t) => (
            <option key={t.id} value={t.id}>{t.name}</option>
          ))}
        </NativeSelect>
        <IconChevronRight size={14} className="pointer-events-none absolute right-3 rotate-90 text-text-tertiary" />
      </div>
      {active && (
        <>
          <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-accent-50 border border-accent-200/60 px-2.5 py-1 text-xs font-semibold text-accent-700">
            Armed: <span className="max-w-[160px] truncate">{active.name}</span>
          </span>
          {spam && (
            <span
              title={spam.issues.length ? `Spam-risk signals:\n• ${spam.issues.join('\n• ')}` : 'No spam-risk signals — reads like a normal note.'}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold cursor-help',
                spam.level === 'good' && 'bg-accent-50 border-accent-200/60 text-accent-700',
                spam.level === 'warn' && 'bg-fw-warning-bg border-fw-warning-ring text-fw-warning-ink',
                spam.level === 'risk' && 'bg-fw-danger-bg border-fw-danger/25 text-fw-danger-ink',
              )}
            >
              {spam.level === 'good'
                ? 'Inbox-safe'
                : <><IconWarning size={12} /> {spam.level === 'risk' ? 'Spammy' : 'Tidy copy'} ({spam.score})</>}
            </span>
          )}
          <Button
            variant="ghost"
            type="button"
            onClick={() => onChange(null)}
            aria-label="Clear armed Gmail template"
            className="inline-flex items-center gap-1 min-h-[44px] px-3 py-1.5 rounded-fw-md text-xs font-medium text-text-tertiary hover:text-text-primary hover:bg-surface-sunken transition-colors"
          >
            <IconX size={14} /> Clear
          </Button>
        </>
      )}
      {directEnabled && (
        <>
          <span
            className="inline-flex items-center gap-1 rounded-full bg-accent-50 border border-accent-200/60 px-2.5 py-1 text-xs font-semibold text-accent-700"
            title="Gmail is configured to send directly through your Workspace mailbox (no compose tab)."
          >
            <IconSend size={12} /> Direct send
          </span>
          {domainAuth && (
            <span
              title={`Sending-domain authentication (${domainAuth.domain}):\nSPF: ${domainAuth.spf.detail}\nDKIM: ${domainAuth.dkim.detail}\nDMARC: ${domainAuth.dmarc.detail}`}
              className={cn(
                'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-semibold cursor-help',
                domainAuth.ok
                  ? 'bg-accent-50 border-accent-200/60 text-accent-700'
                  : 'bg-fw-warning-bg border-fw-warning-ring text-fw-warning-ink',
              )}
            >
              {domainAuth.ok ? 'Email auth ✓' : <><IconWarning size={12} /> Check SPF/DKIM/DMARC</>}
            </span>
          )}
          {active && onSendBatch && (
            <Button
              variant="ghost"
              type="button"
              onClick={onSendBatch}
              disabled={batchSending}
              aria-label="Send the next 10 cold emails via Gmail"
              className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-fw-md text-xs font-semibold bg-accent-650 text-text-on-accent hover:bg-accent-750 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              <IconSend size={14} /> {batchSending ? 'Sending…' : 'Send next 10'}
            </Button>
          )}
          {sendStatus && (
            <span className="text-microlabel text-text-tertiary tabular-nums">
              {sendStatus.sentToday} of {sendStatus.dailyCap} sent today
            </span>
          )}
        </>
      )}
    </div>
  );
}

// ============================================================================
// AssigneeScopeBar — compact "Assignee" scope filter for the Coaches toolbar
// ============================================================================
// Splits the prospect book by manual work-division label (Nick/Ben/Leah) plus
// All / Unassigned. Local-state only — applied inside filteredCoaches; nothing
// new is passed to CoachFilters. 44px-tall select for touch.
// ============================================================================
function AssigneeScopeBar({
  scope,
  onChange,
}: {
  scope: 'all' | 'unassigned' | CrmAssignee;
  onChange: (next: 'all' | 'unassigned' | CrmAssignee) => void;
}) {
  const active = scope !== 'all';
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-card border border-border-subtle bg-surface [box-shadow:var(--fw-shadow-card)] px-3 py-2">
      <span className="flex items-center gap-1.5 text-sm font-medium text-text-secondary">
        <IconUser size={15} className="text-accent-ink" />
        Assignee:
      </span>
      <div className="relative inline-flex items-center">
        <NativeSelect
          aria-label="Filter coaches by assignee"
          value={scope}
          onChange={(e) => onChange(e.target.value as 'all' | 'unassigned' | CrmAssignee)}
          className={cn(
            'appearance-none cursor-pointer min-h-[44px] rounded-fw-md border pl-3 pr-9 py-2 text-sm font-medium transition-colors',
            'focus:outline-hidden focus:ring-2 focus:ring-border-focus/30',
            active
              ? 'bg-accent-50 border-accent-200 text-accent-700'
              : 'bg-surface/80 border-border-subtle text-text-secondary hover:bg-surface/90',
          )}
        >
          <option value="all">All</option>
          {CRM_ASSIGNEES.map((a) => (
            <option key={a} value={a}>{a}</option>
          ))}
          <option value="unassigned">Unassigned</option>
        </NativeSelect>
        <IconChevronRight size={14} className="pointer-events-none absolute right-3 rotate-90 text-text-tertiary" />
      </div>
    </div>
  );
}
