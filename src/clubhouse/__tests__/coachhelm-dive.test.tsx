import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The player's Deep dive (P013, ?view=deep-dive): each insight in full, the loader that reads it for the signed-in player, and every numbered state. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm' }));
const phoneState = vi.hoisted(() => ({ on: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => phoneState.on, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const delivery = vi.hoisted(() => ({ insights: vi.fn(), themes: vi.fn() }));
vi.mock('@/app/golf/actions/insight-delivery', () => ({ getInsightsForPlayer: delivery.insights, getTopInsightsForPlayers: vi.fn(), getThemesForPlayer: delivery.themes }));
const goals = vi.hoisted(() => ({ active: vi.fn(), achieved: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/goals/loader', () => ({ loadActiveGoals: goals.active, loadRecentlyAchievedGoals: goals.achieved }));
// The board's strokes are Standing's own rows (`readGame`); the standing read goes to the service client.
const standingRead = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/standing/loader', () => ({ loadPlayerStandingMap: standingRead.load, loadPlayerSeasonStandingMap: vi.fn(async () => ({ status: 'missing' })) }));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForPlayer: vi.fn(), isCoachHelmEnabledForCoach: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/request-cache', () => ({ getCoachProgramPulse: vi.fn(), getCoachChatContext: async () => ({ roster: [] }) }));
/** Whether the screens a link would lead to (a round's review, Stats' Development) are rebuilt for a player. */
const nav = vi.hoisted(() => ({ rebuilt: true }));
vi.mock('../shell/nav', async (orig) => ({ ...(await orig<typeof import('../shell/nav')>()), rebuiltHref: (href: string) => (nav.rebuilt ? href : null) }));

import type { EvidenceInsight } from '@/app/golf/actions/insight-delivery';
import type { Goal } from '@/lib/coachhelm/v3/goals/types';
import type { AssembledThemes, ThemeNode } from '@/lib/coachhelm/v3/themes/types';
import { loadPlayerDeepDive } from '../data/coachhelm-dive';
import {
  areaOf,
  clearedShown,
  DIVE_ROUNDS_READ,
  DIVE_ROUNDS_SHOWN,
  diveCounts,
  diveLately,
  divePlans,
  diveWorth,
  exampleRoundIds,
  firmnessOf,
  orderDive,
  roundIdsToRead,
  themesByCategory,
  toChDeepInsight,
  toDiveCleared,
  whereFor,
  type ChDeepDive,
  type ChDeepInsight,
  type ChDiveCleared,
  type DiveRoundRow,
} from '../data/coachhelm-dive-shape';
import { toChInsight } from '../data/coachhelm-map';
import { speak } from '../data/coachhelm-voice';
import { DeepDive, heroLine } from '../screens/coachhelm/views/DeepDive';
import { DiveSkeleton } from '../screens/coachhelm/views/Skeletons';
import { underSwitch } from '../screens/coachhelm/__tests__/under-switch';
import { PREVIEW_TOUR, puttBalanced } from '../preview/fixtures-coachhelm';
import { ENGINE_CLEARED, PREVIEW_DIVE_CLEARED, PREVIEW_DIVE_MANY_CLEARED } from '../preview/fixtures-coachhelm-engine';
import {
  deep,
  DIVE_BIG,
  DIVE_BREAK,
  DIVE_FOCUS,
  DIVE_GOALS,
  DIVE_PENALTIES,
  DIVE_PENALTIES_HOLES,
  DIVE_ROUND_ROWS,
  DIVE_SLOPE,
  DIVE_THEMES,
  diveLoad,
  diveOf,
  FULL_INPUTS,
  PREVIEW_DIVE,
  PREVIEW_DIVE_EMPTY,
  PREVIEW_DIVE_HOLES,
  PREVIEW_DIVE_MANY,
  PREVIEW_DIVE_NO_ROUNDS,
  PREVIEW_DIVE_PARTS_FAILED,
  PREVIEW_DIVE_YOUNG,
  PREVIEW_STANDING,
  STANDING_ROWS,
} from '../preview/fixtures-coachhelm-views';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
const wrap = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <div className="ch-root" data-ui="clubhouse">
      {node}
    </div>
  </LazyMotion>
);
const by = (d: ChDeepDive, id: string) => d.list.find((i) => i.base.id === id)!;

beforeEach(() => {
  phoneState.on = false;
  nav.rebuilt = true;
  router.push.mockClear();
  router.refresh.mockClear();
  hapticSpy.mockClear();
  logServer.mockClear();
  delivery.insights.mockReset();
  delivery.themes.mockReset();
  goals.active.mockReset();
  goals.achieved.mockReset();
  tables.current = {};
});
afterEach(cleanup);

describe('the deep dive as the page draws it', () => {
  it('findings first (a current read before one that is out of date), then what is working, in the feed’s own order', () => {
    expect(PREVIEW_DIVE.list.map((i) => i.base.id)).toEqual(['in-slope', 'in-pen', 'in-brk', 'in-dbl']);
    const stale = (i: ChDeepInsight): ChDeepInsight => ({ ...i, base: { ...i.base, stale: { newestRound: 'Sep 28' } } });
    const [slope, pen, brk, big] = PREVIEW_DIVE.list as [ChDeepInsight, ChDeepInsight, ChDeepInsight, ChDeepInsight];
    expect(orderDive([big, stale(slope), pen, brk]).map((i) => i.base.id)).toEqual(['in-pen', 'in-brk', 'in-slope', 'in-dbl']);
  });

  it('the counts: reads, how many need work, how many are working, how many are in a plan (a live focus area or an active goal)', () => {
    expect(PREVIEW_DIVE.counts).toEqual({ insights: 4, needs: 3, working: 1, inPlan: 2 });
    expect(diveCounts([])).toEqual({ insights: 0, needs: 0, working: 0, inPlan: 0 });
    const done = deep(DIVE_SLOPE, { ...FULL_INPUTS, focusAreas: [{ ...DIVE_FOCUS[0]!, status: 'completed' }], goals: [] });
    expect(diveCounts([done]).inPlan).toBe(0);
  });

  it('what was measured: the metric’s label, the generator’s own number, and the span in dates, or All rounds for a lifetime read', () => {
    expect(by(PREVIEW_DIVE, 'in-slope').measured).toEqual({ label: 'Make rate, downhill vs level, same distance', value: '23 pts', span: 'Jul 5 to Oct 1' });
    expect(by(PREVIEW_DIVE, 'in-pen').measured.span).toBe('All rounds');
    // A read that names no dates says none rather than guessing.
    expect(by(PREVIEW_DIVE, 'in-brk').measured.span).toBeNull();
  });

  it('the stance is the Board’s own pill: Worth closing, Priority, Working; and a strength is a strength', () => {
    expect(PREVIEW_DIVE.list.map((i) => i.stance.word)).toEqual(['Worth closing', 'Priority', 'Worth closing', 'Working']);
    expect(by(PREVIEW_DIVE, 'in-dbl').base.kind).toBe('strength');
  });

  it('the movement is in the stat’s own unit (points for a share, never a percent of a percent), toned by the metric’s own direction: down is good where lower is better, and amber where higher is', () => {
    expect(by(PREVIEW_DIVE, 'in-slope').movement).toEqual({ text: 'From 31% to 23%, down 8 pts', tone: 'good' });
    expect(by(PREVIEW_DIVE, 'in-dbl').movement).toEqual({ text: 'From 3.1% to 1.6%, down 1.5 pts', tone: 'good' });
    const higher: EvidenceInsight = { ...DIVE_SLOPE, evidence: { ...DIVE_SLOPE.evidence, polarity: 'higher_better' } };
    expect(deep(higher, FULL_INPUTS).movement?.tone).toBe('warn');
    // No movement, or one without both ends, is no movement.
    expect(by(PREVIEW_DIVE, 'in-brk').movement).toBeNull();
    const broken: EvidenceInsight = { ...DIVE_SLOPE, metadata: { movement: { from: 31, to: Number.NaN, direction: 'down', percent_change: -0.26 } } };
    expect(deep(broken, FULL_INPUTS).movement).toBeNull();
  });

  it('a movement is said in the unit of the stat: a share in points (whether stored as a fraction or a number), a count plain, strokes and distances with their unit; none when it rounds to no change', () => {
    const moved = (unit: 'percent' | 'count' | 'strokes' | 'feet', from: number, to: number) => {
      const raw: EvidenceInsight = { ...DIVE_SLOPE, evidence: { ...DIVE_SLOPE.evidence, unit }, metadata: { movement: { from, to, direction: to > from ? 'up' : 'down', percent_change: (to - from) / from } } };
      return deep(raw, FULL_INPUTS).movement?.text ?? null;
    };
    expect(moved('percent', 0.52, 0.58)).toBe('From 52% to 58%, up 6 pts');
    expect(moved('percent', 52, 58.4)).toBe('From 52% to 58.4%, up 6.4 pts');
    expect(moved('count', 3.1, 1.6)).toBe('From 3.1 to 1.6, down 1.5');
    expect(moved('strokes', 0.3, -0.1)).toBe('From +0.3 to −0.1, down 0.4 strokes');
    expect(moved('feet', 38, 31)).toBe('From 38 ft to 31 ft, down 7 ft');
    expect(moved('percent', 31, 31.04)).toBeNull();
  });

  it('the outcome: Improved, No change or Got worse, with the day it was measured; nothing when it was not', () => {
    expect(by(PREVIEW_DIVE, 'in-dbl').outcome).toEqual({ word: 'Improved', tone: 'good', when: 'Sep 28' });
    expect(by(PREVIEW_DIVE, 'in-slope').outcome).toBeNull();
    const worse = deep({ ...DIVE_BIG, outcome_status: 'worsened' }, FULL_INPUTS);
    expect(worse.outcome).toMatchObject({ word: 'Got worse', tone: 'warn' });
    expect(deep({ ...DIVE_BIG, outcome_status: 'no_change', outcome_measured_at: null }, FULL_INPUTS).outcome).toEqual({ word: 'No change', tone: 'plain', when: null });
  });

  describe('CR0: a likely cause is the coach’s alone', () => {
    const say = (t: string) => t;
    const asRole = (role: 'coach' | 'player') => {
      const viewer = role === 'coach' ? ({ role, first: 'Jonah' } as const) : ({ role } as const);
      const base = toChInsight(DIVE_SLOPE, { tour: PREVIEW_TOUR, viewer });
      return { base, shaped: toChDeepInsight(DIVE_SLOPE, base, FULL_INPUTS, say, role) };
    };

    it('W-READ-1: the player’s serialized row holds no drivers, no cause sentence and no reason', () => {
      const { shaped } = asRole('player');
      expect(shaped.diagnosis).toBeNull();
      expect(shaped.read.why).toMatchObject({ level: null, text: 'The rounds don’t show why yet.' });
      const payload = JSON.stringify(shaped);
      for (const held of ['drivers', 'pace-control', 'Downhill make rate, 4-6 ft', 'Level make rate, 4-6 ft', 'Both groups have enough putts']) expect(payload).not.toContain(held);
    });

    it('W-READ-1: the coach’s row keeps them, with the card’s text untouched', () => {
      const { base, shaped } = asRole('coach');
      expect(shaped.base).toBe(base);
      expect(shaped.diagnosis).toMatchObject({
        level: 'hypothesis',
        drivers: [
          { label: 'Downhill make rate, 4-6 ft', value: '58%', n: 31 },
          { label: 'Level make rate, 4-6 ft', value: '81%', n: 44 },
        ],
        reason: 'Both groups have enough putts to compare, and a gap this size is not likely to be chance',
      });
      expect(JSON.stringify(shaped)).toContain('pace-control');
    });

    it('a driver’s own label is in the coach’s voice, as the cause beside it is', () => {
      const voiced = (t: string) => speak(t, { role: 'coach', first: 'Jonah' });
      const own: EvidenceInsight = {
        ...DIVE_SLOPE,
        evidence: {
          ...DIVE_SLOPE.evidence,
          diagnosis: { ...DIVE_SLOPE.evidence.diagnosis!, drivers: [{ ...DIVE_SLOPE.evidence.diagnosis!.drivers![0]!, label: 'Your downhill make rate, 4-6 ft' }] },
        },
      };
      const base = toChInsight(own, { tour: PREVIEW_TOUR, viewer: { role: 'coach', first: 'Jonah' } });
      const label = toChDeepInsight(own, base, FULL_INPUTS, voiced, 'coach').diagnosis?.drivers[0]?.label ?? '';
      expect(label.replace(/\u00a0/g, ' ')).toMatch(/^Jonah’s downhill make rate/);
    });

    it('a cause seen in the player’s shots stays whole for them', () => {
      const base = toChInsight(DIVE_PENALTIES, { tour: PREVIEW_TOUR, viewer: { role: 'player' } });
      const shaped = toChDeepInsight(DIVE_PENALTIES, base, FULL_INPUTS, say, 'player');
      expect(shaped.base).toBe(base);
      expect(shaped.diagnosis?.level).toBe('observed');
      expect(shaped.diagnosis?.drivers.length).toBeGreaterThan(0);
    });
  });

  it('CH-13982 the diagnosis: a cause seen in a shot sequence is measured, one inferred from standings is a hypothesis; the drivers carry their counts', () => {
    expect(by(PREVIEW_DIVE, 'in-pen').diagnosis).toMatchObject({
      level: 'observed',
      drivers: [
        { label: 'Penalties off the tee, per round', value: '0.8', n: 17 },
        { label: 'Penalties from the approach, per round', value: '0.3', n: 6 },
      ],
      reason: 'Twenty-one rounds is enough to trust an average this size',
    });
    // CR0: a player gets no likely cause at all; the coach's row keeps it (below, 'CR0').
    expect(by(PREVIEW_DIVE, 'in-slope').diagnosis).toBeNull();
    // No stated cause is no diagnosis, never an empty box.
    expect(by(PREVIEW_DIVE, 'in-brk').diagnosis).toBeNull();
    const blank: EvidenceInsight = { ...DIVE_SLOPE, evidence: { ...DIVE_SLOPE.evidence, diagnosis: { ...DIVE_SLOPE.evidence.diagnosis!, root_cause: '  ' } } };
    expect(deep(blank, FULL_INPUTS).diagnosis).toBeNull();
    // The generators' placeholder ("is off its benchmark, cause inferred from the aggregate") states no cause, so it is no diagnosis either.
    const placeholder: EvidenceInsight = {
      ...DIVE_SLOPE,
      evidence: {
        ...DIVE_SLOPE.evidence,
        diagnosis: { ...DIVE_SLOPE.evidence.diagnosis!, root_cause: 'Penalties per Round is off its benchmark. Likely cause inferred from the aggregate, not a measured shot sequence', confidence_reason: 'sample adequate' },
      },
    };
    expect(deep(placeholder, FULL_INPUTS).diagnosis).toBeNull();
    // Slice 2: a not-traced cause (a count-down or a data gap) is not a cause either; counted and likely keep their levels.
    const withCause = (state: string, causality: 'observed_sequence' | 'inferred_hypothesis'): EvidenceInsight => ({
      ...DIVE_SLOPE,
      evidence: {
        ...DIVE_SLOPE.evidence,
        cause: { state } as never,
        diagnosis: { ...DIVE_SLOPE.evidence.diagnosis!, root_cause: 'Not traced yet. Needs 10 missed first putts from 5–10 ft over 3 rounds; 6 so far over 2 rounds.', causality_level: causality },
      },
    });
    expect(deep(withCause('not_traced', 'inferred_hypothesis'), FULL_INPUTS).diagnosis).toBeNull();
    expect(deep(withCause('inferred_hypothesis', 'inferred_hypothesis'), FULL_INPUTS).diagnosis).toBeNull();
    expect(deep(withCause('observed_sequence', 'observed_sequence'), FULL_INPUTS).diagnosis?.level).toBe('observed');
  });

  it('what closing the gap is worth comes only from a cascade cause that has a number, and says what it is closed to: the team’s average, or the Tour when there was no team average to anchor on', () => {
    expect(by(PREVIEW_DIVE, 'in-pen').closes).toEqual({ strokes: '0.9', anchor: 'team' });
    expect(by(PREVIEW_DIVE, 'in-slope').closes).toBeNull();
    const cause = (over: object) => ({ ...DIVE_THEMES, themes: [{ ...DIVE_THEMES.themes[1]!, causes: [{ ...DIVE_THEMES.themes[1]!.causes[0]!, ...over }] }] }) as AssembledThemes;
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, themes: cause({ counterfactualSuppressed: true }) }).closes).toBeNull();
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, themes: cause({ strokesSavedPerRound: 0 }) }).closes).toBeNull();
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, themes: null }).closes).toBeNull();
    // No team average (no team, or a stat the team has no value for): the cascade carries the whole Tour gap, and the page says Tour.
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, themes: cause({ strokesSavedPerRound: 1.4, standingTeamAvgValue: null }) }).closes).toEqual({ strokes: '1.4', anchor: 'tour' });
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, themes: cause({ standingPlayerValue: null }) }).closes?.anchor).toBe('tour');
  });

  it('the rounds behind a read: the newest, newest first, of the total it names, with the true minus and a nine marked', () => {
    const r = by(PREVIEW_DIVE, 'in-slope').rounds;
    expect(r.total).toBe(14);
    expect(r.list).toHaveLength(DIVE_ROUNDS_SHOWN);
    expect(r.list[0]).toMatchObject({ id: 'rd-01', date: 'Sep 28', course: 'Oak Hollow', score: '74', toPar: '+2', nine: false, href: '/golf/dashboard/rounds/rd-01' });
    expect(r.list.map((x) => x.toPar)).toEqual(['+2', '+5', 'E', '+3', '−1', '+7', '+2', '+6']);
    expect(r.list[6]).toMatchObject({ nine: true, toPar: '+2', toPar18: 4 });
    // The strip is to par per 18 holes, oldest to newest.
    expect(r.strip).toEqual([6, 4, 7, -1, 3, 0, 5, 2]);
    expect(by(PREVIEW_DIVE, 'in-pen').rounds.total).toBe(21);
  });

  it('a round with no review screen yet has no link; a read that names no rounds lists none; the strip needs three rounds', () => {
    nav.rebuilt = false;
    expect(deep(DIVE_SLOPE, FULL_INPUTS).rounds.list.every((x) => x.href === null)).toBe(true);
    nav.rebuilt = true;
    expect(by(PREVIEW_DIVE, 'in-brk').rounds).toEqual({ total: 0, list: [], strip: [] });
    const two = new Map(DIVE_ROUND_ROWS.slice(0, 2).map((x) => [x.id, x]));
    const few = deep(DIVE_SLOPE, { ...FULL_INPUTS, rounds: two }).rounds;
    expect(few.list).toHaveLength(2);
    expect(few.strip).toEqual([]);
    expect(few.total).toBe(14);
  });

  it('a round that could not be read is left out, never drawn as a zero', () => {
    const missing = new Map(DIVE_ROUND_ROWS.filter((x) => x.id !== 'rd-02').map((x) => [x.id, x]));
    const list = deep(DIVE_SLOPE, { ...FULL_INPUTS, rounds: missing }).rounds.list;
    expect(list.map((x) => x.id)).not.toContain('rd-02');
    const noScore: DiveRoundRow = { ...DIVE_ROUND_ROWS[0]!, total_score: null, score_to_par: null };
    const row = deep(DIVE_SLOPE, { ...FULL_INPUTS, rounds: new Map([[noScore.id, noScore]]) }).rounds.list[0]!;
    expect(row).toMatchObject({ score: '—', toPar: null, toPar18: null });
  });

  it('only the newest ids a read names are asked for, and anything that is not an id is dropped', () => {
    const ids = Array.from({ length: 30 }, (_, i) => `r${i}`);
    expect(roundIdsToRead({ source_round_ids: ids })).toEqual(ids.slice(0, DIVE_ROUNDS_READ));
    expect(roundIdsToRead({ source_round_ids: ['a', 3 as unknown as string, 'b'] })).toEqual(['a', 'b']);
    expect(roundIdsToRead({})).toEqual([]);
    expect(roundIdsToRead(undefined)).toEqual([]);
  });

  it('the plan: the focus area or goal made from a read first, else one on the same stat (a live focus area before a finished one)', () => {
    expect(by(PREVIEW_DIVE, 'in-slope').plan).toEqual({ focus: { id: 'fa-1', title: 'Downhill putts inside 6 ft', word: 'Active', live: true, fromThis: true }, goal: null });
    expect(by(PREVIEW_DIVE, 'in-pen').plan).toEqual({
      focus: null,
      goal: { id: 'gl-1', title: 'Cut penalties to 0.8 a round', word: 'Active', line: 'Now 1.1, target 0.8, by Nov 15', fromThis: true },
    });
    expect(by(PREVIEW_DIVE, 'in-brk').plan).toEqual({ focus: null, goal: null });
    const onStat = (id: string, status: string, from: string | null) => ({ id, title: id, status, from_insight_id: from, target_metric: 'penalty_rate_per_round' });
    const plan = deep(DIVE_PENALTIES, { ...FULL_INPUTS, goals: [], focusAreas: [onStat('old', 'completed', null), onStat('live', 'paused', null)] }).plan;
    expect(plan.focus).toMatchObject({ id: 'live', live: true, fromThis: false });
    const own = deep(DIVE_PENALTIES, { ...FULL_INPUTS, goals: [], focusAreas: [onStat('live', 'active', null), onStat('mine', 'proposed', 'in-pen')] }).plan;
    expect(own.focus).toMatchObject({ id: 'mine', word: 'Proposed to you', fromThis: true });
    // A status the page has no word for is not drawn as a plan.
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, goals: [], focusAreas: [onStat('x', 'declined', 'in-pen')] }).plan.focus).toBeNull();
  });

  it('a goal on the same stat is shown by its own state; one from this read comes first; a finished goal is Achieved', () => {
    const goal = (over: Partial<Goal>): Goal => ({ ...DIVE_GOALS[0]!, origin_insight_id: null, ...over });
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, goals: [goal({ id: 'g2', state: 'achieved', title: 'Done' })] }).plan.goal).toMatchObject({ id: 'g2', word: 'Achieved', fromThis: false });
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, goals: [goal({ id: 'g2' }), goal({ id: 'g3', origin_insight_id: 'in-pen' })] }).plan.goal).toMatchObject({ id: 'g3', fromThis: true });
    expect(deep(DIVE_PENALTIES, { ...FULL_INPUTS, goals: [goal({ id: 'g4', state: 'abandoned' })] }).plan.goal).toBeNull();
  });

  it('the category reads: where the category stands, and with enough rounds which way it moves, in words', () => {
    const t = themesByCategory(DIVE_THEMES);
    expect(t.putting).toEqual({
      label: 'Putting',
      state: 'leak',
      sg: '−0.4',
      // +0.3 over five rounds against five is well inside its standard error (about 1.3 at putting's spread): no clear change (A1).
      trend: { word: 'No clear change', tone: 'plain', text: 'Putting: strokes gained averaged −0.3 a round over your last 5 rounds, against −0.6 over the 5 before', legs: { now: { sg: -0.31, rounds: 5 }, before: { sg: -0.62, rounds: 5 } } },
    });
    expect(t.course_management?.trend).toBeNull();
    // The word comes from the change against its standard error, never from the engine's fixed 0.15 cut.
    const node = (direction: 'improving' | 'declining' | 'steady', recentAvg: number, priorAvg: number): ThemeNode => ({
      ...DIVE_THEMES.themes[0]!,
      trend: { direction, recentAvg, priorAvg, delta: recentAvg - priorAvg, recentN: 5, priorN: 5 },
    });
    const word = (n: ThemeNode) => themesByCategory({ ...DIVE_THEMES, themes: [n] }).putting!.trend;
    expect(word(node('declining', 0.1, 0.3))).toMatchObject({ word: 'No clear change', tone: 'plain' });
    expect(word(node('improving', 1.5, -1.5))).toMatchObject({ word: 'Improving', tone: 'good' });
    expect(word(node('declining', -1.5, 1.5))).toMatchObject({ word: 'Slipping', tone: 'warn' });
    expect(word(node('steady', 0.1, 0.05))).toMatchObject({ word: 'No clear change', tone: 'plain' });
    // Each leg is judged against its own spread, not the total's (review of #2361): +3.0 on putting clears two of putting's errors
    // (about 1.3 each, the 2 SE rule of the stats and charts audit, CH-05), where against the total's (about 2.4) it would not.
    expect(word(node('improving', 1.0, -2.0))).toMatchObject({ word: 'Improving', tone: 'good' });
    expect(word(node('improving', 0.5, -1.0))).toMatchObject({ word: 'No clear change', tone: 'plain' });
    const tee = (recentAvg: number, priorAvg: number) =>
      themesByCategory({ ...DIVE_THEMES, themes: [{ ...node('improving', recentAvg, priorAvg), category: 'tee' }] }).tee!.trend;
    // Off the tee the spread is narrower still (1.3, an error of about 0.8): −2.0 is past two errors and slipping, −1.0 is not yet.
    expect(tee(-1.5, 0.5)).toMatchObject({ word: 'Slipping', tone: 'warn' });
    expect(tee(-0.5, 0.5)).toMatchObject({ word: 'No clear change', tone: 'plain' });
    expect(tee(0, 0.5)).toMatchObject({ word: 'No clear change', tone: 'plain' });
    expect(themesByCategory(null)).toEqual({});
  });

  it('the Board’s own card is inside: one insight reads the same on both pages', () => {
    for (const raw of [DIVE_SLOPE, DIVE_PENALTIES, DIVE_BIG, DIVE_BREAK]) {
      const own = by(PREVIEW_DIVE, raw.id).base;
      expect(own.title).toBe(toChInsight(raw, { viewer: { role: 'player' } }).title);
      expect(own.value).toBe(toChInsight(raw).value);
    }
  });
});

describe('the loader reads the signed-in player’s own deep dive, and says what it could not', () => {
  const seen: Array<{ table: string; filters: Array<[string, unknown[]]> }> = [];
  const note = (table: string, filters: Array<[string, unknown[]]>) => seen.push({ table, filters: filters.map(([k, a]) => [k, [...a]]) });
  const has = (filters: Array<[string, unknown[]]>, key: string, arg: string) => filters.some(([k, a]) => k === key && a[0] === arg);
  const feed = () => [DIVE_SLOPE, DIVE_PENALTIES, DIVE_BREAK, DIVE_BIG];
  const themes = () => ({ success: true, data: DIVE_THEMES });

  beforeEach(() => {
    seen.length = 0;
    delivery.insights.mockResolvedValue(feed());
    delivery.themes.mockResolvedValue(themes());
    standingRead.load.mockResolvedValue(new Map(STANDING_ROWS.map((r) => [r.metric_id, r])));
    goals.active.mockResolvedValue(DIVE_GOALS);
    goals.achieved.mockResolvedValue([]);
    tables.current = {
      golf_team_members: { data: { team_id: 't1', golf_teams: { gender: 'mens' } } },
      // The team's Tour values, which a comparison against the Tour is drawn from (and what makes a stat a strength).
      golf_pga_standards: { data: [{ metric_id: 'big_number_rate', pga_tour_value: 2 }, { metric_id: 'penalty_rate_per_round', pga_tour_value: 0.3 }] },
      golf_drills: { data: [] },
      golf_coach_insights: { data: [] },
      golf_insight_player_feedback: { data: [] },
      golf_player_focus_areas: (f) => {
        note('golf_player_focus_areas', f);
        // The loader's own read is scoped to the player; the Board's assigned-by-insight read is not, and sees nothing here.
        return { data: has(f, 'eq', 'player_id') ? DIVE_FOCUS : [] };
      },
      golf_rounds: (f) => {
        note('golf_rounds', f);
        if (has(f, 'in', 'id')) return { data: DIVE_ROUND_ROWS };
        return { data: [] };
      },
    };
  });

  it('ready: the delivery feed, the category reads and both goal reads for the player id it was given, and only that id', async () => {
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    expect(delivery.insights).toHaveBeenCalledWith('pl-jonah', { limit: 30, drawnLater: expect.any(Function), includeMore: true });
    // SC-01: the themes are graded on this season's strokes gained by category, read here and handed in (never the lifetime cache).
    expect(delivery.themes).toHaveBeenCalledWith('pl-jonah', { sg: expect.objectContaining({ tee: null, approach: null, short_game: null, putting: null }) });
    expect(goals.active).toHaveBeenCalledWith('pl-jonah');
    expect(goals.achieved).toHaveBeenCalledWith('pl-jonah');
    expect(out.status).toBe('ready');
    if (out.status !== 'ready') return;
    expect(out.data.list.map((i) => i.base.id)).toEqual(['in-slope', 'in-pen', 'in-brk', 'in-dbl']);
    expect(out.data.counts).toEqual({ insights: 4, needs: 3, working: 1, inPlan: 2 });
    expect(out.data).toMatchObject({ roundsFailed: false, plansFailed: false, themesFailed: false });
    expect(by(out.data, 'in-slope').rounds.list).toHaveLength(8);
    expect(by(out.data, 'in-slope').plan.focus?.title).toBe('Downhill putts inside 6 ft');
    expect(by(out.data, 'in-pen').closes).toEqual({ strokes: '0.9', anchor: 'team' });
    expect(out.data.tour).toBe('Tour');
    expect(logServer).not.toHaveBeenCalled();
    // The board's strokes are the same four figures Standing's ladder draws for this player.
    expect(standingRead.load).toHaveBeenCalledWith('pl-jonah');
    expect(out.data.game).toMatchObject({ window: 'all_time' });
    expect(out.data.game && out.data.game !== 'failed' ? out.data.game.rows.map((r) => r.strokes) : null).toEqual(['−0.4', '−0.9', '−0.2', '−0.6']);
  });

  it('the strokes failing leaves the reads standing and is logged; anyone else’s rows draw nothing', async () => {
    standingRead.load.mockRejectedValue(new Error('boom'));
    const failed = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    expect(failed).toMatchObject({ status: 'ready', data: { game: 'failed' } });
    expect(logServer).toHaveBeenCalled();
    standingRead.load.mockResolvedValue(new Map(STANDING_ROWS.map((r) => [r.metric_id, { ...r, player_id: 'pl-other' }])));
    const other = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    expect(other.status === 'ready' && other.data.game).toBeUndefined();
  });

  it('the rounds behind the reads are read through the session’s client: this player’s, completed, not a test round, at most a dozen ids per read', async () => {
    await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    const behind = seen.filter((s) => s.table === 'golf_rounds' && has(s.filters, 'in', 'id'));
    expect(behind).toHaveLength(1);
    const f = behind[0]!.filters;
    expect(f.find(([k, a]) => k === 'eq' && a[0] === 'player_id')?.[1][1]).toBe('pl-jonah');
    expect(f.find(([k, a]) => k === 'eq' && a[0] === 'is_test')?.[1][1]).toBe(false);
    expect(f.find(([k, a]) => k === 'eq' && a[0] === 'status')?.[1][1]).toBe('completed');
    const asked = f.find(([k, a]) => k === 'in' && a[0] === 'id')![1][1] as string[];
    expect(asked.length).toBeGreaterThan(0);
    // 14 + 21 + 21 ids are named across the reads; no more than the newest twelve of each are asked for.
    expect(asked.length).toBeLessThanOrEqual(DIVE_ROUNDS_READ * 3);
    expect(asked).not.toContain('rd-13');
  });

  it('nothing from anywhere else is drawn: a goal that is another player’s, or a focus area read for anyone else, is never shown', async () => {
    goals.active.mockResolvedValue([...DIVE_GOALS, { ...DIVE_GOALS[0]!, id: 'gl-other', player_id: 'pl-someone-else', origin_insight_id: 'in-slope', title: 'Someone else’s goal' }]);
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (out.status !== 'ready') throw new Error('not ready');
    expect(JSON.stringify(out.data)).not.toContain('Someone else');
    expect(by(out.data, 'in-slope').plan.goal).toBeNull();
    // Every read that is scoped by id is scoped by this player's, and no other id was ever put in a filter.
    expect(JSON.stringify(seen)).not.toContain('pl-someone-else');
    expect(seen.filter((s) => s.table === 'golf_player_focus_areas' && has(s.filters, 'eq', 'player_id')).every((s) => s.filters.some(([k, a]) => k === 'eq' && a[0] === 'player_id' && a[1] === 'pl-jonah'))).toBe(true);
  });

  it('chs-38 the rounds a read’s example holes are on are read with the rounds behind the reads, and a hole on a round this player does not have is left out', async () => {
    delivery.insights.mockResolvedValue([DIVE_SLOPE, DIVE_PENALTIES_HOLES, DIVE_BREAK, DIVE_BIG]);
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (out.status !== 'ready') throw new Error('not ready');
    const behind = seen.filter((x) => x.table === 'golf_rounds' && has(x.filters, 'in', 'id'));
    expect(behind).toHaveLength(1);
    expect(behind[0]!.filters.find(([k, a]) => k === 'in' && a[0] === 'id')![1][1]).toContain('rd-gone');
    expect(by(out.data, 'in-pen').where?.holes.map((h) => `${h.date} ${h.course} ${h.hole}`)).toEqual(['Sep 28 Oak Hollow 7', 'Sep 14 Pine Ridge 12', 'Aug 31 Lakeshore 3', 'Aug 10 Pine Ridge 16']);
    expect(by(out.data, 'in-slope').where).toBeNull();
  });

  it('a women’s team is read against the LPGA Tour, by name, and a player with no team against the Tour', async () => {
    tables.current = { ...tables.current, golf_team_members: { data: { team_id: 't1', golf_teams: { gender: 'womens' } } } };
    const women = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (women.status !== 'ready') throw new Error('not ready');
    expect(women.data.tour).toBe('LPGA Tour');
    tables.current = { ...tables.current, golf_team_members: { data: null } };
    const none = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (none.status !== 'ready') throw new Error('not ready');
    expect(none.data.tour).toBe('Tour');
  });

  it('CH13-21 only the reads the page draws count as shown: a Cleared read is not one of them', async () => {
    const cleared = ENGINE_CLEARED('pl-jonah');
    delivery.insights.mockResolvedValue([DIVE_SLOPE, cleared, puttBalanced('pl-jonah')]);
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (out.status !== 'ready') throw new Error('not ready');
    expect(out.data.list.map((i) => i.base.id)).toEqual(['in-slope']);
    // chs-35: the cleared read is filed under its area, with the day the recheck cleared it and the rest of its line.
    expect(out.data.cleared).toEqual([{ id: cleared.id, area: 'putting', title: '4–6 ft putts', word: 'Cleared Oct 12', line: expect.stringMatching(/^22 of your last 29 \(76%\)\./), at: '2026-10-12T03:00:00Z' }]);
    const later = delivery.insights.mock.calls.at(-1)![1]!.drawnLater as (rows: EvidenceInsight[]) => Promise<readonly string[]>;
    await expect(later([])).resolves.toEqual(['in-slope']);
  });

  it('CH13-21 a page with nothing drawn, or one that failed, counts nothing as shown', async () => {
    delivery.insights.mockResolvedValue([puttBalanced('pl-jonah')]);
    await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    await expect(delivery.insights.mock.calls.at(-1)![1]!.drawnLater([])).resolves.toEqual([]);
  });

  it('a card that states no finding is not drawn, as on the Board', async () => {
    delivery.insights.mockResolvedValue([DIVE_SLOPE, puttBalanced('pl-jonah')]);
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (out.status !== 'ready') throw new Error('not ready');
    expect(out.data.list.map((i) => i.base.id)).toEqual(['in-slope']);
  });

  it('CH-13280 a feed that throws is the failed state, logged through chLogServer, never the first run', async () => {
    delivery.insights.mockRejectedValue(new Error('feed down'));
    expect(await loadPlayerDeepDive({ playerId: 'pl-jonah' })).toEqual({ status: 'failed' });
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'dive.feed', expect.any(Error), 'coachhelm');
  });

  it('CH-13280 an empty feed while undismissed insights are on file is a failed read, not an empty one', async () => {
    delivery.insights.mockResolvedValue([]);
    tables.current = { ...tables.current, golf_coach_insights: { data: [{ ...rawRow(DIVE_SLOPE) }] }, golf_insight_player_feedback: { data: [] } };
    expect(await loadPlayerDeepDive({ playerId: 'pl-jonah' })).toEqual({ status: 'failed' });
  });

  it('an empty feed where every insight was dismissed, or there are none, is the first-run page with the countable-round count', async () => {
    delivery.insights.mockResolvedValue([]);
    const countable = { id: 'r1', total_score: 74, front_nine: 37, back_nine: 37, holes_played: 18, total_putts: 31 };
    tables.current = { ...tables.current, golf_rounds: { data: [countable, { ...countable, id: 'r2' }] }, golf_coach_insights: { data: [] } };
    const none = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    expect(none).toMatchObject({ status: 'ready', data: { list: [], rounds: 2 } });
    tables.current = { ...tables.current, golf_coach_insights: { data: [rawRow(DIVE_SLOPE)] }, golf_insight_player_feedback: { data: [{ insight_id: 'in-slope', rating: 'dismissed', created_at: '2026-09-30T00:00:00Z' }] } };
    expect(await loadPlayerDeepDive({ playerId: 'pl-jonah' })).toMatchObject({ status: 'ready', data: { list: [] } });
  });

  it('CH-13281 rounds that did not load are their own flag: the reads still draw, they still name their rounds, and it is logged', async () => {
    tables.current = { ...tables.current, golf_rounds: (f) => (has(f, 'in', 'id') ? { error: { message: 'boom' } } : { data: [] }) };
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (out.status !== 'ready') throw new Error('not ready');
    expect(out.data).toMatchObject({ roundsFailed: true, plansFailed: false, themesFailed: false });
    expect(out.data.list).toHaveLength(4);
    expect(by(out.data, 'in-slope').rounds).toMatchObject({ total: 14, list: [], strip: [] });
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'dive.rounds', expect.objectContaining({ message: 'boom' }), 'coachhelm');
  });

  it('CH-13282 focus areas or goals that did not load are their own flag, never "not part of a plan"', async () => {
    tables.current = { ...tables.current, golf_player_focus_areas: (f) => (has(f, 'eq', 'player_id') ? { error: { message: 'boom' } } : { data: [] }) };
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (out.status !== 'ready') throw new Error('not ready');
    expect(out.data).toMatchObject({ plansFailed: true, roundsFailed: false });
    expect(out.data.counts.inPlan).toBe(0);
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'dive.plans', expect.objectContaining({ message: 'boom' }), 'coachhelm');

    logServer.mockClear();
    tables.current = { ...tables.current, golf_player_focus_areas: (f) => ({ data: has(f, 'eq', 'player_id') ? DIVE_FOCUS : [] }) };
    goals.active.mockRejectedValue(new Error('goals down'));
    const again = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (again.status !== 'ready') throw new Error('not ready');
    expect(again.data.plansFailed).toBe(true);
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'dive.plans', expect.any(Error), 'coachhelm');
  });

  it('CH-13283 category reads that did not load (success false, or a throw) are their own flag; no trend is invented and no gain is claimed', async () => {
    delivery.themes.mockResolvedValue({ success: false, error: 'nope' });
    const out = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (out.status !== 'ready') throw new Error('not ready');
    expect(out.data).toMatchObject({ themesFailed: true, themes: {}, roundsFailed: false });
    expect(by(out.data, 'in-pen').closes).toBeNull();
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'dive.themes', 'nope', 'coachhelm');

    logServer.mockClear();
    delivery.themes.mockRejectedValue(new Error('themes down'));
    const thrown = await loadPlayerDeepDive({ playerId: 'pl-jonah' });
    if (thrown.status !== 'ready') throw new Error('not ready');
    expect(thrown.data.themesFailed).toBe(true);
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'dive.themes', expect.any(Error), 'coachhelm');
  });

  it('anything else that throws is the failed state, logged', async () => {
    tables.current = {
      ...tables.current,
      golf_team_members: () => {
        throw new Error('boom');
      },
    };
    expect(await loadPlayerDeepDive({ playerId: 'pl-jonah' })).toEqual({ status: 'failed' });
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'dive', expect.any(Error), 'coachhelm');
  });
});

/** The stored row a `golf_coach_insights` read returns for an insight (what `loadVisible` maps). */
function rawRow(i: EvidenceInsight) {
  return {
    id: i.id,
    player_id: i.player_id,
    category: i.category,
    insight_type: i.insight_type,
    title: i.title,
    content: i.content,
    signature: i.signature,
    evidence: i.evidence,
    metadata: i.metadata,
    lifecycle_state: i.lifecycle_state,
    status: i.status,
    priority: i.priority,
    acknowledged_at: i.acknowledged_at,
    resolved_at: i.resolved_at,
    created_at: i.created_at,
    updated_at: i.updated_at,
  };
}

describe('the Deep dive screen', () => {
  const show = (load = diveLoad(PREVIEW_DIVE), initialId: string | null = null) => render(wrap(<DeepDive load={load} initialId={initialId} />));
  const article = () => screen.getByRole('article');
  const rail = () => screen.getByRole('navigation', { name: 'Your insights' });
  const worth = () => article().querySelector('.ch-hd-worth')!.textContent;
  /** One of the read's four lines, by its label. */
  const line = (k: 'What' | 'Why' | 'Next' | 'When') => within(article()).getByText(k, { selector: '.ch-hd-read dt' }).nextElementSibling as HTMLElement;

  it('CH-13890 the page is labelled by CoachHelm; the summary, each area of the ledger and each part of the read are labelled regions; the read is an article named by its title', () => {
    show();
    expect(screen.getByRole('main').getAttribute('aria-labelledby')).toBe('ch-hl-title');
    expect(screen.getByRole('region', { name: /CoachHelm has 4 reads on your game/ })).toBeTruthy();
    expect(within(rail()).getByRole('region', { name: 'Putting' })).toBeTruthy();
    expect(within(rail()).getByRole('region', { name: 'Course and scoring' })).toBeTruthy();
    expect(screen.getByRole('article', { name: /^Downhill putts from 4–6\sft: a real penalty$/ })).toBeTruthy();
    for (const part of ['What was measured', 'How it has moved', 'The rounds behind it', 'Why CoachHelm thinks so', 'Where this goes']) {
      expect(within(article()).getByRole('region', { name: part })).toBeTruthy();
    }
    expect(code('CH-13890')).not.toBeNull();
  });

  it('chs-35 the summary is one sentence: how many reads, and how many are in a plan; no count tiles', () => {
    show();
    const hero = screen.getByRole('region', { name: /CoachHelm has 4 reads on your game/ });
    expect(within(hero).getByRole('heading').textContent).toBe('CoachHelm has 4 reads on your game, 2 of them in your plan.');
    expect(hero.querySelector('dl')).toBeNull();
    expect(within(hero).queryByText('Needs work')).toBeNull();
  });

  it('the board draws Standing’s own strokes for each part, with its reads; a part with reads opens its first, one with none is not a key', async () => {
    show();
    const parts = within(screen.getByRole('list', { name: 'Reads by part of the game' })).getAllByRole('listitem');
    expect(parts.map((p) => p.querySelector('.ch-hd-game__l')!.textContent)).toEqual(['Off the tee', 'Approach', 'Around the green', 'Putting', 'Course and scoring']);
    expect(parts.slice(0, 4).map((p) => p.querySelector('b')!.textContent)).toEqual(PREVIEW_STANDING.ladder.rows.map((r) => r.strokes));
    expect(parts.map((p) => within(p).queryAllByRole('button').length)).toEqual([0, 0, 0, 1, 1]);
    await userEvent.click(within(parts[4]!).getByRole('button'));
    expect(article().getAttribute('aria-labelledby')).toBe('in-pen-t');
  });

  it('the board without strokes: a failed read says so and keeps the reads; no figure draws no chart', () => {
    show(diveLoad({ ...PREVIEW_DIVE, game: 'failed' }));
    expect(screen.getByText('The strokes behind each part didn’t load. The reads are all here.')).toBeTruthy();
    expect(document.querySelector('.ch-hd-game__c')).toBeNull();
    cleanup();
    show(diveLoad({ ...PREVIEW_DIVE, game: undefined }));
    expect(document.querySelector('.ch-hd-game__c')).toBeNull();
    expect(screen.queryByText(/Strokes a round against/)).toBeNull();
  });

  it('each read says the Tour’s figure beside its own, and a read with no Tour figure draws no bar', () => {
    show();
    const rows = within(rail()).getAllByRole('button');
    const withTour = rows.filter((r) => r.querySelector('.ch-hd-it__m'));
    expect(withTour.length).toBeLessThan(rows.length);
    for (const r of withTour) expect(r.querySelector('.ch-hd-it__m')!.textContent).toMatch(/^Tour \S/);
  });

  it('the game lately: each part’s newest rounds against the ones before, in play order, placed on one scale; no trend draws no card', () => {
    const t = (now: number, before: number, rounds = 5) => ({ label: 'x', state: 'thin' as const, sg: null, trend: { word: 'No clear change' as const, tone: 'plain' as const, text: '', legs: { now: { sg: now, rounds }, before: { sg: before, rounds } } } });
    const x = diveLately({ putting: t(-2, 1), tee: t(0.5, -1) })!;
    expect(x.rows.map((r) => [r.label, r.now, r.before])).toEqual([
      ['Off the tee', '+0.5', '−1.0'],
      ['Putting', '−2.0', '+1.0'],
    ]);
    expect(x.zeroAt).toBeCloseTo((2 / 3) * 100);
    expect(x.rows[1]!.nowAt).toBe(0);
    expect(x.rows[1]!.beforeAt).toBe(100);
    expect(x.rounds).toEqual({ now: 5, before: 5 });
    // Windows of different lengths are never given one number.
    expect(diveLately({ putting: t(-2, 1, 5), tee: t(0.5, -1, 3) })!.rounds).toBeNull();
    expect(diveLately({ tee: { label: 'x', state: 'thin', sg: null, trend: null } })).toBeNull();
  });

  it('CTL-P013-389 the plan card holds each live focus area and goal once, and a row opens the read it came from', async () => {
    show();
    const plans = divePlans(PREVIEW_DIVE.list);
    expect(new Set(plans.map((p) => p.key)).size).toBe(plans.length);
    const rows = [...document.querySelectorAll<HTMLElement>('[data-ctl="CTL-P013-389"]')];
    expect(rows).toHaveLength(plans.length);
    const at = plans.findIndex((p) => p.read !== PREVIEW_DIVE.list[0]!.base.id);
    await userEvent.click(rows[at]!);
    expect(article().getAttribute('aria-labelledby')).toBe(`${plans[at]!.read}-t`);
    cleanup();
    // Plans that did not load are not called a plan, and not called none.
    show(diveLoad({ ...PREVIEW_DIVE, plansFailed: true }));
    expect(document.querySelector('[data-ctl="CTL-P013-389"]')).toBeNull();
  });

  it('CTL-P013-390 a short list adds what closing each gap is worth: the largest first, each naming what it is closed to', async () => {
    const sized = (id: string, value: string, extra: Partial<ChDeepInsight>): ChDeepInsight => {
      const i = by(PREVIEW_DIVE, 'in-pen');
      return { ...i, ...extra, base: { ...i.base, id, title: id, kind: 'finding' }, read: { ...i.read, what: { ...i.read.what, strokes: { value, anchor: null } } } };
    };
    const list = [sized('small', '0.2', { sizedOn: 'tour' }), sized('big', '0.8', { sizedOn: 'teammates' }), sized('unnamed', '0.9', { sizedOn: undefined })];
    // A figure that can't say what it is measured against is left out.
    expect(diveWorth(list).map((r) => [r.id, r.strokes, Math.round(r.pct)])).toEqual([
      ['big', '0.8', 100],
      ['small', '0.2', 25],
    ]);
    show(diveLoad(diveOf(list)));
    const rows = [...document.querySelectorAll<HTMLElement>('[data-ctl="CTL-P013-390"]')];
    expect(rows.map((r) => r.querySelector('.ch-num')!.textContent)).toEqual([expect.stringMatching(/^0\.8 to .*team/), expect.stringMatching(/^0\.2 to the Tour/)]);
    await userEvent.click(rows[1]!);
    expect(article().getAttribute('aria-labelledby')).toBe('small-t');
    cleanup();
    show(diveLoad(PREVIEW_DIVE_MANY));
    expect(document.querySelector('.is-short')).toBeNull();
    expect(document.querySelector('[data-ctl="CTL-P013-390"]')).toBeNull();
  });

  it('chs-35 the ledger: areas in the order a hole is played, each read with its title, its stance and firmness words, and its number', () => {
    show();
    const areas = within(rail()).getAllByRole('region');
    expect(areas.map((a) => a.querySelector('h3')!.textContent)).toEqual(['Putting', 'Course and scoring']);
    const putting = within(areas[0]!).getAllByRole('button');
    expect(putting.map((r) => r.querySelector('b')!.textContent)).toEqual(['Downhill putts from 4–6\u00a0ft: a real penalty', 'Putting break: under-reading left-to-right (10–20\u00a0ft)']);
    expect(putting[0]!.querySelector('em')!.textContent).toBe(`Worth closing · ${by(PREVIEW_DIVE, 'in-slope').firmness}`);
    const scoring = within(areas[1]!).getAllByRole('button');
    // Within an area, CoachHelm's own order: what needs work first, then what is working.
    expect(scoring.map((r) => r.querySelector('em > span')!.textContent)).toEqual(['Priority', 'Working']);
    // The number, and what it counts beneath it: a points gap is a gap, not a rate.
    expect(putting[0]!.querySelector('.ch-hd-it__v')!.textContent).toBe('23 pts gap');
    expect([...putting, ...scoring].map((r) => r.querySelector('.ch-hd-it__v small')?.textContent ?? null)).toEqual(['gap', 'made', 'a round', 'of holes']);
    expect(rail().textContent).not.toMatch(/recent/i);
  });

  it('the first read is showing, and marked current in the list', () => {
    show();
    expect(article().getAttribute('aria-labelledby')).toBe('in-slope-t');
    const current = within(rail()).getAllByRole('button').filter((b) => b.getAttribute('aria-current') === 'true');
    expect(current).toHaveLength(1);
    expect(current[0]!.textContent).toContain('Downhill putts');
  });

  it('CH-13780 choosing another read shows it in full, marks it current, silently (a pick is navigation); nothing is read again', async () => {
    show();
    await userEvent.click(within(rail()).getByRole('button', { name: /Penalty strokes/ }));
    expect(screen.getByRole('article', { name: 'Penalty strokes: 1.1 per round' })).toBeTruthy();
    expect(within(rail()).getByRole('button', { name: /Penalty strokes/ }).getAttribute('aria-current')).toBe('true');
    expect(within(rail()).getByRole('button', { name: /Downhill putts/ }).getAttribute('aria-current')).toBeNull();
    expect(hapticSpy).not.toHaveBeenCalledWith('select');
    expect(router.refresh).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });

  it('GAP-H-17 on a desk, choosing a read moves focus to its title (the detail of the split view), and the first draw takes no focus', async () => {
    show();
    expect(document.activeElement?.tagName).not.toBe('H2');
    await userEvent.click(within(rail()).getByRole('button', { name: /Penalty strokes/ }));
    const read = screen.getByRole('article', { name: 'Penalty strokes: 1.1 per round' });
    const title = within(read).getByRole('heading', { level: 2 });
    expect(title).toHaveFocus();
    expect(title.getAttribute('tabindex')).toBe('-1');
  });

  it('what was measured: the number, the metric, the dates, the evidence the Board draws, and the sample with its confidence word', () => {
    show();
    const part = within(article()).getByRole('region', { name: 'What was measured' });
    expect(part.querySelector('.ch-hd-meas__v b')!.textContent).toBe('23 pts');
    expect(within(part).getByText('Make rate, downhill vs level, same distance')).toBeTruthy();
    expect(within(part).getByText('Jul 5 to Oct 1')).toBeTruthy();
    // The Board's own evidence: the two make rates, the sample, the window and the confidence word.
    expect(within(part).getByText('58%')).toBeTruthy();
    expect(within(part).getByText('81%')).toBeTruthy();
    expect(within(part).getByText('75 putts')).toBeTruthy();
    expect(within(part).getByText('Solid read')).toBeTruthy();
  });

  it('the read in four lines heads the read: What, Why, Next and When, in that order, under the title', () => {
    show();
    const lines = article().querySelector('.ch-hd-dos__h dl.ch-hd-read')!;
    expect([...lines.querySelectorAll('dt')].map((t) => t.textContent)).toEqual(['What', 'Why', 'Next', 'When']);
    expect(line('What').textContent).toBe('Make rate, downhill vs level, same distance: 23 pts gap (75 putts). Compared with no downhill penalty (your level putts 81%, downhill 58%). Solid read.');
    // An inferred cause is never the player's (supercharge open question 3, "hide").
    expect(line('Why').textContent).toBe('The rounds don’t show why yet.');
    expect(line('Next').textContent).toMatch(/^Downhill ladder · 12 min · intermediate Rehearse a downhill-only ladder: start 2\sft below the hole/);
    expect(line('When').textContent).toBe('Through Sep 28.');
    // The generator's first sentence is not said twice: the What line says it in numbers, and the write-up keeps it whole.
    expect(article().querySelector('.ch-hd-dos__h .ch-hl-lede')).toBeNull();
    expect(within(article()).getByRole('region', { name: 'Why CoachHelm thinks so' }).textContent).toContain('From 4–6 ft, you’re making 58% of downhill putts vs 81% of level putts');
  });

  it('Why: a read that states no cause is not traced yet, and Next says no drill is assigned rather than drawing the placeholder', async () => {
    show(diveLoad(PREVIEW_DIVE), 'in-brk');
    expect(line('Why').textContent).toBe('The rounds don’t show why yet.');
    expect(line('Why').querySelector('[data-ch-code="CH-13982"]')).toBeNull();
    expect(line('Next').textContent).toBe('No drill assigned.');
    expect(line('When').textContent).toBe('—');
    expect(article().textContent).not.toMatch(/in the next practice block|0\.0+ strokes/);
  });

  it('a gap worth closing is said in strokes a round, to the team’s average, never as strokes being lost', async () => {
    show(diveLoad(PREVIEW_DIVE), 'in-pen');
    expect(worth()).toBe('0.9 strokes a round, closing the gap to your team’s average');
    // Said once: its own plate under the title carries it, not the What line or the measured part as well.
    expect(article().textContent!.split('strokes a round').length - 1).toBe(1);
    expect(article().textContent).not.toMatch(/\blosing\b|\bloses?\b/i);
  });

  it('with no team average to anchor on, the gap is said to the Tour (the LPGA Tour for a women’s team), never to a team', () => {
    const onTour = (tour: 'Tour' | 'LPGA Tour') => {
      const themes = { ...DIVE_THEMES, themes: [{ ...DIVE_THEMES.themes[1]!, causes: [{ ...DIVE_THEMES.themes[1]!.causes[0]!, strokesSavedPerRound: 1.4, standingTeamAvgValue: null }] }] } as AssembledThemes;
      return diveLoad(diveOf([deep(DIVE_PENALTIES, { ...FULL_INPUTS, themes })], { tour }));
    };
    show(onTour('Tour'));
    expect(worth()).toBe('1.4 strokes a round, closing the gap to the Tour');
    cleanup();
    show(onTour('LPGA Tour'));
    expect(worth()).toBe('1.4 strokes a round, closing the gap to the LPGA Tour');
    expect(article().textContent).not.toMatch(/your team’s average/);
  });

  it('a read sized on teammates or on the player’s own shots is never called a gap to the Tour', () => {
    const on = (comparison_source: string) => {
      const themes = { ...DIVE_THEMES, themes: [{ ...DIVE_THEMES.themes[1]!, causes: [{ ...DIVE_THEMES.themes[1]!.causes[0]!, strokesSavedPerRound: 0.6, standingTeamAvgValue: null }] }] } as AssembledThemes;
      const raw = { ...DIVE_PENALTIES, evidence: { ...DIVE_PENALTIES.evidence, comparison_source } } as typeof DIVE_PENALTIES;
      return diveLoad(diveOf([deep(raw, { ...FULL_INPUTS, themes })], { tour: 'Tour' }));
    };
    show(on('team_avg'));
    expect(worth()).toBe('0.6 strokes a round, closing the gap to your teammates');
    cleanup();
    show(on('your_baseline'));
    expect(worth()).toBe('0.6 strokes a round, closing the gap within your own game');
    cleanup();
    show(on('pga_baseline'));
    expect(worth()).toBe('0.6 strokes a round, closing the gap to the Tour');
  });

  it('how it has moved: since it was first seen, the category’s trend in words, and the scores in the rounds below', () => {
    show();
    const part = within(article()).getByRole('region', { name: 'How it has moved' });
    expect(part.textContent).toContain('From 31% to 23%, down 8 pts');
    expect(part.textContent).toContain('No clear change');
    expect(part.textContent).toContain('Putting: strokes gained averaged −0.3 a round over your last 5 rounds, against −0.6 over the 5 before');
    expect(part.textContent).toContain('+6 to +2');
    // The columns are one picture with its figures in words; the marks inside are not read one by one.
    const chart = within(part).getByRole('img', { name: /^To par per 18 holes, oldest to newest:/ });
    expect(chart.querySelector('ol')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('the result of a read that was worked on is said with the day it was measured', () => {
    show(diveLoad(PREVIEW_DIVE), 'in-dbl');
    expect(within(article()).getByRole('region', { name: 'How it has moved' }).textContent).toContain('ResultImproved · measured Sep 28');
  });

  it('CH-13383 a read with no movement, outcome, category trend or strip says there is no trend yet, in place', () => {
    show(diveLoad(PREVIEW_DIVE_YOUNG), 'in-brk');
    expect(code('CH-13383')!.textContent).toMatch(/^No trend yet/);
    expect(code('CH-13283')).toBeNull();
  });

  it('the rounds behind it: the newest of the total, each with its date, course, score and to par, and a link to its review', () => {
    show();
    const part = within(article()).getByRole('region', { name: 'The rounds behind it' });
    expect(part.textContent).toContain('Newest 8 of 14');
    const rows = within(part).getAllByRole('listitem');
    expect(rows).toHaveLength(8);
    expect(rows[0]!.textContent).toContain('Sep 28');
    expect(rows[0]!.textContent).toContain('Oak Hollow');
    expect(rows[0]!.textContent).toContain('74');
    expect(rows[0]!.textContent).toContain('+2');
    expect(rows[4]!.querySelector('.ch-hd-r__p')!.className).toContain('is-under');
    expect(rows[2]!.querySelector('.ch-hd-r__p')!.className).toContain('is-even');
    expect(rows[6]!.textContent).toContain('9 holes');
    const link = within(part).getByRole('link', { name: 'Review the round on Sep 28 at Oak Hollow' });
    expect(link.getAttribute('href')).toBe('/golf/dashboard/rounds/rd-01');
  });

  it('while a round’s review is not rebuilt the rounds are listed without links (the loader decides, from the same navigation the shell uses)', () => {
    nav.rebuilt = false;
    show(diveLoad(diveOf([deep(DIVE_SLOPE, FULL_INPUTS)])));
    const part = within(article()).getByRole('region', { name: 'The rounds behind it' });
    expect(within(part).getAllByRole('listitem')).toHaveLength(8);
    expect(within(part).queryByRole('link')).toBeNull();
  });

  it('CH-13382 a read that names no rounds says so in place, and says it uses stats over a window', () => {
    show(diveLoad(PREVIEW_DIVE), 'in-brk');
    expect(code('CH-13382')!.textContent).toMatch(/does not name the rounds it was made from/);
    expect(within(article()).queryByRole('list', { name: /rounds/i })).toBeNull();
    expect(code('CH-13281')).toBeNull();
  });

  it('CH-13382 a read that names rounds none of which can be listed says so, with the count it names', () => {
    const none: ChDeepInsight = { ...by(PREVIEW_DIVE, 'in-slope'), rounds: { total: 14, list: [], strip: [] } };
    show(diveLoad({ ...PREVIEW_DIVE, list: [none] }));
    expect(code('CH-13382')!.textContent).toMatch(/made from 14 rounds, but none of them can be listed here/);
  });

  it('CH-13982 why: a hypothesis is never shown to the player (no cause, no "Likely, not measured"); a seen cause is "Measured in your shots"; the drivers carry their counts, then the full write-up', async () => {
    show();
    const part = within(article()).getByRole('region', { name: 'Why CoachHelm thinks so' });
    // The owner's decided default (supercharge open question 3, "hide"): the player's Why line is not traced yet.
    expect(code('CH-13982')).toBeNull();
    expect(article().textContent).not.toContain('Likely, not measured');
    expect(line('Why').textContent).toBe('The rounds don’t show why yet.');
    expect(part.textContent).not.toContain('pace-control pattern rather than a green-reading one: the gap shows up inside 6 ft and not beyond it, where line matters more than speed (');
    // Nor in the full write-up: the generator's own sentence guessing that cause is left out for the player.
    expect(article().textContent).not.toMatch(/pace-control/);
    // CR0: nor the two arms that make the guess, their counts or the reason for trusting it.
    expect(part.textContent).not.toContain('Downhill make rate, 4-6 ft');
    expect(part.textContent).not.toContain('Level make rate, 4-6 ft');
    expect(part.textContent).not.toMatch(/\d+ counted/);
    expect(part.textContent).not.toContain('Both groups have enough putts to compare');
    await userEvent.click(within(rail()).getByRole('button', { name: /Penalty strokes/ }));
    expect(code('CH-13982')!.textContent).toBe('Measured in your shots');
    expect(line('Why').contains(code('CH-13982'))).toBe(true);
    expect(line('Why').textContent).toContain('Most of them come off the tee with the driver');
    const seen = within(article()).getByRole('region', { name: 'Why CoachHelm thinks so' });
    expect(seen.textContent).toContain('17 counted');
    expect(within(seen).getByText('The full write-up')).toBeTruthy();
  });

  it('the generators’ stock confidence reason ("sample adequate") is not drawn; the drivers it counted still are', () => {
    const stock: EvidenceInsight = { ...DIVE_PENALTIES, evidence: { ...DIVE_PENALTIES.evidence, diagnosis: { ...DIVE_PENALTIES.evidence.diagnosis!, confidence_reason: 'sample adequate' } } };
    show(diveLoad({ ...PREVIEW_DIVE, list: [deep(stock, FULL_INPUTS)] }));
    const part = within(article()).getByRole('region', { name: 'Why CoachHelm thinks so' });
    expect(part.textContent).not.toMatch(/sample adequate/i);
    expect(part.textContent).toContain('17 counted');
  });

  it('this week’s drill is the Board’s own, on the read’s Next line and nowhere else; the row’s own action stands in when there is no drill', async () => {
    show();
    expect(within(line('Next')).getByText('Downhill ladder')).toBeTruthy();
    expect(within(article()).getAllByText('Downhill ladder')).toHaveLength(1);
    // The Next line is the drill: there is no separate "This week" block repeating it.
    expect(within(article()).queryByText('This week')).toBeNull();
    await userEvent.click(within(rail()).getByRole('button', { name: /Penalty strokes/ }));
    expect(line('Next').textContent).toBe('Play to the wide side off the tee.');
    await userEvent.click(within(rail()).getByRole('button', { name: /Putting break/ }));
    expect(line('Next').textContent).toBe('No drill assigned.');
  });

  it('where this goes: the focus area or goal it belongs to, in its state, linking to Development', () => {
    show();
    const part = within(article()).getByRole('region', { name: 'Where this goes' });
    expect(part.textContent).toContain('Focus area made from this');
    expect(part.textContent).toContain('Downhill putts inside 6 ft');
    expect(part.textContent).toContain('Active');
    expect(within(part).getByRole('link', { name: /Downhill putts inside 6 ft/ }).getAttribute('href')).toBe('/golf/dashboard/stats?tab=dev');
  });

  it('a goal is shown with where it stands', async () => {
    show(diveLoad(PREVIEW_DIVE), 'in-pen');
    const part = within(article()).getByRole('region', { name: 'Where this goes' });
    expect(part.textContent).toContain('Goal made from this');
    expect(part.textContent).toContain('Cut penalties to 0.8 a round');
    expect(part.textContent).toContain('Now 1.1, target 0.8, by Nov 15');
  });

  it('CH-13384 a read in no plan says so, and offers Development while that screen is rebuilt, and no link when it is not', () => {
    show(diveLoad(PREVIEW_DIVE), 'in-brk');
    expect(code('CH-13384')!.textContent).toMatch(/not part of a focus area or a goal yet/);
    expect(within(code('CH-13384') as HTMLElement).getByRole('link', { name: /Open Development/ }).getAttribute('href')).toBe('/golf/dashboard/stats?tab=dev');
    cleanup();
    nav.rebuilt = false;
    show(diveLoad(PREVIEW_DIVE), 'in-brk');
    expect(within(code('CH-13384') as HTMLElement).queryByRole('link')).toBeNull();
    expect(within(code('CH-13384') as HTMLElement).queryByRole('button')).toBeNull();
  });

  it('CH-13903 a read from before the newest round says so on its When line, after the newest round in it', () => {
    // Refreshed Sep 20, and a round was played Oct 3: the mapper marks it out of date, as the loader would.
    const raw: EvidenceInsight = { ...DIVE_SLOPE, metadata: { ...DIVE_SLOPE.metadata, last_refreshed_at: '2026-09-20T08:00:00Z' } };
    const player = { role: 'player' } as const;
    const old = toChDeepInsight(raw, toChInsight(raw, { tour: PREVIEW_TOUR, newestRound: '2026-10-03', viewer: player }), FULL_INPUTS, (t) => speak(t, player));
    show(diveLoad({ ...PREVIEW_DIVE, list: [old] }));
    expect(code('CH-13903')!.textContent).toBe('Out of date: a round played Oct 3 isn’t in this read yet, so it may not match the rounds posted since.');
    expect(code('CH-13903')!.getAttribute('role')).toBe('note');
    expect(line('When').textContent).toBe('Through Sep 28. Out of date: a round played Oct 3 isn’t in this read yet, so it may not match the rounds posted since.');
    expect(within(article()).getByText('Out of date')).toBeTruthy();
  });

  it('CH-13281, CH-13282 and CH-13283 each part that did not load is marked in its own place, and the read says so once with one Try again (CH-1209); the read itself is still drawn', async () => {
    show(diveLoad(PREVIEW_DIVE_PARTS_FAILED));
    expect(article().querySelector('.ch-hd-meas__v b')!.textContent).toBe('23 pts');
    expect(code('CH-13283')!.textContent).toMatch(/Your category trends didn’t load/);
    expect(code('CH-13281')!.textContent).toMatch(/The rounds behind this read didn’t load/);
    expect(code('CH-13282')!.textContent).toMatch(/Your focus areas and goals didn’t load/);
    // Each keeps its title where the part would be, with no Try again of its own: the read's notice carries the one.
    for (const c of ['CH-13281', 'CH-13282', 'CH-13283']) expect(within(code(c) as HTMLElement).queryByRole('button', { name: /Try again/ })).toBeNull();
    expect(code('CH-1209')!.textContent).toMatch(/Your category trends, the rounds behind this read and your focus areas and goals didn’t load/);
    // Not one of them is said as if it were nothing.
    expect(code('CH-13383')).toBeNull();
    expect(code('CH-13382')).toBeNull();
    expect(code('CH-13384')).toBeNull();
    // Plans that did not load are not "none": the summary says no plan count at all, never a zero.
    expect(screen.getByRole('heading', { name: /CoachHelm has 3 reads on your game/ }).textContent).toBe('CoachHelm has 3 reads on your game.');
    await userEvent.click(within(code('CH-1209') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('CH-13281 one part that did not load keeps its own Try again, and the read draws no page notice', async () => {
    show(diveLoad({ ...PREVIEW_DIVE, roundsFailed: true }));
    expect(code('CH-1209')).toBeNull();
    await userEvent.click(within(code('CH-13281') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('CH-13280 insights that did not load say so, with Try again, never the first run', async () => {
    // The page as the route composes it: the switch is the route's, above the view (N13P-18, production audit 2026-11-15 P1-19).
    render(wrap(underSwitch('deep-dive', <DeepDive load={{ status: 'failed' }} />)));
    expect(code('CH-13280')!.textContent).toMatch(/Your insights didn’t load.*Nothing is lost/);
    expect(code('CH-13380')).toBeNull();
    expect(code('CH-13381')).toBeNull();
    await userEvent.click(within(code('CH-13280') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    // The views are still there to leave by.
    expect(screen.getByRole('radiogroup', { name: 'CoachHelm view' })).toBeTruthy();
  });

  it('CH-13380 no round posted yet: the first-run page with one action', () => {
    show(diveLoad(PREVIEW_DIVE_NO_ROUNDS));
    expect(code('CH-13380')!.textContent).toMatch(/Your Deep dive starts with a round.*Post a round and the first reads follow/);
    expect(within(code('CH-13380') as HTMLElement).getByRole('link', { name: 'New round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/new');
    expect(code('CH-13381')).toBeNull();
    expect(screen.queryByRole('article')).toBeNull();
  });

  it('CH-13381 rounds but no insight yet: it says how many rounds and that it checks again; an unknown count is not said as none', () => {
    show(diveLoad(PREVIEW_DIVE_EMPTY));
    expect(code('CH-13381')!.textContent).toMatch(/No insight to open yet.*from the 14 rounds you have posted/);
    cleanup();
    show(diveLoad({ ...PREVIEW_DIVE_EMPTY, rounds: null }));
    expect(code('CH-13381')!.textContent).toMatch(/None is yet\. It checks again as you post more\./);
    expect(code('CH-13380')).toBeNull();
  });

  it('CH-13992 every read cleared: the cleared lines still show in their area beside the empty state, for their two more checks', () => {
    show(diveLoad({ ...PREVIEW_DIVE_EMPTY, cleared: [{ id: 'c1', area: 'putting', title: '4–6 ft putts', word: 'Cleared Oct 12', line: '22 of your last 29 (76%).', at: '2026-10-12T03:00:00Z' }] }));
    expect(code('CH-13381')).not.toBeNull();
    const putting = within(screen.getByRole('navigation', { name: 'Cleared reads' })).getByRole('region', { name: 'Putting' });
    expect(putting).toHaveTextContent('4–6 ft puttsCleared Oct 1222 of your last 29 (76%).');
  });

  it('CH-13304 CoachHelm off for them: the board’s own page and no sub-navigation', () => {
    render(wrap(<DeepDive load={{ status: 'off', reason: null }} />));
    expect(code('CH-13304')!.textContent).toMatch(/CoachHelm is turned off, so no insights are being shown/);
    expect(code('CH-13930')).toBeNull();
  });

  it('CH-13480 loading: the page’s own shape, busy and named; the switch is not in it (the route holds it above the view, N13P-18)', () => {
    render(wrap(<DiveSkeleton />));
    const main = screen.getByRole('main', { name: 'Loading your deep dive' });
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(code('CH-13480')).not.toBeNull();
    expect(main.querySelector('.ch-hv-sk-tabs')).toBeNull();
    expect(main.querySelector('.ch-hd-sk__dos')).not.toBeNull();
    expect(main.querySelectorAll('.ch-hd-sk__it').length).toBeGreaterThanOrEqual(5);
  });

  it('CH-13930 the sub-navigation has Deep dive as the current view, and a choice is a route change', async () => {
    // The switch is the route's, mounted once above the view (N13P-18, production audit 2026-11-15 P1-19).
    render(wrap(underSwitch('deep-dive', <DeepDive load={diveLoad(PREVIEW_DIVE)} initialId={null} />)));
    const radios = within(screen.getByRole('radiogroup', { name: 'CoachHelm view' })).getAllByRole('radio');
    expect(radios.map((r) => [r.textContent, r.getAttribute('aria-checked')])).toEqual([
      ['Board', 'false'],
      ['Standing', 'false'],
      ['Deep dive', 'true'],
    ]);
    await userEvent.click(screen.getByRole('radio', { name: 'Standing' }));
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard/coachhelm?view=standing');
  });

  it('the player has no control over anything here: no assign, dismiss, accept or decline, and no coach’s or other player’s name or id', () => {
    show();
    expect(screen.queryByRole('button', { name: /Assign|Dismiss|Accept|Decline|Save|Delete/ })).toBeNull();
    for (const a of document.querySelectorAll('a[href]')) expect(a.getAttribute('href')).not.toMatch(/player=|coach/);
    expect(document.body.textContent).not.toMatch(/pl-|Coach Reyes|Maya|Eli Brandt|Priya|Theo/);
  });

  it('CH-13981 an address that names a read opens on it; one that names nothing the player has opens on the first', () => {
    show(diveLoad(PREVIEW_DIVE), 'in-dbl');
    expect(article().getAttribute('aria-labelledby')).toBe('in-dbl-t');
    cleanup();
    show(diveLoad(PREVIEW_DIVE), 'pl-someone-elses-insight');
    expect(article().getAttribute('aria-labelledby')).toBe('in-slope-t');
    cleanup();
    show(diveLoad(PREVIEW_DIVE), '');
    expect(article().getAttribute('aria-labelledby')).toBe('in-slope-t');
  });

  it('the reads of a young account are in the list with nothing from a plan or a category in them', () => {
    show(diveLoad(PREVIEW_DIVE_YOUNG));
    expect(within(rail()).getAllByRole('button')).toHaveLength(2);
    expect(screen.getByRole('heading', { name: /CoachHelm has 2 reads/ }).textContent).toBe('CoachHelm has 2 reads on your game.');
  });
});

describe('the Deep dive on the phone', () => {
  beforeEach(() => {
    phoneState.on = true;
  });
  const show = (initialId: string | null = null) => render(wrap(<DeepDive load={diveLoad(PREVIEW_DIVE)} initialId={initialId} />));

  it('its own layout: the same page under the top bar, the views as chips, and the list with no read beside it', () => {
    // The chips are the route's switch, a row above the view (N13P-18).
    render(wrap(underSwitch('deep-dive', <DeepDive load={diveLoad(PREVIEW_DIVE)} initialId={null} />)));
    expect(document.querySelector('.ch-hl.is-phone')).not.toBeNull();
    expect(document.querySelector('.ch-hv-tabs.is-phone > .ch-seg[role="radiogroup"]')).not.toBeNull();
    expect(screen.queryByRole('article')).toBeNull();
    expect(within(screen.getByRole('navigation', { name: 'Your insights' })).getAllByRole('button')).toHaveLength(4);
  });

  it('CH-13980 a read opens as a pushed screen with a back link, the page under it inert; Back closes it, and the list is where it was', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: /Penalty strokes/ }));
    const pushed = document.querySelector('.ch-pscreen') as HTMLElement;
    expect(pushed).not.toBeNull();
    expect(code('CH-13980')).toBe(pushed);
    expect(within(pushed).getByRole('article', { name: 'Penalty strokes: 1.1 per round' })).toBeTruthy();
    expect(within(pushed).getByRole('heading', { name: 'Course management', level: 1 })).toBeTruthy();
    expect(screen.getByRole('main', { hidden: true }).hasAttribute('inert')).toBe(true);
    await userEvent.click(within(pushed).getByRole('button', { name: 'Back to Deep dive' }));
    await waitFor(() => expect(document.querySelector('.ch-pscreen')).toBeNull());
    expect(screen.getByRole('main').hasAttribute('inert')).toBe(false);
    expect(hapticSpy).not.toHaveBeenCalledWith('select');
  });

  it('CH-13980 the browser’s back (the iOS edge swipe) closes the read instead of leaving the page', async () => {
    show();
    await userEvent.click(screen.getByRole('button', { name: /Penalty strokes/ }));
    expect(document.querySelector('.ch-pscreen')).not.toBeNull();
    expect((window.history.state as { chPhone?: number } | null)?.chPhone).toBe(1);
    act(() => window.history.back());
    await waitFor(() => expect(document.querySelector('.ch-pscreen')).toBeNull());
  });

  it('CH-13981 an address that names a read opens it at once; one that names nothing of theirs shows the list', () => {
    show('in-dbl');
    expect(within(document.querySelector('.ch-pscreen') as HTMLElement).getByRole('article', { name: 'Double bogey-or-worse rate: 1.6%' })).toBeTruthy();
    cleanup();
    show('pl-someone-elses-insight');
    expect(document.querySelector('.ch-pscreen')).toBeNull();
  });
});

/** chs-35 and chs-38 (design call, Player Deep dive): the read ledger by area, firmness words, cleared reads kept, example holes. */
describe('the Deep dive ledger and where it happened', () => {
  const show = (data: ChDeepDive, initialId: string | null = null) => render(wrap(<DeepDive load={diveLoad(data)} initialId={initialId} />));
  const rail = () => screen.getByRole('navigation', { name: 'Your insights' });
  const rows: DiveRoundRow[] = DIVE_ROUND_ROWS;
  const byId = new Map(rows.map((r) => [r.id, r]));
  const cause = (over: Record<string, unknown>) => ({ ...DIVE_PENALTIES_HOLES.evidence.cause!, ...over });

  it('every generator category has an area, in the order a hole is played; anything else is Course and scoring', () => {
    expect(['tee', 'approach', 'short_game', 'putting', 'scoring', 'pressure', 'course_management', null, 'new_thing'].map(areaOf)).toEqual(['tee', 'approach', 'around', 'putting', 'scoring', 'scoring', 'scoring', 'scoring', 'scoring']);
  });

  it('the firmness word is the claim ladder’s when the read carries it for this viewer, else the confidence word, else none', () => {
    const base = by(PREVIEW_DIVE, 'in-slope').base;
    expect(firmnessOf(base)).toBe('Solid read');
    expect(firmnessOf({ ...base, engine: { support: { rung: 'likely', word: 'Likely', range: null, watching: null } } })).toBe('Likely');
    expect(firmnessOf({ ...base, evidence: { ...base.evidence, read: null } })).toBeNull();
  });

  it('where it happened: the counted path’s example holes, each with its round’s day and course, and none on a round this player does not have', () => {
    const where = whereFor(DIVE_PENALTIES_HOLES.evidence, byId);
    expect(where?.counted).toBe('6 of your 9 penalties');
    expect(where?.holes.map((h) => [h.date, h.course, h.hole, h.what])).toEqual([
      ['Sep 28', 'Oak Hollow', 7, 'tee shot → penalty stroke → bogey or worse'],
      ['Sep 14', 'Pine Ridge', 12, 'tee shot → penalty stroke → bogey or worse'],
      ['Aug 31', 'Lakeshore', 3, 'tee shot → penalty stroke → bogey or worse'],
      ['Aug 10', 'Pine Ridge', 16, 'tee shot → penalty stroke → bogey or worse'],
    ]);
    // Stored in any order, they read newest round first, then by hole.
    const ev = DIVE_PENALTIES_HOLES.evidence as { cause: { example_holes: { round_id: string; hole_number: number }[] } };
    const mixed = { ...ev, cause: { ...ev.cause, example_holes: [...ev.cause.example_holes.filter((h) => h.round_id !== 'rd-gone'), { round_id: 'rd-01', hole_number: 2 }].reverse() } };
    expect(whereFor(mixed, byId)?.holes.map((h) => [h.date, h.hole])).toEqual([['Sep 28', 2], ['Sep 28', 7], ['Sep 14', 12], ['Aug 31', 3], ['Aug 10', 16]]);
    expect(whereFor(DIVE_PENALTIES_HOLES.evidence, byId, 'coach')?.counted).toBe('6 of 9 penalties');
    expect(exampleRoundIds(DIVE_PENALTIES_HOLES.evidence)).toEqual(['rd-01', 'rd-03', 'rd-gone', 'rd-05', 'rd-08']);
  });

  it('where it happened is drawn only from a counted path: never from a cause that is not counted, a path under its floors, or holes with no round', () => {
    const ev = DIVE_PENALTIES_HOLES.evidence;
    // A cause in any other state means the why is not counted, even if another field carries holes.
    expect(whereFor({ ...ev, cause: cause({ state: 'not_traced', path: null }), diagnosis: { ...ev.diagnosis!, basis: { kind: 'shot_sequence', checked: [], sequence: { pattern: 'a → b', occurrences: 5, of: 8, population: 'misses', distinct_rounds: 3, window: 'w', examples: [{ round_id: 'rd-01', hole_number: 2 }] } } } }, byId)).toBeNull();
    expect(whereFor({ ...ev, cause: cause({ example_holes: [] }) }, byId)).toBeNull();
    expect(whereFor({ ...ev, cause: cause({ example_holes: [{ round_id: 'rd-gone', hole_number: 4 }] }) }, byId)).toBeNull();
    expect(whereFor(DIVE_SLOPE.evidence, byId)).toBeNull();
    const noCause = { ...ev, cause: undefined };
    // A shot-sequence basis on the diagnosis.
    const basis = { ...noCause, diagnosis: { ...ev.diagnosis!, basis: { kind: 'shot_sequence' as const, checked: [], sequence: { pattern: 'approach missed → chip to 3–6 ft → 2 putts', occurrences: 5, of: 12, population: 'missed greens', distinct_rounds: 4, window: 'w', examples: [{ round_id: 'rd-02', hole_number: 9 }] } } } };
    expect(whereFor(basis, byId)?.holes.map((h) => [h.hole, h.what])).toEqual([[9, 'approach missed → chip to 3–6 ft → 2 putts']]);
    // An insight angle's counted path (Slice 5b), only when it says it meets the Observed floors.
    const angle = (meets: boolean) => ({ ...noCause, detail: { sequence: { pattern: 'first putt from 30+ ft → 3+ putts on the hole', occurrences: 6, of: 11, population: 'classified 3-putts', distinct_rounds: 4, window: 'w', examples: [{ round_id: 'rd-04', hole_number: 14, hole_id: null }], meets_observed_floors: meets } } });
    expect(whereFor(angle(true), byId)?.holes).toHaveLength(1);
    expect(whereFor(angle(false), byId)).toBeNull();
  });

  it('a cleared line keeps only what its row does not already say; a line in another form is kept whole', () => {
    const raw = ENGINE_CLEARED('pl-jonah');
    expect(toDiveCleared(raw, '4–6 ft putts · Cleared — 22 of your last 29 (76%). That one’s fixed.')).toMatchObject({ area: 'putting', title: '4–6 ft putts', word: 'Cleared Oct 12', line: '22 of your last 29 (76%). That one’s fixed.' });
    expect(toDiveCleared(raw, '4–6 ft putts · Cleared Oct 12 — 22 of the last 29 (76%).').line).toBe('22 of the last 29 (76%).');
    expect(toDiveCleared(raw, 'Something else entirely.').line).toBe('Something else entirely.');
    expect(toDiveCleared({ ...raw, evidence: { ...raw.evidence, recheck: undefined } } as EvidenceInsight, 'x').word).toBe('Cleared');
  });

  it('at most three cleared reads show at first, the newest; the rest wait behind “N more cleared”', () => {
    const c = (id: string, at: string | null): ChDiveCleared => ({ id, area: 'putting', title: id, word: 'Cleared', line: '', at });
    const list = [c('a', '2026-09-01'), c('b', '2026-10-01'), c('c', null), c('d', '2026-10-10'), c('e', '2026-09-20')];
    expect([...clearedShown(list, false)].sort()).toEqual(['b', 'd', 'e']);
    expect(clearedShown(list, true).size).toBe(5);
  });

  it('chs-35 the summary is one sentence in every case', () => {
    const line = (insights: number, inPlan: number, plansFailed = false) => heroLine({ counts: { insights, needs: 0, working: 0, inPlan }, plansFailed });
    expect(line(5, 2)).toBe('CoachHelm has 5 reads on your game, 2 of them in your plan.');
    expect(line(5, 0)).toBe('CoachHelm has 5 reads on your game.');
    expect(line(3, 3)).toBe('CoachHelm has 3 reads on your game, all of them in your plan.');
    expect(line(1, 1)).toBe('CoachHelm has 1 read on your game, and it is in your plan.');
    expect(line(4, 2, true)).toBe('CoachHelm has 4 reads on your game.');
  });

  it('chs-35 cleared reads stay in their own area, under its open reads, as lines and not as controls', () => {
    show(PREVIEW_DIVE_CLEARED);
    const putting = within(rail()).getByRole('region', { name: 'Putting' });
    const items = [...putting.querySelectorAll('li')];
    expect(items.map((li) => (li.classList.contains('ch-hd-cl') ? 'cleared' : 'read'))).toEqual(['read', 'read', 'cleared']);
    expect(items[2]!.textContent).toBe('4–6 ft puttsCleared Oct 1222 of your last 29 (76%). That one\'s fixed. It stays here for two more checks so we\'re sure.');
    expect(within(items[2]!).queryByRole('button')).toBeNull();
    expect(within(rail()).getByRole('region', { name: 'Course and scoring' }).textContent).toContain('Par 5 scoringCleared Oct 5');
    expect(screen.queryByRole('button', { name: /more cleared/ })).toBeNull();
    // The old Cleared section beside the list is gone: each line is in its area.
    expect(screen.queryByRole('region', { name: 'Cleared' })).toBeNull();
  });

  it('chs-35 many cleared: the newest three show in their areas, then “2 more cleared” shows the rest', async () => {
    show(PREVIEW_DIVE_MANY_CLEARED);
    const said = () => [...rail().querySelectorAll('.ch-hd-cl b')].map((b) => b.textContent);
    expect(said()).toEqual(['3–5 ft putts', '4–6 ft putts', 'Par 5 scoring']);
    await userEvent.click(screen.getByRole('button', { name: '2 more cleared' }));
    expect(said()).toEqual(['3–5 ft putts', '4–6 ft putts', '6–10 ft putts', 'Par 5 scoring', 'Par 3 scoring']);
    // The button is gone, so the first row it brought takes the focus.
    expect(document.activeElement?.querySelector('b')?.textContent).toBe('6–10 ft putts');
    expect(screen.queryByRole('button', { name: /more cleared/ })).toBeNull();
  });

  it('an out-of-date read keeps its row, its firmness word greyed by its stale stance', () => {
    show(PREVIEW_DIVE_MANY);
    const stale = within(rail()).getAllByRole('button').find((b) => b.classList.contains('is-stale'))!;
    expect(stale.querySelector('.ch-hd-it__f')?.textContent).toMatch(/^ · \w/);
  });

  it('CH-13996 chs-38 a read with a counted path lists where it happened: up to five holes, each with its day, course, hole and the path in shot-type words', () => {
    show(PREVIEW_DIVE_HOLES, 'in-pen');
    const where = within(screen.getByRole('article')).getByRole('region', { name: 'Where it happened' });
    expect(where.querySelector('.ch-hd-sec__h .ch-num')!.textContent).toBe('6 of your 9 penalties');
    const items = within(where).getAllByRole('listitem');
    expect(items).toHaveLength(4);
    expect(items[0]!.textContent).toBe('Sep 28Oak Hollow · hole 7tee shot → penalty stroke → bogey or worse');
    // Shot type and driver or not only: no club is ever named.
    expect(where.textContent).not.toMatch(/\b(iron|wedge|hybrid|wood|putter)s?\b/i);
    expect(code('CH-13996')).not.toBeNull();
  });

  it('chs-38 a read with no counted path draws no Where it happened, and no empty state in its place', () => {
    show(PREVIEW_DIVE, 'in-slope');
    expect(within(screen.getByRole('article')).queryByRole('region', { name: 'Where it happened' })).toBeNull();
    expect(code('CH-13996')).toBeNull();
    cleanup();
    show(PREVIEW_DIVE, 'in-pen');
    expect(within(screen.getByRole('article')).queryByRole('region', { name: 'Where it happened' })).toBeNull();
  });
});
