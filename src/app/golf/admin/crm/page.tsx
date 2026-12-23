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
  IconPlus,
  IconUpload,
  IconDownload,
  IconMoreHorizontal,
} from '@/components/icons';
import { cn } from '@/lib/utils';
import {
  type CoachStatus,
  type Coach,
  PIPELINE_STAGES,
  STATUS_CONFIG,
  PRIORITY_CONFIG,
  AUTO_FOLLOWUP_DAYS,
  type CrmAssignee,
  OUTSIDE_PIPELINE,
} from './crm-config';
import {
  TABS,
  LEGACY_OUTREACH,
  OUTREACH_SUBTABS,
  INBOX_SECTIONS,
  COACH_VIEWS,
  LEGACY_TAB_ALIASES,
  LEGACY_SHORTCUTS,
  isSuppressedEmailStatus,
  withDoNotEmail,
  CRM_ICON_ACTION_CLASS,
  CRM_PRIMARY_ACTION_CLASS,
  CRM_SECONDARY_ACTION_CLASS,
  type TabId,
  type OutreachSubTabId,
  type InboxSectionId,
  type CoachViewId,
} from './page-contracts';
import { CrmSidebar } from './components/shell/CrmSidebar';
import { useBackCloses, writeAddress } from './components/shell/address';
import { CrmTopBar, CrmPhoneTopBar } from './components/shell/CrmTopBar';
import { CrmPhoneNav } from './components/shell/CrmPhoneNav';
import { PhoneBarContext, type BarItem } from './components/shell/phone-bar';
import { CrmPageHead } from './components/shell/CrmPageHead';
import { CrmSegmented } from './components/shell/CrmSegmented';
import { EmailKitContext, useEmailKitState, type WriteRequest } from './components/email/email-kit';
import { PickGroupDialog } from './components/email/PickGroupDialog';
import { WriteDialog } from './components/email/WriteDialog';
import { TodayView } from './components/today/TodayView';
import { CoachTable, type CoachTableProps } from './components/CoachTable';
import type { CoachRowActions } from './components/coaches/CoachRowMenu';
import { useTableView } from './components/coaches/table-view';
import { TableViewMenu } from './components/coaches/TableViewMenu';
import { SchoolPanel } from './components/school/SchoolPanel';
import { PipelineView } from './components/PipelineView';
import { ConferenceGroupView } from './components/ConferenceGroupView';
import { CoachFilters } from './components/CoachFilters';
import { coachFits, needsSigns, needsUses, pickCoaches, type OwnerScope } from './components/coaches/pick-coaches';
import { DEFAULT_FILTERS, type Filters } from './components/filters';
import { SchoolUses } from './components/competitors/SchoolUses';
import { schoolRows } from './components/competitors/school-list';
import { useCompetitors } from './components/competitors/use-competitors';
import { isClosing, WinLossDialog, type ClosingStatus, type WinLossSubmission } from './components/pipeline/WinLossDialog';
import { AddCoachModal } from './components/AddCoachModal';
import { CoachPanel } from './components/coach/CoachPanel';
import { LogContactDialog } from './components/coach/LogContactDialog';
import { CrmCommandPalette } from './components/CrmCommandPalette';
import { ImportModal } from './components/ImportModal';
import { CrmNotice } from './components/shell/CrmNotice';
import { BulkActionsBar } from './components/BulkActionsBar';
import { BulkEmailModal } from './components/BulkEmailModal';
import { DateMenu } from './components/results/parts';
import { DELIVERY_DATES, EMAIL_DATES, type EmailDates } from './components/results/dates';
import { useLoad } from './components/results/use-load';
import type { ActivityWindow } from '@/app/golf/actions/resend-activity';
// FAB removed — actions available via sidebar buttons
import { ScheduleEventModal } from './components/ScheduleEventModal';
import { EventDetailModal } from './components/EventDetailModal';
import { READY_LISTS } from './components/segments/ready-lists';
import { applySegmentDefinition, SavedSegmentsRail, type CoachList } from './components/segments/SavedSegmentsRail';
import { SaveSegmentDialog } from './components/segments/SaveSegmentDialog';
import { useSavedLists } from './components/segments/use-saved-lists';
import type { CoachUpdate } from '@/app/golf/actions/crm-coach-pages';
import { withUpdates } from './components/updates/coach-checks';
import { useUpdatesCount } from './components/updates/use-updates-count';
import { InboxView } from './components/inbox/InboxView';
import { SequencesView } from './components/sequences/SequencesView';
import { TemplateManager } from './components/TemplateManager';
import { AutomationsList } from './components/automations/AutomationsList';
import { SuppressionsAdminPanel } from './components/suppressions/SuppressionsAdminPanel';
import { LinksCard } from './components/settings/LinksCard';
import { SendingCard } from './components/settings/SendingCard';
import { YourDetails } from './components/settings/YourDetails';
import { SyncStatusPanel } from './components/sync/SyncStatusPanel';
import { CalendarView, type CRMEvent } from './components/CalendarView';
import type { ContactKind } from './components/coach/log-contact';
import { getCoachSigns } from '@/app/golf/actions/crm-coach-signs';
import { getCalendarConnection } from '@/app/golf/actions/crm-sync-health';
import { getInboxCounts, type InboxCounts } from '@/app/golf/actions/crm-unmatched';
import { restoreCoach } from '@/app/golf/actions/crm-activity';
import { signsOf } from '@/lib/crm/coach-signs';
import { ANY_APP, competitorToName } from '@/lib/crm/competitors';
import { saveSchoolAnswer } from '@/app/golf/actions/crm-competitors';
import { createCoachNote } from '@/app/golf/actions/crm-foundations';
import { errorText } from './components/error-text';
import {
  connectGoogleCalendar,
  googleConnectErrorMessage,
  pushPendingEventsToGoogle,
} from '@/lib/crm/google-calendar-client';
import {
  getCoachSequenceEnrollmentStatuses,
  type CoachEnrollmentSummary,
} from '@/app/golf/actions/crm-sequences';
import { setCoachAssignee } from '@/app/golf/actions/crm-assignee';
import { Button, IconButton } from '@/components/ui/button';
import { toast } from '@/components/ui/sonner';
import { logError } from '@/lib/error-logging';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
// Fairway primitives — the CRM shell paints on the Fairway design system
// (bg-canvas + `.fairway-ds` scope below), so chrome comes from here rather
// than the pre-Fairway `@/components/ui` shells.
import { SkeletonList } from '@/components/fairway';
import { getUserResilient } from '@/lib/auth/resilient-get-user';
import { fairwayScope } from '@/lib/redesign/flag';
import styles from './crm-shell.module.css';

// ============================================================================
// SIDEBAR TABS + shell contracts
// ============================================================================
// TABS / OUTREACH_SUBTABS / MOBILE_BAR_TABS / MOBILE_MORE_TABS and the
// suppression gate live in ./page-contracts (a page.tsx may only export the
// page component — extra named exports fail next build's page validation).

// Results is read now and then, so its code loads when it is opened, not with the coach list.
const UpdatesView = dynamic(() => import('./components/updates/UpdatesView').then((m) => m.UpdatesView), { ssr: false, loading: () => <div className="crm-card"><SkeletonList rows={6} label="Loading the updates" /></div> });
const loadingResults = () => <SkeletonList rows={6} label="Loading the results" />;
const PipelineResults = dynamic(() => import('./components/results/PipelineResults').then((m) => m.PipelineResults), { loading: loadingResults, ssr: false });
const EmailResults = dynamic(() => import('./components/results/EmailResults').then((m) => m.EmailResults), { loading: loadingResults, ssr: false });
const DeliveryResults = dynamic(() => import('./components/results/DeliveryResults').then((m) => m.DeliveryResults), { loading: loadingResults, ssr: false });

const loadingCompetitors = () => <SkeletonList rows={6} label="Loading the competitors" />;
const CompetitorsView = dynamic(() => import('./components/competitors/CompetitorsView').then((m) => m.CompetitorsView), { loading: loadingCompetitors, ssr: false });
const ResearchDialog = dynamic(() => import('./components/competitors/ResearchDialog').then((m) => m.ResearchDialog), { ssr: false });

/** What `crm_coaches` can hold: `blocked`, the owner, the competitor and the page check are not written this way. cell_phone is, and joins the generated types once its migration is applied. */
type CoachColumns = Omit<Partial<Coach>, 'assigned_to' | 'email_status' | 'competitor' | 'page_check' | 'cell_phone'>;

// ============================================================================
// MAIN COMPONENT
// ============================================================================
export default function CRMPage() {
  const searchParams = useSearchParams();

  // coaches state removed — using filteredCoaches (client-side) from allCoaches instead
  const [savedCoaches, setAllCoaches] = useState<Coach[]>([]);
  const competitors = useCompetitors();
  // {competitor} in an email comes from what their school uses, so it is put on each coach here, once.
  const { index: schoolIndex } = competitors;
  const allCoaches = useMemo(() => {
    if (!schoolIndex) return savedCoaches;
    return savedCoaches.map((c) => {
      const competitor = competitorToName((schoolIndex.bySchool.get(schoolIndex.keyOf(c.school)) ?? []).map((u) => ({ ...u, kind: u.product.kind, shortName: u.product.shortName })), c.program);
      return competitor ? { ...c, competitor } : c;
    });
  }, [savedCoaches, schoolIndex]);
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
  const activeTabRef = useRef(activeTab);
  useEffect(() => { activeTabRef.current = activeTab; }, [activeTab]);
  const [coachView, setCoachViewState] = useState<CoachViewId>('table');

  // Active sub-tab within the merged Outreach panel. Kept in local state and
  // mirrored to the URL via ?outreach= (same history.replaceState pattern as
  // the main tab) so deep links land on the right surface.
  const [outreachSubTab, setOutreachSubTabState] = useState<OutreachSubTabId>('overview');
  const [emailDates, setEmailDates] = useState<EmailDates>('all');
  const [deliveryDates, setDeliveryDates] = useState<ActivityWindow>('all');
  /** Mirrored to ?inbox=, like ?outreach=. */
  const [inboxSection, setInboxSectionState] = useState<InboxSectionId>('needs');

  const [filters, setFilters] = useState<Filters>(DEFAULT_FILTERS);

  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [conferences, setConferences] = useState<string[]>([]);
  // Compact "Assignee" scope for the Coaches toolbar. 'all' = no filter,
  // 'unassigned' = assigned_to is null, otherwise an exact assignee-label match.
  // Held in local state only; CoachFilters' contract is unchanged.
  const [tableView, setTableView] = useTableView();
  const [assigneeScope, setAssigneeScope] = useState<OwnerScope>('all');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  /** What is open on a phone, for the bar above it. */
  const [barItem, setBarItem] = useState<BarItem | null>(null);
  // Mobile "More" sheet (lists the destinations not on the bottom tab bar).
  const [moreSheetOpen, setMoreSheetOpen] = useState(false);
  // ⌘K / Ctrl+K command palette.
  const [cmdkOpen, setCmdkOpen] = useState(false);

  // Modals & Panels
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const savedLists = useSavedLists();
  const [savingList, setSavingList] = useState(false);
  const [updatingResearch, setUpdatingResearch] = useState(false);
  /** Won, lost or nurture was picked for someone. It isn't saved until the dialog says why. */
  const [closing, setClosing] = useState<{ coachId: string; status: ClosingStatus } | null>(null);
  // Holds only the id. `selectedCoach` itself is DERIVED from allCoaches
  // below so every mutation path (single update, bulk update, assignee
  // change, optimistic "contacted" flip) keeps the open detail panel in sync
  // automatically — no path needs its own explicit setSelectedCoach(...) call
  // anymore. CoachDetailPanel hydrates its own heavy/rarely-fetched columns
  // keyed off the id independently (see its `hydratedCoach` state), so
  // swapping the base coach reference here doesn't disturb that.
  const [selectedCoachId, setSelectedCoachId] = useState<string | null>(() => searchParams.get('coach'));
  // An archived coach is in no list, but their history still opens: their row is read when asked for.
  const [archivedCoach, setArchivedCoach] = useState<Coach | null>(null);
  // Derived — see the comment on selectedCoachId above. Recomputes only when
  // allCoaches or the selected id actually changes.
  const selectedCoach = useMemo(
    () => allCoaches.find((c) => c.id === selectedCoachId) ?? (archivedCoach?.id === selectedCoachId ? archivedCoach : null),
    [allCoaches, archivedCoach, selectedCoachId],
  );
  const [selectedSchool, setSelectedSchool] = useState<string | null>(null);
  const [logCoach, setLogCoach] = useState<Coach | null>(null);
  const [logKind, setLogKind] = useState<ContactKind | undefined>();
  const [scheduleModalCoach, setScheduleModalCoach] = useState<Coach | null>(null);
  const [scheduleModalDate, setScheduleModalDate] = useState<Date | undefined>(undefined);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState<CRMEvent | null>(null);
  /** The event opens at "How did it go?". */
  const [finishing, setFinishing] = useState(false);
  const [editingEvent, setEditingEvent] = useState<CRMEvent | null>(null);
  const [showBulkEmailModal, setShowBulkEmailModal] = useState(false);
  const [bulkEmailCoaches, setBulkEmailCoaches] = useState<Coach[]>([]);
  /** What the mass email starts from, once its coaches are picked. Undefined while nobody is picking. */
  const [groupFor, setGroupFor] = useState<{ start?: string }>();
  const [bulkStart, setBulkStart] = useState<string>();
  const [followupRecipients, setFollowupRecipients] = useState<
    Array<{ email: string; name?: string | null; coach_id?: string | null }>
  >([]);

  const [sequenceEnrollmentMap, setSequenceEnrollmentMap] = useState<Record<string, CoachEnrollmentSummary>>({});
  const [enrollmentsFailed, setEnrollmentsFailed] = useState(false);

  /** Who the writing window is open for. */
  const [writing, setWriting] = useState<WriteRequest[] | null>(null);
  const write = useCallback((requests: WriteRequest | WriteRequest[]) => setWriting([requests].flat()), []);
  const writeMany = useCallback((start?: string) => setGroupFor({ start }), []);

  // Google Calendar connection of the signed-in admin; null until known.
  const [calendarConnected, setCalendarConnected] = useState<boolean | null>(null);
  const [eventsVersion, setEventsVersion] = useState(0);
  // What is waiting in the Inbox, for the navigation badge.
  const [inboxCounts, setInboxCounts] = useState<InboxCounts | null>(null);
  const [inboxVersion, setInboxVersion] = useState(0);
  const [todayCounts, setTodayCounts] = useState<{ waiting: number; due: number } | null>(null);
  /** Who the Inbox opens on, when Today sent the operator there for one person. */
  const [inboxPerson, setInboxPerson] = useState<string | null>(null);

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
  /** The template a send window sent you to put right. */
  const [fixing, setFixing] = useState<string | null>(null);
  const setActiveTab = useCallback((tab: TabId) => {
    setActiveTabState(tab);
    // The address keeps up without a Next.js navigation or a server round trip, and Back returns to the tab before.
    writeAddress({ tab }, tab === activeTabRef.current ? 'same' : 'new');
    setFixing(null);
  }, []);
  const fix = useCallback((templateId: string | null) => {
    setActiveTab(templateId ? 'templates' : 'settings');
    setFixing(templateId);
  }, [setActiveTab]);
  const emailKit = useEmailKitState(allCoaches, write, fix, writeMany);

  // Switch the active Outreach sub-tab and mirror it to ?outreach= so deep
  // links to a specific email surface still work.
  const setOutreachSubTab = useCallback((sub: OutreachSubTabId) => {
    setOutreachSubTabState(sub);
    writeAddress({ outreach: sub });
  }, []);

  const setInboxSection = useCallback((section: InboxSectionId) => {
    setInboxSectionState(section);
    writeAddress({ inbox: section });
  }, []);

  // Switch the coach view (table / board / conferences) inside the 'list'
  // destination, mirrored to ?view= for deep links.
  const setCoachView = useCallback((view: CoachViewId) => {
    setCoachViewState(view);
    writeAddress({ view });
  }, []);

  // What the schools' pages say that the CRM doesn't. Decided one by one, so the count follows without a reload.
  const [updatesDecided, setUpdatesDecided] = useState(0);
  const updatesCount = useUpdatesCount(updatesDecided);
  const coachViews = COACH_VIEWS.map((view) => (view.id === 'updates' ? { ...view, count: updatesCount, countLabel: 'to look at' } : view));

  // Register the keyboard shortcut once, using a ref so we don't churn
  // listeners on every tab change. Shortcuts bind to STABLE tab ids via a
  // key→id lookup (not array index) so regrouping never re-points a key.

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
      savingList ||
      updatingResearch ||
      closing !== null ||
      !!selectedCoachId ||
      !!selectedSchool ||
      !!logCoach ||
      showScheduleModal ||
      !!selectedEvent ||
      showBulkEmailModal ||
      writing !== null ||
      cmdkOpen ||
      moreSheetOpen;
  }, [
    showAddModal,
    showImportModal,
    savingList,
    updatingResearch,
    closing,
    selectedCoachId,
    selectedSchool,
    logCoach,
    showScheduleModal,
    selectedEvent,
    showBulkEmailModal,
    writing,
    cmdkOpen,
    moreSheetOpen,
  ]);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) return;
      if (anyModalOpenRef.current) return;
      // A dialog that a tab opened itself, such as the one in Competitors that matches a school.
      if (e.target instanceof Element && e.target.closest('[role="dialog"]')) return;
      // ⌘C, ⌘S and ⌘1 belong to the browser, not to the tab shortcuts.
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      // Match against each tab's declared shortcut (case-insensitive for the
      // letter shortcut, e.g. "S" for Settings).
      const match = TABS.find((t) => t.shortcut.toLowerCase() === e.key.toLowerCase());
      if (match) {
        setActiveTab(match.id);
        return;
      }
      const moved = LEGACY_SHORTCUTS[e.key];
      if (moved) {
        setActiveTab(moved.tab);
        if (moved.outreach) setOutreachSubTab(moved.outreach);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTab, setOutreachSubTab]);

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
      writeAddress({ tab: alias.tab, ...(alias.view && { view: alias.view }), ...(alias.outreach && { outreach: alias.outreach }) });
    } else {
      const urlTab = rawTab as TabId | null;
      if (urlTab && TABS.some((t) => t.id === urlTab) && urlTab !== activeTabRef.current) {
        setActiveTabState(urlTab);
      }
      // Back to the first entry, whose address never named a tab. The window is asked too: the hook can be a step behind.
      if (!rawTab && activeTabRef.current !== 'today' && !new URLSearchParams(window.location.search).get('tab')) setActiveTabState('today');
    }
    // Promote a deep-linked Outreach sub-tab / coach view as well.
    const rawSub = searchParams.get('outreach') ?? '';
    const urlSub = LEGACY_OUTREACH[rawSub] ?? OUTREACH_SUBTABS.find((s) => s.id === rawSub)?.id;
    if (urlSub) setOutreachSubTabState(urlSub);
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
    'cell_phone',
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
      const [{ data, error: coachesError }, { data: doNotEmail, error: doNotEmailError }] = await Promise.all([fetchAllRowsResult((from, to) =>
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
          .range(from, to)),
      fetchAllRowsResult<{ email: string }>((from, to) => supabase.from('crm_email_suppressions').select('email').order('id').range(from, to)),
      ]);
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
      if (doNotEmailError) toast.error('The do-not-email list didn’t load', 'Check it in Settings before you email anyone.');
      const listed = new Set((doNotEmail ?? []).map((row) => row.email.trim().toLowerCase()));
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
        email_status: withDoNotEmail(c, listed),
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
      const uniqueConferences = [...new Set(coachData.map(c => c.conference))].filter(Boolean).sort();
      setConferences(uniqueConferences);
    } catch (err) {
      console.error('Failed to fetch all coaches:', describeError(err));
      toast.error('Couldn’t load the coaches', err instanceof Error ? err.message : 'Please refresh and try again.');
      // Populate the dedicated full-page error screen (below) — previously
      // only the toast fired, so a failed initial load rendered `allCoaches`
      // as an empty [] indistinguishable from a genuinely empty CRM.
      setError(err instanceof Error ? err.message : 'Please try again.');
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

  /** What coaches did: asked, wrote back, toured, opened. Read again when somebody in the Inbox was answered or filed. */
  // eslint-disable-next-line react-hooks/exhaustive-deps -- the version only asks for a new read
  const signs = useLoad(useCallback(() => getCoachSigns(), [inboxVersion]));
  const known = useMemo(() => ({ signs: signs.data ?? {}, enrollments: sequenceEnrollmentMap, competitors: competitors.index }), [signs.data, sequenceEnrollmentMap, competitors.index]);
  // Filtered here, not on the server: a round trip per keystroke made the search flicker.
  const filteredCoaches = useMemo(() => pickCoaches(allCoaches, filters, assigneeScope, known), [allCoaches, filters, assigneeScope, known]);
  /** The ready-made lists and the saved ones, each with who is on it now. */
  const lists = useMemo<CoachList[]>(
    () => [...READY_LISTS, ...(savedLists.lists ?? []).map((saved) => ({ id: saved.id, name: saved.name, filters: applySegmentDefinition(saved.definition), saved }))]
      .map((list) => {
        const coaches = allCoaches.length === 0 || (needsSigns(list.filters) && !signs.data) || (needsUses(list.filters) && !competitors.index) ? null : allCoaches.filter(coachFits(list.filters, known));
        return { ...list, coaches, count: coaches?.length ?? null };
      }),
    [savedLists.lists, allCoaches, known, signs.data, competitors.index],
  );
  /** What the filters need and don't have yet. Until it is in, the list has nobody on it and says why. */
  const waitsFor = [needsSigns(filters) && !signs.data ? signs : null, needsUses(filters) && !competitors.index ? competitors : null].filter((load) => load !== null);
  const listFailed = waitsFor.find((load) => load.error !== null);

  useEffect(() => { fetchAllCoaches(); }, [fetchAllCoaches]);

  // Per-coach sequence enrollment status -> the "Queued / Step N / Done" badge on
  // the Coaches + Conferences lists, so teammates working the list by hand don't
  // double-touch anyone.
  useEffect(() => {
    if (!savedCoaches.length) {
      setSequenceEnrollmentMap({});
      return;
    }
    let cancelled = false;
    const ids = savedCoaches.map((c) => c.id);
    getCoachSequenceEnrollmentStatuses(ids)
      .then((map) => {
        if (cancelled) return;
        setSequenceEnrollmentMap(map);
        setEnrollmentsFailed(false);
      })
      .catch((err) => {
        if (!cancelled) setEnrollmentsFailed(true);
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
  }, [savedCoaches]);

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
    refreshInboxCounts();
    if (activeTab === 'inbox' || activeTab === 'today') setInboxVersion((n) => n + 1);
  };
  // Today sends the operator to one person once. Later visits open on the list.
  useEffect(() => {
    if (activeTab !== 'inbox') setInboxPerson(null);
  }, [activeTab]);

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
    writeAddress({ gcal_error: null, gcal_connected: null });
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
  /** False when it didn't save, after saying so. */
  const updateCoach = async (coachId: string, updates: Partial<Coach>): Promise<boolean> => {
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
        .update(finalUpdates as CoachColumns)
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
      // The new address may be on the do-not-email list, or the old one was.
      if ('email' in updates) void fetchAllCoaches();
      return true;
    } catch (err) {
      console.error('Failed to update coach:', describeError(err));
      toast.error('That didn’t save', err instanceof Error ? err.message : 'Please try again.');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'update-coach', sport: 'golf', coachId },
        'high'
      );
      fetchAllCoaches();
      return false;
    }
  };

  /** False when it didn't save for everyone, after saying so. */
  const bulkUpdateCoaches = async (ids: string[], updates: Partial<Coach>): Promise<boolean> => {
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
          .update(finalUpdates as CoachColumns)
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
      return true;
    } catch (err) {
      console.error('Failed to bulk update:', describeError(err));
      toast.error('That didn’t save for everyone', err instanceof Error ? err.message : 'Please try again.');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'bulk-update-coaches', sport: 'golf', coachIds: ids },
        'high'
      );
      fetchAllCoaches();
      return false;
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
  }, []);
  // One side panel at a time: a school replaces the coach it was opened from.
  const handlePriorityChange = useCallback((id: string, priority: number) => {
    updateCoach(id, { priority });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const closePanel = () => {
    setSelectedCoachId(null);
    setSelectedSchool(null);
    refreshInboxBehindPanel();
  };
  useBackCloses(selectedCoachId !== null || selectedSchool !== null, closePanel);
  // The open coach is in the address, so it can be reloaded, bookmarked or sent.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('coach') !== selectedCoachId) writeAddress({ coach: selectedCoachId });
  }, [selectedCoachId]);
  // Forward opens them again.
  useEffect(() => {
    const onPop = () => setSelectedCoachId(new URLSearchParams(window.location.search).get('coach'));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  useEffect(() => {
    if (loading || error || !selectedCoachId || selectedCoach) return;
    let cancelled = false;
    supabase.from('crm_coaches').select('*').eq('id', selectedCoachId).maybeSingle().then(({ data, error: failed }) => {
      if (cancelled) return;
      if (data?.is_archived) return setArchivedCoach(data as Coach);
      // Added since the page loaded. Opened from the list, so what is changed in the panel shows.
      if (data) return void fetchAllCoaches();
      if (failed) toast.error('Couldn’t open that coach', 'Please try again.');
      else toast.error('That coach is no longer in the CRM');
      setSelectedCoachId(null);
    });
    return () => { cancelled = true; };
  }, [loading, error, selectedCoachId, selectedCoach, supabase, fetchAllCoaches]);
  const applyUpdates = useCallback((approved: CoachUpdate[]) => {
    setUpdatesDecided((n) => n + 1);
    // A new coach has to be loaded, and a new address may be on the do-not-email list.
    if (approved.some((u) => u.kind === 'new_coach' || u.kind === 'email')) void fetchAllCoaches();
    else setAllCoaches((all) => withUpdates(all, approved));
  }, [fetchAllCoaches]);
  const bringBack = async (coachId: string) => {
    try {
      await restoreCoach(coachId);
      await fetchAllCoaches();
      toast.success('Back in your coaches');
    } catch (err) {
      toast.error('That didn’t save', errorText(err));
    }
  };
  const handleSchoolClick = useCallback((school: string) => {
    setSelectedCoachId(null);
    setSelectedSchool(school);
  }, []);

  // Stable handlers for list/pipeline/conferences views — avoid creating
  // new function refs on every CRMPage render (which would defeat the
  // React.memo on CoachTableRow).
  const handleStatusChange = useCallback((id: string, status: CoachStatus) => {
    if (isClosing(status)) return setClosing({ coachId: id, status });
    void updateCoach(id, { status });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const closingCoach = closing && (allCoaches.find((c) => c.id === closing.coachId) ?? null);
  /** The note goes last: everything before it can safely be saved again when one of them fails. */
  const closeCoach = async (coach: Coach, { status, reason, reasonWords, competitorId, notes }: WinLossSubmission) => {
    if (!(await updateCoach(coach.id, { status }))) throw new Error('The stage didn’t change. Please try again.');
    const product = competitorId ? competitors.index?.products.get(competitorId) : undefined;
    if (product && reason === 'competitor') {
      const { error: failed } = await saveSchoolAnswer({
        school: coach.school, productId: product.id, answer: status === 'won' ? 'stopped' : 'uses', program: coach.program, said: notes, cameFrom: 'deal', coachId: coach.id,
      });
      if (failed) throw new Error('The stage changed, but what they use didn’t save. Please try again.');
      competitors.reload();
    }
    const why = `${STATUS_CONFIG[status].label}: ${reasonWords}${product ? ` (${product.shortName})` : ''}`;
    try {
      await createCoachNote({ coach_id: coach.id, body: notes ? `${why}\n${notes}` : why, kind: 'note' });
    } catch {
      throw new Error('The stage changed, but the reason didn’t save on their history. Please try again.');
    }
    // An open panel's history is behind.
    setEventsVersion((v) => v + 1);
    setClosing(null);
  };
  const handleLogContact = useCallback((coach: Coach, kind?: ContactKind) => {
    setLogKind(kind);
    setLogCoach(coach);
  }, []);

  /** Someone got an email, so they count as contacted now and not when the list is next read. */
  const markWritten = useCallback((coachId: string, followUpAt?: string | null) => {
    const now = new Date().toISOString();
    setAllCoaches((prev) => prev.map((c) => (c.id !== coachId ? c : {
      ...c,
      last_contacted_at: now,
      updated_at: now,
      status: c.status === 'new_lead' ? 'contacted' : c.status,
      next_follow_up_at: followUpAt ?? c.next_follow_up_at,
    })));
  }, []);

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
        toast.error('The owner didn’t save');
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

    if (action === 'write') {
      const some = allCoaches.filter((c) => selectedIds.has(c.id) && c.email && !isSuppressedEmailStatus(c.email_status));
      if (some.length === 0) return void toast('None of them can be emailed');
      if (some.length < ids.length) toast(`${ids.length - some.length} left out`, { description: 'They have no address, or shouldn’t be emailed.' });
      write(some.map((c) => ({ coachId: c.id })));
      return;
    }
    if (action === 'email') {
      const selected = allCoaches.filter(c => ids.includes(c.id));
      setBulkEmailCoaches(selected);
      setShowBulkEmailModal(true);
      return;
    }

    try {
      // After a failure the same coaches stay picked, to try again.
      let saved = true;
      if (action === 'status') saved = await bulkUpdateCoaches(ids, { status: value as CoachStatus });
      else if (action === 'priority') saved = await bulkUpdateCoaches(ids, { priority: value as number });
      else if (action === 'star') saved = await bulkUpdateCoaches(ids, { is_starred: true });
      else if (action === 'unstar') saved = await bulkUpdateCoaches(ids, { is_starred: false });
      else if (action === 'delete') {
        // Archived, never deleted: they can be brought back. The selection bar has already asked.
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
      if (saved) setSelectedIds(new Set());
    } catch (err) {
      console.error('Bulk action failed:', describeError(err));
      toast.error('That didn’t save for everyone', err instanceof Error ? err.message : 'Please try again.');
      logError(
        err instanceof Error ? err : new Error(String(err)),
        { component: 'CRMPage', action: 'bulk-action', sport: 'golf', bulkAction: action, coachIds: ids },
        'high'
      );
    }
  };

  const exportToCSV = () => {
    if (waitsFor.length > 0) return void toast.error('The list isn’t ready', 'Its filters are still loading, or didn’t load.');
    const headers = ['Name', 'Email', 'School', 'Conference', 'Division', 'Program', 'Status', 'Priority', 'Starred', 'Interest', 'Last Contact', 'Notes'];
    const rows = filteredCoaches.map((c: Coach) => [
      c.name, c.email || '', c.school, c.conference, c.division, c.program,
      STATUS_CONFIG[c.status]?.label || c.status,
      PRIORITY_CONFIG[c.priority]?.label || 'Normal',
      c.is_starred ? 'Yes' : 'No',
      signs.data ? signsOf(signs.data[c.id])[0]?.label ?? '' : 'Not loaded',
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

  // ============================================================================
  // COMPUTED
  // ============================================================================
  const schools = useMemo(
    () => (activeTab === 'competitors' && competitors.index ? schoolRows(savedCoaches, competitors.index) : []),
    [activeTab, savedCoaches, competitors.index],
  );
  const inPipeline = useMemo(() => allCoaches.filter((c) => !OUTSIDE_PIPELINE.includes(c.status)).length, [allCoaches]);

  // One badge, on the Inbox: people waiting for an answer and mail nobody has filed. Today is the landing page.
  const navBadge = (id: TabId): number => {
    if (id === 'inbox' && inboxCounts) return inboxCounts.waiting + inboxCounts.other;
    return 0;
  };

  /** Everyone's coaches, so what shows is what the list's count says. */
  const openList = (next: Filters) => {
    setFilters(next);
    setAssigneeScope('all');
    setActiveTab('list');
  };
  const openCoachById = (coachId: string) => {
    setSelectedSchool(null);
    setSelectedCoachId(coachId);
  };
  const rowActions = useMemo<CoachRowActions>(() => ({
    onLogContact: handleLogContact,
    onStatusChange: handleStatusChange,
    onToggleStar: toggleStar,
    onPriorityChange: handlePriorityChange,
    onSetAssignee: handleSetAssignee,
    onSchoolClick: handleSchoolClick,
    onWrite: (coach) => write({ coachId: coach.id }),
  }), [handleLogContact, handleStatusChange, toggleStar, handlePriorityChange, handleSetAssignee, handleSchoolClick, write]);
  const retryList = () => waitsFor.forEach((load) => load.reload());
  const coachTable: Omit<CoachTableProps, 'group'> = {
    coaches: filteredCoaches,
    loading: loading || (waitsFor.length > 0 && !listFailed),
    error: listFailed !== undefined,
    onRetry: retryList,
    view: tableView,
    selectedIds,
    onSelectionChange: setSelectedIds,
    onCoachClick: handleCoachClick,
    actions: rowActions,
    signs: known.signs,
    enrollments: sequenceEnrollmentMap,
    competitors: competitors.index,
  };

  const activeDestination = TABS.find((t) => t.id === activeTab) ?? TABS[0];
  // One true sentence under the title. The counts used to sit in four pills on every page, whatever the page was about.
  const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString()} ${n === 1 ? one : many}`;
  const pageLine = ((): string | null => {
    if (loading && (activeTab === 'today' || activeTab === 'list')) return 'Loading your coaches';
    if (activeTab === 'today') {
      // Counted from what the page shows; nothing is said until both lists are in, or when one failed.
      if (!todayCounts) return null;
      const due = todayCounts.due > 0 ? `${plural(todayCounts.due, 'follow-up is', 'follow-ups are')} due` : 'No follow-ups are due';
      return `${plural(todayCounts.waiting, 'person is', 'people are')} waiting for an answer. ${due}.`;
    }
    if (activeTab === 'list') {
      if (error) return null;
      if (filteredCoaches.length < allCoaches.length && waitsFor.length === 0) {
        const some = `${filteredCoaches.length.toLocaleString()} of ${plural(allCoaches.length, 'coach', 'coaches')}`;
        if (!needsUses(filters) || !competitors.index) return `${some}.`;
        const { index } = competitors;
        const at = new Set(filteredCoaches.map((c) => index.keyOf(c.school))).size;
        const what = filters.uses === ANY_APP ? 'a golf app' : index.products.get(filters.uses!)?.shortName ?? 'that product';
        return `${some}, at the ${plural(at, 'school')} where ${what} is confirmed${filters.usesUnsure ? ', likely or unsure' : ' or likely'}.`;
      }
      return `${plural(allCoaches.length, 'coach', 'coaches')}, ${inPipeline.toLocaleString()} in your pipeline.`;
    }
    if (activeTab === 'competitors' && competitors.data && competitors.data.products.length > 0 && !loading && !error) {
      const proven = schools.filter((s) => s.uses.some((u) => u.proofs > 0)).length;
      return `${plural(competitors.data.products.length, 'product')}. ${proven.toLocaleString()} of your ${plural(schools.length, 'school')} have proof of at least one.`;
    }
    return `${activeDestination.description}.`;
  })();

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
    <EmailKitContext.Provider value={emailKit}>
    <div className={fairwayScope(styles.shell, 'crm-frame flex min-h-dvh font-fw-sans text-text-primary')}>
      <CrmPhoneTopBar
        title={barItem?.title ?? activeDestination.label}
        onBack={barItem?.onBack}
        onSearch={() => setCmdkOpen(true)}
        onAdd={() => setShowAddModal(true)}
      />
      <CrmSidebar active={activeTab} onSelect={setActiveTab} badge={navBadge} collapsed={sidebarCollapsed}>
        <SavedSegmentsRail lists={lists} saved={savedLists} filters={filters} showing={activeTab === 'list'} onApply={openList} onSave={() => setSavingList(true)} />
      </CrmSidebar>

      <PhoneBarContext.Provider value={setBarItem}>
      {/* min-w-0 lets a wide table scroll inside its card instead of pushing the page past a phone's edge. */}
      <main
        className={cn(
          'crm-page flex min-h-dvh min-w-0 flex-1 flex-col max-lg:pt-[calc(52px+env(safe-area-inset-top))] lg:min-h-0',
          sidebarCollapsed ? 'lg:ml-[64px]' : 'lg:ml-[232px]',
        )}
      >
        <CrmTopBar
          collapsed={sidebarCollapsed}
          onToggleSidebar={() => setSidebarCollapsed((c) => !c)}
          onSearch={() => setCmdkOpen(true)}
        />
        {/* The phone's bottom padding clears the tab bar. */}
        <div className="flex-1 overflow-auto px-4 pb-[calc(5rem+env(safe-area-inset-bottom))] pt-3 lg:px-10 lg:pb-10 lg:pt-2">
          <CrmPageHead
            title={activeDestination.label}
            line={pageLine}
            actions={
              activeTab === 'list' ? (
                <>
                  <Button variant="primary" onClick={() => setShowAddModal(true)} className={CRM_PRIMARY_ACTION_CLASS}>
                    <IconPlus size={16} aria-hidden /> Add coach
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <IconButton variant="default" aria-label="Import or export" className={CRM_ICON_ACTION_CLASS}>
                        <IconMoreHorizontal size={18} aria-hidden />
                      </IconButton>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="crm-menu">
                      <DropdownMenuItem onSelect={() => setShowImportModal(true)}>
                        <IconUpload size={16} aria-hidden /> Import coaches
                      </DropdownMenuItem>
                      <DropdownMenuItem onSelect={exportToCSV}>
                        <IconDownload size={16} aria-hidden /> Export coaches
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </>
              ) : activeTab === 'competitors' ? (
                <Button variant="ghost" onClick={() => setUpdatingResearch(true)} className={CRM_SECONDARY_ACTION_CLASS}>Update research</Button>
              ) : undefined
            }
          />
          {/* ── Today Work Queue (DEFAULT) ── */}
          {activeTab === 'today' && (
            error ? (
              <CoachLoadErrorCard error={error} onRetry={() => { setError(null); fetchAllCoaches(); }} />
            ) : (
              <TodayView
                signs={signs}
                coaches={allCoaches}
                loading={loading}
                refreshKey={inboxVersion}
                eventsKey={eventsVersion}
                onOpenCoach={openCoachById}
                onOpenInbox={(person) => {
                  setInboxPerson(person ?? null);
                  setInboxSection('needs');
                  setActiveTab('inbox');
                }}
                onOpenCalendar={() => setActiveTab('calendar')}
                onOpenEvent={setSelectedEvent}
                onFinishEvent={(event) => { setFinishing(true); setSelectedEvent(event); }}
                onSchedule={(coach) => { setScheduleModalCoach(coach); setShowScheduleModal(true); }}
                onLogged={(coachId, updates) => { void updateCoach(coachId, updates); }}
                onChanged={refreshInboxCounts}
                onCoachAdded={() => { void fetchAllCoaches(); }}
                onFollowUpSet={(coachId, followUpAt) => {
                  setAllCoaches((prev) =>
                    prev.map((c) => (c.id === coachId ? { ...c, next_follow_up_at: followUpAt } : c)),
                  );
                }}
                onLogTouch={handleLogContact}
                onSetAssignee={handleSetAssignee}
                enrollmentMap={sequenceEnrollmentMap}
                enrollmentsFailed={enrollmentsFailed}
                onSent={markWritten}
                onCounts={setTodayCounts}
              />
            )
          )}

          {/* ── Coaches Tab ── ONE destination for the coach list, with a
              segmented view switcher (Table / Board / Conferences). The three
              views share the same filters and selection. */}
          {activeTab === 'list' && (
            error ? (
              <CoachLoadErrorCard error={error} onRetry={() => { setError(null); fetchAllCoaches(); }} />
            ) : (
              <div className="space-y-3">
                {coachView === 'updates' && <CrmSegmented label="Coach views" value={coachView} options={coachViews} onChange={setCoachView} />}
                {coachView !== 'updates' && <CoachFilters
                  filters={filters}
                  setFilters={setFilters}
                  conferences={conferences}
                  statusConfig={STATUS_CONFIG}
                  owner={assigneeScope}
                  onOwnerChange={setAssigneeScope}
                  lists={lists}
                  saved={savedLists}
                  onSave={() => setSavingList(true)}
                  competitors={competitors.index}
                >
                  <div className="flex items-center gap-2 max-sm:w-full sm:ml-auto">
                    <CrmSegmented label="Coach views" value={coachView} options={coachViews} onChange={setCoachView} />
                    {coachView !== 'board' && <TableViewMenu view={tableView} onChange={setTableView} grouping={coachView === 'table'} />}
                  </div>
                </CoachFilters>}
                {coachView === 'board' && listFailed && (
                  <CrmNotice tone="danger" title="Couldn’t load what this list is filtered by" action={<Button variant="ghost" onClick={retryList} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{listFailed.error}</CrmNotice>
                )}
                {coachView === 'updates' && (loading ? <div className="crm-card"><SkeletonList rows={6} label="Loading the updates" /></div> : (
                  <UpdatesView coaches={allCoaches} onOpenCoach={openCoachById} onMerged={() => { void fetchAllCoaches(); }} onDecided={applyUpdates} />
                ))}
                {coachView === 'table' && (
                  <div className="crm-card overflow-clip">
                    <CoachTable {...coachTable} group={tableView.bySchool ? 'school' : null} />
                  </div>
                )}
                {coachView === 'conferences' && <ConferenceGroupView {...coachTable} />}
                {coachView === 'board' && !listFailed && (
                  <PipelineView
                    loading={coachTable.loading}
                    signs={known.signs}
                    coaches={filteredCoaches}
                    onCoachClick={handleCoachClick}
                    onStatusChange={handleStatusChange}
                    onToggleStar={toggleStar}
                    pipelineStages={PIPELINE_STAGES}
                    onBulkUpdate={bulkUpdateCoaches}
                    onRefresh={refreshData}
                    selectedIds={selectedIds}
                    onSelectionChange={setSelectedIds}
                  />
                )}
              </div>
            )
          )}

          {/* ── Competitors Tab ── what each product is, who uses it, and what to check. */}
          {activeTab === 'competitors' && (
            error ? (
              <CoachLoadErrorCard error={error} onRetry={() => { setError(null); fetchAllCoaches(); }} />
            ) : (
              <CompetitorsView
                competitors={competitors}
                rows={schools}
                loadingCoaches={loading}
                onOpenSchool={handleSchoolClick}
                onShowCoaches={({ uses, division }) => {
                  setCoachView('table');
                  openList({ ...DEFAULT_FILTERS, uses, division: division as Filters['division'] });
                }}
                onUpdateResearch={() => setUpdatingResearch(true)}
              />
            )
          )}

          {activeTab === 'outreach' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <CrmSegmented label="Results" value={outreachSubTab} options={OUTREACH_SUBTABS} onChange={setOutreachSubTab} />
                {outreachSubTab === 'email' && <DateMenu value={emailDates} options={EMAIL_DATES} onChange={setEmailDates} />}
                {outreachSubTab === 'resend' && <DateMenu value={deliveryDates} options={DELIVERY_DATES} onChange={setDeliveryDates} />}
              </div>
              {outreachSubTab === 'overview' && (
                error ? (
                  <CoachLoadErrorCard error={error} onRetry={() => { setError(null); fetchAllCoaches(); }} />
                ) : (
                  <PipelineResults
                    loading={loading}
                    coaches={allCoaches}
                    onOpenStages={() => { setCoachView('board'); setActiveTab('list'); }}
                    onOpenNewLeads={() => { setCoachView('table'); openList({ ...DEFAULT_FILTERS, status: 'new_lead' }); }}
                    onOpenToday={() => setActiveTab('today')}
                    onOpenCoach={handleCoachClick}
                  />
                )
              )}
              {outreachSubTab === 'email' && <EmailResults dates={emailDates} onOpenCoach={openCoachById} />}
              {outreachSubTab === 'resend' && (
                <DeliveryResults dates={deliveryDates} coaches={allCoaches} onBlocked={() => { void fetchAllCoaches(); }} onSendFollowup={handleSendFollowup} />
              )}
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
              person={inboxPerson}
              onOpenSettings={() => setActiveTab('settings')}
              onCoachClick={openCoachById}
              onLogContact={(coachId) => {
                const coach = allCoaches.find((c) => c.id === coachId);
                if (coach) handleLogContact(coach);
              }}
            />
          )}

          {/* ── Calendar Tab ── the schedule surface for crm_events.

              The CRM had no calendar before this. Events could be created
              (from a coach row) and read one coach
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
              coaches={allCoaches}
              onOpenCoach={openCoachById}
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
          {activeTab === 'sequences' && <SequencesView lists={lists} />}

          {/* ── Templates Tab — in-app email template lifecycle ── */}
          {activeTab === 'templates' && <TemplateManager key={fixing} start={fixing} onOpenSettings={() => setActiveTab('settings')} />}

          {/* ── Settings Tab ── */}
          {activeTab === 'settings' && (
            <div className="space-y-4 lg:space-y-6">
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
                <YourDetails />
                <div className="space-y-4 lg:space-y-6">
                  <LinksCard />
                  <SendingCard />
                </div>
              </div>
              <SyncStatusPanel
                onOpenCoach={(coachId) => {
                  const coach = allCoaches.find((c) => c.id === coachId);
                  if (coach) handleCoachClick(coach);
                }}
              />
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2 lg:gap-6">
                <div><AutomationsList /></div>
                <div><SuppressionsAdminPanel onChanged={() => { void fetchAllCoaches(); }} /></div>
              </div>
            </div>
          )}
        </div>
      </main>
      </PhoneBarContext.Provider>

      <CrmPhoneNav
        active={activeTab}
        onSelect={setActiveTab}
        badge={navBadge}
        onImport={() => setShowImportModal(true)}
        onExport={exportToCSV}
        onSheetChange={setMoreSheetOpen}
      />

      {/* ═══════════════════ Overlays ═══════════════════ */}

      {/* ⌘K / Ctrl+K command palette */}
      <CrmCommandPalette
        open={cmdkOpen}
        onOpenChange={setCmdkOpen}
        destinations={TABS.map((t) => ({ id: t.id, label: t.label }))}
        onNavigate={(id) => setActiveTab(id as TabId)}
        onNewCoach={() => setShowAddModal(true)}
        onOpenSchool={handleSchoolClick}
        lists={lists}
        onOpenList={(id) => { const list = lists.find((l) => l.id === id); if (list) openList(list.filters); }}
        onCompose={() => {
          // An email is open under the palette. Its coaches must not change while it is being written.
          if (showBulkEmailModal) return;
          // Only ever the coaches the operator picked. This used to open the
          // bulk composer addressed to the whole CRM.
          if (selectedIds.size === 0) {
            writeMany();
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
        />
      )}

      {selectedCoach && (
        <CoachPanel
          key={selectedCoach.id}
          coach={selectedCoach}
          signs={known.signs[selectedCoach.id]}
          onClose={closePanel}
          onUpdate={(updates) => {
            // The stage alone is the panel's stage menu: a closing one is asked about first, like everywhere else.
            if (Object.keys(updates).length !== 1 || !isClosing(updates.status)) return updateCoach(selectedCoach.id, updates);
            setClosing({ coachId: selectedCoach.id, status: updates.status });
            return Promise.resolve(false);
          }}
          onBringBack={selectedCoach.is_archived ? () => bringBack(selectedCoach.id) : undefined}
          onSetAssignee={handleSetAssignee}
          onOpenSchool={handleSchoolClick}
          onSchedule={(coach) => { setScheduleModalCoach(coach); setShowScheduleModal(true); }}
          refreshKey={eventsVersion}
          onAnswered={refreshInboxCounts}
        />
      )}
      {selectedSchool && (
        <SchoolPanel
          school={selectedSchool}
          coaches={allCoaches}
          onClose={closePanel}
          onCoachClick={handleCoachClick}
          refreshKey={eventsVersion}
        >
          <SchoolUses key={selectedSchool} school={selectedSchool} competitors={competitors} />
        </SchoolPanel>
      )}
      {closing && closingCoach && (
        <WinLossDialog coach={closingCoach} newStatus={closing.status} index={competitors.index} onClose={() => setClosing(null)} onSubmit={(input) => closeCoach(closingCoach, input)} />
      )}
      {logCoach && (
        <LogContactDialog
          coach={logCoach}
          kind={logKind}
          onClose={() => { setLogCoach(null); refreshInboxBehindPanel(); }}
          onLogged={(updates) => { if (Object.keys(updates).length > 0) void updateCoach(logCoach.id, updates); }}
        />
      )}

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
          finish={finishing}
          onClose={() => { setSelectedEvent(null); setFinishing(false); }}
          onEdit={() => { setEditingEvent(selectedEvent); setShowScheduleModal(true); setSelectedEvent(null); setFinishing(false); }}
          onRefresh={refreshEvents}
          onOpenCoach={(id) => { setSelectedEvent(null); setFinishing(false); openCoachById(id); }}
        />
      )}
      {showAddModal && (
        <AddCoachModal
          onClose={() => setShowAddModal(false)}
          onSuccess={() => { setShowAddModal(false); refreshData(); }}
        />
      )}
      {writing && (
        <WriteDialog
          requests={writing}
          signs={signs.data ?? undefined}
          enrollments={sequenceEnrollmentMap}
          onSent={({ coachId, followUpAt }) => {
            if (coachId) markWritten(coachId, followUpAt);
            // The open panel's history, the Inbox and Today are behind.
            setEventsVersion((v) => v + 1);
            refreshInboxBehindPanel();
          }}
          onClose={() => setWriting(null)}
        />
      )}
      {savingList && <SaveSegmentDialog filters={filters} onClose={() => setSavingList(false)} onSaved={savedLists.add} />}
      {updatingResearch && <ResearchDialog onClose={() => setUpdatingResearch(false)} onSaved={competitors.reload} />}
      {showImportModal && (
        <ImportModal
          onClose={() => setShowImportModal(false)}
          onSuccess={() => { setShowImportModal(false); refreshData(); }}
        />
      )}
      {groupFor && (
        <PickGroupDialog
          coaches={allCoaches}
          lists={lists}
          onClose={() => setGroupFor(undefined)}
          onPick={(picked) => {
            setBulkEmailCoaches(picked);
            setBulkStart(groupFor.start ?? '');
            setGroupFor(undefined);
            setShowBulkEmailModal(true);
          }}
        />
      )}
      {showBulkEmailModal && (bulkEmailCoaches.length > 0 || followupRecipients.length > 0) && (
        <BulkEmailModal
          coaches={bulkEmailCoaches}
          start={bulkStart}
          sorted={bulkStart !== undefined}
          prefilledRecipients={followupRecipients}
          onClose={() => {
            setShowBulkEmailModal(false);
            setBulkEmailCoaches([]);
            setBulkStart(undefined);
            setFollowupRecipients([]);
          }}
          onSuccess={() => { setSelectedIds(new Set()); refreshData(); }}
        />
      )}
    </div>
    </EmailKitContext.Provider>
  );
}

/** The coaches didn't load. It stands in for the tab's content only, so the menus and the other tabs keep working. */
function CoachLoadErrorCard({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <CrmNotice tone="danger" title="Couldn’t load the coaches" action={<Button variant="ghost" onClick={onRetry} className={CRM_SECONDARY_ACTION_CLASS}>Try again</Button>}>{error}</CrmNotice>
  );
}
