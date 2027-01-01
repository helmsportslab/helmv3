import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadNextEvents, loadPlayerForm, replyOf, toPlayerForm, upcomingDay, type ChNextEvent, type ChPlayerForm } from '../data/thread-context';
import { AckBoard, boardOf } from '../screens/messages/AckBoard';
import { formChange, PlayerForm } from '../screens/messages/details/PlayerForm';
import { NextEvents, nextFor, nextWhen } from '../screens/messages/details/NextEvents';
import { PollsCard } from '../screens/messages/details/PollsCard';
import { askedCount, askedLabel, awaitsReply } from '../screens/messages/inbox/model';
import { LeadCard, waitingLine, waitingOnPlayers } from '../screens/messages/inbox/LeadCard';
import { groupPair } from '../screens/messages/shared/GroupFace';
import { whoIsIn } from '../screens/messages/thread/ThreadIntro';
import { pollLine, threadPolls } from '../screens/messages/thread/PollBar';
import { lastWrote, type ChAnnouncement, type ChAnnouncementDetail, type ChConv, type ChMsg } from '../screens/messages/model';
import type { ChMessagesApi } from '../screens/messages/api/types';

/** Messages with detail (1 Jan 2027): what each new card says, where it opens, and who is allowed to see it. */
const report = vi.hoisted(() => vi.fn());
vi.mock('../lib/track', async (orig) => ({ ...(await orig<typeof import('../lib/track')>()), chReport: report }));
afterEach(() => {
  cleanup();
  report.mockClear();
});

const NOW = '2027-01-10T17:00:00Z';
const people = [
  { userId: 'u-ava', name: 'Ava Cole', role: 'player', subtitle: 'Junior', playerId: 'p-ava' },
  { userId: 'u-sam', name: 'Sam Reed', role: 'player', subtitle: 'Senior', playerId: 'p-sam' },
  { userId: 'u-dan', name: 'Dan Whit', role: 'coach', subtitle: 'Assistant coach', playerId: null },
];
const conv = (over: Partial<ChConv> = {}): ChConv =>
  ({ id: 'c1', group: false, channel: false, title: 'Ava Cole', subtitle: '', memberIds: ['u-ava'], memberCount: 2, unread: 0, lastAt: '2027-01-10T15:00:00Z', lastSenderId: 'u-ava', lastText: 'Can we move to Friday?', creatorId: 'me', ...over }) as ChConv;
const ann = (over: Partial<ChAnnouncement> = {}): ChAnnouncement =>
  ({ id: 'a1', title: 'Bus at 6:15', body: '', urgent: true, requiresAck: true, publishedAt: '2027-01-09T12:00:00Z', ackCount: 1, total: 3, taskCount: 0, docCount: 0, completedTaskCount: 0, acknowledgedByMe: false, authorId: null, ...over }) as unknown as ChAnnouncement;
const api = (over: Partial<ChMessagesApi> = {}): ChMessagesApi =>
  ({
    convs: [], announcements: [], directory: people, members: [], msgs: [], now: NOW, timeZone: 'UTC', clock: '12',
    viewer: { userId: 'me', role: 'coach', name: 'Coach' }, selectAnn: vi.fn(), startDirect: vi.fn(async () => true), announcementDetail: vi.fn(async () => null), ...over,
  }) as unknown as ChMessagesApi;
const uuid = (i: number) => `00000000-0000-4000-8000-00000000000${i}`;
const round = (i: number, score: number) => ({ id: uuid(i), score, toPar: score - 72, course: 'Oak Hill', date: `2027-01-0${(i % 9) + 1}`, holes: 18, practice: false });

describe('a question waiting for an answer', () => {
  it('is theirs, last, in a one-to-one conversation nobody has answered', () => {
    expect(awaitsReply(conv(), 'me')).toBe(true);
    expect(awaitsReply(conv({ lastSenderId: 'me' }), 'me')).toBe(false);
    expect(awaitsReply(conv({ group: true }), 'me')).toBe(false);
    expect(awaitsReply(conv({ muted: true }), 'me')).toBe(false);
    expect(awaitsReply(conv({ lastText: 'https://x.test/stats?player=3' }), 'me')).toBe(false);
  });
  it('says how long it has waited, and the head counts them', () => {
    expect(askedLabel('2027-01-10T15:00:00Z', NOW, 'UTC')).toBe('Asked you');
    expect(askedLabel('2027-01-07T15:00:00Z', NOW, 'UTC')).toBe('Asked you · waiting 3 days');
    expect(askedCount([conv(), conv({ id: 'c2' })], 'me')).toBe('2 questions for you');
    expect(askedCount([], 'me')).toBeNull();
  });
});

describe('what a coach is waiting on leads the inbox', () => {
  it('is the newest announcement with players missing, for a coach, for two weeks', () => {
    expect(waitingOnPlayers(api({ announcements: [ann({ id: 'done', ackCount: 3 }), ann()] }))?.id).toBe('a1');
    expect(waitingOnPlayers(api({ announcements: [ann({ publishedAt: '2026-12-20T12:00:00Z' })] }))).toBeNull();
    expect(waitingOnPlayers(api({ announcements: [ann({ publishedAt: '2027-01-12T12:00:00Z' })] }))).toBeNull();
    expect(waitingOnPlayers(api({ announcements: [ann()], viewer: { userId: 'me', role: 'player', name: 'P' } as never }))).toBeNull();
  });
  it('names them once the names are in, opens the announcement, and steps aside for a search', async () => {
    const a = api({ announcements: [ann()], announcementDetail: vi.fn(async () => ({ id: 'a1', acknowledged: [], waiting: [{ playerId: 'p-ava', name: 'Ava Cole' }, { playerId: 'p-sam', name: 'Sam Reed' }], tasks: [], documents: [] }) as unknown as ChAnnouncementDetail) });
    const { rerender } = render(<LeadCard api={a} />);
    expect(screen.getByText('Waiting on 2 players')).toBeInTheDocument();
    expect(await screen.findByText('Waiting on Ava and Sam')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Bus at 6:15/ }));
    expect(a.selectAnn).toHaveBeenCalledWith('a1');
    rerender(<LeadCard api={a} q="bus" />);
    expect(screen.queryByRole('button', { name: /Bus at 6:15/ })).toBeNull();
  });
  it('shortens a long list', () => {
    expect(waitingLine(['A B', 'C D', 'E F', 'G H', 'I J'], 5)).toBe('Waiting on A, C, E and 2 more');
  });
});

describe('the acknowledgement board', () => {
  it('opens a conversation with a player still missing, and offers no key for one without a login', () => {
    const a = api();
    const detail = { acknowledged: [{ playerId: 'p-sam', name: 'Sam Reed', at: '2027-01-09T13:00:00Z' }], waiting: [{ playerId: 'p-ava', name: 'Ava Cole' }, { playerId: 'p-none', name: 'No Login' }], tasks: [], documents: [] } as unknown as ChAnnouncementDetail;
    render(<AckBoard api={a} a={{ ackCount: 1, total: 3 }} detail={detail} />);
    fireEvent.click(screen.getByRole('button', { name: 'Message Ava Cole' }));
    expect(a.startDirect).toHaveBeenCalledWith('u-ava');
    expect(screen.queryByRole('button', { name: 'Message No Login' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Acknowledgements' })).toHaveTextContent('1of 3 players');
  });
  it('counts as the inbox does: players who left are not named, and one without a login is said', () => {
    const who = (playerId: string, name: string) => ({ playerId, name, at: '2027-01-09T13:00:00Z' });
    const detail = { acknowledged: [who('p-sam', 'Sam Reed'), who('p-gone', 'Gone Long')], waiting: [who('p-ava', 'Ava Cole'), who('p-left', 'Left Too')], tasks: [], documents: [] } as unknown as ChAnnouncementDetail;
    const b = boardOf(api(), { ackCount: 1, total: 2 }, detail);
    expect([b.acknowledged, b.waiting].map((l) => l.map((x) => x.name))).toEqual([['Sam Reed'], ['Ava Cole']]);
    render(<AckBoard api={api()} a={{ ackCount: 1, total: 3 }} detail={{ ...detail, acknowledged: [who('p-sam', 'Sam Reed')], waiting: [who('p-ava', 'Ava Cole')] }} />);
    expect(screen.getByText('1 more player without a login yet')).toBeInTheDocument();
  });
});

describe('a player’s scoring beside a coach’s conversation', () => {
  const form: ChPlayerForm = { last: round(9, 70), rounds: [75, 75, 75, 75, 75, 73, 73, 73, 73, 73].map((s, i) => round(i, s)) };
  it('reads the average of five and the change, and only says a change over ten rounds', async () => {
    render(<PlayerForm api={api({ playerForm: async () => form })} playerId="p-ava" name="Ava Cole" />);
    expect(await screen.findByText('73.0')).toBeInTheDocument();
    expect(screen.getByText('Better by 2.0 strokes against the 5 before')).toBeInTheDocument();
    expect(screen.getByText('Against the 5 before')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Last round/ })).toHaveAttribute('href', `/golf/dashboard/rounds/${uuid(9)}`);
    expect(formChange(form.rounds.slice(1))).toBeNull();
    expect(formChange([...form.rounds.slice(5), ...form.rounds.slice(5)])?.value).toBe(0);
  });
  it('shows a change inside the noise without calling it better', async () => {
    const rounds = [70, 82, 71, 80, 74, 69, 81, 70, 79, 73].map((x, i) => round(i, x));
    render(<PlayerForm api={api({ playerForm: async () => ({ last: round(9, 73), rounds }) })} playerId="p-ava" name="Ava Cole" />);
    expect(await screen.findByText('Level: minus 1.0 stroke, no clear change against the 5 before')).toBeInTheDocument();
  });
  it('a player never gets the card, whoever the conversation is with', () => {
    const load = vi.fn(async () => form);
    const { container } = render(<PlayerForm api={api({ playerForm: load, viewer: { userId: 'me', role: 'player', name: 'P' } as never })} playerId="p-ava" name="Ava Cole" />);
    expect(container).toBeEmptyDOMElement();
    expect(load).not.toHaveBeenCalled();
  });
  it('CH-7412 while it loads, CH-7222 when it can’t be read, and Try again reads it again', async () => {
    const load = vi.fn<() => Promise<ChPlayerForm | null>>().mockResolvedValueOnce(null).mockResolvedValue(form);
    const { container } = render(<PlayerForm api={api({ playerForm: load })} playerId="p-ava" name="Ava Cole" />);
    expect(container.querySelector('[data-ch-code="CH-7412"]')).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(container.querySelector('[data-ch-code="CH-7222"]')).toHaveTextContent('Ava’s rounds didn’t load'));
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    expect(await screen.findByText('73.0')).toBeInTheDocument();
  });
  it('CH-7311 says there are no finished rounds', async () => {
    const { container } = render(<PlayerForm api={api({ playerForm: async () => ({ last: null, rounds: [] }) })} playerId="p-ava" name="Ava Cole" />);
    await waitFor(() => expect(container.querySelector('[data-ch-code="CH-7311"]')).toHaveTextContent('No finished rounds yet'));
    expect(screen.queryByRole('link', { name: 'Stats' })).toBeNull();
  });
  it('keeps nine-hole rounds out of the average but not out of the last round', () => {
    const row = (id: string, total_score: number | null, holes_played: number, over: object = {}) => ({ id, total_score, score_to_par: 0, course_name: ' Oak ', round_date: '2027-01-02T00:00:00Z', holes_played, round_type: 'tournament', front_nine: null, back_nine: null, total_putts: null, ...over });
    const f = toPlayerForm([row('nine', 38, 9), row('b', 72, 18), row('a', 74, 18), row('none', null, 18)]);
    expect(f.last).toMatchObject({ id: 'nine', course: 'Oak', date: '2027-01-02' });
    expect(f.rounds.map((r) => r.id)).toEqual(['a', 'b']);
    // Stats' rule: practice and a part round written as eighteen holes count in no average.
    expect(toPlayerForm([row('p', 70, 18, { round_type: 'practice' }), row('part', 37, 18, { front_nine: 37 }), row('a', 74, 18)]).rounds.map((r) => r.id)).toEqual(['a']);
  });
});

describe('what is next on the calendar', () => {
  const event: ChNextEvent = { id: 'e1', title: 'Team practice', type: 'practice', startsAt: '2027-01-11T19:30:00Z', day: '2027-01-11', allDay: false, location: 'Cedar Ridge Golf Club, Millbrook, NC', reply: 'pending' };
  it('is the player’s for a coach, the viewer’s own for a player, the team’s for its channel, and nobody’s for another group', () => {
    const coach = api({ teamId: 't1' } as never);
    expect(nextFor(coach, { group: false }, people[0])).toEqual({ teamId: 't1', playerId: 'p-ava' });
    expect(nextFor(coach, { group: false }, people[2])).toBeNull();
    expect(nextFor(coach, { group: true, channel: true }, undefined)).toEqual({ teamId: 't1' });
    expect(nextFor(coach, { group: true }, undefined)).toBeNull();
    const player = api({ viewer: { userId: 'u-ava', role: 'player', name: 'Ava' }, viewerPlayerId: 'p-ava', teamId: 't1' } as never);
    expect(nextFor(player, { group: false }, people[1])).toEqual({ teamId: 't1', playerId: 'p-ava' });
  });
  it('says the day, the place and the reply, and opens the event', async () => {
    render(<NextEvents api={api({ nextEvents: async () => [event] })} who={{ teamId: 't1', playerId: 'p-ava' }} name="Ava Cole" />);
    const row = await screen.findByRole('link', { name: /Team practice/ });
    expect(row).toHaveTextContent('Tomorrow · 7:30 PM · Cedar Ridge Golf Club');
    expect(row).not.toHaveTextContent('Millbrook');
    expect(row).toHaveTextContent('No reply yet');
    expect(row).toHaveAttribute('href', '/golf/dashboard/calendar?date=2027-01-11&event=e1');
    expect(nextWhen({ startsAt: '2027-01-10T00:00:00Z', day: '2027-01-10', allDay: true }, api())).toBe('Today · all day');
  });
  it('CH-7413 while it loads, CH-7223 when it can’t be read, CH-7312 when nothing is coming up', async () => {
    const load = vi.fn<() => Promise<ChNextEvent[] | null>>().mockResolvedValueOnce(null).mockResolvedValue([]);
    const { container } = render(<NextEvents api={api({ nextEvents: load })} who={{ teamId: 't1' }} name={null} />);
    expect(container.querySelector('[data-ch-code="CH-7413"]')).toHaveAttribute('aria-busy', 'true');
    await waitFor(() => expect(container.querySelector('[data-ch-code="CH-7223"]')).toHaveTextContent('The calendar didn’t load'));
    fireEvent.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(container.querySelector('[data-ch-code="CH-7312"]')).toHaveTextContent('Nothing coming up on the calendar.'));
  });
});

describe('the reads behind them', () => {
  /** A query that records what it was asked and answers with `result`. */
  const db = (result: { data: unknown; error: unknown }) => {
    const calls: unknown[][] = [];
    const q: Record<string, unknown> = {};
    const chain = new Proxy(q, { get: (_, k) => (k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve(result).then(ok) : (...args: unknown[]) => (calls.push([k, ...args]), chain)) });
    return { sb: chain as never, calls };
  };
  it('asks for finished rounds only, test rounds left out', async () => {
    const { sb, calls } = db({ data: [], error: null });
    expect(await loadPlayerForm(sb, 'p-ava')).toEqual({ last: null, rounds: [] });
    expect(calls).toContainEqual(['eq', 'player_id', 'p-ava']);
    expect(calls).toContainEqual(['eq', 'is_test', false]);
    expect(calls).toContainEqual(['eq', 'status', 'completed']);
  });
  it('a failed read is null and reported, never an empty answer', async () => {
    const { sb } = db({ data: null, error: { message: 'no' } });
    expect(await loadPlayerForm(sb, 'p-ava')).toBeNull();
    expect(await loadNextEvents(sb, { teamId: 't1' }, NOW, 'UTC')).toBeNull();
    expect(report).toHaveBeenCalledTimes(2);
  });
  it('an all-day event keeps its written date in New York, through its last day; a timed one goes when it starts', () => {
    const NY = 'America/New_York';
    const allDay = { start_time: '2027-01-15T00:00:00+00:00', end_time: '2027-01-17T00:00:00+00:00', all_day: true };
    expect(upcomingDay(allDay, '2027-01-10T17:00:00Z', NY)).toBe('2027-01-15');
    // 8 PM on the 14th in New York is already the 15th in UTC.
    expect(upcomingDay(allDay, '2027-01-15T01:00:00Z', NY)).toBe('2027-01-15');
    expect(upcomingDay(allDay, '2027-01-17T17:00:00Z', NY)).toBe('2027-01-17');
    expect(upcomingDay(allDay, '2027-01-18T17:00:00Z', NY)).toBeNull();
    expect(upcomingDay({ start_time: NOW, end_time: null, all_day: false }, '2027-01-10T17:01:00Z', NY)).toBeNull();
  });
  it('a player’s list has the events open to the team, and leaves out a list they are not on and a meeting without them', async () => {
    const ev = (id: string, over: object = {}) => ({ id, title: id, event_type: 'practice', start_time: '2027-01-12T15:00:00Z', end_time: null, all_day: false, location: null, requires_rsvp: true, created_at: '2027-01-02T00:00:00Z', ...over });
    const table: Record<string, unknown> = {
      golf_events: [ev('open'), ev('others'), ev('mine'), ev('1:1', { event_type: 'meeting' }), ev('before', { created_at: '2026-08-01T00:00:00Z' })],
      golf_event_attendance: [{ event_id: 'mine', status: 'accepted' }],
      golf_team_members: [{ joined_at: '2026-09-01T00:00:00Z' }],
    };
    const q = (data: unknown): unknown => new Proxy({}, { get: (_, k) => (k === 'then' ? (ok: (v: unknown) => unknown) => Promise.resolve({ data, error: null }).then(ok) : () => q(data)) });
    const counts = ['others', 'mine', 'before', '1:1'].map((event_id) => ({ event_id, invited: 1, coach_invited: 1 }));
    const sb = { from: (t: string) => q(table[t]), rpc: () => q(counts) } as never;
    const list = await loadNextEvents(sb, { teamId: 't1', playerId: 'p-ava' }, NOW, 'America/New_York');
    expect(list?.map((e) => [e.id, e.reply])).toEqual([['open', 'pending'], ['mine', 'accepted'], ['before', null]]);
    // The team's list leaves out a meeting with one person.
    expect((await loadNextEvents({ from: () => q([ev('1:1', { event_type: 'meeting' }), ev('open')]), rpc: () => q(counts) } as never, { teamId: 't1' }, NOW, 'UTC'))?.map((e) => e.id)).toEqual(['open']);
  });
  it('knows the replies the calendar stores', () => {
    expect(['attending', 'tentative', 'excused', 'invited', null].map(replyOf)).toEqual(['accepted', 'maybe', 'declined', 'pending', 'pending']);
  });
});

describe('a group says who is in it, and keeps its polls in reach', () => {
  const group = conv({ group: true, title: 'Travel', memberIds: ['u-ava', 'u-sam', 'u-dan'], lastSenderId: 'u-sam' });
  const poll = { question: 'Which van?', options: [{ id: 'o1', label: 'One' }, { id: 'o2', label: 'Two' }], multi: false, closesAt: null, closedAt: null };
  const m = { id: 'm1', poll, deleted: false, covered: false } as unknown as ChMsg;
  it('its face is the last two people, never the viewer', () => {
    expect(groupPair(api(), group).map((p) => p.userId)).toEqual(['u-sam', 'u-ava']);
    expect(whoIsIn(api(), group)).toBe('You, Ava, Sam and Dan');
    expect(whoIsIn(api(), conv())).toBeNull();
  });
  it('a poll in Details goes to the poll', async () => {
    const tally = { voterCount: 2, mine: [], voters: {} };
    const a = api({ msgs: [m], selectedId: 'c1', goToMessage: vi.fn(), polls: { tally: () => tally } } as never);
    const onPicked = vi.fn();
    render(<PollsCard api={a} conv={group} onPicked={onPicked} />);
    const card = await screen.findByRole('region', { name: 'Recent polls' });
    fireEvent.click(within(card).getByRole('button', { name: /Which van/ }));
    expect(a.goToMessage).toHaveBeenCalledWith('m1');
    expect(onPicked).toHaveBeenCalled();
  });
  it('a deleted poll is not one, and votes aren’t claimed before they load', () => {
    expect(threadPolls([{ ...m, deleted: true } as ChMsg])).toEqual([]);
    expect(pollLine(api(), group, poll, null, Date.parse(NOW))).not.toMatch(/voted/);
  });
  it('New message says when you last wrote to someone, and nothing when you never have', () => {
    expect(lastWrote(api({ convs: [conv()] }), 'u-ava')).toBe('3:00 PM');
    expect(lastWrote(api({ convs: [conv()] }), 'u-sam')).toBeNull();
  });
});
