'use client';

import { CH_DESK_QUERY } from '@/clubhouse/lib/phone-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { ChMessagesApi } from '../screens/messages/MessagesView';
import { MessagesView } from '../screens/messages/MessagesScreen';
import type { ChNextEvent, ChNextFor, ChPlayerForm } from '../data/thread-context';
import type { ChAnnouncement, ChConv, ChFile, ChMember, ChMsg, ChMute, ChPerson, ChReaction, ChReactionKey } from '../screens/messages/model';
import { useToast, useToastPill } from '../ui/Toast';
import { designFiles, designLongInbox, designReadMarks, DESIGN_CONVS, DESIGN_NOW, DESIGN_PEOPLE, DESIGN_REACTIONS, DESIGN_ROUTE_CONV, designRouteFixture, DESIGN_THREADS, DESIGN_VOTES, designAttachments, designMsg, designPins, designRowTyping } from './messages-design-cast';

import { usePinned } from '../screens/messages/pinned';
import { CAST, CAST_TEAM } from './cast';
import { buildPollPayload, encodeChoice, parsePollPayload, pollFallbackText, tallyPoll, type Poll, type PollResponseRow } from '@/lib/golf/message-polls';

/**
 * The handoff's Messages sample (design/handoff/msg-data.js), driven by local
 * state so every interaction works in the no-auth preview: send, react,
 * edit, delete, new direct and group threads. Today is Tue 14 Oct 2026, 2:40 PM Eastern.
 */
const NOW = '2026-10-14T18:40:00Z';
const TZ = 'America/New_York';
const at = (day: number, h: number, m: number) => new Date(Date.UTC(2026, 9, day, h + 4, m)).toISOString();

const people: ChPerson[] = [
  { userId: 'dan', name: 'Dan Whitfield', role: 'coach', subtitle: 'Assistant coach', playerId: null },
  { userId: 'ava', name: CAST.ava.name, role: 'player', subtitle: CAST.ava.classYear, playerId: 'p-ava' },
  { userId: 'eli', name: CAST.eli.name, role: 'player', subtitle: CAST.eli.classYear, playerId: 'p-eli' },
  { userId: 'jonah', name: CAST.jonah.name, role: 'player', subtitle: CAST.jonah.classYear, playerId: 'p-jonah' },
  { userId: 'priya', name: CAST.priya.name, role: 'player', subtitle: CAST.priya.classYear, playerId: 'p-priya' },
  { userId: 'sofia', name: CAST.sofia.name, role: 'player', subtitle: CAST.sofia.classYear, playerId: 'p-sofia' },
  { userId: 'theo', name: CAST.theo.name, role: 'player', subtitle: CAST.theo.classYear, playerId: 'p-theo' },
];
const all = ['dan', 'theo', 'sofia', 'ava', 'jonah', 'eli', 'priya'];

const baseConvs: ChConv[] = [
  { id: 'team', group: true, title: 'Varsity team', subtitle: '', memberIds: all, memberCount: 8, unread: 3, lastAt: at(14, 14, 31), lastSenderId: 'ava', lastText: 'Does the bus leave from Finley or the field house?', creatorId: 'me' },
  { id: 'jonah', group: false, title: CAST.jonah.name, subtitle: CAST.jonah.classYear, memberIds: ['jonah'], memberCount: 2, unread: 1, lastAt: at(14, 13, 58), lastSenderId: 'jonah', lastText: 'Can we push to 5? I have ECON until 2:15 and then a TA meeting.', creatorId: 'me' },
  { id: 'travel', group: true, title: 'Pinehurst travel', subtitle: '', memberIds: all, memberCount: 8, unread: 0, lastAt: at(14, 11, 6), lastSenderId: 'me', lastText: 'Poll: Which van are you riding in Thursday?', lastIsPoll: true, creatorId: 'me' },
  { id: 'dan', group: false, title: 'Dan Whitfield', subtitle: 'Assistant coach', memberIds: ['dan'], memberCount: 2, unread: 0, lastAt: at(14, 9, 20), lastSenderId: 'dan', lastText: 'I can run the short-game block if you take Jonah.', creatorId: 'dan' },
  { id: 'eli', group: false, title: 'Eli Brandt', subtitle: 'Junior', memberIds: ['eli'], memberCount: 2, unread: 0, lastAt: at(13, 16, 10), lastSenderId: 'me', lastText: 'You need two posted rounds before Thursday.', creatorId: 'me' },
  { id: 'priya', group: false, title: CAST.priya.name, subtitle: CAST.priya.classYear, memberIds: ['priya'], memberCount: 2, unread: 0, lastAt: at(13, 19, 44), lastSenderId: 'priya', lastText: 'Thank you coach. I will be at the ladder.', creatorId: 'me' },
  { id: 'theo', group: false, title: CAST.theo.name, subtitle: CAST.theo.classYear, memberIds: ['theo'], memberCount: 2, unread: 0, lastAt: at(11, 17, 2), lastSenderId: 'theo', lastText: 'Sent you the Arccos export from Oakmont.', creatorId: 'me' },
  { id: 'sofia', group: false, title: 'Sofia Alvarez', subtitle: 'Senior', memberIds: ['sofia'], memberCount: 2, unread: 0, lastAt: at(8, 20, 15), lastSenderId: 'me', lastText: 'Good round. Keep the same pre-shot on 16.', creatorId: 'me' },
];

const msg = (id: string, senderId: string, when: string, text: string, extra: Partial<ChMsg> = {}): ChMsg => ({
  id,
  senderId,
  text,
  at: when,
  mine: senderId === 'me',
  seen: senderId === 'me',
  failed: null,
  edited: false,
  deleted: false,
  hasAttachments: false,
  ...extra,
});

/**
 * Premium features P-2: a coach's van poll in the travel group, five of eight in, with no end time. The poll clock
 * never runs earlier than the real date, so a fixed end in October 2026 read as "Voting ended" and the preview showed
 * no open poll to vote on.
 */
const vanPoll: Poll = {
  question: 'Which van are you riding in Thursday?',
  options: [
    { id: 'o1', label: 'Van 1 with Coach Reyes' },
    { id: 'o2', label: 'Van 2 with Coach Whitfield' },
  ],
  multi: false,
  closesAt: null,
  closedAt: null,
};
/** P-2 slice 8: a closed multi-answer poll, so the preview draws a final result beside the open one. */
const daysPoll: Poll = {
  question: 'Which days work for qualifying next week?',
  options: [
    { id: 'o1', label: 'Monday' },
    { id: 'o2', label: 'Tuesday' },
    { id: 'o3', label: 'Wednesday' },
  ],
  multi: true,
  closesAt: null,
  closedAt: at(13, 20, 0),
};
const baseVotes: PollResponseRow[] = [
  { message_id: 'v0', user_id: 'theo', choice: 'o1,o2' },
  { message_id: 'v0', user_id: 'sofia', choice: 'o2' },
  { message_id: 'v0', user_id: 'ava', choice: 'o1,o3' },
  { message_id: 'v0', user_id: 'dan', choice: 'o2' },
  { message_id: 'v3', user_id: 'theo', choice: 'o1' },
  { message_id: 'v3', user_id: 'sofia', choice: 'o2' },
  { message_id: 'v3', user_id: 'ava', choice: 'o1' },
  { message_id: 'v3', user_id: 'dan', choice: 'o2' },
  { message_id: 'v3', user_id: 'priya', choice: 'o1' },
];

const baseThreads: Record<string, ChMsg[]> = {
  team: [
    msg('t1', 'me', at(13, 18, 12), 'Pairings for Thursday are posted in Documents. First tee 8:42.'),
    msg('t2', 'me', at(13, 18, 13), 'Bus leaves at 6:15 sharp. Breakfast on the bus.'),
    msg('t3', 'theo', at(13, 18, 20), 'Are we walking or carts for the practice round?'),
    msg('t4', 'dan', at(13, 18, 24), 'Walking. Push carts are in the cage, one per player.'),
    msg('t5', 'priya', at(14, 13, 40), 'Is the putting ladder still on at 5:30?'),
    msg('t6', 'me', at(14, 13, 52), 'Yes. Green 2, bring three balls and a tee for the gate drill.'),
    msg('t7', 'sofia', at(14, 14, 18), 'Can I get a ride back Friday? My parents are driving to the second round.'),
    msg('t8', 'ava', at(14, 14, 31), 'Does the bus leave from Finley or the field house?'),
  ],
  jonah: [
    msg('j1', 'me', at(14, 12, 30), 'Let’s do a 1:1 at 4:45 in bay 4. We’ll work 125 to 150 with the launch monitor.'),
    msg('j2', 'jonah', at(14, 13, 58), 'Can we push to 5? I have ECON until 2:15 and then a TA meeting.'),
  ],
  travel: [
    msg('v0', 'me', at(13, 9, 15), 'Poll: Which days work for qualifying next week?\n1. Monday\n2. Tuesday\n3. Wednesday\nVote in GolfHelm.', { poll: daysPoll }),
    msg('v1', 'me', at(14, 11, 2), '', { hasAttachments: true }),
    msg('v2', 'me', at(14, 11, 4), 'Room list is pinned. Two to a room, same as Wolfpack.'),
    msg('v3', 'me', at(14, 11, 6), 'Poll: Which van are you riding in Thursday?\n1. Van 1 with Coach Reyes\n2. Van 2 with Coach Whitfield\nVote in GolfHelm.', { poll: vanPoll }),
  ],
  dan: [msg('d1', 'dan', at(14, 9, 20), 'I can run the short-game block if you take Jonah.')],
  eli: [msg('e1', 'me', at(13, 16, 10), 'You need two posted rounds before Thursday.')],
  priya: [msg('p1', 'priya', at(13, 19, 44), 'Thank you coach. I will be at the ladder.')],
  theo: [msg('h1', 'theo', at(11, 17, 2), 'Sent you the Arccos export from Oakmont.')],
  sofia: [msg('s1', 'me', at(8, 20, 15), 'Good round. Keep the same pre-shot on 16.')],
};

const baseReactions: Record<string, ChReaction[]> = {
  t2: [{ key: 'Like', count: 5, mine: false }],
  v2: [
    { key: 'Like', count: 6, mine: false },
    { key: 'Thanks', count: 2, mine: false },
  ],
};

const baseAnns: ChAnnouncement[] = [
  { id: 'an1', title: 'Pinehurst travel: bus at 6:15', body: 'Bus leaves the field house at 6:15 Thursday. Breakfast on the bus. Bring your rain gear and two dozen balls.', urgent: true, publishedAt: at(14, 8, 5), requiresAck: true, ackCount: 5, total: 6, acknowledgedByMe: false, taskCount: 1, completedTaskCount: 4, docCount: 1, authorId: 'c-maya' },
  { id: 'an2', title: 'Qualifier pairings posted', body: 'Pairings for the Pinehurst qualifier are in Documents.', urgent: false, publishedAt: at(12, 17, 30), requiresAck: false, ackCount: 0, total: 6, acknowledgedByMe: false, taskCount: 0, completedTaskCount: 0, docCount: 0, authorId: 'c-maya' },
];
const annDetail = async (id: string) =>
  id === 'an1'
    ? {
        id,
        acknowledged: ['ava', 'jonah', 'priya', 'sofia', 'theo'].map((u, i) => ({ playerId: `p-${u}`, name: people.find((p) => p.userId === u)!.name, at: at(14, 8, 20 + i * 7) })),
        waiting: [{ playerId: 'p-eli', name: 'Eli Brandt' }],
        tasks: [{ taskId: 't1', title: 'Upload your travel waiver', due: 'Wed, Oct 15', doneByMe: false, done: 4, total: 6 }],
        documents: [{ id: 'd1', title: 'Pinehurst itinerary', url: '#', size: 84000 }],
      }
    : { id, acknowledged: [], waiting: [], tasks: [], documents: [] };
const previewSearch = async (q: string, cast: { threads: Record<string, ChMsg[]>; convs: ChConv[]; people: ChPerson[] } = { threads: baseThreads, convs: baseConvs, people }) =>
  Object.entries(cast.threads)
    .flatMap(([cid, list]) => list.filter((m) => m.text.toLowerCase().includes(q.toLowerCase())).map((m) => ({ messageId: m.id, conversationId: cid, conversationName: cast.convs.find((c) => c.id === cid)!.title, senderName: m.senderId === 'me' ? 'You' : (cast.people.find((p) => p.userId === m.senderId)?.name ?? 'Member'), text: m.text, at: m.at })));

const previewAttachments = async () => [{ id: 'a1', name: 'Room list · Pinehurst.pdf', size: 48 * 1024, mime: 'application/pdf', url: null }];
const previewFiles: Record<string, ChFile[]> = {
  travel: [{ id: 'a1', messageId: 'v1', name: 'Room list · Pinehurst.pdf', size: 48 * 1024, mime: 'application/pdf', sentAt: at(14, 11, 2), senderId: 'me' }],
};
/** Details beside a conversation: a player's rounds and what is next on the calendar (data/thread-context.ts). */
const previewForm = async (playerId: string): Promise<ChPlayerForm> => {
  if (playerId === 'p-priya') return { last: null, rounds: [] };
  const rounds = [78, 76, 77, 74, 75, 73, 75, 72, 74, 71].map((score, i) => ({ id: `r${i}`, score, toPar: score - 72, course: i % 2 ? 'Lonnie Poole' : 'Finley', date: `2026-10-${String(i + 2).padStart(2, '0')}`, holes: 18, practice: false }));
  return { last: rounds.at(-1)!, rounds };
};
const previewNext = async (who: ChNextFor): Promise<ChNextEvent[]> => [
  { id: 'e1', title: 'Range work', type: 'practice', startsAt: at(14, 16, 30), day: at(14, 16, 30).slice(0, 10), allDay: false, location: 'Finley', reply: who.playerId ? 'accepted' : null },
  { id: 'e2', title: 'Pinehurst Invitational', type: 'tournament', startsAt: at(16, 8, 42), day: at(16, 8, 42).slice(0, 10), allDay: false, location: 'Pinehurst No. 2', reply: who.playerId ? 'pending' : null },
];
/** Coaches and players on the team who aren't in a group yet (the Add sheet). */
const previewCandidates: ChMember[] = [{ userId: 'nora', name: 'Nora Castillo', subtitle: 'Freshman', role: 'player' }];

/*
 * The same team seen from Jonah's inbox (messages-player): he is "me", Maya is a coach in it, and his threads are the team's,
 * the travel group, Maya's 1:1 about bay 4 and a note from Dan. Nothing of Maya's own inbox (her threads with other players).
 */
const playerPeople: ChPerson[] = [
  { userId: 'maya', name: 'Maya Reyes', role: 'coach', subtitle: 'Head coach', playerId: null },
  ...people.filter((p) => p.userId !== 'jonah'),
];
const playerAll = ['maya', ...all.filter((u) => u !== 'jonah')];
const asJonah = (list: ChMsg[]) => list.map((m) => ({ ...m, senderId: m.senderId === 'me' ? 'maya' : m.senderId, mine: false, seen: false }));
const playerConvs: ChConv[] = [
  { ...baseConvs.find((c) => c.id === 'team')!, memberIds: playerAll, creatorId: 'maya' },
  { id: 'maya', group: false, title: 'Maya Reyes', subtitle: 'Head coach', memberIds: ['maya'], memberCount: 2, unread: 0, lastAt: at(14, 13, 58), lastSenderId: 'me', lastText: 'Can we push to 5? I have ECON until 2:15 and then a TA meeting.', creatorId: 'maya' },
  { ...baseConvs.find((c) => c.id === 'travel')!, memberIds: playerAll, lastSenderId: 'maya', creatorId: 'maya' },
  { id: 'dan', group: false, title: 'Dan Whitfield', subtitle: 'Assistant coach', memberIds: ['dan'], memberCount: 2, unread: 1, lastAt: at(14, 9, 25), lastSenderId: 'dan', lastText: 'Bring your 56 and 60 to the short-game block.', creatorId: 'dan' },
];
const playerThreads: Record<string, ChMsg[]> = {
  team: asJonah(baseThreads.team!),
  maya: [msg('j1', 'maya', at(14, 12, 30), 'Let’s do a 1:1 at 4:45 in bay 4. We’ll work 125 to 150 with the launch monitor.'), msg('j2', 'me', at(14, 13, 58), 'Can we push to 5? I have ECON until 2:15 and then a TA meeting.')],
  travel: asJonah(baseThreads.travel!),
  dan: [msg('d1', 'dan', at(14, 9, 25), 'Bring your 56 and 60 to the short-game block.')],
};
const castOf = (role: 'coach' | 'player') =>
  role === 'player'
    ? { people: playerPeople, all: playerAll, convs: playerConvs, threads: playerThreads, me: { name: 'Jonah Okafor', subtitle: 'Sophomore', role: 'player' as const } }
    : { people, all, convs: baseConvs, threads: baseThreads, me: { name: 'Maya Reyes', subtitle: 'Head coach', role: 'coach' as const } };

const DESIGN_CAST = {
  people: DESIGN_PEOPLE,
  all: DESIGN_PEOPLE.map((p) => p.userId),
  convs: DESIGN_CONVS,
  threads: DESIGN_THREADS,
  me: { name: 'Nick Rini', subtitle: 'Head Coach', role: 'coach' as const },
};

/** What 11g's Playwright tests drive arrivals with: preview only, never in the app bundle (only the preview imports this module). */
declare global {
  interface Window {
    __chMsgFixture?: { send: (text: string) => void; incoming: (text: string) => void; typing: (on: boolean) => void };
  }
}

export function PreviewMessages({ state, view, play, role = 'coach' }: { state?: string; view?: string; play?: string; role?: 'coach' | 'player' }) {
  const toast = useToast();
  const design = state === 'design';
  useToastPill(design);
  const cast = useMemo(() => (design ? { ...DESIGN_CAST, ...designRouteFixture(view) } : castOf(role)), [design, role, view]);
  const { people, all } = cast;
  const [convs, setConvs] = useState<ChConv[]>(state === 'empty' || state === 'empty-ann-failed' || (design && (view === 'empty' || view === 'loading')) ? [] : design && view === 'longinbox' ? designLongInbox(cast.convs) : cast.convs);
  const [threads, setThreads] = useState(cast.threads);
  const [reactions, setReactions] = useState(design ? DESIGN_REACTIONS : baseReactions);
  const [votes, setVotes] = useState<PollResponseRow[]>(design ? DESIGN_VOTES : baseVotes);
  // P007 D4: as the live screen does, only desktop opens the team thread beside the rail, after hydration; the phone
  // stays on the inbox instead of pushing the thread in over it.
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [fixtureTyping, setFixtureTyping] = useState(view === 'typing' || view === 'grouptyping');
  // The design fixture opens the page's route after mount, on either width, and hands 11g its arrivals.
  useEffect(() => {
    if (!design) return;
    const id = view === 'stress' ? 'eli' : view ? DESIGN_ROUTE_CONV[view] : undefined;
    if (id) setSelectedId(id);
    // Desktop opens Eli beside the rail on the inbox routes, as the page does.
    else if (view && ['inbox', 'unread', 'longinbox', 'rowtyping'].includes(view) && window.matchMedia(CH_DESK_QUERY).matches) setSelectedId('eli');
    const add = (senderId: string, text: string) => {
      setSelectedId((open) => {
        const to = open ?? 'team';
        const m = designMsg(`fx${Date.now()}`, senderId, DESIGN_NOW, text, { seen: senderId !== 'me' });
        setThreads((t) => ({ ...t, [to]: [...(t[to] ?? []), m] }));
        return to;
      });
    };
    window.__chMsgFixture = { send: (text) => add('me', text), incoming: (text) => add('maya', text), typing: setFixtureTyping };
    return () => {
      delete window.__chMsgFixture;
    };
  }, [design, view]);
  // The page's overlays, opened the way a person would (spec section 12): the fixture stays out of the screens' code.
  useEffect(() => {
    if (!design || !view) return;
    const el = (sel: string) => document.querySelector<HTMLElement>(sel);
    const lastMine = () => Array.from(document.querySelectorAll<HTMLElement>('.ch-ms-msg.is-mine .ch-ms-msg__stack')).pop() ?? null;
    const lastTheirs = () => Array.from(document.querySelectorAll<HTMLElement>('.ch-ms-msg:not(.is-mine) .ch-ms-msg__stack')).pop() ?? null;
    const click = (target: () => HTMLElement | null | undefined) => () => {
      const found = target();
      found?.click();
      return !!found;
    };
    const named = (text: string) => click(() => Array.from(document.querySelectorAll<HTMLElement>('button, [role="menuitem"]')).find((b) => b.textContent?.trim() === text));
    const hold = (target: () => HTMLElement | null) => () => {
      const found = target();
      found?.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 200, clientY: 300 }));
      return !!found;
    };
    const details = click(() => el('[aria-label="Details"]'));
    const plus = click(() => el('.ch-msv-plus__key'));
    // A phone row opens its sheet from the hold or from this control; a desktop row from a right click.
    const rowMenu = () => {
      const row = el('.ch-ms-swipe .ch-ms-row');
      if (row) {
        const b = row.getBoundingClientRect();
        const at = { bubbles: true, pointerType: 'touch', isPrimary: true, clientX: b.left + 40, clientY: b.top + 20 };
        row.dispatchEvent(new PointerEvent('pointerdown', at));
        return true;
      }
      return hold(() => el('.ch-ms-row'))();
    };
    const steps: Record<string, Array<() => boolean>> = {
      new: [click(() => el('[aria-label="New message"]'))],
      details: [details],
      groupdetails: [details],
      mute: [details, named('Mute')],
      attach: [plus],
      pollnew: [plus, named('Poll')],
      hold: [hold(lastTheirs)],
      holdseen: [hold(lastMine)],
      react: [hold(lastTheirs), click(() => el('.ch-mso-rbar button:nth-child(2)'))],
      reply: [hold(lastTheirs), named('Reply')],
      edit: [hold(lastMine), named('Edit')],
      rowmenu: [rowMenu],
      pinlimit: [rowMenu],
      seen: [click(() => el('.ch-msv-seen'))],
      votes: [named('See votes')],
      file: [plus, () => {
        const input = Array.from(document.querySelectorAll<HTMLInputElement>('input[type="file"]:not([accept])')).pop();
        if (!input) return false;
        const picked = new DataTransfer();
        picked.items.add(new File(['lineup'], 'Lineup · Saturday.pdf', { type: 'application/pdf' }));
        input.files = picked.files;
        input.dispatchEvent(new Event('change', { bubbles: true }));
        return true;
      }, () => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
        if (el('.ch-msv-plus__key')?.getAttribute('aria-expanded') === 'true') plus();
        return true;
      }],
      // The drag's stop, held still for the shot (06 S-MSG.times).
      times: [() => {
        const list = el('.ch-ms-msgs');
        if (list) list.style.transform = 'translateX(-58px)';
        return !!list;
      }],
      toast: [() => {
        if (!lastTheirs()) return false;
        toast({ title: 'Copied' });
        return true;
      }],
    };
    const list = steps[view] ?? [];
    // Each step waits for what it opens: a thread and its menus mount in their own time.
    let at = 0;
    const timer = setInterval(() => {
      if (at >= list.length) return clearInterval(timer);
      if (list[at]?.()) at += 1;
    }, 400);
    return () => clearInterval(timer);
  }, [design, view, toast]);
  useEffect(() => {
    if (design || state === 'empty' || state === 'rail' || state === 'announcement') return;
    if (window.matchMedia(CH_DESK_QUERY).matches) setSelectedId((id) => id ?? 'team');
  }, [state, design]);
  const [anns, setAnns] = useState<ChAnnouncement[]>(state === 'empty' || state === 'empty-ann-failed' || design ? [] : baseAnns);
  const [annId, setAnnId] = useState<string | null>(state === 'announcement' ? 'an1' : null);
  const [mute, setMute] = useState<ChMute>({ muted: false, until: null });
  // Any row's mute (owner decision 14), the open one's included: the preview's own record by conversation.
  const [mutes, setMutes] = useState<Record<string, ChMute>>({});
  const muteOf = useCallback(async (id: string): Promise<ChMute> => mutes[id] ?? { muted: false, until: null }, [mutes]);

  const files = useCallback(async (id: string) => (state === 'files-failed' ? null : design ? (designFiles[id] ?? []) : (previewFiles[id] ?? [])), [state, design]);
  const addCandidates = useCallback(async () => (state === 'add-failed' ? null : { people: previewCandidates, mayShareLast: true }), [state]);

  const drafts = useRef(new Map<string, string>());
  const members: ChMember[] = useMemo(
    () => [{ userId: 'me', ...cast.me }, ...people.map((p) => ({ userId: p.userId, name: p.name, subtitle: p.subtitle, role: p.role }))],
    [cast, people],
  );

  const pinSeed = useMemo(() => designPins(view), [view]);
  const convIds = useMemo(() => convs.map((c) => c.id), [convs]);
  const pins = usePinned('me', 'design', convIds, design, pinSeed);
  const api: ChMessagesApi = {
    teamId: 'preview-team',
    viewerPlayerId: role === 'player' ? 'p-jonah' : null,
    playerForm: previewForm,
    nextEvents: previewNext,
    goToMessage: (id) => document.getElementById(`ch-ms-message-${id}`)?.scrollIntoView({ block: 'center' }),
    older: { known: true, hasOlder: false, atStart: false, loading: false, failed: false, loadOlder: async () => undefined, loadTo: async () => true },
    designFilter: design && view === 'unread' ? 'unread' : undefined,
    ...(design ? { pins, typingByConv: designRowTyping(view), ...(view === 'grouptyping' ? { typingUserIds: ['maya'] } : {}) } : {}),
    viewer: { userId: 'me', role, name: cast.me.name },
    signers: { 'c-maya': { name: 'Maya Reyes', title: 'Head coach' } },
    timeZone: TZ,
    now: design ? DESIGN_NOW : NOW,
    teamName: design ? CAST_TEAM.name : CAST_TEAM.squad,
    ...(design ? { receipts: { status: 'ready' as const, marks: designReadMarks(view), retry: () => undefined } } : {}),
    convs,
    convsLoading: state === 'loading' || (design && view === 'loading'),
    convsError: state === 'failed',
    refetchConvs: () => toast({ title: 'Refreshed' }),
    drafts: drafts.current,
    selectedId,
    select: (id) => {
      setSelectedId(id);
      if (id) setAnnId(null);
      if (id) setConvs((cs) => cs.map((c) => (c.id === id ? { ...c, unread: 0, markedUnread: false } : c)));
    },
    // &view=stress on the design fixture: forty messages, the length a real team thread reaches.
    msgs: selectedId ? (design && view === 'stress' ? Array.from({ length: 40 }, (_, i) => { const m = (threads[selectedId] ?? [])[i % Math.max(1, (threads[selectedId] ?? []).length)] as ChMsg; return { ...m, id: `${m.id}-s${i}` }; }) : (threads[selectedId] ?? [])) : [],
    msgsLoading: false,
    msgsError: state === 'thread-failed',
    refetchMsgs: () => undefined,
    typing: design ? fixtureTyping : selectedId === 'team',
    onTyping: () => undefined,
    send: async (text) => {
      if (!selectedId) return false;
      const m = msg(`n${Date.now()}`, 'me', NOW, text, { seen: false });
      setThreads((t) => ({ ...t, [selectedId]: [...(t[selectedId] ?? []), m] }));
      setConvs((cs) => {
        const c = cs.find((x) => x.id === selectedId)!;
        return [{ ...c, lastAt: NOW, lastSenderId: 'me', lastText: text }, ...cs.filter((x) => x.id !== selectedId)];
      });
      return true;
    },
    sendFiles: async () => {
      toast({ tone: 'error', title: "Couldn't send the attachment", body: 'The preview has no storage. Files send in the app.' });
      return false;
    },
    retry: () => undefined,
    discard: () => undefined,
    edit: async (id, text) => {
      setThreads((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.map((m) => (m.id === id ? { ...m, text, edited: true } : m))])));
      toast({ title: 'Message edited' });
      return true;
    },
    remove: async (id) => {
      setThreads((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.map((m) => (m.id === id ? { ...m, deleted: true, text: '' } : m))])));
      toast({ title: 'Message deleted' });
      return true;
    },
    reactions: new Map(Object.entries(reactions)),
    react: (messageId, key: ChReactionKey, active) =>
      setReactions((r) => {
        const list = [...(r[messageId] ?? [])];
        const i = list.findIndex((x) => x.key === key);
        if (i < 0 && active) list.push({ key, count: 1, mine: true });
        else if (i >= 0) {
          const x = list[i]!;
          list[i] = { ...x, count: x.count + (active ? 1 : -1), mine: active };
        }
        return { ...r, [messageId]: list.filter((x) => x.count > 0) };
      }),
    attachments: design ? designAttachments : previewAttachments,
    polls: {
      tally: (messageId, poll) => tallyPoll(poll, votes, messageId, 'me'),
      vote: (messageId, poll, optionIds) => {
        const choice = optionIds.length ? encodeChoice(poll, optionIds) : null;
        setVotes((v) => [...v.filter((r) => !(r.message_id === messageId && r.user_id === 'me')), ...(choice ? [{ message_id: messageId, user_id: 'me', choice }] : [])]);
      },
      pending: new Set<string>(),
      error: null,
      retry: () => undefined,
      send: async (conversationId, draft) => {
        const built = buildPollPayload(draft);
        if (!built.ok) return { ok: false, error: 'Check the question and choices.' };
        const text = pollFallbackText(built.payload);
        const m = msg(`n${Date.now()}`, 'me', NOW, text, { seen: false, poll: parsePollPayload(built.payload) });
        setThreads((t) => ({ ...t, [conversationId]: [...(t[conversationId] ?? []), m] }));
        setConvs((cs) => {
          const c = cs.find((x) => x.id === conversationId)!;
          return [{ ...c, lastAt: NOW, lastSenderId: 'me', lastText: `Poll: ${built.payload.question}` }, ...cs.filter((x) => x.id !== conversationId)];
        });
        return { ok: true };
      },
      close: async (messageId) => {
        setThreads((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.map((m) => (m.id === messageId && m.poll ? { ...m, poll: { ...m.poll, closedAt: NOW } } : m))])));
        toast({ title: 'Poll closed' });
        return true;
      },
    },
    members: members.filter((m) => m.userId === 'me' || all.includes(m.userId)),
    membersError: false,
    retryMembers: () => {},
    leave: async () => true,
    deleteConversation: async (id) => {
      setConvs((cs) => cs.filter((c) => c.id !== id));
      if (id === selectedId) setSelectedId(null);
      toast({ title: 'Conversation deleted' });
      return true;
    },
    addCandidates,
    addMember: async (_userId, name) => {
      toast({ title: `Added ${name.split(' ')[0]} to ${convs.find((c) => c.id === selectedId)?.title ?? 'the group'}` });
      return true;
    },
    files,
    directory: people,
    directoryError: false,
    retryDirectory: () => {},
    startDirect: async (userId) => {
      const existing = convs.find((c) => !c.group && c.memberIds[0] === userId);
      if (existing) {
        setSelectedId(existing.id);
        return true;
      }
      const p = people.find((x) => x.userId === userId)!;
      const c: ChConv = { id: `c-${userId}`, group: false, title: p.name, subtitle: p.subtitle, memberIds: [userId], memberCount: 2, unread: 0, lastAt: NOW, lastSenderId: null, lastText: '', creatorId: 'me' };
      setConvs((cs) => [c, ...cs]);
      setSelectedId(c.id);
      return true;
    },
    createGroup: async (userIds, title) => {
      const c: ChConv = { id: `g-${Date.now()}`, group: true, title: title || 'Group', subtitle: '', memberIds: userIds, memberCount: userIds.length + 1, unread: 0, lastAt: NOW, lastSenderId: null, lastText: '', creatorId: 'me' };
      setConvs((cs) => [c, ...cs]);
      setSelectedId(c.id);
      toast({ title: `Group created · ${c.title}` });
      return true;
    },
    searchMessages: async (q, page) => {
      const hits = (await previewSearch(q, cast)).filter((h) => !page?.conversationId || h.conversationId === page.conversationId);
      return { hits, total: hits.length, next: null };
    },
    openHit: (h) => {
      setSelectedId(h.conversationId);
      setAnnId(null);
    },
    mute,
    muteError: false,
    retryMute: () => {},
    setMute: async (muted, hours) => {
      setMute({ muted, until: muted && hours ? new Date(Date.parse(NOW) + hours * 3600000).toISOString() : null });
      toast({ title: muted ? 'Conversation muted' : 'Notifications back on' });
      return true;
    },
    muteOf,
    muteConversation: async (id, muted, hours) => {
      const next = { muted, until: muted && hours ? new Date(Date.parse(NOW) + hours * 3600000).toISOString() : null };
      setMutes((m) => ({ ...m, [id]: next }));
      if (id === selectedId) setMute(next);
      toast({ title: muted ? 'Conversation muted' : 'Notifications back on', replace: 'mute' });
      return true;
    },
    setRead: async (id, read) => {
      setConvs((cs) => cs.map((c) => (c.id === id ? { ...c, unread: read ? 0 : c.unread, markedUnread: !read } : c)));
      return true;
    },
    announcements: anns,
    annError: state === 'ann-failed' || state === 'empty-ann-failed',
    refetchAnns: () => undefined,
    selectedAnnId: annId,
    selectAnn: (id) => {
      setAnnId(id);
      if (id) setSelectedId(null);
    },
    announcementDetail: annDetail,
    acknowledge: async (id) => {
      setAnns((l) => l.map((a) => (a.id === id ? { ...a, acknowledgedByMe: true, ackCount: a.ackCount + 1 } : a)));
      toast({ title: 'Acknowledged · coach can see you read it' });
      return true;
    },
    completeTask: async () => {
      toast({ title: 'Task marked done' });
      return true;
    },
    createAnnouncement: async ({ title, body, urgent, ack }) => {
      const a: ChAnnouncement = { id: `an${Date.now()}`, title, body, urgent, publishedAt: NOW, requiresAck: ack, ackCount: 0, total: 6, acknowledgedByMe: false, taskCount: 0, completedTaskCount: 0, docCount: 0 };
      setAnns((l) => [a, ...l]);
      setAnnId(a.id);
      setSelectedId(null);
      toast({ title: `Posted to Varsity · ${title}` });
      return true;
    },
  };
  if (!design) return <MessagesView api={api} />;
  return (
    <div data-ch-preview-view={view ?? 'inbox'} data-ch-preview-play={play} style={{ display: 'contents' }}>
      <MessagesView api={api} />
    </div>
  );
}
