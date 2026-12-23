import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * PRAC-C8 (practice-08): Up next drew a published plan's unpublished edits as if players had them. What the card and the row
 * show is what players have; the edits are named beside it with their own length. A stand-in for Supabase; synthetic ids only.
 */

vi.mock('server-only', () => ({}));
vi.mock('../../lib/track-server', () => ({ chLogServer: vi.fn() }));
const tables = vi.hoisted(() => ({ current: {} as import('../../__tests__/supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('../../__tests__/supabase-fake')).fakeServer(tables));
vi.mock('@/lib/coachhelm/v3/chat/context', () => ({ resolveCoachChatContext: vi.fn(async () => null) }));

import { loadCoachPracticeHome } from '../practice-home';

// Tuesday 1 Dec 2026, 9 AM in New York. The practice is Thursday, 2 to 5 PM.
const NOW = new Date('2026-12-01T14:00:00Z');
const EVENT = { id: 'e1', title: 'Practice', start_time: '2026-12-03T19:00:00Z', end_time: '2026-12-03T22:00:00Z', location: 'Lakeside', all_day: false, status: null, cancelled_at: null };
const block = (id: string, title: string, len: number) => ({ id, kind: 'team', title, len, place: 'Range', drill: null, why: null });
const draft = (...blocks: unknown[]) => ({ v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: [], groups: [], variants: { main: { blocks }, rain: null } });
const frozen = (...blocks: unknown[]) => ({ v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: [], groups: [], blocks });

let versions: { data?: unknown; error?: unknown };
let reads: number;
const plan = (over: Record<string, unknown> = {}) => ({ id: 'p1', title: 'Wedges and pressure', status: 'published', event_id: 'e1', version: 3, published_version: 2, edited_after_publish: true, updated_at: '2026-12-01T12:00:00Z', body: draft(block('a', 'New warm-up', 30), block('b', 'Pressure putting', 60)), step: null, team_id: 't1', ...over });
const set = (p: Record<string, unknown>) => {
  tables.current = {
    golf_teams: { data: { name: 'Varsity', organization_id: 'o1' } },
    golf_team_settings: { data: { timezone: 'America/New_York' } },
    golf_team_members: { data: [] },
    golf_practice_plans: { data: [p] },
    golf_events: { data: [EVENT] },
    golf_practice_plan_versions: () => {
      reads += 1;
      return versions;
    },
  };
};
const home = async (at = NOW) => {
  const load = await loadCoachPracticeHome('t1', at);
  if (load.status !== 'ready') throw new Error(`expected ready, got ${load.status}`);
  return load.data;
};

beforeEach(() => {
  reads = 0;
  versions = { data: [{ plan_id: 'p1', version: 2, title: 'Wedges', body: frozen(block('a', 'Warm-up', 20), block('b', 'Wedges', 40)) }] };
});

describe('Up next shows what players have', () => {
  it('a published plan with edits: the live blocks and length, and the edits’ own length beside them', async () => {
    set(plan());
    const { upNext } = await home();
    expect(upNext).toMatchObject({ title: 'Wedges', state: 'Edits not published', minutes: 60, draftMinutes: 90, from: '2:00 PM', to: '3:00 PM' });
    expect(upNext!.rows.map((r) => [r.time, r.title, r.min])).toEqual([['2:00', 'Warm-up', 20], ['2:20', 'Wedges', 40]]);
    expect(upNext!.day!.map((d) => d.min)).toEqual([20, 40]);
  });
  it('its row under Published reads the live version too', async () => {
    set(plan());
    const { published } = await home();
    expect(published[0]).toMatchObject({ title: 'Wedges', line: '2:00 Warm-up · 2:20 Wedges', state: 'Edits not published' });
  });
  it('a live version that did not read says so: never the edits as the plan', async () => {
    set(plan());
    versions = { data: null, error: { message: 'down' } };
    const { upNext, published } = await home();
    expect(upNext).toMatchObject({ state: 'Edits not published', rows: [], liveUnread: true, draftMinutes: 90 });
    expect(upNext!.minutes).toBeUndefined();
    expect(published[0]!.line).toBe('');
  });
  it('with nothing edited the plan is the live version, and no version is read for it', async () => {
    set(plan({ edited_after_publish: false, body: draft(block('a', 'Warm-up', 20), block('b', 'Wedges', 40)) }));
    const { upNext } = await home();
    expect(upNext).toMatchObject({ state: 'Published', minutes: 60 });
    expect(upNext!.draftMinutes).toBeUndefined();
    expect(reads).toBe(0);
  });
  it('a draft is still drawn as the draft', async () => {
    set(plan({ status: 'draft', published_version: null, edited_after_publish: false }));
    const { upNext } = await home();
    expect(upNext).toMatchObject({ state: 'Draft', minutes: 90 });
    expect(upNext!.draftMinutes).toBeUndefined();
  });
  it('while the rain plan is on, the draft is drawn and timed from it, and Up next can switch back (PRAC-C12)', async () => {
    const both = { ...draft(block('a', 'Warm-up', 20), block('b', 'Wedges', 40)), variants: { main: { blocks: [block('a', 'Warm-up', 20)] }, rain: { blocks: [block('r', 'Indoor putting', 45)] } } };
    set(plan({ status: 'draft', published_version: null, edited_after_publish: false, body: both, active_variant: 'rain' }));
    const { upNext } = await home();
    expect(upNext).toMatchObject({ minutes: 45, rain: { planId: 'p1', version: 3, active: 'rain', published: false, edited: false } });
    expect(upNext!.rows.map((r) => r.title)).toEqual(['Indoor putting']);
  });
  it('a plan with no rain plan offers no switch', async () => {
    set(plan());
    expect((await home()).upNext!.rain).toBeUndefined();
  });
});
