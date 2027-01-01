import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The coach's Track record (P013, ?view=track-record): the words, every numbered state, the loader and the board's link. */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm' }));
const phoneState = vi.hoisted(() => ({ on: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => phoneState.on, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const gate = vi.hoisted(() => ({ current: { status: 'on' } as { status: 'on' } | { status: 'off'; off: { by: 'team'; reason: string | null } } | { status: 'failed' } }));
vi.mock('../data/coachhelm', () => ({ loadCoachHelmGate: vi.fn(async () => gate.current) }));

/** A minimal Supabase stand-in: the one RPC and the two tables the loader reads. */
type Answer = { data: unknown; error: { code?: string; message?: string } | null };
const db = vi.hoisted(() => ({
  rpc: { data: [], error: null } as Answer,
  insights: { data: [], error: null } as Answer,
  corrections: { data: [], error: null } as Answer,
  teamSettings: { data: null, error: null } as Answer,
  calls: [] as string[],
  rpcArgs: null as unknown,
  zone: null as string | null,
}));
vi.mock('@/lib/supabase/server', () => {
  const chain = (answer: () => Answer) => {
    const q: Record<string, unknown> = {};
    for (const m of ['select', 'in', 'order', 'range', 'eq', 'maybeSingle']) q[m] = () => q;
    q.then = (ok: (a: Answer) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(answer()).then(ok, bad);
    return q;
  };
  return {
    createClient: async () => ({
      rpc: (fn: string, args: unknown) => {
        db.calls.push(`rpc:${fn}`);
        db.rpcArgs = args;
        return Promise.resolve(db.rpc);
      },
      from: (table: string) => {
        db.calls.push(`from:${table}`);
        // golf_team_settings: the team's zone for the season's turn (owner decision 9); none stored is the default zone.
        return chain(() => (table === 'golf_coach_insights' ? db.insights : table === 'golf_team_coachhelm_settings' ? db.teamSettings : table === 'golf_team_settings' ? { data: db.zone ? { timezone: db.zone } : null, error: null } : db.corrections));
      },
    }),
  };
});

import { loadCoachTrackRecord } from '../data/coachhelm-track-record';
import { playerFileHref } from '../data/coachhelm-views-shape';
import { familyLabel, latestChecks, sinceWord, toChTrackRecord, type ChTrackRecord } from '../data/coachhelm-track-record-shape';
import { RUNG_TARGETS, type TrackRecord as Computed } from '@/lib/coachhelm/v3/track-record/track-record';
import { TrackRecord } from '../screens/coachhelm/views/TrackRecord';
import { PREVIEW_TRACK_RECORD, PREVIEW_TRACK_RECORD_EARLY, PREVIEW_TRACK_RECORD_EMPTY, PREVIEW_TRACK_RECORD_UNAVAILABLE, trackLoad } from '../preview/fixtures-coachhelm-track';

const NONE = { shown: 0, held: 0, cleared: 0, contradicted: 0, rechecked: 0 };
const EMPTY_RECORD: Computed = { program: { ...NONE, shown: 30 }, unrated: NONE, rungs: [], families: [], corrections: {} as Computed['corrections'], correctedThenCleared: 0 };

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
const all = (c: string) => [...document.querySelectorAll(`[data-ch-code="${c}"]`)];
const wrap = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <div className="ch-root" data-ui="clubhouse">
      {node}
    </div>
  </LazyMotion>
);
const ready = (d: ChTrackRecord) => {
  if (d.state !== 'ready') throw new Error('not ready');
  return d;
};

beforeEach(() => {
  phoneState.on = false;
  router.push.mockClear();
  logServer.mockClear();
  gate.current = { status: 'on' };
  db.rpc = { data: [], error: null };
  db.rpcArgs = null;
  db.zone = null;
  db.insights = { data: [], error: null };
  db.corrections = { data: [], error: null };
  db.teamSettings = { data: null, error: null };
  db.calls = [];
});
afterEach(cleanup);

describe('the words', () => {
  it('the program line reads as 02 §9 has it, with the not-yet-rechecked count', () => {
    const d = ready(PREVIEW_TRACK_RECORD);
    expect(d.since).toBe('Aug 1');
    expect(d.program).toBe('Since Aug 1 CoachHelm showed 53 reads on this team. 42 rechecked on later rounds: 30 still true, 8 got better, 4 were wrong. 11 not rechecked yet.');
    expect(d.unrated).toBe('4 reads were shown before reads carried a level, so they count above and in no level below.');
  });

  it('CH-C62: the season’s figure counts what was not wrong, with the three answers beside it', () => {
    const d = ready(PREVIEW_TRACK_RECORD);
    expect(d.score).toEqual({ notWrong: 38, rechecked: 42, split: '30 still true, 8 got better, 4 were wrong' });
    expect(d.progress).toBeNull();
  });

  it('the strip: five levels, "13 of 14 not wrong" where there are enough, "Not enough yet" with its count where not; never a percent', () => {
    const d = ready(PREVIEW_TRACK_RECORD);
    expect(d.rungs.map((r) => [r.word, r.line])).toEqual([
      ['Seen repeatedly', '13 of 14 not wrong'],
      ['Observed', '14 of 15 not wrong'],
      ['Likely', '8 of 10 not wrong'],
      ['Working hypothesis', 'Not enough yet'],
      ['Not enough yet', 'Not enough yet'],
    ]);
    expect(d.rungs[0]!.sub).toBe('12 still true, 1 got better, 1 was wrong');
    expect(d.rungs[1]!.sub).toBe('11 still true, 3 got better, 1 was wrong');
    expect(d.rungs[2]!.sub).toBe('5 still true, 3 got better, 2 were wrong');
    expect(d.rungs[3]!.sub).toBe('2 of 6 rechecked so far');
    expect(d.rungs[4]!.sub).toBe('0 of 3 rechecked so far');
    expect(d.rungs[3]!.bar).toBeNull();
    expect(d.rungs[0]!.bar).toEqual({ judged: 13, of: 14, target: 8 });
    expect(JSON.stringify(d)).not.toContain('%');
  });

  it('the staff’s corrections, and how many of the Not this and Wrong cause reads cleared on their own later', () => {
    expect(ready(PREVIEW_TRACK_RECORD).corrections).toBe(
      'Your staff marked 3 not this, 1 wrong cause, 1 already on it, 2 good reads; 2 of the not this and wrong cause reads cleared on their own later.',
    );
    expect(ready(PREVIEW_TRACK_RECORD_EARLY).corrections).toBeNull();
  });

  it('subjects: named, most shown first, counts under the name', () => {
    const d = ready(PREVIEW_TRACK_RECORD);
    expect(d.families.map((f) => [f.label, f.line])).toEqual([
      ['Putting', '21 of 22 not wrong'],
      ['Approach', '14 of 17 not wrong'],
      ['Off the tee', 'Not enough yet'],
      ['Scoring', 'Not enough yet'],
      ['Short game', 'Not enough yet'],
    ]);
    expect(d.families[0]!.sub).toBe('22 shown · 18 still true · 3 got better · 1 wrong · 2 good reads');
    expect(d.families[2]!.sub).toBe('6 shown · 2 rechecked');
  });

  it('CH-C63: two kinds of read on one part of the game are one row, their counts added up', () => {
    const counts = { shown: 7, held: 4, cleared: 1, contradicted: 1, rechecked: 6, not_this: 1, confirm: 0, standing: 'not_enough' as const };
    const d = ready(
      toChTrackRecord({ ...EMPTY_RECORD, families: [{ family: 'approach', ...counts, shown: 9 }, { family: 'putt_distance', ...counts }, { family: 'putting', ...counts }] }, { since: '2026-08-01', correctionsAvailable: false }),
    );
    expect(d.families.map((f) => [f.label, f.line])).toEqual([
      ['Putting', '10 of 12 not wrong'],
      ['Approach', 'Not enough yet'],
    ]);
    expect(d.families[0]!.sub).toBe('14 shown · 8 still true · 2 got better · 2 wrong · 2 not this');
  });

  it('CH-C63: every level says not wrong; a level under its target says so once, and the lowest level is never judged', () => {
    const counts = { shown: 12, held: 9, cleared: 0, contradicted: 3, rechecked: 12, not_this: 0, confirm: 0 };
    const d = ready(
      toChTrackRecord(
        { ...EMPTY_RECORD, rungs: [{ rung: 'seen_repeatedly', ...counts, target: RUNG_TARGETS.seen_repeatedly, standing: 'below_target' }, { rung: 'not_enough_yet', ...counts, target: RUNG_TARGETS.not_enough_yet, standing: 'too_strict' }] },
        { since: '2026-08-01', correctionsAvailable: false },
      ),
    );
    expect(d.rungs.map((r) => [r.line, r.sub, r.tone, r.bar?.target])).toEqual([
      ['9 of 12 not wrong', '9 still true, 0 got better, 3 were wrong. Below target', 'warn', 8],
      ['9 of 12 not wrong', '9 still true, 0 got better, 3 were wrong', 'plain', null],
    ]);
  });

  it('today’s production shape: reads shown, none with a level, none rechecked', () => {
    const d = ready(PREVIEW_TRACK_RECORD_EARLY);
    expect(d.program).toBe(
      'Since Aug 1 CoachHelm showed 18 reads on this team. None has been rechecked yet: a read is rechecked only on rounds played after it was made, once they hold 20 new shots of its kind.',
    );
    expect(d.rungs.every((r) => r.line === 'Not enough yet' && r.sub.startsWith('None shown since Aug 1'))).toBe(true);
  });

  it('a type not in the label list reads as its type in sentence case', () => {
    expect(familyLabel('three_putt_chain')).toBe('Three putt chain');
    expect(sinceWord('2026-08-01')).toBe('Aug 1');
  });
});

describe('the screen', () => {
  it('CH-13960 to CH-13964: the page, the strip with bars only where judged, the corrections and the families', () => {
    render(wrap(<TrackRecord load={trackLoad(PREVIEW_TRACK_RECORD)} />));
    expect(screen.getByRole('heading', { level: 1, name: 'Track record' })).toBeTruthy();
    expect(code('CH-13960')).toBeTruthy();
    expect(all('CH-13961')).toHaveLength(3);
    expect(all('CH-13962')).toHaveLength(2);
    expect(document.querySelectorAll('.ch-htr-bar__target')).toHaveLength(3);
    // Each kind the staff used is a figure over its word, then what became of the ones they called wrong.
    const marked = [...code('CH-13963')!.querySelectorAll('dl > div')].map((d) => `${d.querySelector('dd')!.textContent} ${d.querySelector('dt')!.textContent}`);
    expect(marked).toEqual(['2 Good read', '3 Not this', '1 Wrong cause', '1 Already on it']);
    expect(code('CH-13963')?.textContent).toContain('2 of the not this and wrong cause reads cleared on their own later.');
    expect(code('CH-13964')?.querySelectorAll('li')).toHaveLength(5);
    expect(screen.getByRole('link', { name: 'CoachHelm' }).getAttribute('href')).toBe('/golf/dashboard/coachhelm');
    expect(document.body.textContent).not.toContain('%');
    expect(document.body.textContent).not.toMatch(/floors|famil|judged from/i);
  });

  it('the board draws one mark a shown read, and splits how the checks went only once there is a score', () => {
    const ready = (d: typeof PREVIEW_TRACK_RECORD) => {
      if (d.state !== 'ready') throw new Error('not ready');
      return d.tally;
    };
    const full = ready(PREVIEW_TRACK_RECORD);
    expect(full.split!.held + full.split!.cleared + full.split!.contradicted).toBe(full.rechecked);
    expect(full.rechecked + full.waiting).toBe(full.shown);
    render(wrap(<TrackRecord load={trackLoad(PREVIEW_TRACK_RECORD)} />));
    expect(document.querySelectorAll('.ch-htr-key li').length).toBeGreaterThan(2);
    cleanup();
    const early = ready(PREVIEW_TRACK_RECORD_EARLY);
    expect(early.split).toBeNull();
    // Nor can the split be counted from the newest checks: under the minimum each is only rechecked.
    expect(PREVIEW_TRACK_RECORD_EARLY.state === 'ready' && PREVIEW_TRACK_RECORD_EARLY.checks.every((c) => c.word === 'Rechecked' && c.tone === 'plain')).toBe(true);
    render(wrap(<TrackRecord load={trackLoad(PREVIEW_TRACK_RECORD_EARLY)} />));
    expect(document.querySelectorAll('.ch-htr-pegs i')).toHaveLength(early.shown);
    expect(document.querySelector('.ch-htr-board')!.textContent).not.toMatch(/Still true|Got better|Was wrong/);
  });

  it('the latest checks are the newest five by day, each to its player’s file; one with no title, player or day is left out', () => {
    const life = (day: string, over: object = {}) => ({ checkpoints_seen: 2, checkpoints_held: 2, last_checkpoint_at: `${day}T15:00:00Z`, ...over }) as never;
    const read = (n: number, over: object = {}) => ({ insight_id: `i${n}`, title: `Read ${n}`, player_id: `p${n}`, player_name: 'Maya Chen', lifecycle: life(`2026-10-0${n}`), ...over });
    const out = latestChecks([read(1), read(3), read(2), read(4), read(6), read(5), read(7, { title: ' ' }), read(8, { player_name: null }), read(9, { lifecycle: null })], 'America/New_York');
    expect(out.map((c) => c.id)).toEqual(['i6', 'i5', 'i4', 'i3', 'i2']);
    expect(out[0]).toMatchObject({ who: 'Maya Chen', word: 'Still true', when: 'Oct 6', href: playerFileHref('p6') });
  });

  it('corrections not recorded yet says so, never "0 not this"', () => {
    render(wrap(<TrackRecord load={trackLoad(PREVIEW_TRACK_RECORD_EARLY)} />));
    expect(code('CH-13963')?.textContent).toBe('Corrections are not recorded yet, so Not this and Good read are not counted here.');
  });

  it('CH-13965 off, CH-13966 failed, CH-13967 not available, CH-13968 nothing shown', () => {
    render(wrap(<TrackRecord load={{ status: 'off', reason: null }} />));
    expect(code('CH-13965')).toBeTruthy();
    cleanup();
    render(wrap(<TrackRecord load={{ status: 'failed' }} />));
    expect(code('CH-13966')?.textContent).toContain('The track record didn’t load');
    cleanup();
    render(wrap(<TrackRecord load={trackLoad(PREVIEW_TRACK_RECORD_UNAVAILABLE)} />));
    expect(code('CH-13967')?.textContent).toContain('isn’t switched on yet');
    cleanup();
    render(wrap(<TrackRecord load={trackLoad(PREVIEW_TRACK_RECORD_EMPTY)} />));
    expect(code('CH-13968')?.textContent).toContain('No reads shown since Aug 1');
  });
});

describe('loadCoachTrackRecord', () => {
  const lifecycle = { checkpoints_seen: 2, checkpoints_held: 2, last_checkpoint_at: '2026-10-12T00:00:00Z' };

  it('reads the shown reads, their rows and corrections, and counts them', async () => {
    db.rpc = { data: [{ insight_id: 'a', last_shown_at: '2026-10-10T00:00:00Z', shown_ladder: 'observed' }, { insight_id: 'b', last_shown_at: '2026-10-10T00:00:00Z', shown_ladder: null }], error: null };
    db.insights = {
      data: [
        { id: 'a', insight_type: 'putt_distance', ladder: 'observed', lifecycle },
        { id: 'b', insight_type: 'approach_miss', ladder: null, lifecycle: null },
      ],
      error: null,
    };
    db.corrections = { data: [{ insight_id: 'a', author_user_id: 'c1', author_role: 'coach', kind: 'confirm', created_at: '2026-10-01T00:00:00Z', team_id: 'team' }], error: null };
    const out = await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team', now: new Date('2026-10-21T00:00:00Z') });
    expect(db.calls).toEqual(['from:golf_team_coachhelm_settings', 'from:golf_team_settings', 'rpc:golf_coachhelm_shown_reads', 'from:golf_coach_insights', 'from:golf_coachhelm_corrections']);
    if (out.status !== 'ready' || out.data.state !== 'ready') throw new Error('not ready');
    expect(out.data.program).toBe('Since Aug 1 CoachHelm showed 2 reads on this team. 1 of the 10 checks needed so far. 1 not rechecked yet.');
    expect(out.data.score).toBeNull(); // one check is progress, never a score (CH-C61)
    expect(out.data.progress).toBe('1 of the 10 checks needed so far');
    expect(out.data.corrections).toBe('Your staff marked 1 good read.');
  });

  it('asks for the reads shown since midnight on 1 August in the team’s zone, not UTC’s (owner decision 9)', async () => {
    await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team', now: new Date('2026-10-21T00:00:00Z') });
    // No zone stored: the product default, New York (EDT, UTC−4 on 1 August).
    expect(db.rpcArgs).toEqual({ p_team_id: 'team', p_since: '2026-08-01T04:00:00.000Z' });
    db.zone = 'America/Los_Angeles';
    await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team', now: new Date('2026-10-21T00:00:00Z') });
    expect(db.rpcArgs).toEqual({ p_team_id: 'team', p_since: '2026-08-01T07:00:00.000Z' });
  });

  it('a missing function is "not available"; a missing corrections table leaves corrections out; neither is logged', async () => {
    db.rpc = { data: null, error: { code: 'PGRST202', message: 'not found' } };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'ready', data: { state: 'unavailable' } });
    db.rpc = { data: [{ insight_id: 'a', last_shown_at: '2026-10-10T00:00:00Z', shown_ladder: null }], error: null };
    db.insights = { data: [{ id: 'a', insight_type: 'putt_distance', ladder: null, lifecycle: null }], error: null };
    db.corrections = { data: null, error: { code: '42P01', message: 'missing' } };
    const out = await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' });
    expect(out.status === 'ready' && out.data.state === 'ready' && out.data.corrections).toBeNull();
    expect(logServer).not.toHaveBeenCalled();
  });

  it('a read that failed is the view failing (logged), never zeros', async () => {
    db.rpc = { data: null, error: { code: '57014', message: 'timeout' } };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'failed' });
    db.rpc = { data: [{ insight_id: 'a', last_shown_at: '2026-10-10T00:00:00Z', shown_ladder: null }], error: null };
    db.corrections = { data: null, error: { code: '57014', message: 'timeout' } };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'failed' });
    expect(logServer).toHaveBeenCalledTimes(2);
  });

  it('follows the CoachHelm gate and reads nothing when it is off or failed', async () => {
    gate.current = { status: 'off', off: { by: 'team', reason: 'Paused' } };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'off', reason: 'Paused' });
    gate.current = { status: 'failed' };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'failed' });
    expect(db.calls).toEqual([]);
  });

  it('never throws: a gate lookup that throws is failed (audit sweep 2026-12-02)', async () => {
    Object.defineProperty(gate, 'current', { configurable: true, get: () => { throw new Error('gate exploded'); } });
    try {
      expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'failed' });
    } finally {
      Object.defineProperty(gate, 'current', { configurable: true, writable: true, value: { status: 'on' } });
    }
  });

  it('CH-13965 for the selected team: the coach gate is on (another staffed team is on) but this team is off, so nothing else is read', async () => {
    db.teamSettings = { data: { enabled: false, disabled_reason: 'Paused for the off-season' }, error: null };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'off', reason: 'Paused for the off-season' });
    db.teamSettings = { data: { enabled: false, disabled_reason: 'Disabled by team' }, error: null };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'off', reason: null });
    expect(db.calls).toEqual(['from:golf_team_coachhelm_settings', 'from:golf_team_coachhelm_settings']);
    db.teamSettings = { data: null, error: { code: '57014', message: 'timeout' } };
    expect(await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team' })).toEqual({ status: 'failed' });
    expect(db.calls).not.toContain('rpc:golf_coachhelm_shown_reads');
  });

  it("a coach's correction made for another team (the player moved) is not this staff's; a player's own correction still counts", async () => {
    db.rpc = { data: [{ insight_id: 'a', last_shown_at: '2026-10-10T00:00:00Z', shown_ladder: 'observed' }], error: null };
    db.insights = { data: [{ id: 'a', insight_type: 'putt_distance', ladder: 'observed', lifecycle }], error: null };
    const mine = { insight_id: 'a', author_user_id: 'c1', author_role: 'coach', kind: 'confirm', created_at: '2026-10-01T00:00:00Z', team_id: 'team' };
    const player = { insight_id: 'a', author_user_id: 'p1', author_role: 'player', kind: 'not_this', created_at: '2026-10-02T00:00:00Z', team_id: null };
    const former = { insight_id: 'a', author_user_id: 'c2', author_role: 'coach', kind: 'wrong_cause', created_at: '2026-10-03T00:00:00Z', team_id: 'old-team' };
    const run = async (rows: unknown[]) => {
      db.corrections = { data: rows, error: null };
      const out = await loadCoachTrackRecord({ coachId: 'coach', teamId: 'team', now: new Date('2026-10-21T00:00:00Z') });
      if (out.status !== 'ready' || out.data.state !== 'ready') throw new Error('not ready');
      return out.data;
    };
    const without = await run([mine, player]);
    const withFormer = await run([mine, player, former]);
    expect(withFormer.corrections).toBe(without.corrections);
    expect(withFormer.families).toEqual(without.families);
    expect(withFormer.corrections).not.toMatch(/wrong cause/);
  });
});
