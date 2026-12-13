import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * What a player owes an acknowledgement (data/owed-acks.ts), the one definition Home's "From your coach" and Team Hub's
 * Your queue read, as Messages' card asks (requires one, not acknowledged by me, not a test post), with no age window:
 * player audit 13 Dec 2026, Messages "2 need your acknowledgement" (July posts) beside Home's first-run welcome and Team
 * Hub's "Nothing is asked of you", because both of those read the hub's function (newest five posts of the last 30 days).
 */

vi.mock('server-only', () => ({}));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));

import { createClient } from '@/lib/supabase/server';
import type { GolfAnnouncementMeta } from '@/lib/types/golf';
import { loadOwedAcks, owedAcks } from '../owed-acks';
import { withOwed } from '../hub';

vi.mock('@/app/golf/actions/announcements', () => ({ getAnnouncementsWithMeta: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ getDocuments: vi.fn() }));
vi.mock('@/app/golf/actions/player-hub-data', () => ({ getPlayerHubSummaryData: vi.fn() }));
vi.mock('@/app/golf/actions/player-notifications', () => ({ getPlayerHubAnnouncements: vi.fn() }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn() }));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));

const post = (id: string, over: Record<string, unknown> = {}) => ({
  id,
  title: `Post ${id}`,
  body: null,
  urgency: 'normal',
  created_by: 'u-coach',
  created_at: '2026-07-07T10:00:00Z',
  published_at: '2026-07-07T10:00:00Z',
  is_test: false,
  requires_acknowledgement: true,
  golf_announcement_documents: [{ count: 0 }],
  ...over,
});

afterEach(() => {
  tables.current = {};
});

describe('owedAcks', () => {
  it('keeps the posts that ask for an acknowledgement this player hasn’t given, never a test post, in the read’s order', () => {
    const rows = [post('a'), post('acked'), post('no-ack', { requires_acknowledgement: false }), post('qa', { is_test: true }), post('b', { golf_announcement_documents: [{ count: 2 }] })];
    expect(owedAcks(rows, new Set(['acked'])).map((r) => [r.id, r.document_count])).toEqual([
      ['a', 0],
      ['b', 2],
    ]);
  });
});

describe('loadOwedAcks', () => {
  const load = async () => loadOwedAcks(await createClient(), { teamId: 't1', playerId: 'p1' });

  it('a post from July still waiting counts: no 30-day window, newest first, on the player’s own client', async () => {
    const posts: unknown[] = [];
    const acks: unknown[] = [];
    tables.current = {
      golf_announcements: (f) => (posts.push(...f), { data: [post('jul7'), post('jun30', { published_at: '2026-06-30T09:00:00Z' }), post('done')] }),
      golf_announcement_acknowledgements: (f) => (acks.push(...f), { data: [{ announcement_id: 'done' }] }),
    };
    const res = await load();
    expect(res.ok && res.rows.map((r) => r.id)).toEqual(['jul7', 'jun30']);
    expect(posts).toEqual(
      expect.arrayContaining([
        ['eq', ['team_id', 't1']],
        ['eq', ['requires_acknowledgement', true]],
        ['eq', ['is_test', false]],
        ['not', ['published_at', 'is', null]],
        ['order', ['published_at', { ascending: false }]],
      ]),
    );
    // No age filter on the posts.
    expect(posts.some((f) => Array.isArray(f) && (f[0] === 'gte' || f[0] === 'gt'))).toBe(false);
    expect(acks).toEqual(expect.arrayContaining([['eq', ['player_id', 'p1']], ['in', ['announcement_id', ['jul7', 'jun30', 'done']]]]));
  });

  it('no post asking for one is nothing owed, without reading acknowledgements', async () => {
    let acksRead = false;
    tables.current = { golf_announcements: { data: [] }, golf_announcement_acknowledgements: () => ((acksRead = true), { data: [] }) };
    expect(await load()).toEqual({ ok: true, rows: [] });
    expect(acksRead).toBe(false);
  });

  it('either read failing is a failure, never an empty list', async () => {
    const failed = { error: { code: '57014', message: 'timeout' } };
    tables.current = { golf_announcements: failed };
    expect((await load()).ok).toBe(false);
    tables.current = { golf_announcements: { data: [post('a')] }, golf_announcement_acknowledgements: failed };
    expect((await load()).ok).toBe(false);
  });
});

describe('withOwed (Team Hub’s posts for a player)', () => {
  const listed = (id: string): GolfAnnouncementMeta => ({ ...(post(id) as unknown as GolfAnnouncementMeta), requires_acknowledgement: false, has_player_acknowledged: false, document_count: 0, recipient_count: 0, acknowledged_count: 0, total_recipients: 0, task_count: 0, completed_task_count: 0 });
  const owed = owedAcks([post('recent'), post('jul7', { golf_announcement_documents: [{ count: 1 }] })], new Set());

  it('adds the owed posts the hub’s function left out, after the listed ones, asking for a Got it', () => {
    const out = withOwed([listed('dec1'), { ...listed('recent'), requires_acknowledgement: true }], owed, 't1')!;
    expect(out.map((a) => a.id)).toEqual(['dec1', 'recent', 'jul7']);
    const jul7 = out[2]!;
    expect([jul7.requires_acknowledgement, jul7.has_player_acknowledged, jul7.document_count, jul7.team_id]).toEqual([true, false, 1, 't1']);
  });

  it('a failed list stays failed, and nothing owed leaves the list as it was', () => {
    expect(withOwed(null, owed, 't1')).toBeNull();
    const list = [listed('dec1')];
    expect(withOwed(list, [], 't1')).toBe(list);
  });
});
