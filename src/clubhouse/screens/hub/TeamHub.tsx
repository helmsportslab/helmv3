'use client';

import { Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { deletePracticePlan } from '@/app/golf/actions/practice-plans';
import { useNotificationBadges } from '@/contexts/notification-badge-context';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChHubAnnouncement, ChHubFile, ChHubRsvp, ChHubTask, ChHubTrip, ChHubUpdate, ChRsvp, ChTeamHub } from '../../data/hub';
import { PROVISIONAL_ID } from '../../data/hub-shape';
import { Button } from '../../ui/Button';
import { PageRefreshNotice, RefreshNotice } from '../../ui/RefreshNotice';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { chReport, chTrail } from '../../lib/track';
import { openPendingTab } from '../../lib/in-app-browser';
import { normalise, useAction, type ServerResult } from '../../lib/use-action';
import { useChPhone } from '../../lib/use-phone';
import { parseHubTab, type ChHubTab } from '../../lib/hub-tabs';
import { PhoneTop } from '../../shell/phone-chrome';
import type { OwedKind } from './detail/model';
import { queueOf, taskFigures } from './hub-summary';
import { AssignSheet, ComposeSheet, ConfirmDelete, TripSheet, type ChAnnouncementEdit } from './sheets';
import { TripEditSheet } from './trip-edit';
import { regroup, type ChHubFileEdit } from './file-edits';
import { FileSheet, UploadSheet, type ChHubFileEditing, type ChHubUploadPlan } from './file-sheets';
import type { ChHubUpload } from './upload';
import { TripTravelersSheet } from './trip-travelers';
import { HubNext, type HubNextProps } from './next/HubNext';
import { HubBoard } from './board/HubBoard';
import { CreateMenu, type CreateActions } from './board/CreateMenu';
import { HubWorkspace, type WorkspaceTab } from './board/HubWorkspace';
import { ANNOUNCEMENT_CHANGED, announcementVersion } from '@/lib/golf/announcement-version';
import { HUB_UPLOAD_ACCEPT, uploadRefusal } from './upload-rules';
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
  focusPost,
}: {
  data: ChTeamHub;
  writes?: ChHubWrites;
  initialTab?: ChHubTab;
  viewerName: string;
  /** A task a notification named (`?task=`): its row scrolls into view and is lit once. */
  focusTask?: string | null;
  /** A trip Calendar's View itinerary named (`?tab=travel&trip=`): Travel scrolls it into view once. */
  focusTrip?: string | null;
  /** The post a new announcement's notification named (`?tab=ann&post=`): Announcements opens on it. */
  focusPost?: string | null;
}) {
  const router = useRouter();
  const phone = useChPhone();
  const coach = data.role === 'coach';
  // A task named without a tab (an older notification's `?task=`) opens Tasks: Home's tiles hold no task rows to light.
  const [tab, setTab] = useState<ChHubTab>(initialTab ?? (focusTask ? 'tasks' : 'home'));
  // Consumed by the row on its first paint, so a later toggle, refresh or tab switch never scrolls back to it.
  const [taskToFocus, setTaskToFocus] = useState<string | null>(focusTask ?? null);
  const [postToFocus, setPostToFocus] = useState<string | null>(focusPost ?? null);
  const [eventToFocus, setEventToFocus] = useState<string | null>(null);
  // A new address on the same page (a notification's ?tab=tasks&task= while Team Hub is open) re-renders the route
  // without remounting it, so the tab and the task follow the address; the page stood on its first tab (2026-10-14).
  const [tripToFocus, setTripToFocus] = useState<string | null>(focusTrip ?? null);
  const [seenAddress, setSeenAddress] = useState({ initialTab, focusTask, focusTrip, focusPost });
  if (seenAddress.initialTab !== initialTab || seenAddress.focusTask !== focusTask || seenAddress.focusTrip !== focusTrip || seenAddress.focusPost !== focusPost) {
    setSeenAddress({ initialTab, focusTask, focusTrip, focusPost });
    if (initialTab && initialTab !== seenAddress.initialTab) setTab(initialTab);
    else if (!initialTab && focusTask && focusTask !== seenAddress.focusTask) setTab('tasks');
    else if (!initialTab && seenAddress.initialTab) setTab('home');
    if (focusTask && focusTask !== seenAddress.focusTask) setTaskToFocus(focusTask);
    if (focusTrip && focusTrip !== seenAddress.focusTrip) setTripToFocus(focusTrip);
    if (focusPost && focusPost !== seenAddress.focusPost) setPostToFocus(focusPost);
  }
  const taskFocused = () => setTaskToFocus(null);
  const tripFocused = () => setTripToFocus(null);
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
  const travelAudience = travelTrip?.travelerIds ? { tripId: travelTrip.id, label: `${travelTrip.name} travelers`, ids: travelTrip.travelerIds } : undefined;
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
      code: 'CH-10015',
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
  // mount (markTravelSeen), and /golf/dashboard/travel now opens this tab. A failed mark leaves the badge as it was, and the next time they open the tab tries again.
  const travelSeen = useRef(false);
  useEffect(() => {
    if (coach || tab !== 'travel' || travelSeen.current || !writes.markTravelSeen) return;
    travelSeen.current = true;
    const failed = (err: unknown) => {
      travelSeen.current = false;
      chReport(err, { surface: 'hub.travel', action: 'markTravelSeen', severity: 'low' });
    };
    void writes
      .markTravelSeen()
      .then((res) => {
        const seen = normalise(res);
        if (seen.success) recount();
        else failed(new Error(seen.error || 'travel seen mark failed'));
      })
      .catch(failed);
    // recount reads the badge context of this render; it is stable enough for a one-off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [coach, tab, writes]);

  // Announcements does the same for ordinary posts, up to the newest one it shows: once a visit, and again only if a newer
  // post arrives while the tab is open. A post that asks for a Got it counts until it has one.
  const newestPost = coach || data.announcements.error ? '' : data.announcements.rows.reduce((at, a) => (a.createdAt > at ? a.createdAt : at), '');
  const postsSeen = useRef('');
  useEffect(() => {
    if (tab !== 'ann' || !newestPost || newestPost <= postsSeen.current || !writes.markAnnouncementsSeen) return;
    const before = postsSeen.current;
    postsSeen.current = newestPost;
    const failed = (err: unknown) => {
      // Unless a newer post was marked meanwhile, the next time they open the tab tries again.
      if (postsSeen.current === newestPost) postsSeen.current = before;
      chReport(err, { surface: 'hub.announcements', action: 'markAnnouncementsSeen', severity: 'low' });
    };
    void writes
      .markAnnouncementsSeen(newestPost)
      .then((res) => {
        const seen = normalise(res);
        if (seen.success) recount();
        else failed(new Error(seen.error || 'announcements seen mark failed'));
      })
      .catch(failed);
    // recount reads the badge context of this render; it is stable enough for a one-off.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [newestPost, tab, writes]);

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
  // A player's pass pages only the trips they are on; a coach's rows carry no `mine`, so every team trip counts for them.
  const upcoming = tripRows.filter((t) => t.upcoming && (coach || t.mine !== false));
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
    data.rounds.error && 'recent rounds',
    // The week and its replies are one part to name: the week tile carries both.
    (data.week.error || data.rsvps.error) && (data.week.error ? 'the next 7 days' : coach ? 'the replies' : 'your events'),
    data.announcements.error && 'announcements',
    data.trips.error && 'travel',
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

  // RD-003: a tile opens its workspace. It is an entry in the history (`?tab=`), so the browser's Back, the back key and the
  // edge swipe all close it; a workspace a link opened (a deep link has no entry of ours) closes by replacing the address.
  // pushState, not router.push: the same entry, with no read of the page's data again.
  const tileRef = useRef<HTMLElement | null>(null);
  const pushed = useRef(false);
  // A close that went through history.back() and has not landed yet: a second press (Close, Esc, the scrim, a swipe) before it does
  // would go back again, off Team Hub. popstate clears it; the timer is only for a back that never lands.
  const backing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const openWorkspace = useCallback((t: ChHubTab, tile?: HTMLElement | null) => {
    if (t === 'home' || t === tab) return;
    haptic('select');
    chTrail(`hub open ${t}`);
    // From one workspace to another: the new one takes the old one's place in the history, so Back still returns to the
    // board, and closing shrinks to the tile of the one now open.
    const within = tab !== 'home';
    tileRef.current = within ? document.querySelector<HTMLElement>(`[data-slips-tab="${t}"]`) : (tile ?? null);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', t);
    url.searchParams.delete('compose');
    for (const k of ['task', 'trip', 'post']) if (within) url.searchParams.delete(k);
    const to = url.pathname + url.search + url.hash;
    // Null, never this entry's own state: Next's router learns the new address only from a state that isn't its own, and a later
    // Back from another page would otherwise reload the page it returns to.
    if (within) window.history.replaceState(null, '', to);
    else {
      window.history.pushState(null, '', to);
      pushed.current = true;
    }
    setTab(t);
  }, [tab]);
  const openItem = (kind: OwedKind, id: string) => {
    // A link's missing task or trip is spent once another thing is opened (GAP-S-26).
    if (taskGone) setTaskToFocus(null);
    if (tripGone) setTripToFocus(null);
    if (kind === 'task') setTaskToFocus(id);
    else if (kind === 'post') setPostToFocus(id);
    else setEventToFocus(id);
    openWorkspace(kind === 'task' ? 'tasks' : kind === 'post' ? 'ann' : 'week', tileRef.current);
  };
  const closeWorkspace = () => {
    if (tab === 'home') return;
    // Leaving the workspace a link named a missing task or trip on forgets the link, and its notice with it (GAP-S-26).
    if (tab === 'tasks' && taskGone) setTaskToFocus(null);
    if (tab === 'travel' && tripGone) setTripToFocus(null);
    // The post an alert named has been read: the tile opens Announcements at its top again.
    if (tab === 'ann') setPostToFocus(null);
    if (pushed.current) {
      if (backing.current) return;
      backing.current = setTimeout(() => {
        backing.current = null;
      }, 1500);
      window.history.back();
      return;
    }
    const url = new URL(window.location.href);
    for (const k of ['tab', 'task', 'trip', 'post']) url.searchParams.delete(k);
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    setTab('home');
  };
  // Back from another page draws the board's first read again, and the address still names the workspace that was open.
  useLayoutEffect(() => {
    const named = new URL(window.location.href).searchParams.get('tab');
    if (named) setTab(parseHubTab(named, data.role));
    // Once, on arrival: the address changes by this page's own hand after that.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The browser's Back and Forward: the address says which workspace is open.
  useEffect(() => {
    const on = () => {
      if (backing.current) {
        clearTimeout(backing.current);
        backing.current = null;
      }
      const t = parseHubTab(new URL(window.location.href).searchParams.get('tab') ?? undefined, data.role);
      if (t === 'home') pushed.current = false;
      setTab(t);
    };
    window.addEventListener('popstate', on);
    return () => window.removeEventListener('popstate', on);
  }, [data.role]);
  // Home's Itinerary opened the trip its card shows; the pass tile's trip is the one Travel scrolls to.
  const openTrip = (id: string) => {
    setTripToFocus(id);
    openWorkspace('travel', tileRef.current);
  };
  const openCompose = () => setCompose(true);
  // `?compose=1` (the command palette's Post announcement, A16) opens the composer over the board once, for a coach, then
  // takes itself off the address, so Back or a reload never opens it again.
  useEffect(() => {
    if (!coach) return;
    const url = new URL(window.location.href);
    if (url.searchParams.get('compose') !== '1') return;
    url.searchParams.delete('compose');
    window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    openCompose();
    // Once, on arrival.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  // The board's head has one primary for a coach: a post (hidden when the read of posts failed). The phone's plus holds
  // all four creates, each left out when its read failed.
  const filePick = useRef<HTMLInputElement>(null);
  const primary = coach && !data.announcements.error ? { label: 'New announcement', icon: Plus, run: openCompose } : null;
  const createActions: CreateActions | null = coach
    ? {
        announcement: data.announcements.error ? undefined : openCompose,
        task: data.tasks.error ? undefined : () => setAssign(true),
        trip: data.trips.error ? undefined : () => setTripOpen(true),
        files: data.documents.error ? undefined : () => filePick.current?.click(),
      }
    : null;

  const planTrip = () => setTripOpen(true);
  // A coach reaches Plan a trip and Assign a task from their workspace as well as from the phone's Create menu: Home, where Plan a trip
  // lived, is gone, and a desk has no other way to plan a second trip.
  const workspaceAction = (t: WorkspaceTab) =>
    !coach
      ? null
      : t === 'travel' && !data.trips.error
        ? { label: 'Plan a trip', run: planTrip }
        : t === 'tasks' && !data.tasks.error
          ? { label: 'Assign a task', run: () => setAssign(true) }
          : t === 'ann' && !data.announcements.error
            ? { label: 'New announcement', run: () => setCompose(true) }
            : t === 'docs' && createActions?.files
              ? { label: uploading || upload.pending ? 'Uploading…' : 'Add files', run: createActions.files, busy: uploading || upload.pending }
              : null;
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

  const next: Omit<HubNextProps, 'tab'> = {
    data,
    phone,
    covered,
    go: (t) => openWorkspace(t, tileRef.current),
    openItem,
    eventToFocus,
    onEventFocused: () => setEventToFocus(null),
    nothing,
    anns,
    featured,
    isAcked,
    ackPending,
    onAck,
    onCompose: coach ? () => setCompose(true) : undefined,
    onEditPost: coach ? setEditing : undefined,
    onDeletePost: coach ? (x) => askDelete({ kind: 'ann', a: x }) : undefined,
    attachments,
    tasks,
    figures,
    taskDone,
    taskPending,
    onToggle,
    onAssign: coach ? () => setAssign(true) : undefined,
    onDeleteTask: coach ? (t) => askDelete({ kind: 'task', t }) : undefined,
    taskToFocus,
    postToFocus,
    onTaskFocused: taskFocused,
    taskGone,
    tripRows,
    upcoming,
    tripToFocus,
    onTripFocused: tripFocused,
    openTrip,
    tripGone,
    onPlanTrip: coach ? planTrip : undefined,
    onEditTrip: coach ? setEditingTrip : undefined,
    onEditTravelers: coach && writes.setTripTravelers ? setEditingTravelers : undefined,
    onDeleteTrip: coach ? (t) => askDelete({ kind: 'trip', t }) : undefined,
    replies,
    replyPending,
    onReply,
    queue,
    docs,
    opening,
    uploading: uploading || upload.pending || replace.pending,
    onOpen,
    onUpload,
    onDeleteFile: coach ? (f) => askDelete({ kind: 'file', f }) : undefined,
    onRenameFile: coach ? (f) => setFileEditing({ file: f, folder: '', kind: 'rename' }) : undefined,
    onMoveFile: coach ? (f, folder) => setFileEditing({ file: f, folder, kind: 'move' }) : undefined,
    onFileReaders: coach ? (f, playersCanOpen) => void readers.run(f, playersCanOpen) : undefined,
    onReplaceFile: coach ? (f, next) => void onReplaceFile(f, next) : undefined,
    readUpdates,
    onOpenUpdate,
  };

  return (
    <main className={'ch-hb' + (phone ? ' is-phone' : '') + ' is-next'} aria-labelledby="ch-hb-title" data-canopy={phone ? undefined : ''}>
      <div className="ch-sl-top" inert={tab !== 'home' || undefined} aria-hidden={tab !== 'home' || undefined}>
        {phone && !coach && <PhoneTop start title="Team Hub" heading={false} />}
        {/* The coach's create actions are the top bar's plus on the phone: a menu of the four things a coach makes here, each
            left out when its read failed. A player's bar holds the shell's bell alone. */}
        {phone && coach && <PhoneTop title="Team Hub" start heading={false} action={createActions ? <CreateMenu actions={createActions} /> : undefined} />}
      </div>
      {/* The board stays drawn under an open workspace (the tile it grows from is the way back), and is inert while one is open. */}
      <div className="ch-sl-page" inert={tab !== 'home' || undefined} aria-hidden={tab !== 'home' || undefined}>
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

        <HubBoard p={{ ...next, tab: 'home' }} open={openWorkspace} onPlanTrip={coach && !data.trips.error ? planTrip : undefined} onAddFiles={createActions?.files} onFocusTrip={setTripToFocus} onFocusPost={setPostToFocus} />
      </div>
      <HubWorkspace tab={tab === 'home' ? null : (tab as WorkspaceTab)} tileRef={tileRef} phone={phone} coach={coach} onClose={closeWorkspace} action={workspaceAction}>
        {/* The page's one Try again lives on the board, which is inert while a workspace is open: a failed read in here keeps its own. */}
        {(t) => <HubNext {...next} covered={false} tab={t} />}
      </HubWorkspace>
      {coach && (
        <input
          ref={filePick}
          type="file"
          multiple
          accept={HUB_UPLOAD_ACCEPT}
          hidden
          aria-label="Add files"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            e.target.value = '';
            if (files.length) onUpload(files);
          }}
        />
      )}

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
                    ? `Players stop seeing the itinerary${confirm.t.upcoming ? ', and its travelers get a notice that it was removed' : ''}. Its expenses and budgets are deleted with it, and the calendar event stays. This can’t be undone.`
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
