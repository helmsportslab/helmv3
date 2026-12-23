import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A chat holds other people's words. The coach's own yes to CoachHelm's AI covers what the coach wrote, not what anyone else in the
 * thread did: a person who has not allowed it is left out of what the model is sent, and a private chat with them is not sent at all.
 */
const allowed = new Set<string>();
const readAiConsentForUsers = vi.fn(async (ids: readonly string[]) => new Map(ids.map((id) => [id, allowed.has(id)])));
vi.mock('server-only', () => ({}));
vi.mock('@/lib/coachhelm/ai-consent-admin', () => ({ readAiConsentForUsers: (ids: readonly string[]) => readAiConsentForUsers(ids) }));

import type { ToolContext } from '../engine/tool';
import { getMessages } from '../message-reads';

const TEAM = 'team-1';
const COACH = 'u-coach';
const YES = 'u-yes';
const NO = 'u-no';
const THREAD = '11111111-1111-4111-8111-111111111111';

type Rows = Record<string, unknown[]>;
/** Reads of whole tables, filtered by `eq` and `in` on plain columns. */
function fakeDb(rows: Rows, touched: string[]) {
  return {
    from(table: string) {
      touched.push(table);
      let out = [...((rows[table] ?? []) as Array<Record<string, unknown>>)];
      const q = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (c: string, v: unknown) => ((out = out.filter((r) => r[c] === v)), q),
        in: (c: string, v: unknown[]) => ((out = out.filter((r) => v.includes(r[c]))), q),
        maybeSingle: async () => ({ data: out[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown) => Promise.resolve({ data: out, error: null }).then(ok),
      };
      return q;
    },
  };
}

const message = (id: string, sender: string, content: string, minute: number, extra: Record<string, unknown> = {}) => ({
  id, sender_id: sender, content, conversation_id: THREAD, created_at: `2026-12-01T10:${String(minute).padStart(2, '0')}:00Z`, kind: 'text', payload: null, is_deleted: false, ...extra,
});

const poll = { v: 1, question: 'Van or cars?', options: [{ id: 'o1', label: 'Van' }, { id: 'o2', label: 'Cars' }], closes_at: null, multi: false };

function run(members: string[], messages: unknown[], votes: unknown[] = [], leftOut?: Array<{ id: string; name: string }>) {
  const touched: string[] = [];
  const sb = fakeDb(
    {
      golf_conversations: [{ id: THREAD, title: 'Travel', team_id: TEAM, golf_conversation_participants: members.map((user_id) => ({ user_id })) }],
      golf_messages: messages,
      golf_message_responses: votes,
      golf_players: [{ id: 'p-yes', user_id: YES }, { id: 'p-no', user_id: NO }],
      golf_coaches: [{ user_id: COACH, full_name: 'Head Coach' }],
    },
    touched,
  );
  const roster = [{ id: 'p-yes', name: 'Avery Yes' }, { id: 'p-no', name: 'Blair No' }];
  const ctx = { sb, who: { team_id: TEAM, user_id: COACH, coach_id: 'c1', roster, ...(leftOut ? { ai_left_out: leftOut } : {}) }, loaders: {}, reads: new Map() } as unknown as ToolContext;
  return { touched, result: getMessages.run(ctx, { thread_id: THREAD, announcements: false }) };
}

// A read says when it was made. On the real clock its milliseconds held a "68" or an "82" now and then, which some tests below look for.
beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-01T12:00:00.000Z') }));
afterEach(() => void vi.useRealTimers());

beforeEach(() => {
  allowed.clear();
  readAiConsentForUsers.mockClear();
});

describe('get_messages: a sender who has not allowed the AI', () => {
  const chat = [message('m3', NO, 'Private words from Blair', 3), message('m2', YES, 'I can drive', 2), message('m1', COACH, 'Who can drive?', 1)];

  it('leaves out every line of theirs from a group chat, and their name', async () => {
    allowed.add(YES);
    const sent = JSON.stringify(await run([COACH, YES, NO], chat).result);
    expect(sent).toContain('I can drive');
    expect(sent).toContain('Who can drive?');
    expect(sent).not.toContain('Private words from Blair');
    expect(sent).not.toContain('Blair');
  });

  it('says how many people are left out', async () => {
    allowed.add(YES);
    const out = await run([COACH, YES, NO], chat).result;
    expect(out.coverage).toBe('partial');
    expect(out.coverage_note).toMatch(/1 person .*isn.t included/);
  });

  it('leaves out their vote, and does not list them as still to answer', async () => {
    allowed.add(YES);
    const withPoll = [message('m4', COACH, '', 4, { kind: 'poll', payload: poll }), ...chat];
    const voted = JSON.stringify(await run([COACH, YES, NO], withPoll, [{ message_id: 'm4', user_id: NO, choice: 'o2' }, { message_id: 'm4', user_id: YES, choice: 'o1' }]).result);
    expect(voted).toContain('Van 1 (Avery Yes)');
    expect(voted).toContain('Cars 0');
    expect(voted).not.toContain('Blair');
    const waiting = JSON.stringify(await run([COACH, YES, NO], withPoll).result);
    expect(waiting).toContain('Not answered: Avery Yes');
    expect(waiting).not.toContain('Blair');
  });

  it('returns nothing from a one-to-one chat with them, the coach’s own side included, and never reads the messages', async () => {
    const { touched, result } = run([COACH, NO], chat);
    const sent = JSON.stringify(await result);
    expect(sent).not.toContain('Private words');
    expect(sent).not.toContain('Who can drive?');
    expect(touched).not.toContain('golf_messages');
  });

  it('checks a sender who has since left the thread', async () => {
    allowed.add(YES);
    expect(JSON.stringify(await run([COACH, YES], chat).result)).not.toContain('Private words from Blair');
  });

  it('reads the whole thread, with nothing to say about who is missing, when everyone has allowed it', async () => {
    allowed.add(YES).add(NO);
    const out = await run([COACH, YES, NO], chat).result;
    expect(JSON.stringify(out)).toContain('Private words from Blair');
    expect(out.coverage).toBe('complete');
  });

  it('says whose words, votes and names it holds, by account, for the turn to keep: never the coach’s, nor anyone left out', async () => {
    allowed.add(YES);
    const out = (await run([COACH, YES, NO], chat).result) as { words_from?: string[] };
    expect(out.words_from).toEqual([YES]);
    allowed.add(NO);
    // Someone who has left the thread since is one of them.
    const left = (await run([COACH, YES], chat).result) as { words_from?: string[] };
    expect(left.words_from).toEqual([YES, NO]);
  });

  it('never asks about the signed-in coach, whose own yes the chat has already checked', async () => {
    allowed.add(YES);
    await run([COACH, YES], [chat[1], chat[2]]).result;
    expect(readAiConsentForUsers.mock.calls.flatMap(([ids]) => ids)).not.toContain(COACH);
  });

  describe('someone else’s words about a player who said no', () => {
    const BLAIR = [{ id: 'p-no', name: 'Blair No' }];
    const about = [message('m3', YES, 'Blair shot 82 today', 3), message('m2', YES, 'I can drive', 2), message('m1', COACH, 'Nice 82, Blair', 1)];

    it('leaves out a message that names them, whoever wrote it, and says so', async () => {
      allowed.add(YES);
      const out = await run([COACH, YES], about, [], BLAIR).result;
      expect(JSON.stringify(out)).toContain('I can drive');
      expect(JSON.stringify(out)).not.toMatch(/Blair|82/);
      expect(out.summary).toBe('1 recent messages in Travel.');
      expect(out.coverage).toBe('partial');
      expect(out.coverage_note).toContain('2 pieces of writing aren’t included: they name a player whose data CoachHelm’s AI doesn’t use.');
      expect((out as { model_text: string }).model_text).toContain('2 pieces of writing aren’t included');
    });

    it('leaves out a poll that names them, in its question or in a choice', async () => {
      allowed.add(YES);
      const named = { ...poll, question: 'Who played best?', options: [{ id: 'o1', label: 'Blair, 68' }, { id: 'o2', label: 'Avery' }] };
      const out = await run([COACH, YES], [message('m5', COACH, '', 5, { kind: 'poll', payload: named }), message('m4', COACH, '', 4, { kind: 'poll', payload: poll })], [], BLAIR).result;
      expect(JSON.stringify(out)).toContain('Van or cars?');
      // A whole 68: `as_of` is the clock, and its milliseconds can hold these digits (…:00.868Z).
      expect(JSON.stringify(out)).not.toMatch(/Blair|\b68\b|played best/);
      expect(out.coverage_note).toContain('1 piece of writing isn’t included');
    });

    it('sends every message when nobody on the team has said no', async () => {
      allowed.add(YES);
      const out = await run([COACH, YES], about).result;
      expect(JSON.stringify(out)).toContain('Blair shot 82 today');
      expect(out.coverage).toBe('complete');
    });
  });
});
