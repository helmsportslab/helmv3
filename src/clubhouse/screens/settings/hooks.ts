'use client';

import * as Sentry from '@sentry/nextjs';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { ChannelPref, NotificationCategory, PrefsByCategory } from '@/lib/coachhelm/v3/notifications/router';
import { useAppearancePreferences } from '@/hooks/golf/use-appearance-preferences';
import { useDistanceUnits } from '@/hooks/golf/use-distance-units';
import type { DistancePreference } from '@/lib/golf/distance-units';
import type { SoleCoachTeam } from '@/lib/golf/sole-coach';
import { areHapticsEnabled, setHapticsEnabled } from '@/lib/utils/haptics-pref';
import { getNativeAppVersion } from '@/lib/utils/capacitor';
import { useToast } from '../../ui/Toast';
import { SIGN_OUT_FAILED } from '../../lib/sign-out-copy';
import { formatWith } from '../../lib/dates';
import { useChClock, useChClockPref } from '../../lib/use-clock';
import type { ChClock } from '../../lib/clock-cookie';
import { sameClock } from '@/lib/golf/team-zone-options';
import { haptic } from '../../lib/haptics';
import { chShareOrCopy, useCanShare } from '../../lib/native-share';
import { chReport, chTrail } from '../../lib/track';
import { useAction } from '../../lib/use-action';
import { setOneKey, useOneKey } from '../../shell/command/one-key';
import {
  channelsFor,
  pendingCoachName,
  ROUTING_GROUPS,
  ROUTING_LABEL,
  staffMemberName,
  type ChCoachHelmSettings,
  type ChDevice,
  type ChMembership,
  type ChOpenStaffInvite,
  type ChNativePush,
  type ChPendingCoach,
  type ChResult,
  type ChScoring,
  type ChSettingsData,
  type ChSettingsWrites,
  type ChStaffChange,
  type ChStaffInvite,
  type ChStaffMember,
  type ChStaffRole,
  type ChStaffWrites,
  zoneChangeWords,
} from './model';
import { refineSaveFailure, useInstantSave, useSaveAction } from './parts';

/**
 * The behaviour of Settings that desktop cards and phone screens share. Each
 * hook owns a piece of state and the saves behind it (same writes, same
 * catalog numbers, same copy); the components decide only how it looks. A
 * card and a phone screen that both need "flip a delivery switch" call the
 * same hook, so a fix or a new state lands in both.
 */

/** The copy of each save toast (docs/clubhouse/catalog/settings.md, 80xx), shared by desktop and phone. */
export const SAVE_COPY = {
  profile: { done: 'Profile saved', failed: "Couldn’t save your profile", code: 'CH-8001' },
  email: (v: string) => ({ done: `Confirmation sent to ${v}`, failed: "Couldn’t start the email change", code: 'CH-8003' }),
  password: { done: 'Password updated', failed: "Couldn’t update your password", code: 'CH-8004' },
  team: { done: 'Team details saved', failed: "Couldn’t save team details", code: 'CH-8011' },
  regenerate: { done: 'New team code ready', failed: "Couldn’t make a new team code", code: 'CH-8012', destructive: true },
  scoring: { done: 'Team defaults saved', failed: "Couldn’t save the team defaults", code: 'CH-8014' },
  reminders: { done: 'Reminder schedule saved', failed: "Couldn’t save the reminder schedule", code: 'CH-8015' },
  golf: { done: 'Golf details saved', failed: "Couldn’t save your golf details", code: 'CH-8016' },
  leave: { done: 'You left the team', failed: "Couldn’t leave the team", code: 'CH-8017', destructive: true },
  join: { done: 'Request sent to the coaches', failed: "Couldn’t send your request", hint: 'Check the code with your coach.', code: 'CH-8018' },
  cancel: { done: 'Request cancelled', failed: "Couldn’t cancel the request", code: 'CH-8019' },
  delete: { done: 'Your account was deleted', failed: "Couldn’t delete your account", code: 'CH-8023', destructive: true },
} as const;

/** The new email still waiting on its link: the one just sent, or the account's own record of it; and Send again. */
export function useWaitingEmail(data: Pick<ChSettingsData, 'email' | 'newEmail'>, writes: ChSettingsWrites, justSent: string | null) {
  const to = justSent ?? data.newEmail ?? null;
  const again = useSaveAction('settings.changeEmail', writes.changeEmail, SAVE_COPY.email, () => {});
  return { waiting: to && to.toLowerCase() !== data.email?.toLowerCase() ? to : null, sending: again.pending, sendAgain: () => void (to && again.run(to)) };
}

/** Email and push switches, quiet mode and the weekly team email: each flips at once and goes back if the save fails (CH-8005, CH-8006). */
export function useDelivery(prefs: Record<string, boolean>, digest: ChSettingsData['digest'], writes: ChSettingsWrites) {
  const [p, setP] = useState(prefs);
  const [dg, setDg] = useState(digest && !digest.error ? digest.value : false);
  const save = useInstantSave('notifications');
  const flip = (key: string, label: string) => (v: boolean) =>
    void save.run({
      key,
      apply: () => setP((x) => ({ ...x, [key]: v })),
      rollback: () => setP((x) => ({ ...x, [key]: !v })),
      write: () => writes.setDelivery(key, v),
      failed: `Couldn’t change ${label}`,
      code: 'CH-8005',
    });
  const flipDigest = (v: boolean) =>
    void save.run({ key: 'digest', apply: () => setDg(v), rollback: () => setDg(!v), write: () => writes.setDigest(v), failed: "Couldn’t change the weekly email", code: 'CH-8006' });
  return { p, dg, quiet: !!p.quiet_mode, pending: save.pending, saved: save.saved, flip, flipDigest };
}

/** Push on this device: subscribe or unsubscribe, and say why when it can't (CH-8007). */
export function usePushToggle(push: ChDevice['push']) {
  const toast = useToast();
  return async (v: boolean) => {
    chTrail(`settings device push ${v ? 'on' : 'off'}`);
    try {
      const r = v ? await push.subscribe() : await push.unsubscribe();
      // The switch already ticked (selection, D-70); only a failure adds a haptic.
      if (!r.ok) {
        haptic('error');
        if (r.error) chReport(new Error(r.error), { surface: 'settings.notifications', action: 'devicePush', severity: 'low' });
        toast({ tone: 'error', title: v ? "Couldn’t turn on push here" : "Couldn’t turn off push here", body: r.error && r.error.length < 90 ? r.error : 'Try again.', code: 'CH-8007' });
      }
    } catch (err) {
      haptic('error');
      chReport(err, { surface: 'settings.notifications', action: 'devicePush' });
      toast({ tone: 'error', title: "Couldn’t change push on this device", body: 'Try again.', code: 'CH-8007' });
    }
  };
}

/** The iPhone's own push row, in words, for both layouts: what iOS says, and whether this phone is connected. */
export function nativePushWords(push: ChNativePush): { value: string; help: string } {
  if (push.status === 'denied') return { value: 'Off', help: 'Notifications are off for GolfHelm in iOS Settings. Turn them on there, then come back.' };
  if (push.status !== 'granted') return { value: 'Off', help: 'Lets GolfHelm send notifications to this iPhone.' };
  if (push.connection === 'connected') return { value: 'On', help: 'Turn it off in iOS Settings.' };
  if (push.connection === 'connecting') return { value: 'Connecting…', help: 'Finishing setup on this iPhone.' };
  return { value: 'Not connected', help: 'iOS allows notifications, but this iPhone isn’t set up to get them yet.' };
}

/** This iPhone gets no alerts right now: push is off in iOS, or on and not connected. */
export const nativePushOff = (push: ChNativePush) => push.status !== 'granted' || push.connection === 'failed';

/** P008-C3: Send a test (push to this person's own devices, D1-6). The result is a toast; a failure says why (CH-8029). */
export function useTestPush(push: ChDevice['push']) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async () => {
    if (!push.test || busy) return;
    chTrail('settings test push');
    setBusy(true);
    try {
      const r = await push.test();
      if (r.ok) {
        haptic('success');
        toast({ title: 'Test sent', body: r.sent && r.sent > 1 ? `To your ${r.sent} devices with push on. It should arrive in a few seconds.` : 'It should arrive on this device in a few seconds.' });
      } else {
        chReport(new Error(r.error || 'test push failed'), { surface: 'settings.notifications', action: 'testPush', severity: 'low' });
        haptic('error');
        toast({ tone: 'error', title: 'Couldn’t send a test', body: r.error && r.error.length < 90 ? r.error : 'Try again.', code: 'CH-8029' });
      }
    } catch (err) {
      haptic('error');
      chReport(err, { surface: 'settings.notifications', action: 'testPush' });
      toast({ tone: 'error', title: 'Couldn’t send a test', body: 'Nothing was sent. Try again.', code: 'CH-8029' });
    } finally {
      setBusy(false);
    }
  };
  return { run, busy };
}

/** The player's CoachHelm updates: cell switches, whole-list changes and quiet mode (CH-8008 to CH-8010). */
export function useRouting(initial: { prefs: PrefsByCategory; quiet: boolean }, writes: ChSettingsWrites) {
  const [prefs, setPrefs] = useState(initial.prefs);
  const [quiet, setQuiet] = useState(initial.quiet);
  const save = useInstantSave('routing');
  const bulkBusy = save.pending.has('bulk');
  const cellBusy = [...save.pending].some((k) => k.startsWith('cell:'));
  const groupBusy = [...save.pending].some((k) => k.startsWith('group:'));
  const all = ROUTING_GROUPS.flatMap((g) => g.categories);

  const setCell = (c: NotificationCategory, ch: keyof ChannelPref, v: boolean) =>
    void save.run({
      key: `cell:${c}:${ch}`,
      apply: () => setPrefs((x) => ({ ...x, [c]: { ...channelsFor(x, c), [ch]: v } })),
      rollback: () => setPrefs((x) => ({ ...x, [c]: { ...channelsFor(x, c), [ch]: !v } })),
      write: () => writes.setRoutingCell(c, ch, v),
      failed: `Couldn’t change ${ROUTING_LABEL[c].toLowerCase()}`,
      code: 'CH-8008',
    });

  const bulk = (next: PrefsByCategory, failed: string) => {
    const before = prefs;
    return save.run({ key: 'bulk', apply: () => setPrefs(next), rollback: () => setPrefs(before), write: () => writes.setRoutingAll(next), failed, code: 'CH-8009' });
  };

  /**
   * One channel for a whole kind of update (the phone's per-kind sheet): every category in it changes together, in one
   * write. A failure puts each category back to what it was.
   */
  const setGroup = (key: string, cats: NotificationCategory[], ch: keyof ChannelPref, v: boolean, failed: string) => {
    const was = Object.fromEntries(cats.map((c) => [c, channelsFor(prefs, c)[ch]])) as Record<NotificationCategory, boolean>;
    const next = { ...prefs, ...Object.fromEntries(cats.map((c) => [c, { ...channelsFor(prefs, c), [ch]: v }])) } as PrefsByCategory;
    return save.run({
      key: `group:${key}:${ch}`,
      apply: () => setPrefs(next),
      rollback: () => setPrefs((x) => ({ ...x, ...Object.fromEntries(cats.map((c) => [c, { ...channelsFor(x, c), [ch]: was[c] }])) })),
      write: () => writes.setRoutingAll(next),
      failed,
      code: 'CH-8008',
    });
  };

  const flipQuiet = (v: boolean) =>
    void save.run({ key: 'quiet', apply: () => setQuiet(v), rollback: () => setQuiet(!v), write: () => writes.setRoutingQuiet(v), failed: "Couldn’t change quiet mode", code: 'CH-8010' });

  return { prefs, quiet, pending: save.pending, saved: save.saved, bulkBusy, cellBusy, groupBusy, all, setCell, setGroup, bulk, flipQuiet };
}

/** Coach CoachHelm: the team switch (head coach), the dashboards switch and its three parts (CH-8020, CH-8021). */
export function useCoachHelmPower(initial: ChCoachHelmSettings, writes: ChSettingsWrites) {
  const [coach, setCoach] = useState(initial.coach);
  const [team, setTeam] = useState(initial.team);
  // A later server read (Try again on CH-8217, or any router.refresh) can bring the team switch a screen without one never
  // had: take it. A switch already on screen keeps its own position, which may be a save still on its way.
  const [teamRead, setTeamRead] = useState(initial.team);
  if (initial.team !== teamRead) {
    setTeamRead(initial.team);
    if (team === null && initial.team) setTeam(initial.team);
  }
  const save = useInstantSave('coachhelm');
  const setCoachOn = (v: boolean) =>
    void save.run({
      key: 'enabled',
      apply: () => setCoach({ enabled: v }),
      rollback: () => setCoach({ enabled: !v }),
      write: () => writes.setCoachHelmCoach({ enabled: v }),
      failed: v ? "Couldn’t turn CoachHelm on" : "Couldn’t turn CoachHelm off",
      code: 'CH-8020',
    });
  const setTeamOn = (v: boolean) =>
    void save.run({
      key: 'team',
      apply: () => setTeam((t) => (t ? { ...t, enabled: v } : t)),
      rollback: () => setTeam((t) => (t ? { ...t, enabled: !v } : t)),
      write: () => writes.setCoachHelmTeam(v),
      failed: "Couldn’t change CoachHelm for the team",
      code: 'CH-8021',
    });
  return { coach, team, pending: save.pending, saved: save.saved, setCoachOn, setTeamOn };
}

/**
 * Asks before a new team timezone, because every saved event keeps its moment and so reads at another time (CH-8513): keep the
 * coming events at their clock times (the first choice), let them move, or leave the timezone as it is. Straight through when nothing would read differently: no events to come, or two zones on the same clock.
 */
export function useZoneChange(scoring: Scoring, writes: ChSettingsWrites) {
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const clock = useChClock();
  const [words, setWords] = useState(() => zoneChangeWords('', '', null));
  const to = useRef('');
  const start = async (next: string) => {
    const from = scoring.s?.timezone;
    if (!from) return;
    if (sameClock(from, next)) return scoring.pick('timezone', next);
    setChecking(true);
    const coming = await writes.comingEvents().then(
      (r) => (r.success ? (r.data ?? null) : null),
      () => null,
    );
    setChecking(false);
    if (coming?.count === 0) return scoring.pick('timezone', next);
    to.current = next;
    setWords(zoneChangeWords(from, next, coming, clock));
    setOpen(true);
  };
  return {
    open,
    checking,
    words,
    start,
    cancel: () => setOpen(false),
    keepTimes: () => {
      setOpen(false);
      scoring.pick('timezone', to.current, () => writes.changeTimezone(to.current));
    },
    change: () => {
      setOpen(false);
      scoring.pick('timezone', to.current);
    },
  };
}

/** The team code: the code on screen, a new one (after the person confirms), copy and share (CH-8012, CH-8013). */
export function useInvite(initial: string, writes: ChSettingsWrites) {
  const [code, setCode] = useState(initial);
  // Read after mount: the server has no navigator, and a mismatch would break hydration.
  const canShare = useCanShare();
  // What was just copied, for the button's own "Copied" (1.8s); the toast and the success tick say it too.
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const copiedTimer = useRef<number | null>(null);
  useEffect(() => () => {
    if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
  }, []);
  const toast = useToast();
  const regen = useSaveAction('settings.regenerateCode', writes.regenerateCode, SAVE_COPY.regenerate, (r) => {
    if (r.data?.joinCode) setCode(r.data.joinCode);
  });
  const link = typeof window === 'undefined' ? `/golf/join/${code}` : `${window.location.origin}/golf/join/${code}`;
  const copy = async (what: 'code' | 'link') => {
    chTrail(`settings copy invite ${what}`);
    try {
      await navigator.clipboard.writeText(what === 'code' ? code : link);
      // CH-8705: a copy is not a write: the toast says it, silently (Article XX).
      toast({ title: what === 'code' ? 'Team code copied' : 'Invite link copied' });
      setCopied(what);
      if (copiedTimer.current !== null) window.clearTimeout(copiedTimer.current);
      copiedTimer.current = window.setTimeout(() => setCopied(null), 1800);
    } catch (err) {
      haptic('error');
      chReport(err, { surface: 'settings.invite', action: 'copy', severity: 'low' });
      toast({ tone: 'error', title: "Couldn’t copy", body: 'Select the text and copy it yourself.', code: 'CH-8013' });
    }
  };
  const share = async () => {
    chTrail('settings share invite');
    // Closing the sheet is not a failure; a refusal is reported and copies the link (lib/native-share.ts).
    await chShareOrCopy({ title: 'Join our team on GolfHelm', text: `Join with code ${code}`, url: link }, () => copy('link'), (err) =>
      chReport(err, { surface: 'settings.invite', action: 'share', severity: 'low' }),
    );
  };
  return { code, canShare, link, regen, copy, copied, share };
}

/**
 * Copy code, Copy link and Share for another team's code (a men's and women's coach sees both teams' codes, each with
 * exactly the same actions as the team being viewed). The toast names the team, so the coach knows which one they took.
 */
export function useTeamCodeActions(code: string, label: string) {
  const canShare = useCanShare();
  const [copied, setCopied] = useState<'code' | 'link' | null>(null);
  const timer = useRef<number | null>(null);
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);
  const toast = useToast();
  const link = typeof window === 'undefined' ? `/golf/join/${code}` : `${window.location.origin}/golf/join/${code}`;
  const copy = async (what: 'code' | 'link') => {
    chTrail(`settings copy team ${what}`);
    try {
      await navigator.clipboard.writeText(what === 'code' ? code : link);
      toast({ title: what === 'code' ? `${label} code copied` : `${label} invite link copied` });
      setCopied(what);
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(null), 1800);
    } catch (err) {
      haptic('error');
      chReport(err, { surface: 'settings.invite', action: 'copy', severity: 'low' });
      toast({ tone: 'error', title: "Couldn’t copy", body: 'Select the text and copy it yourself.', code: 'CH-8013' });
    }
  };
  const share = async () => {
    chTrail('settings share team invite');
    await chShareOrCopy({ title: 'Join our team on GolfHelm', text: `Join with code ${code}`, url: link }, () => copy('link'), (err) =>
      chReport(err, { surface: 'settings.invite', action: 'share', severity: 'low' }),
    );
  };
  return { canShare, copy, copied, share };
}

const landed = (r: ChResult<unknown>) => !!(r.success || r.ok);

/**
 * The coach's staff cards: who is on the team's staff and, for a head coach, who is waiting to be approved. Both are
 * read when Team opens, and again after an approval. A read that fails shows nothing rather than a false "no staff"
 * (like Fairway). The requests read is refused for an assistant: that is the answer, so it is not reported; a head
 * coach's failed read is, and says so in its card.
 */
export function useCoachingStaff(staff: ChStaffWrites, coachId: string | null) {
  const [members, setMembers] = useState<ChStaffMember[] | null>(null);
  const [membersFailed, setMembersFailed] = useState(false);
  const [requests, setRequests] = useState<ChPendingCoach[]>([]);
  const [requestsFailed, setRequestsFailed] = useState(false);
  const [reads, setReads] = useState(0);
  const [busyId, setBusyId] = useState<string | null>(null);
  // The writes object is the page's and stable; a read is by what was asked (the first, and each Try again), not by it.
  const source = useRef(staff);
  source.current = staff;
  useEffect(() => {
    const s = source.current;
    let live = true;
    const read = async <T,>(action: string, go: () => Promise<ChResult<T>>): Promise<ChResult<T>> => {
      try {
        return await go();
      } catch (err) {
        chReport(err, { surface: 'settings.staff', action });
        return { success: false };
      }
    };
    void Promise.all([read('list', () => s.list()), read('pending', () => s.pending())]).then(([l, p]) => {
      if (!live) return;
      const list = landed(l) ? (l.data ?? []) : null;
      // A later read that fails keeps what is on screen; the first one that fails keeps the card, with Try again.
      setMembersFailed(!list);
      if (list) setMembers(list);
      else chReport(new Error(l.error || 'staff read failed'), { surface: 'settings.staff', action: 'list', severity: 'low' });
      if (landed(p)) {
        setRequests(p.data ?? []);
        setRequestsFailed(false);
        return;
      }
      setRequests([]);
      const head = list?.some((m) => m.coachId === coachId && m.role === 'head_coach') ?? false;
      setRequestsFailed(head);
      if (head) chReport(new Error(p.error || 'requests read failed'), { surface: 'settings.staff', action: 'pending', severity: 'low' });
    });
    return () => {
      live = false;
    };
  }, [reads, coachId]);

  const me = useMemo(() => members?.find((m) => m.coachId === coachId) ?? null, [members, coachId]);
  const decide = (kind: 'approve' | 'decline') => async (c: ChPendingCoach) => {
    setBusyId(c.coachId);
    try {
      const r = await staff[kind](c.coachId);
      if (landed(r)) {
        setRequests((rs) => rs.filter((x) => x.coachId !== c.coachId));
        // The new assistant joins the staff list, and the requests are read again to match the server.
        setReads((n) => n + 1);
      }
      return r;
    } finally {
      setBusyId(null);
    }
  };
  const approve = useAction('settings.approveAssistant', decide('approve'), (c: ChPendingCoach) => ({
    done: `${pendingCoachName(c)} is now an assistant coach`,
    failed: `Couldn’t approve ${pendingCoachName(c)}`,
    code: 'CH-8026',
  }));
  const decline = useAction('settings.declineAssistant', decide('decline'), (c: ChPendingCoach) => ({
    done: `Declined ${pendingCoachName(c)}`,
    failed: `Couldn’t decline ${pendingCoachName(c)}`,
    code: 'CH-8027',
    destructive: true,
  }));
  const change = useAction(
    'settings.changeStaff',
    async (m: ChStaffMember, to: ChStaffChange) => {
      setBusyId(m.coachId);
      try {
        const r = await staff.change(m.coachId, to);
        if (landed(r)) setMembers((ms) => (ms ? (to === 'remove' ? ms.filter((x) => x.coachId !== m.coachId) : ms.map((x) => (x.coachId === m.coachId ? { ...x, role: to === 'head' ? 'head_coach' : 'assistant_coach' } : x))) : ms));
        // Read again either way: a refusal usually means another head coach changed the staff first.
        setReads((n) => n + 1);
        return r;
      } finally {
        setBusyId(null);
      }
    },
    (m: ChStaffMember, to: ChStaffChange) => {
      const name = staffMemberName(m);
      if (to === 'remove') return { done: `${name} is off the staff`, failed: `Couldn’t remove ${name}`, code: 'CH-8034', destructive: true };
      return { done: `${name} is now ${to === 'head' ? 'a head coach' : 'an assistant coach'}`, failed: `Couldn’t change ${name}’s role`, code: 'CH-8033' };
    },
  );
  return {
    members,
    membersFailed,
    requests,
    requestsFailed,
    /** A known head coach, who can change the others and see the open invites; `reads` counts the reads, so what hangs off the staff follows them. */
    isHead: me?.role === 'head_coach',
    reads,
    change,
    /** A known assistant: the server would refuse an invite, so the card isn't offered. Unknown (no read) still offers it. */
    isAssistant: !!me && me.role !== 'head_coach',
    approve,
    decline,
    busyId,
    retry: () => setReads((n) => n + 1),
  };
}

/** A staff invite: pick what it grants, make it, then copy or share the code and the link. The server says who may (a head coach). */
export function useStaffInvite(staff: ChStaffWrites, { isHead, reads }: { isHead: boolean; reads: number }) {
  const [role, setRole] = useState<ChStaffRole>('coach');
  const [made, setMade] = useState<(ChStaffInvite & { link: string }) | null>(null);
  // Read after mount: the server has no navigator, and a mismatch would break hydration.
  const canShare = useCanShare();
  const toast = useToast();
  // The invites that still work, for a head coach: read once the staff says they are one, and again when it changes (a
  // coach who leaves takes theirs along), when one is made, and on Try again.
  const [open, setOpen] = useState<ChOpenStaffInvite[]>([]);
  const [openFailed, setOpenFailed] = useState(false);
  const [openReads, setOpenReads] = useState(0);
  const source = useRef(staff);
  source.current = staff;
  useEffect(() => {
    if (!isHead) return;
    let live = true;
    void (async () => {
      let r: ChResult<ChOpenStaffInvite[]>;
      try {
        r = await source.current.openInvites();
      } catch (err) {
        r = { success: false, error: err instanceof Error ? err.message : undefined };
      }
      if (!live) return;
      const read = landed(r);
      setOpenFailed(!read);
      if (read) setOpen(r.data ?? []);
      else chReport(new Error(r.error || 'open invites read failed'), { surface: 'settings.staffInvite', action: 'open', severity: 'low' });
    })();
    return () => {
      live = false;
    };
  }, [isHead, reads, openReads]);
  const cancel = useAction(
    'settings.cancelStaffInvite',
    async (code: string) => {
      const r = await staff.cancelInvite(code);
      if (landed(r)) {
        setOpen((is) => is.filter((i) => i.code !== code));
        setMade((m) => (m?.code === code ? null : m));
      } else setOpenReads((n) => n + 1);
      return r;
    },
    (code: string) => ({ done: `Invite ${code} is cancelled`, failed: `Couldn’t cancel invite ${code}`, code: 'CH-8035', destructive: true }),
  );
  // The one on screen goes first, so a refusal never leaves a code for another role showing.
  const create = useAction(
    'settings.createStaffInvite',
    async (r: ChStaffRole) => {
      setMade(null);
      const res = await staff.invite(r);
      if (landed(res) && res.data) {
        setMade({ ...res.data, link: `${window.location.origin}/golf/staff/join/${res.data.token}` });
        setOpenReads((n) => n + 1);
      }
      return res;
    },
    (r: ChStaffRole) => ({ done: '', failed: `Couldn’t make the ${r === 'admin' ? 'program admin' : 'assistant coach'} invite`, code: 'CH-8028' }),
  );
  const copy = async (what: 'code' | 'link') => {
    const text = what === 'code' ? made?.code : made?.link;
    if (!text) return;
    chTrail(`settings copy staff invite ${what}`);
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: what === 'code' ? 'Staff code copied' : 'Staff invite link copied' });
    } catch (err) {
      haptic('error');
      chReport(err, { surface: 'settings.staffInvite', action: 'copy', severity: 'low' });
      toast({ tone: 'error', title: "Couldn’t copy", body: 'Select the text and copy it yourself.', code: 'CH-8013' });
    }
  };
  const share = async () => {
    if (!made) return;
    chTrail('settings share staff invite');
    await chShareOrCopy({ title: 'Join our coaching staff on GolfHelm', text: made.code ? `Join with code ${made.code}` : 'Join our coaching staff', url: made.link }, () => copy('link'), (err) =>
      chReport(err, { surface: 'settings.staffInvite', action: 'share', severity: 'low' }),
    );
  };
  return { role, setRole, made, canShare, create, copy, share, open: isHead ? open : [], openFailed: isHead && openFailed, cancel, retryOpen: () => setOpenReads((n) => n + 1) };
}

/** Where a player goes on with an open round. */
export const continueRoundHref = (roundId: string) => `/golf/dashboard/rounds/continue/${roundId}`;

/** A player's team: leave it (or finish the open round first, CH-8514), ask to join another, cancel a request (CH-8017 to CH-8019). */
export function useMembership(m: ChMembership, writes: ChSettingsWrites, done: { onLeft: () => void; onJoined: () => void }) {
  const [requests, setRequests] = useState(m.requests);
  // A fresh server read (the refresh after Ask to join) brings the new request: the card follows it, so the waiting
  // row replaces the form at once, as Fairway's re-read does, instead of offering the form again until the section is
  // reopened. A cancel patches the page's copy (keepSaved), which arrives here the same way.
  const [seen, setSeen] = useState(m.requests);
  if (seen !== m.requests) {
    setSeen(m.requests);
    setRequests(m.requests);
  }
  /** The open round that keeps them on the team (CH-8514): the page asks for it instead of the failure toast. */
  const [openRound, setOpenRound] = useState<{ id: string } | null>(null);
  const asked = useRef(false);
  const leave = useAction(
    'settings.leaveTeam',
    async () => {
      const r = await writes.leaveTeam();
      if (r.success || r.ok) {
        done.onLeft();
        writes.refresh();
      }
      asked.current = !!r.openRoundId;
      if (r.openRoundId) {
        done.onLeft();
        setOpenRound({ id: r.openRoundId });
      }
      return r;
    },
    SAVE_COPY.leave,
    (result, copy) => (asked.current ? { ...copy, quiet: true } : refineSaveFailure(result, copy)),
  );
  const join = useSaveAction('settings.requestJoin', writes.requestJoin, SAVE_COPY.join, () => {
    done.onJoined();
    writes.refresh();
  });
  const cancel = useSaveAction('settings.cancelRequest', writes.cancelRequest, SAVE_COPY.cancel, (_r, id) => {
    setRequests((x) => x.filter((y) => y.id !== id));
  });
  return { requests, leave, openRound, clearOpenRound: () => setOpenRound(null), join, cancel };
}

/** A profile photo: validated and uploaded by the write, the new address handed back (CH-8002). */
export function useAvatarUpload(writes: ChSettingsWrites, onUploaded: (url: string) => void) {
  const [uploading, setUploading] = useState(false);
  const toast = useToast();
  const upload = async (picked: File) => {
    setUploading(true);
    chTrail('settings avatar upload');
    try {
      const r = await writes.uploadAvatar(picked);
      if (r.success && r.data) onUploaded(r.data.url);
      else {
        haptic('error');
        chReport(new Error(r.error || 'avatar upload failed'), { surface: 'settings.profile', action: 'uploadAvatar', severity: 'low' });
        toast({ tone: 'error', title: "Couldn’t upload that photo", body: r.error && r.error.length < 80 ? r.error : 'Your photo wasn’t changed. Try again.', code: 'CH-8002' });
      }
    } catch (err) {
      haptic('error');
      chReport(err, { surface: 'settings.profile', action: 'uploadAvatar' });
      toast({ tone: 'error', title: "Couldn’t upload that photo", body: 'Your photo wasn’t changed. Try again.', code: 'CH-8002' });
    } finally {
      setUploading(false);
    }
  };
  return { upload, uploading };
}

/** Report a problem: the in-app feedback form, or an email when it isn't available (CH-8025). */
export function useReportProblem() {
  const toast = useToast();
  const [opening, setOpening] = useState(false);
  const report = async () => {
    if (opening) return;
    setOpening(true);
    chTrail('settings report a problem');
    const mail = () => {
      toast({ title: 'Opening email', body: "The in-app report form isn’t available right now.", code: 'CH-8025' });
      window.location.href = 'mailto:admin@helmsportslabs.com?subject=Problem%20report';
    };
    try {
      const dialog = await Sentry.getFeedback?.()?.createForm();
      if (!dialog) mail();
      else {
        dialog.appendToDom();
        dialog.open();
      }
    } catch {
      // The feedback widget is optional (blocked, offline, not loaded): email is the fallback, not an error.
      mail();
    } finally {
      setOpening(false);
    }
  };
  return { report, opening };
}

/** Sign out of this device; a failure says so and lets the person try again (CH-8024). */
export function useSignOut(writes: ChSettingsWrites) {
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);
  const signOut = async () => {
    setSigningOut(true);
    chTrail('settings sign out');
    try {
      await writes.signOut();
    } catch (err) {
      chReport(err, { surface: 'settings.session', action: 'signOut' });
      haptic('error');
      toast({ tone: 'error', title: SIGN_OUT_FAILED.title, body: SIGN_OUT_FAILED.body, code: 'CH-8024', action: { label: SIGN_OUT_FAILED.retry, run: () => void signOut() } });
      setSigningOut(false);
    }
  };
  return { signOut, signingOut };
}

/** Delete the account (CH-8023). The caller asks first; `landed` runs when it is gone. */
export function useDeleteAccount(writes: ChSettingsWrites, landed: () => void) {
  /** The teams this person is the only coach of: the server's question, asked with nothing removed yet. */
  const [soleCoachOf, setSoleCoachOf] = useState<SoleCoachTeam[] | null>(null);
  const asked = useRef(false);
  const del = useAction(
    'settings.deleteAccount',
    async (anyway: boolean) => {
      const r = await writes.deleteAccount(anyway);
      asked.current = !!r.soleCoachOf?.length;
      if (asked.current) setSoleCoachOf(r.soleCoachOf ?? null);
      else if (r.success || r.ok) landed();
      return r;
    },
    SAVE_COPY.delete,
    // The question is drawn by the dialog, so it is not told as a deleted account.
    (result, copy) => (asked.current ? { ...copy, quiet: true } : refineSaveFailure(result, copy)),
  );
  return { ...del, soleCoachOf, clearSoleCoach: () => setSoleCoachOf(null) };
}

/**
 * Preferences kept on this device: animations, the distance unit, the clock, one-key shortcuts (desk; shell/command/one-key.ts,
 * shared with the shortcuts sheet's switch) and, in the native app, haptics. The unit is
 * the one Fairway's Settings writes and the shot screen reads (`golf_distance_unit_pref`); the clock is Clubhouse's own
 * (`ch_clock`, lib/use-clock.tsx). Both are device preferences, never a column, so neither has a server write to fail.
 */
export function useDevicePrefs() {
  const { showAnimations, updatePreferences } = useAppearancePreferences();
  const { distancePref, setDistancePref } = useDistanceUnits();
  const { clock, setClock } = useChClockPref();
  const oneKey = useOneKey();
  // Read after mount: the preference lives in this device's storage.
  const [haptics, setHaptics] = useState(true);
  useEffect(() => setHaptics(areHapticsEnabled()), []);
  return {
    animations: showAnimations,
    setAnimations: (v: boolean) => {
      chTrail(`settings animations ${v ? 'on' : 'off'}`);
      updatePreferences({ showAnimations: v });
    },
    distance: distancePref,
    setDistance: (v: DistancePreference) => {
      chTrail(`settings distance ${v}`);
      setDistancePref(v);
    },
    clock,
    setClock: (v: ChClock) => {
      chTrail(`settings clock ${v}`);
      setClock(v);
    },
    oneKey,
    setOneKey: (v: boolean) => {
      chTrail(`settings one-key shortcuts ${v ? 'on' : 'off'}`);
      setOneKey(v);
    },
    haptics,
    setHaptics: (v: boolean) => {
      chTrail(`settings haptics ${v ? 'on' : 'off'}`);
      setHapticsEnabled(v);
      setHaptics(v);
      // CH-8707: a confirming tap when turning them on, so the change is felt (D-70).
      if (v) haptic('select');
    },
  };
}

/** The day the web was built ("2026-12-23") in words; null when it isn't a day. */
function builtOn(day: string | null | undefined): string | null {
  if (!day || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  return formatWith(new Date(`${day}T00:00:00Z`), { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

/**
 * Settings' Version line: the app's version and build in the iOS app, the day it was built on the web. The release code
 * is for us, not for a coach: a problem report carries it by itself (data/report-problem.ts).
 */
export function versionLine(native: { version: string; build: string } | null, builtDay: string | null | undefined): string {
  if (native) return `${native.version} (${native.build})`;
  const day = builtOn(builtDay);
  return day ? `Web, ${day}` : 'Web';
}

/**
 * The Version row's words (A+ handoff 0.4, Settings: "an About row with the app version"). The first paint is the web
 * line, which the server knows too, so nothing mismatches on hydration; in the iOS app the version and build arrive
 * after mount from the native shell (src/lib/utils/capacitor.ts, the one place Capacitor is called).
 */
export function useAppVersion(): string {
  const [native, setNative] = useState<{ version: string; build: string } | null>(null);
  useEffect(() => {
    let live = true;
    void getNativeAppVersion().then((v) => live && setNative(v));
    return () => {
      live = false;
    };
  }, []);
  return versionLine(native, process.env.NEXT_PUBLIC_BUILD_DAY);
}

/** The team's default tees and timezone (one row), each saved as it is picked: the new one shows at once, and goes back if the save fails (CH-8014). */
export function useScoring(initial: ChScoring | null, writes: ChSettingsWrites) {
  const [s, setS] = useState(initial);
  const latest = useRef(s);
  latest.current = s;
  const save = useInstantSave('scoring');
  // What the page reads again (a Try again that worked) replaces this copy, once nothing is on its way.
  const [seen, setSeen] = useState(initial);
  if (initial !== seen && save.pending.size === 0) {
    setSeen(initial);
    setS(initial);
  }
  /** `write` stands in for the plain save where picking does more than save the choice (a timezone that moves the events with it). */
  const pick = <K extends keyof ChScoring>(key: K, v: ChScoring[K], write?: () => Promise<ChResult>) => {
    const now = latest.current;
    if (!now) return;
    const before = now[key];
    const next = { ...now, [key]: v };
    void save.run({
      key,
      apply: () => setS((x) => (x ? { ...x, [key]: v } : x)),
      rollback: () => setS((x) => (x ? { ...x, [key]: before } : x)),
      write: write ?? (() => writes.saveScoring(next, now)),
      failed: SAVE_COPY.scoring.failed,
      code: SAVE_COPY.scoring.code,
    });
  };
  // One save at a time: a second choice would be sent on top of one that hasn't landed (or may not).
  return { s, pick, busy: save.pending.size > 0, saved: save.saved };
}

export type Scoring = ReturnType<typeof useScoring>;
