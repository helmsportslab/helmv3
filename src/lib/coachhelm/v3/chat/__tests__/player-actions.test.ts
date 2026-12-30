/**
 * A player's own actions in their Ask (owner, 11 Dec 2026): reply to an event, acknowledge an announcement. Every card is the
 * player's own ledger row, sealed for them, and waits for their Confirm and the Undo window; the write is the app's own action.
 * The ledger, the hold and the engine's task code run for real against an in-memory client; the app's actions are doubles.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeDb, readEvents, type FakeDb } from '@/app/api/coachhelm/v3/chat/stream/__tests__/helpers';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(), logServerEvent: vi.fn() }));
vi.mock('@/lib/supabase/admin', () => ({ getServiceRoleKey: () => 'a-secret-only-the-server-holds', createAdminClient: vi.fn() }));
const h = vi.hoisted(() => ({
  respondToEvent: vi.fn(async (_eventId: string, _status: string): Promise<{ success: boolean; error?: string; code?: string }> => ({ success: true })),
  acknowledgeAnnouncement: vi.fn(async (_id: string): Promise<{ success: boolean; error?: string }> => ({ success: true })),
}));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: h.respondToEvent }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: h.acknowledgeAnnouncement }));
// The real hold, with a 200 ms window instead of 8 s so a test can watch it release.
vi.mock('../undo-hold', async (original) => {
  const real = await original<typeof import('../undo-hold')>();
  return { ...real, holdForExecution: (sb: never, args: { run_id: string; now?: number }) => real.holdForExecution(sb, { ...args, now: (args.now ?? Date.now()) - real.UNDO_HOLD_MS + 200 }) };
});

import { CoachContextError, type CoachChatContext } from '../context';
import { proposalIsSealed, proposeTask, PLAYER_ACTIONS_NOT_YET, sealOwnerOf } from '../engine/tasks';
import type { ChatEvent } from '../engine/protocol';
import type { PlayerChatContext, TaskTool, ToolContext } from '../engine/tool';
import { playerDecisionResponse, playerTaskDeps, sweepPlayerHeld } from '../player-actions';
import { toolsFor } from '../registry';
import { acknowledgeAnnouncementTool, rsvpEventTool } from '../tasks/player-tasks';
import type { StoredProposal } from '../action-runs';
import { person } from './pgrst-double';

const TEAM = 'team-1';
const ME = '00000000-0000-4000-8000-0000000000a1';
const MATE = '00000000-0000-4000-8000-0000000000a2';
const EVENT = '00000000-0000-4000-8000-0000000000e1';
const OTHER_EVENT = '00000000-0000-4000-8000-0000000000e2';
const ANN = '00000000-0000-4000-8000-0000000000f1';

const coach: CoachChatContext = { coach_id: 'coach-1', user_id: 'u-coach', team_id: TEAM, team_name: 'Rini University', timezone: 'America/New_York', roster: [] };
const me: PlayerChatContext = { ...coach, coach_id: '', user_id: 'u-me', roster: [person(ME, 'Maya Ortiz')], player_id: ME };
const mate: PlayerChatContext = { ...me, user_id: 'u-mate', roster: [person(MATE, 'Eli Brandt')], player_id: MATE };

let db: FakeDb;
let announcements: unknown;
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString();

function client() {
  const base = db.client as { from: (t: string) => unknown };
  return { ...base, rpc: async (fn: string, args: Record<string, unknown>) => (fn === 'get_player_hub_announcements' && args.p_player_id === ME ? { data: announcements, error: null } : { data: [], error: null }) };
}
const ctxFor = (who: CoachChatContext | PlayerChatContext): ToolContext => ({ sb: client() as never, who, conversationId: `player-${(who as PlayerChatContext).player_id ?? 'x'}`, surface: 'player', loaders: {}, signal: new AbortController().signal, reads: new Map() });
const RSVP = rsvpEventTool as unknown as TaskTool<unknown>;
const runs = () => (db.tables.golf_coachhelm_action_runs ?? []) as Array<Record<string, unknown>>;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

beforeEach(() => {
  db = fakeDb();
  db.tables.golf_events = [
    { id: EVENT, title: 'Team practice', team_id: TEAM, start_time: future(3), all_day: false, location: 'Home course', status: 'scheduled', rsvp_deadline: null, requires_rsvp: true, event_type: 'practice' },
    { id: OTHER_EVENT, title: 'Their practice', team_id: 'team-2', start_time: future(3), all_day: false, location: null, status: 'scheduled', rsvp_deadline: null, requires_rsvp: true, event_type: 'practice' },
  ];
  db.tables.golf_event_attendance = [];
  db.tables.golf_announcement_acknowledgements = [];
  announcements = [{ id: ANN, title: 'Waiver due Friday', requires_acknowledgement: true, has_player_acknowledged: false, created_at: '2026-12-09T15:00:00Z' }];
  h.respondToEvent.mockClear();
  h.acknowledgeAnnouncement.mockClear();
});

/** Plan a card for `who` and record it in their ledger, as the turn does. */
async function propose(tool: TaskTool<unknown>, input: unknown, who: PlayerChatContext = me) {
  const res = await proposeTask(playerTaskDeps(who, (w) => void w()), tool, ctxFor(who), input, 'tu_1');
  if (!res.ok) throw new Error(res.message);
  return res.proposal;
}

const decide = (who: PlayerChatContext, key: string, approved: boolean) =>
  readEvents(playerDecisionResponse({ sb: client() as never, who, tools: toolsFor('player', who), loaders: {}, defer: (w) => void w() }, { kind: 'decision', key, approved }));
const receipts = (events: ChatEvent[]) => events.flatMap((e) => (e.type === 'receipt' ? [(e.part.data as { status: string; summary: string })] : []));

describe('rsvp_event', () => {
  it('records the card in the player\'s own ledger row, sealed for them and no one else, and writes nothing', async () => {
    const card = await propose(RSVP, { event_id: EVENT, reply: 'going' });
    expect(card.action).toBe('Reply going');
    expect(card.facts.find((f) => f.label === 'Who sees it')?.value).toMatch(/Your coaches see your reply/);
    expect(card.undo).toEqual({ window: true, after: 'Change your reply in Calendar until replies close.' });
    const [row] = runs();
    expect(row).toMatchObject({ player_id: ME, team_id: TEAM, conversation_id: null, tool_name: 'rsvp_event', status: 'proposed' });
    expect(row).not.toHaveProperty('coach_id');
    const stored = row!.proposed_input as StoredProposal;
    expect(proposalIsSealed(sealOwnerOf({ playerId: ME }), card.idempotency_key, stored)).toBe(true);
    // A seal for a teammate, or for a coach whose id happened to be the same string, does not open it.
    expect(proposalIsSealed(sealOwnerOf({ playerId: MATE }), card.idempotency_key, stored)).toBe(false);
    expect(proposalIsSealed(ME, card.idempotency_key, stored)).toBe(false);
    expect(h.respondToEvent).not.toHaveBeenCalled();
  });

  it('takes no player id from the model, refuses another team\'s event and a reply that changes nothing, and is a player\'s only', async () => {
    expect(rsvpEventTool.input.safeParse({ event_id: EVENT, reply: 'going', player_id: MATE }).success).toBe(false);
    await expect(rsvpEventTool.plan(ctxFor(me), { event_id: OTHER_EVENT, reply: 'going' })).rejects.toThrow(/not on your team's calendar/);
    db.tables.golf_event_attendance!.push({ event_id: EVENT, player_id: ME, status: 'accepted' });
    await expect(rsvpEventTool.plan(ctxFor(me), { event_id: EVENT, reply: 'going' })).rejects.toThrow(/already down as going/);
    await expect(rsvpEventTool.plan(ctxFor(coach), { event_id: EVENT, reply: 'going' })).rejects.toBeInstanceOf(CoachContextError);
  });

  it('a changed reply shows what it was; a closed event is refused before a card', async () => {
    db.tables.golf_event_attendance!.push({ event_id: EVENT, player_id: ME, status: 'tentative' });
    const card = await rsvpEventTool.plan(ctxFor(me), { event_id: EVENT, reply: 'not_going' });
    expect(card.facts.find((f) => f.label === 'Your reply')?.value).toBe('Not going (was Maybe)');
    (db.tables.golf_events![0] as Record<string, unknown>).status = 'cancelled';
    await expect(rsvpEventTool.plan(ctxFor(me), { event_id: EVENT, reply: 'going' })).rejects.toThrow(/cancelled/);
  });

  it('an all-day event takes a reply until midnight in the team\'s zone after its last day, as Calendar does', async () => {
    const row = db.tables.golf_events![0] as Record<string, unknown>;
    const plan = (at: string) => {
      vi.setSystemTime(new Date(at));
      return rsvpEventTool.plan(ctxFor(me), { event_id: EVENT, reply: 'going' });
    };
    vi.useFakeTimers({ toFake: ['Date'] });
    try {
      // Wednesday 14 October, one day. 8 PM in New York is past 00:00 UTC on the 15th.
      Object.assign(row, { all_day: true, start_time: '2026-10-14T00:00:00Z', end_time: null });
      await expect(plan('2026-10-15T00:30:00Z')).resolves.toMatchObject({ action: 'Reply going' });
      await expect(plan('2026-10-15T04:00:00Z')).rejects.toThrow(/already started/);
      // Wednesday to Friday.
      Object.assign(row, { end_time: '2026-10-16T00:00:00Z' });
      await expect(plan('2026-10-17T03:59:00Z')).resolves.toMatchObject({ action: 'Reply going' });
      await expect(plan('2026-10-17T04:00:00Z')).rejects.toThrow(/already started/);
      // A timed event still closes as it starts.
      Object.assign(row, { all_day: false, start_time: '2026-10-14T19:00:00Z', end_time: '2026-10-14T21:00:00Z' });
      await expect(plan('2026-10-14T19:00:00Z')).rejects.toThrow(/already started/);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Confirm holds it for Undo, then writes the stored plan through the app\'s own RSVP action', async () => {
    const card = await propose(RSVP, { event_id: EVENT, reply: 'maybe' });
    h.respondToEvent.mockImplementationOnce(async (eventId: string, status: string) => {
      db.tables.golf_event_attendance!.push({ event_id: eventId, player_id: ME, status });
      return { success: true };
    });
    const events = await decide(me, card.idempotency_key, true);
    expect(events[0]).toMatchObject({ type: 'message_start', conversation_id: `player-${ME}`, resumed: true });
    expect(events.find((e) => e.type === 'decision')).toMatchObject({ key: card.idempotency_key, approved: true });
    expect(receipts(events).map((r) => r.status)).toEqual(['held', 'completed']);
    expect(receipts(events)[1]!.summary).toMatch(/^You are down as maybe for Team practice/);
    expect(h.respondToEvent).toHaveBeenCalledExactlyOnceWith(EVENT, 'tentative');
    expect(runs()[0]).toMatchObject({ status: 'completed' });
    expect(events.at(-1)).toMatchObject({ type: 'done', status: 'complete' });
    // No model was called and no text was written: the receipt card is the record.
    expect(events.some((e) => e.type === 'text_delta')).toBe(false);
  });

  it('Cancel records the denial and writes nothing', async () => {
    const card = await propose(RSVP, { event_id: EVENT, reply: 'going' });
    const events = await decide(me, card.idempotency_key, false);
    expect(events.find((e) => e.type === 'decision')).toMatchObject({ approved: false });
    expect(runs()[0]).toMatchObject({ status: 'denied' });
    expect(h.respondToEvent).not.toHaveBeenCalled();
  });

  it('a teammate cannot confirm a player\'s card: their session finds no such row, and nothing is written', async () => {
    const card = await propose(RSVP, { event_id: EVENT, reply: 'going' });
    const events = await decide(mate, card.idempotency_key, true);
    expect(receipts(events).map((r) => r.status)).toEqual(['failed']);
    expect(runs()[0]).toMatchObject({ status: 'proposed' });
    expect(h.respondToEvent).not.toHaveBeenCalled();
  });

  it('a stored card commits only in the session of the player it was planned for', async () => {
    const card = await rsvpEventTool.plan(ctxFor(me), { event_id: EVENT, reply: 'going' });
    const receipt = await rsvpEventTool.commit(ctxFor(mate), card);
    expect(receipt).toMatchObject({ status: 'failed', summary: 'This card is not yours to confirm. Nothing was changed.' });
    expect(h.respondToEvent).not.toHaveBeenCalled();
  });

  it('Calendar\'s own refusal is said as Calendar says it', async () => {
    const card = await rsvpEventTool.plan(ctxFor(me), { event_id: EVENT, reply: 'going' });
    h.respondToEvent.mockResolvedValueOnce({ success: false, error: 'RSVP deadline has passed for this event.', code: 'rsvp_deadline_passed' });
    const receipt = await rsvpEventTool.commit(ctxFor(me), card);
    expect(receipt).toMatchObject({ status: 'failed', summary: 'RSVP deadline has passed for this event. Nothing was changed.' });
  });

  it('Undo inside the window leaves the reply as it was', async () => {
    const card = await propose(RSVP, { event_id: EVENT, reply: 'going' });
    const reading = decide(me, card.idempotency_key, true);
    await wait(50);
    const { cancelHeld } = await import('../undo-hold');
    expect(await cancelHeld(client() as never, { player_id: ME, idempotency_key: card.idempotency_key })).toBe('cancelled');
    const events = await reading;
    expect(receipts(events).map((r) => r.status)).toEqual(['held', 'cancelled']);
    expect(h.respondToEvent).not.toHaveBeenCalled();
  });
});

describe('a held card whose page was closed (the sweep at the player\'s next request)', () => {
  /** A card Confirmed and held, as `startConfirm` leaves it, with its window ending `inMs` from now. */
  async function heldCard(who: PlayerChatContext, input: unknown, inMs: number) {
    const card = await propose(RSVP, input, who);
    const row = runs().find((r) => r.idempotency_key === card.idempotency_key)!;
    Object.assign(row, { status: 'held', run_at: new Date(Date.now() + inMs).toISOString() });
    return row;
  }

  it('commits the player\'s own card past its window, leaves one inside its window, and never touches another player\'s row', async () => {
    const due = await heldCard(me, { event_id: EVENT, reply: 'going' }, -1_000);
    const MEETING = '00000000-0000-4000-8000-0000000000e3';
    db.tables.golf_events!.push({ ...(db.tables.golf_events![0] as Record<string, unknown>), id: MEETING, title: 'Team meeting' });
    const waiting = await heldCard(me, { event_id: MEETING, reply: 'maybe' }, 60_000);
    const theirs = await heldCard(mate, { event_id: EVENT, reply: 'not_going' }, -1_000);

    expect(await sweepPlayerHeld(client() as never, me, () => toolsFor('player', me))).toBe(1);
    expect(due).toMatchObject({ status: 'completed' });
    expect(waiting).toMatchObject({ status: 'held' });
    expect(theirs).toMatchObject({ status: 'held' });
    expect(h.respondToEvent).toHaveBeenCalledExactlyOnceWith(EVENT, 'accepted');

    // The other player's own next request commits theirs, and only theirs.
    h.respondToEvent.mockClear();
    expect(await sweepPlayerHeld(client() as never, mate, () => toolsFor('player', mate))).toBe(1);
    expect(theirs).toMatchObject({ status: 'completed' });
    expect(waiting).toMatchObject({ status: 'held' });
    expect(h.respondToEvent).toHaveBeenCalledExactlyOnceWith(EVENT, 'declined');
  });

  it('a sweep that cannot read the ledger resolves to null and writes nothing (it runs in the background)', async () => {
    const broken = { from: () => { throw new TypeError('no ledger'); } };
    await expect(sweepPlayerHeld(broken as never, me, () => toolsFor('player', me))).resolves.toBeNull();
    expect(h.respondToEvent).not.toHaveBeenCalled();
  });

  it('a due row under this player\'s id whose plan is not sealed for them is never written', async () => {
    const row = await heldCard(me, { event_id: EVENT, reply: 'going' }, -1_000);
    Object.assign(row, { proposed_input: { ...(row.proposed_input as object), seal: 'not-a-seal' } });
    await sweepPlayerHeld(client() as never, me, () => toolsFor('player', me));
    expect(h.respondToEvent).not.toHaveBeenCalled();
    expect(row.status).not.toBe('completed');
  });
});

describe('before the ledger migration is applied', () => {
  it('a player is told actions are not available yet, no card is offered, and nothing is written', async () => {
    const base = db.client as { from: (t: string) => unknown };
    const refusing = {
      ...client(),
      from: (t: string) =>
        t === 'golf_coachhelm_action_runs'
          ? { upsert: () => ({ select: () => ({ maybeSingle: async () => ({ data: null, error: { code: 'PGRST204', message: "Could not find the 'player_id' column" } }) }) }) }
          : base.from(t),
    };
    const res = await proposeTask(playerTaskDeps(me, (w) => void w()), RSVP, { ...ctxFor(me), sb: refusing as never }, { event_id: EVENT, reply: 'going' }, 'tu_1');
    expect(res).toEqual({ ok: false, message: PLAYER_ACTIONS_NOT_YET });
    expect(h.respondToEvent).not.toHaveBeenCalled();
  });
});

describe('acknowledge_announcement', () => {
  it('plans the one announcement waiting for the player, and commits through the app\'s own action', async () => {
    const card = await acknowledgeAnnouncementTool.plan(ctxFor(me), {});
    expect(card.summary).toBe('Acknowledge “Waiver due Friday”.');
    expect(card.undo?.after).toMatch(/cannot be taken back/);
    const receipt = await acknowledgeAnnouncementTool.commit(ctxFor(me), card);
    expect(receipt).toMatchObject({ status: 'completed', summary: 'You acknowledged “Waiver due Friday”.' });
    expect(h.acknowledgeAnnouncement).toHaveBeenCalledExactlyOnceWith(ANN);
  });

  it('asks which one when several wait, says when none does, and never acknowledges one that is already done', async () => {
    announcements = [
      { id: ANN, title: 'Waiver due Friday', requires_acknowledgement: true, has_player_acknowledged: false },
      { id: '00000000-0000-4000-8000-0000000000f2', title: 'Bus times', requires_acknowledgement: true, has_player_acknowledged: false },
      { id: '00000000-0000-4000-8000-0000000000f3', title: 'Old waiver', requires_acknowledgement: true, has_player_acknowledged: true },
    ];
    await expect(acknowledgeAnnouncementTool.plan(ctxFor(me), {})).rejects.toThrow(/More than one announcement is waiting for you: “Waiver due Friday” and “Bus times”/);
    expect((await acknowledgeAnnouncementTool.plan(ctxFor(me), { title: 'bus' })).summary).toBe('Acknowledge “Bus times”.');
    await expect(acknowledgeAnnouncementTool.plan(ctxFor(me), { title: 'old waiver' })).rejects.toThrow(/None of the announcements waiting for you matches that/);
    announcements = [];
    await expect(acknowledgeAnnouncementTool.plan(ctxFor(me), {})).rejects.toThrow('No announcement is waiting for you to acknowledge.');
  });
});
