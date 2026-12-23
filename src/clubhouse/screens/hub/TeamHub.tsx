'use client';

import { Plane, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { deletePracticePlan } from '@/app/golf/actions/practice-plans';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { ChHubAnnouncement, ChHubFile, ChHubRsvp, ChHubTask, ChHubTrip, ChHubUpdate, ChRsvp, ChTeamHub } from '../../data/hub';
import { PROVISIONAL_ID } from '../../data/hub-shape';
import { Button } from '../../ui/Button';
import { PageRefreshNotice, RefreshNotice } from '../../ui/RefreshNotice';
import { Swap } from '../../ui/Swap';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { chReport, chTrail } from '../../lib/track';
import { openPendingTab } from '../../lib/in-app-browser';
import { normalise, useAction, type ServerResult } from '../../lib/use-action';
import { useChPhone } from '../../lib/use-phone';
import { HUB_TAB_SHORT, HUB_TABS, type ChHubTab } from '../../lib/hub-tabs';
import { chSegFollow, Segmented } from '../../ui/Segmented';
import { useTabSwipe } from '../../lib/tab-swipe';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { PhoneTop } from '../../shell/phone-chrome';
import { PhoneIconAction } from '../../ui/PhoneBar';
import { queueOf, taskFigures } from './hub-summary';
import { AssignSheet, ComposeSheet, ConfirmDelete, TripSheet, type ChAnnouncementEdit } from './sheets';
import { TripEditSheet } from './trip-edit';
import { regroup, type ChHubFileEdit } from './file-edits';
import { FileSheet, UploadSheet, type ChHubFileEditing, type ChHubUploadPlan } from './file-sheets';
import { TripTravelersSheet } from './trip-travelers';
import { TaskEditSheet } from './task-edit';
import { HubNext } from './next/HubNext';
import { hubTabBadges, hubTabDir } from '../../lib/hub-tab-logic';
import { ANNOUNCEMENT_CHANGED, announcementVersion } from '@/lib/golf/announcement-version';
import type { ChHubUpload } from './upload';
import { uploadRefusal } from './upload-rules';
import { LIVE_HUB_WRITES, type ChHubWrites } from './writes';
import { useToast } from '../../ui/Toast';
import '../../styles/hub.css';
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
/** What the delete question knows about the posts a file is attached to; `posts` null with `checking` off is a read that failed. */
type FilePosts = { file: string; checking: boolean; posts: string[] | null };

/** What a deleted trip takes with it: its money only when it has some, or when that couldn't be read. */
function tripTakes(t: ChHubTrip): string {
  return t.costs === false ? 'The calendar event stays.' : 'Its expenses and budgets are deleted with it, and the calendar event stays.';
}

function deleteFileBody(used: FilePosts | null): string {
  const plain = 'Players can no longer open it. This can’t be undone.';
  if (!used) return plain;
  if (used.checking) return `Checking which posts use it. ${plain}`;
  if (!used.posts) return `We couldn’t check which posts use it. ${plain}`;
  if (!used.posts.length) return plain;
  const [first, second, ...more] = used.posts.map((t) => `“${t}”`);
  const names = !second ? first : more.length ? `${first}, ${second} and ${plural(more.length, 'more post')}` : `${first} and ${second}`;
  return `It’s attached to ${names}. Players can no longer open it there or in Documents. This can’t be undone.`;
}

export function TeamHub({
  data,
  writes = LIVE_HUB_WRITES,
  initialTab,
  viewerName,
  focusTask,
  focusTrip,
}: {
  data: ChTeamHub;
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
  const [postToFocus, setPostToFocus] = useState<string | null>(null);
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
  // The tab the page opened on draws in place (src/clubhouse/AGENTS.md: no first-paint stagger). Any other plays its rise
  // (HubStep) the first time it is shown; after that the slide is the only motion (EAR-C17). Settled once per showing and
  // kept here, above the Swap that remounts each tab's body, so a panel never changes its mind while it is up.
  const [showing, setShowing] = useState(() => ({ tab: shownTab, rise: false, seen: new Set([shownTab]) }));
  if (showing.tab !== shownTab) setShowing({ tab: shownTab, rise: !showing.seen.has(shownTab), seen: new Set(showing.seen).add(shownTab) });
  // "Next up" slides the panel the way the tabs were travelled (MOTION 2): right of the old tab, in from the right.
  const [tabDir, setTabDir] = useState<1 | -1>(1);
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
  const [editingTravelers, setEditingTravelers] = useState<ChHubTrip | null>(null);
  const [editingTask, setEditingTask] = useState<ChHubTask | null>(null);
  const [assign, setAssign] = useState(false);
  // A post or a task drawn the moment it is sent (F-0045), until the page's next read brings the real row.
  const [provAnns, setProvAnns] = useState<ChHubAnnouncement[]>([]);
  const [provTasks, setProvTasks] = useState<ChHubTask[]>([]);
  const [readFor, setReadFor] = useState(data);
  if (readFor !== data) {
    setReadFor(data);
    setProvAnns([]);
    setProvTasks([]);
    // The read says who acknowledged what, and a coach may have asked again since: only a Got it still saving outlives it.
    setAcked((ids) => new Set([...ids].filter((id) => pendingWrites.has(`ack:${id}`))));
  }
  const [confirm, setConfirm] = useState<Pending>(null);
  const [usedBy, setUsedBy] = useState<FilePosts | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  // The files picked for upload, while the sheet asks their names, folder and readers; and the file being renamed or moved.
  const [picked, setPicked] = useState<File[] | null>(null);
  const [fileEditing, setFileEditing] = useState<ChHubFileEditing | null>(null);
  const [fileEdits, setFileEdits] = useState(() => new Map<string, ChHubFileEdit>());
  const onFileSaved = (id: string, change: ChHubFileEdit) => {
    setFileEdits((m) => new Map(m).set(id, { ...m.get(id), ...change }));
    refresh();
  };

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
  useEffect(() => confirmedAck.current.clear(), [data]);
  const ack = (a: ChHubAnnouncement) => guarded(`ack:${a.id}`, () => optimistic(
    () => setAcked(withId(a.id)),
    () => setAcked(confirmedAck.current.has(a.id) ? withId(a.id) : withoutId(a.id)),
    async () => {
      const res = await writes.acknowledge(a.id, announcementVersion(a));
      const saved = normalise(res);
      if (saved.success) {
        confirmedAck.current.add(a.id);
        recount();
      } else if (saved.error === ANNOUNCEMENT_CHANGED) refresh(); // brings the new words, to read before the next tap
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
  // A whole-team trip is left out: its travelers are the Whole team audience already.
  const travelTrip = tripRows.find((t) => t.upcoming && !t.wholeTeam && t.travelerIds && t.travelerIds.length > 0);
  const travelAudience = travelTrip?.travelerIds ? { label: `${travelTrip.name} travelers`, ids: travelTrip.travelerIds } : undefined;
  // Plan a trip opens on the next tournament nobody has planned a trip for (soonest first). With trips that didn't load,
  // which one that is can't be told, so it opens on none.
  const nextTournament = data.trips.error ? null : (data.tripEvents.rows.find((e) => e.tournament && !tripRows.some((t) => t.eventId === e.id))?.id ?? null);
  const taskDone = (t: ChHubTask) => (t.status === 'completed' || done.has(t.id)) && !undone.has(t.id);
  const open = useAction(
    'hub.openDocument',
    async (f: ChHubFile) => {
      // On the web the tab has to open inside the tap or Safari blocks it, so it opens first and the signed link fills it
      // in. That holds because useAction calls this straight from the tap (a toast's Retry is a tap too) before its first
      // await; while offline it never gets here, so no blank tab flashes. In the iOS app the document opens in the in-app
      // browser, not Safari.app (openPendingTab).
      const win = openPendingTab();
      setOpening(f.id);
      try {
        const res = await writes.openDocument(f.id);
        const landed = normalise(res);
        if (landed.success && landed.data) win.land(landed.data.url);
        else win.cancel();
        return res;
      } catch (err) {
        win.cancel();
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
    async (i: Omit<ChHubUpload, 'teamId'>) => {
      const res = await writes.uploadDocument({ teamId: data.teamId, ...i });
      if (normalise(res).success) refresh();
      return res;
    },
    (i) => ({
      done: batch.current > 1 ? '' : i.playersCanOpen === false ? `${i.title ?? i.file.name} added for coaches` : `${i.title ?? i.file.name} shared with the team`,
      failed: `Couldn’t upload ${i.file.name}`,
      hint: 'Check the file is under 25 MB and try again.',
      code: 'CH-10008',
    }),
  );
  const replace = useAction(
    'hub.replaceDocument',
    async (f: ChHubFile, file: File) => {
      const res = await writes.replaceDocument({ id: f.id, teamId: data.teamId, file });
      if (normalise(res).success) refresh();
      return res;
    },
    (f, file) => ({ done: `${f.title} now opens ${file.name}`, failed: `Couldn’t replace ${f.title}`, hint: 'The file it had is still there.', code: 'CH-10008' }),
  );
  const readers = useAction(
    'hub.documentReaders',
    async (f: ChHubFile, playersCanOpen: boolean) => {
      const res = await writes.editDocument(f.id, { playersCanOpen });
      if (normalise(res).success) onFileSaved(f.id, { isPublic: playersCanOpen });
      return res;
    },
    (f, playersCanOpen) => ({
      done: playersCanOpen ? `${f.title} shared with the team` : `Only coaches can open ${f.title} now`,
      failed: playersCanOpen ? `Couldn’t share ${f.title}` : `Couldn’t change who can open ${f.title}`,
      hint: playersCanOpen ? 'Only coaches can open it.' : 'Players can still open it.',
      code: 'CH-10014',
    }),
  );
  const remove = useAction(
    'hub.delete',
    async (p: NonNullable<Pending>) => {
      const res = await (p.kind === 'ann'
        ? writes.deleteAnnouncement(p.a.id)
        : p.kind === 'task'
          ? writes.deleteTask(p.t.id)
          : p.kind === 'trip'
            ? writes.deleteTrip(p.t.id, p.t.upcoming)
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
      return { done: `Deleted ${name}`, failed: `Couldn’t delete ${name}`, code: 'CH-10009', destructive: true };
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
  // A file the documents bucket would refuse (its type or its 25 MB limit) is refused here, before it is sent
  // (upload-rules.ts; the types are Fairway Documents' picker list).
  const canSend = (f: File) => {
    const no = uploadRefusal(f);
    if (no) {
      haptic('error');
      toast({ tone: 'error', title: no.title, body: no.body, code: 'CH-10008' });
    }
    return !no;
  };
  // The files that can go: a sheet asks what each is called, where they go and who can open them, then they are sent.
  const onUpload = (files: File[]) => {
    const sendable = files.filter(canSend);
    if (sendable.length) setPicked(sendable);
  };
  const onSend = async ({ files, folder, playersCanOpen }: ChHubUploadPlan) => {
    setPicked(null);
    setUploading(true);
    batch.current = files.length;
    let sent = 0;
    try {
      for (const f of files) if ((await upload.run({ ...f, folder, playersCanOpen })).success) sent += 1;
    } finally {
      batch.current = 0;
      setUploading(false);
    }
    if (files.length > 1 && sent > 0) toast({ title: `${plural(sent, 'file')} ${playersCanOpen ? 'shared with the team' : 'added for coaches'}` });
  };
  const onReplaceFile = async (f: ChHubFile, next: File) => {
    if (!canSend(next)) return;
    setUploading(true);
    try {
      await replace.run(f, next);
    } finally {
      setUploading(false);
    }
  };
  const onConfirmDelete = () => {
    if (confirm) void remove.run(confirm);
  };
  // CH-10702: the question opens silent; the confirmed delete plays the warning as it lands (Article XX).
  const askDelete = (p: NonNullable<Pending>) => {
    setConfirm(p);
    // A file can be attached to posts, and the delete takes it out of them: the question names them (HUB-C05).
    setUsedBy(null);
    if (p.kind !== 'file' || p.f.planId || !writes.documentPosts) return;
    const file = p.f.id;
    const know = (posts: string[] | null) => setUsedBy((u) => (u?.file === file ? { file, checking: false, posts } : u));
    setUsedBy({ file, checking: true, posts: null });
    void writes
      .documentPosts(file)
      .then((res) => know(res.success ? (res.data?.posts ?? []).map((x) => x.title) : null))
      .catch((err: unknown) => {
        chReport(err, { surface: 'hub.documents', action: 'documentPosts', severity: 'low' });
        know(null);
      });
  };

  const anns = useMemo(
    () => [...provAnns, ...data.announcements.rows.filter((a) => !gone.has(a.id)).map((a) => (edited.has(a.id) ? { ...a, ...edited.get(a.id) } : a))],
    [provAnns, data.announcements.rows, gone, edited],
  );
  const tasks = useMemo(() => ({ ...data.tasks, rows: [...provTasks, ...data.tasks.rows.filter((t) => !gone.has(t.id))], older: (data.tasks.older ?? []).filter((t) => !gone.has(t.id)) }), [provTasks, data.tasks, gone]);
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
      const row: ChHubTask = { id, title: i.title.trim(), category: null, description: i.detail.trim() || null, dueDate: i.dueDate, due: null, status: 'pending', done: [0, i.playerIds.length] };
      setProvTasks((rows) => [row, ...rows]);
      return () => setProvTasks((rows) => rows.filter((r) => r.id !== id));
    },
    onReopen: () => setAssign(true),
  };
  const docs = useMemo(() => ({ ...data.documents, folders: regroup(data.documents.folders, gone, fileEdits) }), [data.documents, gone, fileEdits]);
  const folderNames = docs.folders.map((f) => f.name);
  const isAcked = (a: ChHubAnnouncement) => a.acked || acked.has(a.id);
  // Home's post: the newest that loaded still waiting on this player, else the newest (no pinned posts yet, Q-70). It is
  // read from what loaded, so a Got it this visit leaves the post in place (acknowledged) instead of swapping in another.
  const featured = anns.find((a) => !coach && a.needAck && !a.acked) ?? anns[0] ?? null;
  const upcoming = tripRows.filter((t) => t.upcoming);
  // The tab figures read what the page already holds; a read that failed contributes nothing (never shown as zero).
  const nextBadges = hubTabBadges({ role: data.role, announcements: anns, annError: data.announcements.error, isAcked, tasks: tasks.rows, taskError: data.tasks.error, isDone: taskDone });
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
    !tasks.older.length &&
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
  const taskGone = !!taskToFocus && !data.tasks.error && !(data.tasks.total != null && data.tasks.total > data.tasks.rows.length + (data.tasks.older?.length ?? 0)) && ![...tasks.rows, ...tasks.older].some((t) => t.id === taskToFocus);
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
  // Swipe sideways between the tabs on a phone (lib/tab-swipe.ts): the panel follows the finger, the chip with it, and
  // a turn ticks as a tap on the tab does. The tabs stay the way to do it by tap, keyboard and VoiceOver.
  const order = HUB_TABS[data.role].map(([k]) => k);
  const at = order.indexOf(tab);
  const seg = useRef<HTMLDivElement>(null);
  const swipeArea = useRef<HTMLDivElement>(null);
  const reducedMotion = useChReducedMotion();
  useTabSwipe(swipeArea, {
    pageKey: shownTab,
    canPrev: at > 0,
    canNext: at >= 0 && at < order.length - 1,
    onTurn: (dir) => {
      const next = order[at + dir];
      if (next) choose(next);
    },
    follow: (dir, fraction, animate) => chSegFollow(seg.current?.querySelector<HTMLElement>('.ch-seg'), dir, fraction, animate),
    reduced: reducedMotion,
    enabled: phone,
  });
  // Home's Itinerary opens the trip its card shows (Travel would otherwise open its remembered or first trip).
  const openTrip = (id: string) => {
    setTripToFocus(id);
    pick('travel');
  };
  const openPost = (id: string) => {
    setPostToFocus(id);
    pick('ann');
  };
  const openTask = (id: string) => {
    setTaskToFocus(id);
    pick('tasks');
  };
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

  return (
    <main className={'ch-hb' + (phone ? ' is-phone' : '') + ' is-next'} aria-labelledby="ch-hb-title" data-canopy={phone ? undefined : ''}>
      {phone && !coach && <PhoneTop start title="Team Hub" heading={false} />}
      {/* B10.1: a coach's create action is the top bar's plus, following the tab as the desktop head's primary does
          (a post, a trip, a task, a document; none on a tab whose read failed). The glyph is the plus on every tab
          (visual pass 2026-10-28); the label names what it makes. */}
      {phone && coach && (
        <PhoneTop title="Team Hub" start heading={false} action={primary ? <PhoneIconAction data-ctl="CTL-P010-001" icon={Plus} label={primary.label} onClick={primary.run} /> : undefined} />
      )}
      <header className="ch-hb-h" data-canopy-head="tight" data-ch-phone-head="bar">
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
      <div className="ch-hb-seg" ref={seg}>
        <Segmented<ChHubTab>
          label="Team Hub sections"
          value={tab}
          onChange={choose}
          panel={(k) => `ch-hb-panel-${k}`}
          options={HUB_TABS[data.role].map(([k, l]) => ({
            value: k,
            id: `ch-hb-tab-${k}`,
            label: (
              <>
                {phone ? (HUB_TAB_SHORT[k] ?? l) : l}
                {/* "Next up" has no strip to say the figures, so the tab says its own (SCREENS 3). The name comes from what
                    the tab shows, "Tasks 2", so it matches the visible words (axe label-content-name-mismatch); the space
                    is whitespace in a flex row, so it is read but not drawn. */}
                {nextBadges[k] && ' '}
                {nextBadges[k] && (
                  <span className={'ch-hb-seg__n ch-num' + (nextBadges[k]!.late ? ' is-warn' : '')}>
                    {nextBadges[k]!.count > 99 ? '99+' : nextBadges[k]!.count}
                  </span>
                )}
              </>
            ),
          }))}
        />
      </div>

      {/* The tab's panel swaps behind the thumb that already moved (CH-10603); on a phone a sideways swipe turns it
          (useTabSwipe above), so a content swipe never also starts Back here (data-ch-no-back; the edge still does). */}
      <div ref={swipeArea} className="ch-hb-swipe" data-ch-no-back={phone ? '' : undefined}>
      <Swap swapKey={shownTab} kind="slide" dir={tabDir}>
        <div role="tabpanel" id={`ch-hb-panel-${shownTab}`} aria-labelledby={`ch-hb-tab-${shownTab}`} className="ch-hb-panel">
          <HubNext
              data={data}
              tab={shownTab}
              rise={showing.rise}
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
              onEditTask={coach && writes.editTask ? setEditingTask : undefined}
              onDeleteTask={coach ? (t) => askDelete({ kind: 'task', t }) : undefined}
              taskToFocus={taskToFocus}
              postToFocus={postToFocus}
              onTaskFocused={taskFocused}
              taskGone={taskGone}
              tripRows={tripRows}
              upcoming={upcoming}
              tripToFocus={tripToFocus}
              onTripFocused={tripFocused}
              openTrip={openTrip}
              openTask={openTask}
              openPost={openPost}
              tripGone={tripGone}
              onPlanTrip={coach ? planTrip : undefined}
              onEditTrip={coach ? setEditingTrip : undefined}
              onEditTravelers={coach && writes.setTripTravelers ? setEditingTravelers : undefined}
              onDeleteTrip={coach ? (t) => askDelete({ kind: 'trip', t }) : undefined}
              replies={replies}
              replyPending={replyPending}
              onReply={onReply}
              queue={queue}
              docs={docs}
              opening={opening}
              uploading={uploading || upload.pending || replace.pending}
              onOpen={onOpen}
              onUpload={onUpload}
              onDeleteFile={coach ? (f) => askDelete({ kind: 'file', f }) : undefined}
              onRenameFile={coach ? (f) => setFileEditing({ file: f, folder: '', kind: 'rename' }) : undefined}
              onMoveFile={coach ? (f, folder) => setFileEditing({ file: f, folder, kind: 'move' }) : undefined}
              onFileReaders={coach ? (f, playersCanOpen) => void readers.run(f, playersCanOpen) : undefined}
              onReplaceFile={coach ? (f, next) => void onReplaceFile(f, next) : undefined}
              docsPicker={docsPicker}
              readUpdates={readUpdates}
              onOpenUpdate={onOpenUpdate}
            />
        </div>
      </Swap>
      </div>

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
          <TripSheet open={tripOpen} onClose={() => setTripOpen(false)} teamId={data.teamId} events={data.tripEvents} players={data.players} playersError={data.playersError} startEvent={nextTournament} write={writes.planTrip} writeTravelers={writes.setTravelers} writeTripTravelers={writes.setTripTravelers} readClasses={writes.travelerClasses} onDone={refresh} />
          {writes.setTripTravelers && (
            <TripTravelersSheet trip={editingTravelers} onClose={() => setEditingTravelers(null)} teamId={data.teamId} players={data.players} playersError={data.playersError} write={writes.setTripTravelers} readClasses={writes.travelerClasses} onDone={refresh} />
          )}
          {writes.editTask && <TaskEditSheet task={editingTask} onClose={() => setEditingTask(null)} players={data.players} playersError={data.playersError} write={writes.editTask} onDone={refresh} />}
          <TripEditSheet trip={editingTrip} onClose={() => setEditingTrip(null)} write={writes.editTrip} onDone={refresh} />
          <AssignSheet open={assign} onClose={() => setAssign(false)} teamId={data.teamId} players={data.players} playersError={data.playersError} write={writes.assignTask} onDone={refresh} provisional={provisionalTask} />
          <UploadSheet files={picked} folders={folderNames} onClose={() => setPicked(null)} onSend={(plan) => void onSend(plan)} />
          <FileSheet editing={fileEditing} folders={folderNames} onClose={() => setFileEditing(null)} write={writes.editDocument} onSaved={onFileSaved} />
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
                    ? `Players stop seeing the itinerary${confirm.t.upcoming ? ', and its travelers get a notice that it was removed' : ''}. ${tripTakes(confirm.t)} This can’t be undone.`
                    : deleteFileBody(usedBy)
            }
            code={confirm?.kind === 'ann' ? 'CH-10501' : confirm?.kind === 'task' ? 'CH-10502' : confirm?.kind === 'trip' ? 'CH-10504' : 'CH-10503'}
            pending={remove.pending}
            checking={usedBy?.checking}
            onCancel={() => {
              setConfirm(null);
              setUsedBy(null);
            }}
            onConfirm={onConfirmDelete}
          />
        </>
      )}
    </main>
  );
}
