'use client';

import { Megaphone, Plane, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { deletePracticePlan } from '@/app/golf/actions/practice-plans';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import type { ChHubAnnouncement, ChHubFile, ChHubRsvp, ChHubTask, ChHubTrip, ChHubUpdate, ChRsvp, ChTeamHub } from '../../data/hub';
import { PROVISIONAL_ID } from '../../data/hub-shape';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { FAILURE_COPY } from '../../ui/Notices';
import { PageRefreshNotice, RefreshNotice } from '../../ui/RefreshNotice';
import { InlineNotice } from '../../ui/Notices';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Swap } from '../../ui/Swap';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { chReport, chTrail } from '../../lib/track';
import { normalise, useAction, type ServerResult } from '../../lib/use-action';
import { useChPhone } from '../../lib/use-phone';
import { HUB_TAB_SHORT, HUB_TABS, type ChHubTab } from '../../lib/hub-tabs';
import { Segmented } from '../../ui/Segmented';
import { PhoneTop } from '../../shell/phone-chrome';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { HubStrip, TaskBoard } from './band';
import { hubStrip, queueOf, tabAttention, taskFigures } from './hub-summary';
import { Announcement, Documents, NewAnnouncementLine, Tasks, TripPass, Updates } from './parts';
import { FilesTile, PostTile, QueueTile, TasksTile, TripTile, WaitingOn, WeekTile } from './widgets';
import { AssignSheet, ComposeSheet, ConfirmDelete, TripSheet, type ChAnnouncementEdit } from './sheets';
import { TripEditSheet } from './trip-edit';
import { HubNext } from './next/HubNext';
import { hubTabBadges, hubTabDir } from '../../lib/hub-tab-logic';
import { uploadRefusal } from './upload-rules';
import { LIVE_HUB_WRITES, type ChHubWrites } from './writes';
import { useToast } from '../../ui/Toast';
import '../../styles/hub.css';
import { ListPresence } from '../../ui/ListPresence';
import { LargeTitle } from '../../ui/LargeTitle';

// The tabs and their `?tab=` parser live in a plain module so the server route can call the parser.
export { parseHubTab, type ChHubTab } from '../../lib/hub-tabs';

type Pending = { kind: 'ann'; a: ChHubAnnouncement } | { kind: 'task'; t: ChHubTask } | { kind: 'file'; f: ChHubFile } | { kind: 'trip'; t: ChHubTrip } | null;

const withId = (id: string) => (s: Set<string>) => new Set(s).add(id);
const withoutId = (id: string) => (s: Set<string>) => {
  const next = new Set(s);
  next.delete(id);
  return next;
};

/**
 * An optimistic change that lives inside its action, so the error toast's Retry (which re-runs the action, not the
 * handler that called it) shows the change again: `apply` shows it at once, `undo` puts things back when the write is
 * refused or throws. useAction turns a throw into a failure, so undo runs before the throw goes on.
 */
async function optimistic<T>(apply: () => void, undo: () => void, write: () => Promise<ServerResult<T>>): Promise<ServerResult<T>> {
  apply();
  try {
    const res = await write();
    if (!normalise(res).success) undo();
    return res;
  } catch (err) {
    undo();
    throw err;
  }
}

/**
 * Team Hub (design/handoff/hub.jsx; spec docs/clubhouse/phone/team-hub.md):
 * one page for both roles. A player replies to events, acknowledges posts,
 * checks off tasks and opens the team's files and trips; a coach posts, plans
 * trips, assigns tasks and shares files, and sees who has replied, read and
 * done each. Every change is optimistic where it can be undone by a failure,
 * and every failure keeps what was typed (useAction's toasts, D-69).
 */
/**
 * P010-A3: the Announcements tab's right margin on desktop, for the coach: the post in view and how many have read it,
 * held in place while the page scrolls. Only what the page already has (the count and the recipients); the names are
 * in Messages' announcement pane.
 */
function ReadMargin({ anns }: { anns: ChHubAnnouncement[] }) {
  const [id, setId] = useState(anns[0]!.id);
  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') return;
    const seen = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) seen.set((e.target as HTMLElement).dataset.ann!, e.isIntersecting ? e.intersectionRatio : 0);
        const best = [...seen].sort((a, b) => b[1] - a[1])[0];
        if (best && best[1] > 0) setId(best[0]);
      },
      { threshold: [0, 0.25, 0.5, 0.75, 1] },
    );
    for (const el of document.querySelectorAll<HTMLElement>('.ch-hb-list [data-ann]')) io.observe(el);
    return () => io.disconnect();
  }, [anns]);
  const a = anns.find((x) => x.id === id) ?? anns[0]!;
  const left = Math.max(0, a.recipients - a.ackCount);
  const pct = a.recipients ? Math.round((a.ackCount / a.recipients) * 100) : 0;
  return (
    <aside className="ch-hb-margin" aria-label="Who has read it" aria-live="polite">
      <span className="ch-hb-margin__k">{a.needAck ? 'Acknowledged' : 'Read'}</span>
      <b className="ch-hb-margin__t">{a.title}</b>
      <span className="ch-hb-reads ch-num">
        <span className="ch-hb-reads__t" aria-hidden="true">
          <i style={{ '--ch-hb-p': pct / 100 } as CSSProperties} />
        </span>
        {a.ackCount} of {a.recipients}
      </span>
      <span className="ch-hb-margin__n ch-num">{left === 0 ? 'Everyone has.' : `${left} ${left === 1 ? 'hasn’t' : 'haven’t'} yet.`}</span>
    </aside>
  );
}

export function TeamHub({
  data,
  writes = LIVE_HUB_WRITES,
  initialTab,
  viewerName,
  focusTask,
  focusTrip,
  nextUp = false,
}: {
  data: ChTeamHub;
  /** Team Hub "Next up" (clubhouse_team_hub_next, off): the redesigned tab bodies, badges and slide. */
  nextUp?: boolean;
  writes?: ChHubWrites;
  initialTab?: ChHubTab;
  viewerName: string;
  /** A task a notification named (`?task=`): its row scrolls into view and is lit once. */
  focusTask?: string | null;
  /** A trip Calendar's View itinerary named (`?tab=travel&trip=`): Travel scrolls it into view once. */
  focusTrip?: string | null;
}) {
  const router = useRouter();
  const phone = useChPhone();
  const coach = data.role === 'coach';
  // A task named without a tab (an older notification's `?task=`) opens Tasks: Home's tiles hold no task rows to light.
  const [tab, setTab] = useState<ChHubTab>(initialTab ?? (focusTask ? 'tasks' : 'home'));
  // Consumed by the row on its first paint, so a later toggle, refresh or tab switch never scrolls back to it.
  const [taskToFocus, setTaskToFocus] = useState<string | null>(focusTask ?? null);
  // A new address on the same page (a notification's ?tab=tasks&task= while Team Hub is open) re-renders the route
  // without remounting it, so the tab and the task follow the address; the page stood on its first tab (2026-10-14).
  const [tripToFocus, setTripToFocus] = useState<string | null>(focusTrip ?? null);
  const [seenAddress, setSeenAddress] = useState({ initialTab, focusTask, focusTrip });
  if (seenAddress.initialTab !== initialTab || seenAddress.focusTask !== focusTask || seenAddress.focusTrip !== focusTrip) {
    setSeenAddress({ initialTab, focusTask, focusTrip });
    if (initialTab && initialTab !== seenAddress.initialTab) setTab(initialTab);
    else if (!initialTab && focusTask && focusTask !== seenAddress.focusTask) setTab('tasks');
    if (focusTask && focusTask !== seenAddress.focusTask) setTaskToFocus(focusTask);
    if (focusTrip && focusTrip !== seenAddress.focusTrip) setTripToFocus(focusTrip);
  }
  const taskFocused = () => setTaskToFocus(null);
  const tripFocused = () => setTripToFocus(null);
  // The thumb moves on the press (CH-10602, now ui/Segmented's); the panel renders just behind it.
  const shownTab = useDeferredValue(tab);
  // "Next up" slides the panel the way the tabs were travelled (MOTION 2): right of the old tab, in from the right.
  const [tabDir, setTabDir] = useState<1 | -1>(1);
  const reduced = useChReducedMotion();
  const [replies, setReplies] = useState(() => new Map<string, ChRsvp>());
  const [acked, setAcked] = useState(() => new Set<string>());
  const [pendingWrites, setPendingWrites] = useState(() => new Set<string>());
  const [done, setDone] = useState(() => new Set<string>());
  // Tasks the player unticked this visit, over what the page loaded as completed.
  const [undone, setUndone] = useState(() => new Set<string>());
  const [gone, setGone] = useState(() => new Set<string>());
  const [compose, setCompose] = useState(false);
  // The post open in the edit sheet, and the edits that have landed (shown at once; the page's read follows).
  const [editing, setEditing] = useState<ChHubAnnouncement | null>(null);
  const [edited, setEdited] = useState(() => new Map<string, ChAnnouncementEdit>());
  const [tripOpen, setTripOpen] = useState(false);
  // The trip open in the edit sheet.
  const [editingTrip, setEditingTrip] = useState<ChHubTrip | null>(null);
  const [assign, setAssign] = useState(false);
  // A post or a task drawn the moment it is sent (F-0045), until the page's next read brings the real row.
  const [provAnns, setProvAnns] = useState<ChHubAnnouncement[]>([]);
  const [provTasks, setProvTasks] = useState<ChHubTask[]>([]);
  const [readFor, setReadFor] = useState(data);
  if (readFor !== data) {
    setReadFor(data);
    setProvAnns([]);
    setProvTasks([]);
  }
  const [confirm, setConfirm] = useState<Pending>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const refresh = () => router.refresh();
  // Team Hub's badge (a player's unread posts, open tasks and new trips) is a polled feed: a write that changes it reads
  // it again at once, as production's hub does after Got it and a task's tick, instead of up to 45s later.
  const badges = useNotificationBadges();
  // refetch catches its own failures and holds the last count; this catch only keeps a rejection off the console.
  const recount = () => void badges.refetch().catch(() => {});

  // Every follow-up to a write (the optimistic tick and its undo, the tab that opens, the refresh, the row that leaves,
  // the dialog that closes) lives inside the action. The error toast's Retry re-runs the action and nothing else, so
  // whatever sat after `await x.run()` in a handler was skipped when a Retry landed. The sheets (sheets.tsx) do the same.

  // ── Player writes (optimistic; a failure puts the state back) ──
  // The reply the server last confirmed, per event: the way back after a refusal. A toast's Retry runs an earlier
  // render's action, so the way back can't be read from that render's state.
  const confirmedReply = useRef(new Map<string, ChRsvp>());
  // Gates live with the Hub, rather than a tab's rows: remounts and older toast Retries share the same lock.
  const inFlight = useRef(new Set<string>());
  const guarded = async (key: string, write: () => Promise<ServerResult>): Promise<ServerResult> => {
    if (inFlight.current.has(key)) return { success: false, error: 'busy' };
    inFlight.current.add(key);
    setPendingWrites(withId(key));
    try {
      return await write();
    } finally {
      inFlight.current.delete(key);
      setPendingWrites(withoutId(key));
    }
  };
  const replyPending = (r: ChHubRsvp) => pendingWrites.has(`reply:${r.eventId}`);
  const ackPending = (a: ChHubAnnouncement) => pendingWrites.has(`ack:${a.id}`);
  const taskPending = (t: ChHubTask) => pendingWrites.has(`task:${t.id}`);
  const reply = (r: ChHubRsvp, answer: Exclude<ChRsvp, 'pending'>) =>
    guarded(`reply:${r.eventId}`, () => optimistic(
      () => setReplies((m) => new Map(m).set(r.eventId, answer)),
      () => setReplies((m) => {
        const next = new Map(m);
        const was = confirmedReply.current.get(r.eventId);
        if (was) next.set(r.eventId, was);
        else next.delete(r.eventId);
        return next;
      }),
      async () => {
        const res = await writes.reply(r.eventId, answer);
        if (normalise(res).success) confirmedReply.current.set(r.eventId, answer);
        return res;
      },
    ));
  const confirmedAck = useRef(new Set<string>());
  const ack = (a: ChHubAnnouncement) => guarded(`ack:${a.id}`, () => optimistic(
    () => setAcked(withId(a.id)),
    () => setAcked(confirmedAck.current.has(a.id) ? withId(a.id) : withoutId(a.id)),
    async () => {
      const res = await writes.acknowledge(a.id);
      if (normalise(res).success) {
        confirmedAck.current.add(a.id);
        recount();
      }
      return res;
    },
  ));
  const confirmedTask = useRef(new Map<string, boolean>());
  const toggle = (t: ChHubTask, nextDone: boolean) => guarded(`task:${t.id}`, () => optimistic(
    () => {
      setDone(nextDone ? withId(t.id) : withoutId(t.id));
      setUndone(nextDone ? withoutId(t.id) : withId(t.id));
    },
    () => {
      // Restore the last confirmed state, including a task reopened earlier in this visit.
      const wasDone = confirmedTask.current.get(t.id) ?? t.status === 'completed';
      setDone(wasDone ? withId(t.id) : withoutId(t.id));
      setUndone(wasDone ? withoutId(t.id) : withId(t.id));
    },
    async () => {
      const res = await (nextDone ? writes.completeTask(t.id) : writes.uncompleteTask(t.id));
      if (normalise(res).success) {
        confirmedTask.current.set(t.id, nextDone);
        recount();
      }
      return res;
    },
  ));
  // The next trip whose travelers are known: the "<trip> travelers" audience in New announcement.
  // A trip deleted this visit leaves at once; the page's read follows.
  const tripRows = useMemo(() => data.trips.rows.filter((t) => !gone.has(t.id)), [data.trips.rows, gone]);
  const travelTrip = tripRows.find((t) => t.upcoming && t.travelerIds && t.travelerIds.length > 0);
  const travelAudience = travelTrip?.travelerIds ? { label: `${travelTrip.name} travelers`, ids: travelTrip.travelerIds } : undefined;
  const taskDone = (t: ChHubTask) => (t.status === 'completed' || done.has(t.id)) && !undone.has(t.id);
  const open = useAction(
    'hub.openDocument',
    async (f: ChHubFile) => {
      // The tab has to open inside the tap or Safari blocks it, so it opens first and the signed link fills it in. That
      // holds because useAction calls this straight from the tap (a toast's Retry is a tap too) before its first await;
      // while offline it never gets here, so no blank tab flashes.
      const win = typeof window !== 'undefined' ? window.open('', '_blank') : null;
      setOpening(f.id);
      try {
        const res = await writes.openDocument(f.id);
        const landed = normalise(res);
        if (landed.success && landed.data) {
          if (win) win.location.href = landed.data.url;
          else window.location.assign(landed.data.url);
        } else win?.close();
        return res;
      } catch (err) {
        win?.close();
        throw err;
      } finally {
        setOpening(null);
      }
    },
    (f) => ({ done: '', failed: `Couldn’t open ${f.title}`, hint: 'The file may have been removed. Try again, or ask your coach to share it again.', code: 'CH-10004' }),
  );

  // ── Coach writes (the three forms are in sheets.tsx, each with its own action) ──
  // Several files dropped at once land with one summary toast (onUpload), not one each; a failure still has its own, with
  // Retry. The batch is read when each upload starts, so a Retry pressed later says its own "shared".
  const batch = useRef(0);
  const upload = useAction(
    'hub.uploadDocument',
    async (f: File) => {
      const res = await writes.uploadDocument({ teamId: data.teamId, file: f, folder: null });
      if (normalise(res).success) refresh();
      return res;
    },
    (f) => ({ done: batch.current > 1 ? '' : `${f.name} shared with the team`, failed: `Couldn’t upload ${f.name}`, hint: 'Check the file is under 25 MB and try again.', code: 'CH-10008' }),
  );
  const remove = useAction(
    'hub.delete',
    async (p: NonNullable<Pending>) => {
      const res = await (p.kind === 'ann'
        ? writes.deleteAnnouncement(p.a.id)
        : p.kind === 'task'
          ? writes.deleteTask(p.t.id)
          : p.kind === 'trip'
            ? writes.deleteTrip(p.t.id)
            : p.f.planId
              ? deletePracticePlan({ planId: p.f.planId })
              : writes.deleteDocument(p.f.id));
      if (normalise(res).success) {
        setGone(withId(p.kind === 'ann' ? p.a.id : p.kind === 'task' || p.kind === 'trip' ? p.t.id : p.f.id));
        setConfirm(null);
        refresh();
      }
      return res;
    },
    (p) => {
      const name = p.kind === 'ann' ? `“${p.a.title}”` : p.kind === 'task' ? p.t.title : p.kind === 'trip' ? p.t.name : p.f.title;
      return { done: `Deleted ${name}`, failed: `Couldn’t delete ${name}`, code: 'CH-10009' };
    },
  );

  // An update opened from the feed is read, here and in the bell (markNotificationRead, as the bell's own open does).
  const [readUpdates, setReadUpdates] = useState(() => new Set<string>());
  const onOpenUpdate = (n: ChHubUpdate) => {
    if (!n.unread || readUpdates.has(n.id) || !n.source || !writes.markUpdateRead) return;
    setReadUpdates(withId(n.id));
    void writes
      .markUpdateRead(n.id, n.source)
      .then((res) => {
        const read = normalise(res);
        if (!read.success) chReport(new Error(read.error || 'update read mark failed'), { surface: 'hub.updates', action: 'markUpdateRead', severity: 'low', extra: { notificationId: n.id } });
        recount();
      })
      .catch((err: unknown) => chReport(err, { surface: 'hub.updates', action: 'markUpdateRead', severity: 'low', extra: { notificationId: n.id } }));
  };

  // A player's Travel tab clears the travel part of the badge, once a visit: production's Travel page does this on
  // mount (markTravelSeen), and /golf/dashboard/travel now opens this tab. A failed mark leaves the badge as it was.
  const travelSeen = useRef(false);
  useEffect(() => {
    if (coach || shownTab !== 'travel' || travelSeen.current || !writes.markTravelSeen) return;
    travelSeen.current = true;
    void writes
      .markTravelSeen()
      .then((res) => {
        const seen = normalise(res);
        if (seen.success) recount();
        else chReport(new Error(seen.error || 'travel seen mark failed'), { surface: 'hub.travel', action: 'markTravelSeen', severity: 'low' });
      })
      .catch((err: unknown) => chReport(err, { surface: 'hub.travel', action: 'markTravelSeen', severity: 'low' }));
    // recount reads the badge context of this render; it is stable enough for a one-off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coach, shownTab, writes]);

  const onReply = reply;
  const onAck = ack;
  const onToggle = toggle;
  const onOpen = (f: ChHubFile) => {
    if (f.planId) return router.push(`/golf/dashboard/practice/plan/${f.planId}`);
    void open.run(f);
  };
  // A post's attachments: listed on request, each opened like a file in Documents (production's announcement card).
  const attachments = writes.announcementFiles ? { load: writes.announcementFiles, open: onOpen, opening } : undefined;
  const toast = useToast();
  const onUpload = async (files: File[]) => {
    // A file the documents bucket would refuse (its type or its 25 MB limit) is refused here, before it is sent, and
    // the rest go on (upload-rules.ts; the types are Fairway Documents' picker list).
    const sendable = files.filter((f) => {
      const no = uploadRefusal(f);
      if (no) {
        haptic('error');
        toast({ tone: 'error', title: no.title, body: no.body, code: 'CH-10008' });
      }
      return !no;
    });
    if (!sendable.length) return;
    setUploading(true);
    batch.current = sendable.length;
    let shared = 0;
    try {
      for (const f of sendable) if ((await upload.run(f)).success) shared += 1;
    } finally {
      batch.current = 0;
      setUploading(false);
    }
    if (sendable.length > 1 && shared > 0) toast({ title: shared === 1 ? '1 file shared with the team' : `${shared} files shared with the team` });
  };
  const onConfirmDelete = () => {
    if (confirm) void remove.run(confirm);
  };
  // CH-10702: the warning comes before the question.
  const askDelete = (p: NonNullable<Pending>) => {
    haptic('warning');
    setConfirm(p);
  };

  // A coach's Edit and Delete on a trip.
  const tripActions = coach ? { onEdit: setEditingTrip, onDelete: (t: ChHubTrip) => askDelete({ kind: 'trip', t }) } : {};

  const anns = useMemo(
    () => [...provAnns, ...data.announcements.rows.filter((a) => !gone.has(a.id)).map((a) => (edited.has(a.id) ? { ...a, ...edited.get(a.id) } : a))],
    [provAnns, data.announcements.rows, gone, edited],
  );
  const tasks = useMemo(() => ({ ...data.tasks, rows: [...provTasks, ...data.tasks.rows.filter((t) => !gone.has(t.id))] }), [provTasks, data.tasks, gone]);
  // The rows a coach's post and assignment draw at once; each add returns its undo (F-0045).
  const provisionalPost = {
    add: (i: Parameters<ChHubWrites['postAnnouncement']>[0]) => {
      const id = `${PROVISIONAL_ID}${Date.now()}`;
      const recipients = i.playerIds?.length ?? data.players.length;
      const row: ChHubAnnouncement = { id, title: i.title.trim(), body: i.body.trim(), urgency: 'normal', by: viewerName, byRole: null, when: '', createdAt: new Date().toISOString(), needAck: i.requiresAck, acked: false, ackCount: 0, recipients, notAcked: null, documentCount: i.documentIds.length };
      setProvAnns((rows) => [row, ...rows]);
      return () => setProvAnns((rows) => rows.filter((r) => r.id !== id));
    },
    onReopen: () => setCompose(true),
  };
  const provisionalTask = {
    add: (i: Parameters<ChHubWrites['assignTask']>[0]) => {
      const id = `${PROVISIONAL_ID}${Date.now()}`;
      const row: ChHubTask = { id, title: i.title.trim(), detail: i.detail.trim() || null, dueDate: i.dueDate, due: null, status: 'pending', done: [0, i.playerIds.length] };
      setProvTasks((rows) => [row, ...rows]);
      return () => setProvTasks((rows) => rows.filter((r) => r.id !== id));
    },
    onReopen: () => setAssign(true),
  };
  const docs = useMemo(() => ({ ...data.documents, folders: data.documents.folders.map((f) => ({ ...f, files: f.files.filter((d) => !gone.has(d.id)) })).filter((f) => f.files.length) }), [data.documents, gone]);
  const isAcked = (a: ChHubAnnouncement) => a.acked || acked.has(a.id);
  // Home's post: the newest that loaded still waiting on this player, else the newest (no pinned posts yet, Q-70). It is
  // read from what loaded, so a Got it this visit leaves the post in place (acknowledged) instead of swapping in another.
  const featured = anns.find((a) => !coach && a.needAck && !a.acked) ?? anns[0] ?? null;
  const upcoming = tripRows.filter((t) => t.upcoming);
  const nextTrip = upcoming[0] ?? null;
  // The strip, the tab figures and Home's band read what the page already holds. A read that failed contributes nothing
  // (a failed read is never shown as zero), and the band is withheld while a read it leans on is down.
  const summary = {
    role: data.role,
    rsvps: data.rsvps.error ? [] : data.rsvps.rows,
    replies,
    announcements: data.announcements.error ? [] : anns,
    isAcked,
    tasks: data.tasks.error ? [] : tasks.rows,
    isDone: taskDone,
  };
  const strip = hubStrip(summary);
  const attention = tabAttention(summary);
  const nextBadges = nextUp
    ? hubTabBadges({ role: data.role, announcements: anns, annError: data.announcements.error, isAcked, tasks: tasks.rows, taskError: data.tasks.error, isDone: taskDone })
    : null;
  const figures = coach && !data.tasks.error ? taskFigures(tasks.rows, taskDone) : null;
  // The page is empty only when every read answered and every one was empty: a failed read (updates included) shows its
  // own notice, and an update to read is something to show.
  const nothing =
    !data.announcements.error &&
    !data.trips.error &&
    !data.tasks.error &&
    !data.documents.error &&
    !data.updates.error &&
    !anns.length &&
    !tripRows.length &&
    !tasks.rows.length &&
    !docs.folders.length &&
    !data.updates.rows.length;
  // More than one read failed: the page says so once under its head, with one Try again for all of them (CH-1209), and
  // each failed section keeps its heading with a covered notice marking the gap. One failure keeps its own notice.
  const failedParts = [
    // The week and its replies are one part to name: the week tile carries both.
    (data.week.error || data.rsvps.error) && (data.week.error ? 'the next 7 days' : coach ? 'the replies' : 'your events'),
    data.announcements.error && 'announcements',
    data.trips.error && 'travel',
    data.updates.error && 'updates',
    data.tasks.error && (coach ? 'tasks' : 'your tasks'),
    data.documents.error && 'documents',
    // CH-10208: the coach's roster read failed. The pickers in New announcement, Plan a trip and Assign a task have
    // nobody to offer, so the page says so up front instead of letting an empty picker read as an empty team.
    coach && data.playersError && 'the team list',
  ].filter((part): part is string => !!part);
  const covered = failedParts.length > 1;
  // GAP-S-26: a link to a task or a trip that isn't here any more (a notification's ?task=, Calendar's ?trip=) opened its
  // tab with nothing said. The tab says so at its top, only when its list loaded whole: a failed read says that instead,
  // and a coach's capped task list may hold the task past its cap. A trip can also be older than the trips the hub reads.
  const taskGone = !!taskToFocus && !data.tasks.error && !(data.tasks.total != null && data.tasks.total > data.tasks.rows.length) && !tasks.rows.some((t) => t.id === taskToFocus);
  const tripGone = !!tripToFocus && !data.trips.error && !tripRows.some((t) => t.id === tripToFocus);

  // CH-10701: a tab, a reply or a chip ticks; the current one is silent. The Segmented ticks its own press (choose); the
  // strip's links tick here (pick).
  const choose = (t: ChHubTab) => {
    if (t === tab) return;
    chTrail(`hub tab ${t}`);
    // Leaving the tab a link named a missing task or trip on forgets the link, and its notice with it (GAP-S-26).
    if (tab === 'tasks' && taskGone) setTaskToFocus(null);
    if (tab === 'travel' && tripGone) setTripToFocus(null);
    setTabDir(hubTabDir(tab, t, data.role));
    setTab(t);
  };
  const pick = (t: ChHubTab) => {
    if (t === tab) return;
    haptic('select');
    choose(t);
  };
  // GAP-H-13: "N replies due" opens Home, the tab it counts, and on Home it did nothing. It goes to the tile that asks for
  // them (a player's queue, a coach's week) and puts focus on its heading, once Home is the panel shown.
  const repliesAsked = useRef(false);
  const [askReplies, setAskReplies] = useState(0);
  const onStrip = (t: ChHubTab) => {
    if (t !== 'home') return pick(t);
    if (tab === 'home') haptic('select');
    else pick('home');
    repliesAsked.current = true;
    setAskReplies((n) => n + 1);
  };
  useEffect(() => {
    if (!repliesAsked.current || shownTab !== 'home') return;
    repliesAsked.current = false;
    const head = document.getElementById(coach ? 'ch-hw-week' : 'ch-hw-queue');
    head?.closest('section')?.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
    head?.focus({ preventScroll: true });
  }, [askReplies, shownTab, coach, reduced]);
  // P010 D2: the tab is in the URL (?tab=), so a reload, Back from a page it opened and a shared link land on it.
  useEffect(() => {
    const url = new URL(window.location.href);
    if (tab === 'home') url.searchParams.delete('tab');
    else url.searchParams.set('tab', tab);
    if (url.href !== window.location.href) window.history.replaceState(window.history.state, '', url.pathname + url.search + url.hash);
  }, [tab]);
  const openCompose = () => {
    setTab('ann');
    setCompose(true);
  };
  // `?tab=ann&compose=1` (the command palette's Post announcement, A16) opens the composer once, for a coach, then leaves
  // the address on Announcements, so Back or a reload never opens it again.
  useEffect(() => {
    if (!coach || new URL(window.location.href).searchParams.get('compose') !== '1') return;
    router.replace('/golf/dashboard/team-hub?tab=ann', { scroll: false });
    openCompose();
    // Once, on arrival.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // P010 D6: the head's one primary follows the tab (Documents' own drop zone is its primary), and a tab whose read
  // failed offers none.
  const docsPicker = useRef<(() => void) | null>(null);
  const primary = !coach
    ? null
    : (tab === 'home' || tab === 'ann') && !data.announcements.error
      ? { label: 'New announcement', icon: Plus, run: openCompose }
      : tab === 'travel' && !data.trips.error
        ? { label: 'Plan a trip', icon: Plane, run: () => setTripOpen(true) }
        : tab === 'tasks' && !data.tasks.error
          ? { label: 'Assign a task', icon: Plus, run: () => setAssign(true) }
          : // The phone's bar keeps one plus on every tab (visual pass 2026-10-28): on Documents it opens the file
            // chooser the drop zone opens. Desktop's head keeps the drop zone as Documents' primary (D6).
            tab === 'docs' && phone && !data.documents.error
            ? { label: 'Upload a document', icon: Plus, run: () => docsPicker.current?.() }
            : null;

  const planTrip = () => {
    setTab('travel');
    setTripOpen(true);
  };
  // A player's queue: what loaded as owed, each row showing this visit's answer (hub-summary queueOf).
  const queue = coach
    ? null
    : queueOf({
        rsvps: data.rsvps.error ? [] : data.rsvps.rows,
        replies,
        announcements: data.announcements.error ? [] : anns,
        isAcked,
        loadedAcked: (a) => a.acked,
        shownPost: data.announcements.error ? null : (featured?.id ?? null),
        tasks: data.tasks.error ? [] : tasks.rows,
        isDone: taskDone,
      });
  const queueTile = queue && (
    <QueueTile
      items={queue.items}
      left={queue.left}
      failed={{ replies: data.rsvps.error, posts: data.announcements.error, tasks: data.tasks.error }}
      covered={covered}
      replies={replies}
      isPending={replyPending}
      onReply={onReply}
      isAcked={isAcked}
      ackPending={ackPending}
      onAck={onAck}
      isDone={taskDone}
      taskPending={taskPending}
      onToggle={onToggle}
    />
  );

  return (
    <main className={'ch-hb' + (phone ? ' is-phone' : '') + (nextUp ? ' is-next' : '')} aria-labelledby="ch-hb-title" data-canopy={phone ? undefined : ''}>
      {phone && !coach && <PhoneTop start title="Team Hub" heading={false} />}
      {/* B10.1: a coach's create action is the top bar's plus, following the tab as the desktop head's primary does
          (a post, a trip, a task, a document; none on a tab whose read failed). The glyph is the plus on every tab
          (visual pass 2026-10-28); the label names what it makes. */}
      {phone && coach && (
        <PhoneTop title="Team Hub" start heading={false} action={primary ? <PhoneIconAction data-ctl="CTL-P010-001" icon={Plus} label={primary.label} onClick={primary.run} /> : undefined} />
      )}
      <header className="ch-hb-h" data-canopy-head="tight">
        <div>
          {/* The phone's one large title (owner decision 4); desktop keeps its hero rule (hub.css). Drawn from the first
              paint, before useChPhone hydrates, since its look is the phone's CSS alone. */}
          <LargeTitle id="ch-hb-title">Team Hub</LargeTitle>
          <span className="ch-hb-muted">{[data.teamName, data.season].filter(Boolean).join(' · ')}</span>
        </div>
        {primary && !phone && (
          <Button data-ctl="CTL-P010-002" variant="primary" leftIcon={primary.icon} onClick={primary.run}>
            {primary.label}
          </Button>
        )}
        {/* "Next up" carries these figures in Waiting on and Your queue (SPEC 3.2). */}
        {!nextUp && <HubStrip items={strip} onOpen={onStrip} />}
      </header>

      <PageRefreshNotice parts={failedParts} />
      {coach && data.playersError && !covered && (
        <RefreshNotice
          code="CH-10208"
          title="The team list didn’t load."
          body="Players can’t be chosen for a post, a trip or a task until it does; a post to the whole team still goes out. Try again."
        />
      )}

      {/* CH-10801: real tabs, each controlling its panel. S6 (owner, 10 Dec 2026): ui/Segmented in its tab-list form, one
          Tab stop, arrows, Home and End; a phone says each section in a word so the five share its row whole ("Tas…" was cut). */}
      <div className="ch-hb-seg">
        <Segmented<ChHubTab>
          label="Team Hub sections"
          value={tab}
          onChange={choose}
          panel={(k) => `ch-hb-panel-${k}`}
          options={HUB_TABS[data.role].map(([k, l]) => ({
            value: k,
            id: `ch-hb-tab-${k}`,
            // "Next up" has no strip to say the figures, so the tab says its own: "Tasks, 2" (SCREENS 3).
            aria: nextBadges?.[k] ? `${phone ? (HUB_TAB_SHORT[k] ?? l) : l}, ${nextBadges[k]!.count}` : undefined,
            label: (
              <>
                {phone ? (HUB_TAB_SHORT[k] ?? l) : l}
                {/* The same figures the strip says, drawn on the tab; a screen reader gets them from the strip. */}
                {nextBadges
                  ? nextBadges[k] && (
                      <span className={'ch-hb-seg__n ch-num' + (nextBadges[k]!.late || (coach && k === 'tasks') ? ' is-warn' : '')} aria-hidden="true">
                        {nextBadges[k]!.count > 99 ? '99+' : nextBadges[k]!.count}
                      </span>
                    )
                  : (attention[k] ?? 0) > 0 && (
                      <span className={'ch-hb-seg__n ch-num' + (k === 'tasks' ? ' is-warn' : '')} aria-hidden="true">
                        {attention[k]}
                      </span>
                    )}
              </>
            ),
          }))}
        />
      </div>

      {/* The tab's panel swaps behind the thumb that already moved (CH-10603). */}
      <Swap swapKey={shownTab} kind={nextUp ? 'slide' : 'settle'} dir={tabDir}>
        <div role="tabpanel" id={`ch-hb-panel-${shownTab}`} aria-labelledby={`ch-hb-tab-${shownTab}`} className="ch-hb-panel">
          {nextUp ? (
            <HubNext
              data={data}
              tab={shownTab}
              phone={phone}
              covered={covered}
              go={pick}
              nothing={nothing}
              anns={anns}
              featured={featured}
              isAcked={isAcked}
              ackPending={ackPending}
              onAck={onAck}
              onCompose={coach ? () => setCompose(true) : undefined}
              onEditPost={coach ? setEditing : undefined}
              onDeletePost={coach ? (x) => askDelete({ kind: 'ann', a: x }) : undefined}
              attachments={attachments}
              tasks={tasks}
              figures={figures}
              taskDone={taskDone}
              taskPending={taskPending}
              onToggle={onToggle}
              onAssign={coach ? () => setAssign(true) : undefined}
              onDeleteTask={coach ? (t) => askDelete({ kind: 'task', t }) : undefined}
              taskToFocus={taskToFocus}
              onTaskFocused={taskFocused}
              taskGone={taskGone}
              tripRows={tripRows}
              upcoming={upcoming}
              tripToFocus={tripToFocus}
              onTripFocused={tripFocused}
              tripGone={tripGone}
              onPlanTrip={coach ? planTrip : undefined}
              onEditTrip={coach ? setEditingTrip : undefined}
              onDeleteTrip={coach ? (t) => askDelete({ kind: 'trip', t }) : undefined}
              replies={replies}
              replyPending={replyPending}
              onReply={onReply}
              queue={queue}
              docs={docs}
              opening={opening}
              uploading={uploading || upload.pending}
              onOpen={onOpen}
              onUpload={onUpload}
              onDeleteFile={coach ? (f) => askDelete({ kind: 'file', f }) : undefined}
              docsPicker={docsPicker}
              readUpdates={readUpdates}
              onOpenUpdate={onOpenUpdate}
            />
          ) : null}
          {!nextUp && shownTab === 'home' &&
            (nothing && !data.week.error && data.week.days.every((d) => !d.events.length) ? (
              <EmptyState
                size="page"
                code={coach ? 'CH-10305' : 'CH-10306'}
                shape="rows"
                icon={Megaphone}
                title={coach ? 'Nothing posted yet' : 'No team updates yet'}
                body={coach ? 'Post an announcement, plan a trip or share a document. Everything you post shows up in your players’ Team Hub.' : 'Announcements, trips and documents from your coaches will show up here.'}
                // The head's New announcement is the page's one primary action on every tab (states audit b9): the empty
                // offers the other way to start, not a second copy of it.
                secondaryAction={
                  coach ? (
                    <Button data-ctl="CTL-P010-004"
                      leftIcon={Plane}
                      onClick={planTrip}
                    >
                      Plan a trip
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="ch-hb-bento" data-role={data.role}>
                <SectionBoundary surface="hub.trip" label="The next trip" code="CH-10205">
                  <TripTile
                    trips={upcoming}
                    role={data.role}
                    days={data.week.error ? [] : data.week.days}
                    error={data.trips.error}
                    covered={covered}
                    onEdit={coach ? setEditingTrip : undefined}
                    onPlan={coach ? planTrip : undefined}
                    onOpenTravel={() => pick('travel')}
                  />
                </SectionBoundary>
                {!coach && <SectionBoundary surface="hub.queue" label="Your queue" code="CH-10205">{queueTile}</SectionBoundary>}
                <SectionBoundary surface="hub.week" label="Next 7 days" code="CH-10205">
                  <WeekTile week={data.week} role={data.role} rsvps={data.rsvps} replies={replies} covered={covered} span={coach ? 5 : 7} />
                </SectionBoundary>
                {coach && (
                  <SectionBoundary surface="hub.waiting" label="Waiting on" code="CH-10205">
                    <WaitingOn rows={data.ledger ?? []} pulse={data.pulse ?? null} playersError={data.playersError} onOpen={pick} />
                  </SectionBoundary>
                )}
                <SectionBoundary surface="hub.announcement" label="The latest announcement" code="CH-10205">
                  <PostTile
                    a={featured}
                    role={data.role}
                    error={data.announcements.error}
                    covered={covered}
                    acked={featured ? isAcked(featured) : false}
                    pending={featured ? ackPending(featured) : false}
                    onAck={onAck}
                    onOpenPosts={() => pick('ann')}
                  />
                </SectionBoundary>
                {coach && (
                  <SectionBoundary surface="hub.tasks" label="Tasks" code="CH-10205">
                    <TasksTile
                      data={tasks}
                      figures={figures}
                      isDone={taskDone}
                      covered={covered}
                      onAssign={() => {
                        setTab('tasks');
                        setAssign(true);
                      }}
                      onFocus={(t) => {
                        setTaskToFocus(t.id);
                        pick('tasks');
                      }}
                      onOpenTasks={() => pick('tasks')}
                    />
                  </SectionBoundary>
                )}
                <SectionBoundary surface="hub.updates" label="Updates" code="CH-10205">
                  <div className="ch-hw ch-hw--feed" style={{ '--ch-hw-span': 7 } as CSSProperties}>
                    <Updates data={data.updates} covered={covered} read={readUpdates} onOpen={onOpenUpdate} />
                  </div>
                </SectionBoundary>
                {!coach && (
                  <SectionBoundary surface="hub.files" label="Files" code="CH-10205">
                    <FilesTile data={docs} opening={opening} covered={covered} onOpen={onOpen} onOpenDocs={() => pick('docs')} />
                  </SectionBoundary>
                )}
              </div>
            ))}

          {!nextUp && shownTab === 'ann' && (
            <SectionBoundary surface="hub.announcements" label="Announcements" code="CH-10205">
              {/* The tab's own heading, so each post's h3 sits under an h2, not straight under the page's h1 (F-0063). */}
              <h2 className="ch-sr-only">Announcements</h2>
              <div className={'ch-hb-list' + (anns.length ? ' is-edited' : '') + (coach && !phone && anns.length ? ' has-margin' : '')}>
                {coach && <NewAnnouncementLine name={viewerName} onOpen={() => setCompose(true)} />}
                {data.announcements.error ? (
                  <RefreshNotice code="CH-10206" title="Announcements didn’t load." body={FAILURE_COPY.page} covered={covered} />
                ) : !anns.length ? (
                  // W19 B: the tab's list is the page's content, so its empty is the page's card.
                  <EmptyState size="page" icon={Megaphone} code="CH-10307" shape="rows" shapeCount={3} title="No announcements yet" body={coach ? 'Post one and see who has read it.' : 'Posts from your coaches show here.'} />
                ) : (
                  <ListPresence>{anns.map((a, i) => <Announcement key={a.id} a={a} role={data.role} rank={i === 0 ? 'lead' : 'older'} acked={isAcked(a)} pending={ackPending(a)} onAck={onAck} onEdit={setEditing} onDelete={(x) => askDelete({ kind: 'ann', a: x })} files={attachments} />)}</ListPresence>
                )}
                {coach && !phone && anns.length > 0 && !data.announcements.error && <ReadMargin anns={anns} />}
              </div>
            </SectionBoundary>
          )}

          {!nextUp && shownTab === 'travel' && (
            <SectionBoundary surface="hub.travel" label="Travel" code="CH-10205">
              <div className="ch-hb-travel">
                {tripGone && <InlineNotice code="CH-10391" title="That trip isn’t here" body="It may have been removed, or it’s too far past to show in Team Hub." />}
                {data.trips.error ? (
                  <RefreshNotice code="CH-10207" title="Travel didn’t load." body="Trips are safe. Try again." covered={covered} />
                ) : !tripRows.length ? (
                  <EmptyState size="page" icon={Plane} code="CH-10308" shape="time" shapeCount={3} title="No trips planned" body={coach ? 'Plan a trip and players see the itinerary here.' : 'Trips your coaches plan show here with the bus time and hotel.'} />
                ) : (
                  <ListPresence>
                    {nextTrip && <TripPass key={nextTrip.id} t={nextTrip} big role={data.role} focus={tripToFocus === nextTrip.id} onFocused={tripFocused} {...tripActions} />}
                    {tripRows
                      .filter((t) => t !== nextTrip)
                      .map((t) => (
                        <TripPass key={t.id} t={t} later role={data.role} focus={tripToFocus === t.id} onFocused={tripFocused} {...tripActions} />
                      ))}
                  </ListPresence>
                )}
              </div>
            </SectionBoundary>
          )}

          {!nextUp && shownTab === 'docs' && (
            <SectionBoundary surface="hub.documents" label="Documents" code="CH-10205">
              <Documents role={data.role} data={docs} opening={opening} uploading={uploading || upload.pending} onOpen={onOpen} onUpload={onUpload} onDelete={(f) => askDelete({ kind: 'file', f })} covered={covered} picker={docsPicker} />
            </SectionBoundary>
          )}

          {!nextUp && shownTab === 'tasks' && (
            <SectionBoundary surface="hub.tasks" label="Tasks" code="CH-10205">
              <div className={'ch-hb-list' + (coach ? ' is-board' : '')}>
                {taskGone && <InlineNotice code="CH-10390" title="That task was removed" body={coach ? 'It’s no longer on the team’s list.' : 'It’s no longer on your list.'} />}
                {figures && <TaskBoard figures={figures} />}
                <Tasks role={data.role} data={tasks} isDone={taskDone} isPending={taskPending} onToggle={onToggle} onDelete={coach ? (t) => askDelete({ kind: 'task', t }) : undefined} focusTask={taskToFocus} onFocused={taskFocused} covered={covered} />
              </div>
            </SectionBoundary>
          )}
        </div>
      </Swap>

      {coach && (
        <>
          <ComposeSheet open={compose} onClose={() => setCompose(false)} players={data.players} playersError={data.playersError} documents={docs} travel={travelAudience} write={writes.postAnnouncement} onDone={refresh} provisional={provisionalPost} />
          <ComposeSheet
            open={!!editing}
            onClose={() => setEditing(null)}
            players={data.players}
            playersError={data.playersError}
            documents={docs}
            write={writes.postAnnouncement}
            onDone={refresh}
            edit={{ announcement: editing, write: writes.editAnnouncement, onSaved: (id, change) => setEdited((m) => new Map(m).set(id, change)) }}
          />
          <TripSheet open={tripOpen} onClose={() => setTripOpen(false)} teamId={data.teamId} events={data.tripEvents} players={data.players} playersError={data.playersError} write={writes.planTrip} writeTravelers={writes.setTravelers} readClasses={writes.travelerClasses} onDone={refresh} />
          <TripEditSheet trip={editingTrip} onClose={() => setEditingTrip(null)} write={writes.editTrip} onDone={refresh} />
          <AssignSheet open={assign} onClose={() => setAssign(false)} teamId={data.teamId} players={data.players} playersError={data.playersError} write={writes.assignTask} onDone={refresh} provisional={provisionalTask} />
          <ConfirmDelete
            open={!!confirm}
            noun={confirm?.kind === 'ann' ? 'announcement' : confirm?.kind === 'task' ? 'task' : confirm?.kind === 'trip' ? 'trip' : 'file'}
            name={confirm?.kind === 'ann' ? confirm.a.title : confirm?.kind === 'task' ? confirm.t.title : confirm?.kind === 'trip' ? confirm.t.name : confirm?.kind === 'file' ? confirm.f.title : ''}
            body={
              confirm?.kind === 'ann'
                ? 'Players stop seeing it, and its acknowledgements go with it. This can’t be undone.'
                : confirm?.kind === 'task'
                  ? `${confirm.t.done ? `It leaves ${plural(confirm.t.done[1], 'player’s list', 'players’ lists')}` : 'It leaves every player’s list'}, done or not. This can’t be undone.`
                  : confirm?.kind === 'trip'
                    ? 'Players stop seeing the itinerary. Its expenses and budgets are deleted with it, and the calendar event stays. This can’t be undone.'
                    : 'Players can no longer open it. This can’t be undone.'
            }
            code={confirm?.kind === 'ann' ? 'CH-10501' : confirm?.kind === 'task' ? 'CH-10502' : confirm?.kind === 'trip' ? 'CH-10504' : 'CH-10503'}
            pending={remove.pending}
            onCancel={() => setConfirm(null)}
            onConfirm={onConfirmDelete}
          />
        </>
      )}
    </main>
  );
}
