import { LazyMotion, domAnimation } from 'motion/react';
import type { EvidenceInsight } from '@/app/golf/actions/insight-delivery';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { pulseLanded } from './coachhelm-pulse';

/** CoachHelm (P013): every numbered state in docs/clubhouse/catalog/coachhelm.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
const search = vi.hoisted(() => ({ current: new URLSearchParams() as URLSearchParams | null }));
vi.mock('next/navigation', () => ({
  useRouter: () => router,
  usePathname: () => '/golf/dashboard/coachhelm',
  useSearchParams: () => search.current,
  redirect: (to: string) => {
    throw new Error(`redirect:${to}`);
  },
}));
const gate = vi.hoisted(() => ({ on: true }));
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: (role: string | null) => gate.on && (role === 'coach' || role === 'player') }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/development', () => ({ createFocusAreaFromInsightV2: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/insight-delivery', () => ({ getInsightsForPlayer: vi.fn(), getTopInsightsForPlayers: vi.fn() }));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForPlayer: vi.fn(), isCoachHelmEnabledForCoach: vi.fn() }));
// The coach's signal controls, through the engine's own resolver (admin-read): the minimum rounds before CoachHelm reads.
vi.mock('@/lib/golf/player-signal-settings', () => ({ getPlayerSignalSettings: vi.fn(async () => ({ minHolePlaysForRanking: 3, patternLookbackDays: 90, statsBenchmarkWindowDays: 30, minRoundsForSignal: 5 })) }));
vi.mock('@/lib/coachhelm/v3/chat/request-cache', () => ({ getCoachProgramPulse: vi.fn(), getCoachChatContext: async () => ({ roster: [] }) }));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => Promise.resolve(teamOf.current) }));

import GolfCoachHelmPage from '@/app/golf/(dashboard)/dashboard/coachhelm/page';
import { acceptFocusArea, createFocusAreaFromInsightV2, declineFocusArea } from '@/app/golf/actions/development';
import { dismissInsight, reactivateInsight } from '@/app/golf/actions/insights-feed';
import { getInsightsForPlayer, getTopInsightsForPlayers } from '@/app/golf/actions/insight-delivery';
import { isCoachHelmEnabledForCoach, isCoachHelmEnabledForPlayer } from '@/lib/coachhelm/core/gate';
import { getCoachProgramPulse } from '@/lib/coachhelm/v3/chat/request-cache';
import { loadCoachCoachHelm, loadPlayerCoachHelm } from '../data/coachhelm';
import { areaTypeFor, formatComparison, splitContent, toChInsight, withoutCollegeAverage } from '../data/coachhelm-map';
import { partitionInsights, playersLine, pulseRows, sortCoachPlayers, type ChPlayerHelm, type ChTourBaseline } from '../data/coachhelm-shape';
import { ClubhouseCoachHelmRoute } from '../routes/coachhelm';
import { CoachHelmRouteSkeleton, CoachHelmSkeleton, routeSkeletonFor } from '../screens/coachhelm/CoachHelmSkeleton';
import { ProposalRow } from '../screens/coachhelm/Proposals';
import { LIVE_COACHHELM_WRITES, LIVE_PLAYER_WRITES, type ChPlayerWrites } from '../screens/coachhelm/writes';
import { ClubhouseMarker } from '../shell/context';
import { ToastProvider } from '../ui/Toast';
import { GolfUserProvider } from '@/contexts/golf-user-context';
import { bigNumber, breakBias, HELM_PLAYERS, penalties, PREVIEW_HELM_COACH, PREVIEW_HELM_PLAYER, PREVIEW_HELM_PLAYER_PROPOSED, PREVIEW_HELM_PLAYER_WORKING, PREVIEW_TOUR, slope } from '../preview/fixtures-coachhelm';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
const wrap = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {node}
      </div>
    </ToastProvider>
  </LazyMotion>
);

beforeEach(() => {
  gate.on = true;
  hapticSpy.mockClear();
  router.refresh.mockClear();
  logServer.mockClear();
  vi.mocked(createFocusAreaFromInsightV2).mockReset();
  vi.mocked(acceptFocusArea).mockReset();
  vi.mocked(declineFocusArea).mockReset();
  vi.mocked(dismissInsight).mockReset();
  vi.mocked(reactivateInsight).mockReset();
  vi.mocked(getInsightsForPlayer).mockReset();
  vi.mocked(getTopInsightsForPlayers).mockReset();
  vi.mocked(isCoachHelmEnabledForPlayer).mockReset();
  vi.mocked(isCoachHelmEnabledForCoach).mockReset();
  vi.mocked(getCoachProgramPulse).mockReset();
});
afterEach(() => {
  tables.current = {};
  session.current = null;
  teamOf.current = null;
});

// ── The pure steps ─────────────────────────────────────────────────────────

describe('Generator output to the board', () => {
  const jonah = HELM_PLAYERS.jonah.id;
  /** The same insight compared against the player's own baseline, which is not a college comparison (Q-88 leaves it as it is). */
  const ownBaseline = (i: EvidenceInsight): EvidenceInsight => ({ ...i, evidence: { ...i.evidence, comparison_source: 'your_baseline', comparison_label: 'Your recent rounds' } });

  it('130106 the downhill penalty: two make rates as bars, no gauge, the sample in putts, the window in days, the drill from the attached drill', () => {
    const i = toChInsight(slope(jonah), { drillText: 'Start 2 ft below the hole.' });
    expect(i).toMatchObject({ category: 'Putting', priority: 'medium', strength: false, value: '23 pts', areaType: 'putting', lifecycle: 'detected', metric: 'putt_slope_downhill_penalty_pct' });
    expect(i.evidence.bars).toEqual([
      { label: 'Downhill', pct: 58, weak: true },
      { label: 'Level', pct: 81, weak: false },
    ]);
    expect(i.evidence.gauge).toBeNull();
    expect(i.evidence).toMatchObject({ sample: '75 putts', window: '90 days', read: { level: 3, word: 'Solid read' } });
    expect(i.week).toEqual({ title: 'Downhill ladder', text: 'Start 2 ft below the hole.', meta: '12 min · intermediate' });
  });

  it('the lede is the first sentence and the reasoning the rest, never the drill parsed out of it', () => {
    const i = toChInsight(slope(jonah));
    expect(i.lede).toBe("From 4-6 ft, you're making 58% of downhill putts vs 81% of level putts at the same distance, a 23-point gap.");
    // A row stored before the generator stopped writing its "(n=…)" aside reads the same: the sample is the evidence line's.
    const stored = toChInsight({ ...slope(jonah), content: "Inside 4-6 ft you're making 58% of downhill putts vs 81% of level putts at the same distance, a 23-point gap (n=31 downhill / 44 level). Short putts carry (n=75) the highest leverage." });
    expect(stored.lede).toBe("Inside 4-6 ft you're making 58% of downhill putts vs 81% of level putts at the same distance, a 23-point gap.");
    expect(stored.why).toBe('Short putts carry the highest leverage.');
    // Only the slope read's aside: putt-bias's per-side counts say what the evidence line does not.
    const other = toChInsight({ ...breakBias(jonah), content: 'On 10-20 ft putts you make 36% of left-to-right breaks vs 51% the other way (n=22/24). Read more break.' });
    expect(other.lede).toContain('(n=22/24)');
    expect(i.why).toMatch(/^Short putts carry the highest leverage/);
    expect(i.why).toMatch(/Rehearse a downhill-only ladder drill/);
  });

  it('a drill whose text could not be read still shows its name and length', () => {
    expect(toChInsight(slope(jonah)).week).toEqual({ title: 'Downhill ladder', text: null, meta: '12 min · intermediate' });
  });

  it('a lifetime value says All rounds and counts rounds; a count keeps its decimal; the college cohort is drawn as the Tour, once (Q-88)', () => {
    const i = toChInsight(penalties(jonah), { tour: PREVIEW_TOUR });
    expect(i).toMatchObject({ category: 'Course management', priority: 'high', strength: false, areaType: 'mental_game' });
    expect(i.evidence).toMatchObject({ sample: '21 rounds', window: 'All rounds', read: { level: 3 } });
    // The generator's own Tour tick (0.3, "PGA Tour avg") is the same number now drawn as the comparison, so it is not drawn twice.
    expect(i.evidence.gauge).toEqual({ you: '1.1', cmp: 'Tour 0.3', sec: null });
  });

  it('the generator’s placeholder recommended action is not shown as a drill', () => {
    expect(toChInsight(penalties(jonah)).week).toBeNull();
  });

  it('a specific recommended action is shown as this week’s work, with no drill name', () => {
    const base = penalties(jonah);
    const ins = { ...base, evidence: { ...base.evidence, diagnosis: { ...base.evidence.diagnosis!, recommended_action: 'Take one club less off the tee on holes with water right.' } } };
    expect(toChInsight(ins).week).toEqual({ title: null, text: 'Take one club less off the tee on holes with water right.', meta: null });
  });

  it('ahead of the generator’s own comparison at low priority is working, and its gauge is the green one, drawn against the Tour', () => {
    const i = toChInsight(bigNumber(jonah), { tour: PREVIEW_TOUR });
    expect(i.strength).toBe(true);
    expect(i.evidence.gauge).toMatchObject({ cmp: 'Tour 2%' });
  });

  it('a break gap is a finding: a make rate below its comparison (higher is better in the registry) is amber, never working', () => {
    const i = toChInsight(breakBias(jonah));
    expect(i.strength).toBe(false);
    expect(i.evidence.gauge).not.toBeNull();
  });

  it('being ahead of the comparison only makes an insight working at low priority: at medium priority it is still a finding', () => {
    expect(toChInsight({ ...bigNumber(jonah), priority: 'medium' })).toMatchObject({ priority: 'medium', strength: false });
    expect(toChInsight(bigNumber(jonah), { tour: PREVIEW_TOUR }).strength).toBe(true);
  });

  it('a low-priority row that is behind its comparison is minor, not working', () => {
    const b = bigNumber(jonah);
    const behind = { ...b, evidence: { ...b.evidence, your_value: 6.2, your_value_display: '6.2%' } };
    expect(toChInsight(behind)).toMatchObject({ priority: 'low', strength: false });
  });

  it('a resolved insight is working, and urgent reads as high', () => {
    const p = penalties(jonah);
    expect(toChInsight({ ...p, lifecycle_state: 'resolved' }).strength).toBe(true);
    expect(toChInsight({ ...p, priority: 'urgent' }).priority).toBe('high');
  });

  it('a value with no comparison draws no gauge and still names its sample', () => {
    const p = ownBaseline(penalties(jonah));
    const lone = toChInsight({ ...p, evidence: { ...p.evidence, comparison_value: null as never } });
    expect(lone.evidence.gauge).toBeNull();
    expect(lone.evidence.sample).toBe('21 rounds');
  });

  it('Q-88 a women’s team’s college cohort is drawn as the LPGA Tour, never the men’s', () => {
    const lpga: ChTourBaseline = { tour: 'lpga', values: new Map([['penalty_rate_per_round', 0.4]]) };
    expect(toChInsight(penalties(jonah), { tour: lpga }).evidence.gauge).toMatchObject({ cmp: 'LPGA Tour 0.4', sec: null });
  });

  it('Q-88 a metric the tour has no value for, or a tour that is not known, draws no comparison and no gauge, and still names its sample', () => {
    const none: ChTourBaseline = { tour: 'pga', values: new Map([['sg_total', 0.1]]) };
    for (const extra of [{ tour: none }, { tour: null }, {}]) {
      const i = toChInsight(penalties(jonah), extra);
      expect(i.evidence.gauge).toBeNull();
      expect(i.evidence.sample).toBe('21 rounds');
    }
  });

  it('Q-88 a college cohort average is drawn as the Tour value for the same metric', () => {
    const p = penalties(jonah);
    const ins = { ...p, evidence: { ...p.evidence, comparison_source: 'cohort_avg' as const, comparison_label: 'College cohort avg' } };
    expect(toChInsight(ins).evidence.gauge).toBeNull();
    expect(toChInsight(ins, { tour: PREVIEW_TOUR }).evidence.gauge).toMatchObject({ cmp: 'Tour 0.3', sec: null });
  });

  it('Q-88 a division target or the old college estimate has no like-for-like Tour row, so no gauge is drawn', () => {
    const p = penalties(jonah);
    for (const source of ['d1_avg', 'd2_avg', 'd3_avg', 'naia_avg', 'juco_avg', 'estimated_target'] as const) {
      const ins = { ...p, evidence: { ...p.evidence, comparison_source: source, comparison_label: 'D2 average miss severity' } };
      expect(toChInsight(ins).evidence.gauge).toBeNull();
      expect(toChInsight(ins, { tour: PREVIEW_TOUR }).evidence.gauge).toBeNull();
      expect(toChInsight(ins, { tour: PREVIEW_TOUR }).evidence.sample).toBe('21 rounds');
    }
  });

  it('Q-88 a comparison that is not a college one is drawn as the generator wrote it, with or without a Tour', () => {
    const b = breakBias(jonah);
    expect(toChInsight(b, { tour: PREVIEW_TOUR }).evidence.gauge).toMatchObject({ cmp: 'Your right-to-left make % (same band) 51%', sec: null });
    const own = ownBaseline(penalties(jonah));
    expect(toChInsight(own, { tour: PREVIEW_TOUR }).evidence.gauge).toMatchObject({ cmp: 'Your recent rounds 0.6', sec: 'PGA Tour avg 0.3' });
    expect(toChInsight(own).evidence.gauge).toMatchObject({ cmp: 'Your recent rounds 0.6', sec: 'PGA Tour avg 0.3' });
  });

  it('Q-88 the sentence quoting the college average is not in the reasoning, and the rest of it is', () => {
    const i = toChInsight(penalties(jonah), { tour: PREVIEW_TOUR });
    expect(i.lede).toBe("Across all 21 rounds on file you're averaging 1.1 penalty strokes per round.");
    expect(i.why).toBe('45.0% of your double-or-worse holes trace to penalties: pick a conservative line / bail-out target off the tee on these holes. Every penalty avoided is worth ~1.5 strokes per round.');
    expect(toChInsight(bigNumber(jonah)).why).toBe('This is the #1 separator between 70s and 80s rounds.');
    expect(withoutCollegeAverage('You average 1.1 per round. College players in our data average ~0.6. Keep going.')).toBe('You average 1.1 per round. Keep going.');
    // The pressure gap's version carries the Tour in the same sentence: it goes with it, and the gauge draws the Tour.
    expect(withoutCollegeAverage('A 2.1-stroke gap. College players in our data average a 2.1-stroke gap; the PGA Tour gap is ~0.5. Play it.')).toBe('A 2.1-stroke gap. Play it.');
    expect(withoutCollegeAverage('No college sentence here.')).toBe('No college sentence here.');
    // Only that sentence: another one that starts with College stays.
    expect(withoutCollegeAverage('You average 1.1 per round. College golf is long. Keep going.')).toBe('You average 1.1 per round. College golf is long. Keep going.');
    expect(withoutCollegeAverage(null)).toBe('');
  });

  it('a lifetime value counts rounds whatever the metric is called; the same metric in a window counts what it measures', () => {
    const p = penalties(jonah);
    const lifetime = toChInsight({ ...p, evidence: { ...p.evidence, metric: 'birdie_conversion', window_basis: 'lifetime' } });
    expect(lifetime.evidence).toMatchObject({ sample: '21 rounds', window: 'All rounds' });
    const windowed = toChInsight({ ...p, evidence: { ...p.evidence, metric: 'birdie_conversion', window_basis: undefined, window_days: 60 } });
    expect(windowed.evidence).toMatchObject({ sample: '21 observations', window: '60 days' });
    expect(toChInsight({ ...p, evidence: { ...p.evidence, sample_n: 1 } }).evidence.sample).toBe('1 round');
  });

  it('a Tour tick that equals the comparison is drawn once, and one with no label of its own is named the Tour', () => {
    const p = ownBaseline(penalties(jonah));
    const same = toChInsight({ ...p, evidence: { ...p.evidence, secondary_value: p.evidence.comparison_value } }).evidence.gauge!;
    expect(same.sec).toBeNull();
    const unnamed = toChInsight({ ...p, evidence: { ...p.evidence, secondary_label: undefined } }).evidence.gauge!;
    expect(unnamed.sec).toBe('Tour 0.3');
  });

  it('with no text of its own, the lede is the diagnosis’s symptom and there is no reasoning to open', () => {
    const p = penalties(jonah);
    const i = toChInsight({ ...p, content: '' });
    expect(i.lede).toBe('Penalties per Round');
    expect(i.why).toBeNull();
  });

  it('the lifecycle state comes through as it is, and one the board does not know reads as detected', () => {
    const p = penalties(jonah);
    expect(toChInsight({ ...p, lifecycle_state: 'matured' }).lifecycle).toBe('matured');
    expect(toChInsight({ ...p, lifecycle_state: 'archived' }).lifecycle).toBe('detected');
  });

  it('with no display of its own the headline is the number in its unit, and a label that carries its own number stands alone', () => {
    const p = ownBaseline(penalties(jonah));
    const i = toChInsight({ ...p, evidence: { ...p.evidence, your_value_display: undefined as never, comparison_label: 'No penalties (your par 5 rate 12%)' } });
    expect(i.value).toBe('1.1');
    expect(i.evidence.gauge).toMatchObject({ you: '1.1', cmp: 'No penalties (your par 5 rate 12%)' });
    // When the generator has its own display of the number, that is what is shown.
    expect(toChInsight({ ...p, evidence: { ...p.evidence, your_value_display: 'about one' } }).evidence.gauge!.you).toBe('about one');
  });

  it('splits sentences at a full stop before a capital or digit, never inside a number', () => {
    expect(splitContent('You average 1.1 per round. College players average ~0.6. Keep going.')).toEqual({ lede: 'You average 1.1 per round.', why: 'College players average ~0.6. Keep going.' });
    expect(splitContent('One sentence only.')).toEqual({ lede: 'One sentence only.', why: null });
    expect(splitContent(null)).toEqual({ lede: '', why: null });
  });

  it('numbers in their unit: counts keep a decimal, percents and strokes read plainly, a minus is a true minus', () => {
    expect(formatComparison(0.6, 'count')).toBe('0.6');
    expect(formatComparison(2, 'count')).toBe('2');
    expect(formatComparison(4.8, 'percent')).toBe('4.8%');
    expect(formatComparison(0.5, 'percent')).toBe('50%');
    expect(formatComparison(-1.25, 'strokes')).toBe('−1.3');
    expect(formatComparison(31.4, 'yards')).toBe('31 yd');
  });

  it('a category files under the focus-area type the other promote paths use', () => {
    expect(['putting', 'tee', 'approach', 'short_game', 'scoring', 'pressure', 'course_management', null].map(areaTypeFor)).toEqual([
      'putting',
      'driving',
      'iron_play',
      'short_game',
      'other',
      'mental_game',
      'mental_game',
      'other',
    ]);
  });
});

describe('Which insight leads, and who is most pressing', () => {
  const list = PREVIEW_HELM_PLAYER.insights.list;

  it('130102 the focus is the top-ranked insight that is not working; the rest split into the other things to look at and what is working', () => {
    const { focus, also, working } = partitionInsights(list);
    expect(focus?.title).toBe('Downhill putts from 4–6\u00a0ft: a real penalty');
    expect(also.map((i) => i.title)).toEqual(['Penalty strokes: 1.1 per round', 'Putting break: under-reading left-to-right (10–20\u00a0ft)']);
    expect(working.map((i) => i.title)).toEqual(['Double bogey-or-worse rate: 1.6%']);
  });

  it('a picked insight is the focus and leaves the lists; the one it replaced joins them', () => {
    const { focus, also, working } = partitionInsights(list, list[1]!.id);
    expect(focus?.id).toBe(list[1]!.id);
    expect(also.map((i) => i.id)).toEqual([list[0]!.id, list[2]!.id]);
    expect(working).toHaveLength(1);
    expect(partitionInsights(list, list[3]!.id).working).toHaveLength(0);
  });

  it('with only strengths there is no focus and they are all listed as working', () => {
    const only = PREVIEW_HELM_PLAYER_WORKING.insights.list;
    expect(partitionInsights(only)).toMatchObject({ focus: null, also: [], working: only });
  });

  it('the lists and the pulse are capped: three that need work (the focus among them), one working, six pulse rows', () => {
    const finding = list[0]!;
    const strength = list[3]!;
    const many = [...Array.from({ length: 9 }, (_, n) => ({ ...finding, id: `f${n}` })), ...Array.from({ length: 8 }, (_, n) => ({ ...strength, id: `s${n}` }))];
    const { focus, also, working, more } = partitionInsights(many);
    expect(focus?.id).toBe('f0');
    expect(also.map((i) => i.id)).toEqual(['f1', 'f2']);
    expect(working.map((i) => i.id)).toEqual(['s0']);
    expect(more).toBe(13);
    const items = Array.from({ length: 9 }, (_, n) => ({ id: `rsvp-${n}`, headline: 'A headline', evidence: 'Some evidence', tone: 'neutral' as const }));
    expect(pulseRows(items).map((r) => r.id)).toEqual(['rsvp-0', 'rsvp-1', 'rsvp-2']);
  });

  it('130103 players: the most pressing top insight first, then the most signals, then the name; a strength last', () => {
    const p = PREVIEW_HELM_COACH.players.list;
    expect(p.map((x) => x.name)).toEqual(['Eli Brandt', 'Jonah Okafor', 'Priya Natarajan', 'Theo Marchetti']);
    const tied = sortCoachPlayers([
      { ...p[1]!, id: 'a', name: 'Zed', count: 1 },
      { ...p[1]!, id: 'b', name: 'Abe', count: 1 },
      { ...p[1]!, id: 'c', name: 'Mid', count: 4 },
    ]);
    expect(tied.map((x) => x.name)).toEqual(['Mid', 'Abe', 'Zed']);
  });

  it('a player whose top insight is a strength comes last, even when that insight’s own priority is high', () => {
    const base = PREVIEW_HELM_COACH.players.list[0]!;
    const strong = { ...base, id: 'a', name: 'Aaron', top: { ...base.top, strength: true, kind: 'strength' as const, priority: 'high' as const } };
    const minor = { ...base, id: 'z', name: 'Zed', top: { ...base.top, strength: false, kind: 'finding' as const, priority: 'low' as const } };
    expect(sortCoachPlayers([strong, minor]).map((x) => x.name)).toEqual(['Zed', 'Aaron']);
  });

  it('CH13-4 the subtitle counts the players the board has a current finding for, in the singular when it is one', () => {
    expect(playersLine(4)).toBe('4 players have an open signal.');
    expect(playersLine(1)).toBe('1 player has an open signal.');
    expect(playersLine(0)).toBe('No open signals.');
  });

  it('the pulse keeps its own headline, evidence and order; the signals item is left to the subtitle; tone and icon follow the item', () => {
    const rows = pulseRows([
      { id: 'coverage-stale', headline: 'No rounds recorded in 9 days', evidence: 'Oct 5.', tone: 'attention' },
      { id: 'signals-open', headline: '7 open signals across 4 players', evidence: 'x', tone: 'neutral' },
      { id: 'movement-improve', headline: '2 players are scoring lower', evidence: 'Theo −1.4', tone: 'positive' },
      { id: 'rsvp-9', headline: '1 player hasn’t replied to Dinner', evidence: 'Thu', tone: 'attention' },
      { id: 'something-new', headline: 'A new kind of item', evidence: 'y', tone: 'neutral' },
    ]);
    expect(rows.map((r) => [r.id, r.tone, r.icon])).toEqual([
      ['coverage-stale', 'warn', 'calendar-x'],
      ['movement-improve', 'good', 'trending-down'],
      ['rsvp-9', 'warn', 'rsvp'],
    ]);
  });
});

// ── A focus area a coach proposed, answered on the player's board (Q-77) ───

// A coach's proposal, answered by the player it is for: `ProposalRow`, as Your week and a read's own page draw it. These ran on the
// player's old board until it was retired (owner, 2026-11-11); the rows are the same component.
describe('CoachHelm proposals, answered by the player', () => {
  const user = () => userEvent.setup();
  const okPlayerWrites = (): ChPlayerWrites => ({
    accept: vi.fn(() => Promise.resolve({ success: true })),
    decline: vi.fn(() => Promise.resolve({ success: true })),
  });
  const rows = (w: ChPlayerWrites, data: ChPlayerHelm) => (
    <ul>
      {data.proposals.list.map((p) => (
        <ProposalRow key={p.id} p={p} writes={w} />
      ))}
    </ul>
  );
  const showProposed = (w: ChPlayerWrites = okPlayerWrites(), data: ChPlayerHelm = PREVIEW_HELM_PLAYER_PROPOSED) => {
    render(wrap(rows(w, data)));
    return w;
  };
  const row = (title: string) => screen.getByRole('group', { name: `Answer ${title}` });

  it('CH-13704 CH-13404 CH-13902 Accept: the focus id is sent, both buttons wait and say Accepting, then it is Started in place, with success as its one haptic (no press before it: Article XX)', async () => {
    const u = user();
    let done!: (v: { success: boolean }) => void;
    const w = okPlayerWrites();
    vi.mocked(w.accept).mockReturnValueOnce(new Promise((r) => (done = r)));
    showProposed(w);
    await u.click(within(row('Downhill putts inside 6 ft')).getByRole('button', { name: 'Accept' }));
    // The key's write plays its own outcome, so the key itself is silent (premium feel pass: no double buzz).
    expect(hapticSpy).not.toHaveBeenCalledWith('press');
    expect(w.accept).toHaveBeenCalledWith('fa-ladder');
    await expectCode('CH-13404', /Accepting…/);
    const pair = within(row('Downhill putts inside 6 ft')).getAllByRole('button') as HTMLButtonElement[];
    // A busy key stays focusable: aria-disabled, not the disabled attribute (component behaviour audit 2026-12-03, B1).
    // Accept is the busy key (focusable, aria-disabled); Decline is off while it runs (disabled).
    expect(pair.map((b) => b.getAttribute('aria-disabled') === 'true' || b.disabled)).toEqual([true, true]);
    expect(pair[0]).toHaveAttribute('aria-busy', 'true');
    expect(pair[0]).not.toBeDisabled();
    // The other proposal is its own: it is not waiting.
    expect(within(row('Lag putting from 30 ft')).getAllByRole('button').every((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
    done({ success: true });
    await expectCode('CH-13902', /Started · Downhill putts inside 6 ft/);
    expect(code('CH-13902')!.getAttribute('role')).toBe('status');
    expect(screen.queryByRole('group', { name: 'Answer Downhill putts inside 6 ft' })).toBeNull();
    expect(hapticSpy).toHaveBeenCalledWith('success');
    // The chip is the confirmation: no toast, and the page is not refreshed away from it.
    expect(document.querySelector('.ch-toast')).toBeNull();
    expect(router.refresh).not.toHaveBeenCalled();
    expect(w.decline).not.toHaveBeenCalled();
  });

  it('CH-13912 CH-13902 Decline: Declined in place at once with Tell coach why, held under an Undo toast, and the focus id sent when the toast goes', async () => {
    const u = user();
    const w = okPlayerWrites();
    showProposed(w);
    await u.click(within(row('Lag putting from 30 ft')).getByRole('button', { name: 'Decline' }));
    await expectCode('CH-13902', /Declined · Lag putting from 30 ft/);
    expect(screen.getByRole('link', { name: 'Tell coach why' }).getAttribute('href')).toBe('/golf/dashboard/messages?user=u-maya');
    await expectCode('CH-13912', /Declined · Lag putting from 30 ft.*Undo/);
    // Held: nothing is written while Undo is offered.
    expect(w.decline).not.toHaveBeenCalled();
    await u.click(within(code('CH-13912') as HTMLElement).getByRole('button', { name: 'Dismiss notification' }));
    await waitFor(() => expect(w.decline).toHaveBeenCalledWith('fa-lag'));
    expect(w.decline).toHaveBeenCalledTimes(1);
    expect(code('CH-13902')!.textContent).toMatch(/Declined · Lag putting from 30 ft/);
    expect(w.accept).not.toHaveBeenCalled();
  });

  it('CH-13912 with the proposing coach unknown (their read failed) there is no "Tell coach why": never a guess at the coach', async () => {
    const u = user();
    showProposed();
    await u.click(within(row('Downhill putts inside 6 ft')).getByRole('button', { name: 'Decline' }));
    await expectCode('CH-13902', /Declined · Downhill putts inside 6 ft/);
    expect(screen.queryByRole('link', { name: 'Tell coach why' })).toBeNull();
  });

  it('CH-13912 Undo puts Accept and Decline back and writes nothing; a decline still held when the page goes is written then', async () => {
    const u = user();
    const w = okPlayerWrites();
    const { unmount } = render(wrap(rows(w, PREVIEW_HELM_PLAYER_PROPOSED)));
    await u.click(within(row('Lag putting from 30 ft')).getByRole('button', { name: 'Decline' }));
    await u.click(within(code('CH-13912') as HTMLElement).getByRole('button', { name: 'Undo' }));
    expect(within(row('Lag putting from 30 ft')).getAllByRole('button').map((b) => b.textContent)).toEqual(['Accept', 'Decline']);
    expect(screen.queryByRole('link', { name: 'Tell coach why' })).toBeNull();
    expect(w.decline).not.toHaveBeenCalled();
    // Leaving the page (pagehide) writes it at once, and its toast goes with it: no Undo is left that could no longer undo.
    await u.click(within(row('Lag putting from 30 ft')).getByRole('button', { name: 'Decline' }));
    expect(code('CH-13912')).not.toBeNull();
    window.dispatchEvent(new Event('pagehide'));
    expect(w.decline).toHaveBeenCalledTimes(1);
    expect(w.decline).toHaveBeenCalledWith('fa-lag');
    await waitFor(() => expect(code('CH-13912')).toBeNull());
    // Unmounting after that writes nothing more; a decline still held when the row unmounts is written then.
    unmount();
    expect(w.decline).toHaveBeenCalledTimes(1);
    const w2 = okPlayerWrites();
    const again = render(wrap(rows(w2, PREVIEW_HELM_PLAYER_PROPOSED)));
    await u.click(within(row('Lag putting from 30 ft')).getByRole('button', { name: 'Decline' }));
    again.unmount();
    expect(w2.decline).toHaveBeenCalledWith('fa-lag');
    expect(w2.decline).toHaveBeenCalledTimes(1);
  });

  it('CH-13004 a failed Accept says so and keeps the buttons; Retry that works starts it, chip included', async () => {
    const u = user();
    const w = okPlayerWrites();
    vi.mocked(w.accept).mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true });
    showProposed(w);
    await u.click(within(row('Downhill putts inside 6 ft')).getByRole('button', { name: 'Accept' }));
    await expectCode('CH-13004', /Couldn’t accept Downhill putts inside 6 ft/);
    expect(screen.getByText('It is still waiting for you. Try again.')).toBeTruthy();
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(within(row('Downhill putts inside 6 ft')).getByRole('button', { name: 'Accept' })).toBeTruthy();
    expect(code('CH-13902')).toBeNull();
    await u.click(within(code('CH-13004') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-13902', /Started · Downhill putts inside 6 ft/);
    expect(w.accept).toHaveBeenCalledTimes(2);
    expect(w.accept).toHaveBeenLastCalledWith('fa-ladder');
  });

  it('CH-13005 a failed Decline says so and puts the buttons back; Retry that works sets it aside', async () => {
    const u = user();
    const w = okPlayerWrites();
    vi.mocked(w.decline).mockResolvedValueOnce({ success: false, error: 'Focus area not found or no longer pending' }).mockResolvedValueOnce({ success: true });
    showProposed(w);
    await u.click(within(row('Lag putting from 30 ft')).getByRole('button', { name: 'Decline' }));
    // The decline is written when its Undo toast goes.
    await u.click(within(code('CH-13912') as HTMLElement).getByRole('button', { name: 'Dismiss notification' }));
    await expectCode('CH-13005', /Couldn’t decline Lag putting from 30 ft/);
    expect(within(row('Lag putting from 30 ft')).getByRole('button', { name: 'Decline' })).toBeTruthy();
    await u.click(within(code('CH-13005') as HTMLElement).getByRole('button', { name: 'Try again' }));
    await expectCode('CH-13902', /Declined · Lag putting from 30 ft/);
    expect(w.decline).toHaveBeenCalledTimes(2);
  });
});

// ── The coach's board ──────────────────────────────────────────────────────

describe('CoachHelm for the coach, on screen', () => {

  it('the live writes are the actions the Fairway Brief uses, unchanged', async () => {
    vi.mocked(createFocusAreaFromInsightV2).mockResolvedValue({ success: true });
    vi.mocked(dismissInsight).mockResolvedValue({ success: true });
    vi.mocked(reactivateInsight).mockResolvedValue({ success: true });
    const args = { playerId: 'p1', insightId: 'i1', title: 't', description: 'd', areaType: 'putting', targetMetric: 'm' };
    await LIVE_COACHHELM_WRITES.assign(args);
    await LIVE_COACHHELM_WRITES.dismiss('i1');
    await LIVE_COACHHELM_WRITES.undo('i1', 'matured');
    expect(createFocusAreaFromInsightV2).toHaveBeenCalledWith(args);
    expect(dismissInsight).toHaveBeenCalledWith('i1');
    expect(reactivateInsight).toHaveBeenCalledWith('i1', 'matured', 'dismiss'); // CH13-14: an undone dismissal keeps an acknowledgement
  });

  it('the live answers are the actions Stats Development’s Accept and Decline call (Q-77), unchanged', async () => {
    vi.mocked(acceptFocusArea).mockResolvedValue({ success: true });
    vi.mocked(declineFocusArea).mockResolvedValue({ success: true });
    await LIVE_PLAYER_WRITES.accept('fa1');
    await LIVE_PLAYER_WRITES.decline('fa2');
    expect(acceptFocusArea).toHaveBeenCalledWith('fa1');
    expect(declineFocusArea).toHaveBeenCalledWith('fa2');
  });
});

// ── Loading ────────────────────────────────────────────────────────────────

describe('CoachHelm route skeleton', () => {
  it('CH-13401 the player’s: the focus card beside a short list, and it says it is loading', () => {
    render(<CoachHelmSkeleton view="player" />);
    const main = screen.getByRole('main', { name: 'Loading CoachHelm' });
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('data-ch-code')).toBe('CH-13401');
    expect(main.querySelector('.ch-hl-sk--player .ch-hl-sk__card')).not.toBeNull();
  });

  it('CH-13402 the coach’s: the header with its one line, then the players beside the focus card', () => {
    render(<CoachHelmSkeleton view="coach" />);
    const main = screen.getByRole('main', { name: 'Loading CoachHelm' });
    expect(main.getAttribute('data-ch-code')).toBe('CH-13402');
    expect(main.querySelector('.ch-hl-sk__pulse')).toBeNull();
    // Desktop: the focus's claim is the green card it lands as, beside the players' rows (mocked desktop here).
    expect(main.querySelector('.ch-hl-sk--coach .ch-hl-sk__claim.ch-hl-focus__head')).not.toBeNull();
    expect(main.querySelectorAll('.ch-hl-sk--coach .ch-hl-sk__p').length).toBeGreaterThanOrEqual(4);
  });

  it('130204 the route’s skeleton takes the signed-in role’s shape, and the player’s until it is known: each the shape of the page that lands', () => {
    const user = (role: 'coach' | 'player') => ({ role, userId: 'u', name: 'X' });
    const { unmount } = render(
      <GolfUserProvider userData={user('coach')}>
        <CoachHelmRouteSkeleton />
      </GolfUserProvider>,
    );
    // The coach's Team page: the board's own skeleton (the one the route's Suspense and the switch draw), never the retired board's.
    expect(screen.getByRole('main', { name: 'Loading Team view' }).classList.contains('ch-htb')).toBe(true);
    expect(code('CH-13402')).toBeNull();
    unmount();
    render(<CoachHelmRouteSkeleton />);
    // The player's Board is Your week: its own skeleton, on its own frame.
    const main = screen.getByRole('main', { name: 'Loading CoachHelm' });
    expect(main.getAttribute('data-ch-wait')).toBe('your-week');
    expect(main.classList.contains('ch-hf')).toBe(true);
  });

  it('the route’s skeleton is the view the address names, as the route decides it, so a hard load draws one shape, not the board’s and then the view’s', () => {
    const q = (s: string) => new URLSearchParams(s);
    // The coach's: Ask; a player's Deep dive or Standing only with the player; the board for the rest (the flagged views too).
    expect(routeSkeletonFor('coach', q('view=ask'))).toBe('ask');
    expect(routeSkeletonFor('coach', q('view=deep-dive&player=p1'))).toBe('coach-deep-dive');
    expect(routeSkeletonFor('coach', q('view=standing&player=p1'))).toBe('coach-standing');
    expect(routeSkeletonFor('coach', q('view=profile&player=p1'))).toBe('coach-standing');
    expect(routeSkeletonFor('coach', q('view=deep-dive'))).toBe('coach');
    expect(routeSkeletonFor('coach', q('view=deep-dive&player='))).toBe('coach-deep-dive');
    for (const view of ['track-record', 'monday-brief', 'brief', 'nonsense', '']) expect(routeSkeletonFor('coach', q(`view=${view}`))).toBe('coach');
    expect(routeSkeletonFor('coach', null)).toBe('coach');
    // The player's own: Standing (and its old address) and the Deep dive; a player's ?view=ask is their board, as the route draws it.
    expect(routeSkeletonFor('player', q('view=standing'))).toBe('standing');
    expect(routeSkeletonFor('player', q('view=profile'))).toBe('standing');
    expect(routeSkeletonFor('player', q('view=deep-dive&player=x'))).toBe('deep-dive');
    expect(routeSkeletonFor('player', q('view=ask'))).toBe('player');
    // Before the shell knows who is signed in: the player's shapes.
    expect(routeSkeletonFor(undefined, q('view=ask'))).toBe('player');
  });

  it('130204 a coach’s hard load of Ask draws Ask’s skeleton from the route’s loading file, and of a player’s Deep dive the Deep dive’s', () => {
    const coach = { role: 'coach' as const, userId: 'u', name: 'X' };
    try {
      search.current = new URLSearchParams('view=ask');
      const { unmount } = render(
        <GolfUserProvider userData={coach}>
          <CoachHelmRouteSkeleton />
        </GolfUserProvider>,
      );
      expect(code('CH-13420')).not.toBeNull();
      expect(code('CH-13402')).toBeNull();
      unmount();
      search.current = new URLSearchParams('view=deep-dive&player=p1');
      render(
        <GolfUserProvider userData={coach}>
          <CoachHelmRouteSkeleton />
        </GolfUserProvider>,
      );
      expect(code('CH-13480')).not.toBeNull();
      expect(screen.getByRole('main', { name: 'Loading this player’s deep dive' })).toBeTruthy();
    } finally {
      search.current = new URLSearchParams();
    }
  });
});

// ── The loaders ────────────────────────────────────────────────────────────

describe('CoachHelm loaders', () => {
  type Filters = Array<[string, unknown[]]>;
  const on = { userEnabled: true, teamEnabled: true, effectivelyEnabled: true, disabledReason: null, disabledBy: null } as const;
  const filter = (f: Filters, key: string, col: string) => f.find(([k, a]) => k === key && a[0] === col)?.[1][1];
  const pulse = (items: Array<{ id: string; headline: string; evidence: string; tone: 'attention' | 'neutral' | 'positive'; weight: number }>) => ({
    items,
    latest_round_at: null,
    players_without_rounds: 0,
    players_with_recent_rounds: 4,
    recent_window_days: 30,
    active_roster: 4,
    as_of: '2026-10-14T12:00:00Z',
  });

  describe('the player', () => {
    const p1 = 'pl-jonah';
    beforeEach(() => {
      vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValue({ ...on });
    });

    it('their feed, ranked as the feed ranks it, each insight with its drill’s description', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1), bigNumber(p1)]);
      tables.current = { golf_drills: { data: [{ id: 'dr-ladder', description: 'Start 2 ft below the hole.' }] } };
      const d = await loadPlayerCoachHelm({ playerId: p1 });
      expect(getInsightsForPlayer).toHaveBeenCalledWith(p1, { limit: 30, drawnLater: expect.any(Function), includeMore: true }); // CH13-21: only drawn cards count as shown
      expect(d.off).toBeNull();
      expect(d.insights.error).toBe(false);
      expect(d.insights.list.map((i) => i.id)).toEqual(['in-slope', 'in-dbl']);
      expect(d.insights.list[0]!.week).toEqual({ title: 'Downhill ladder', text: 'Start 2\u00a0ft below the hole.', meta: '12 min · intermediate' });
      await expect(vi.mocked(getInsightsForPlayer).mock.calls.at(-1)![1]!.drawnLater!([])).resolves.toEqual(['in-slope', 'in-dbl']);
    });

    it('CH13-21 only the reads the Board draws are counted as shown: the focus and two more, not the other nine', async () => {
      const feed = Array.from({ length: 12 }, (_, n) => ({ ...slope(p1), id: `f${n}` }));
      vi.mocked(getInsightsForPlayer).mockResolvedValue(feed);
      const d = await loadPlayerCoachHelm({ playerId: p1 });
      expect(d.insights.list).toHaveLength(12);
      await expect(vi.mocked(getInsightsForPlayer).mock.calls.at(-1)![1]!.drawnLater!(feed)).resolves.toEqual(['f0', 'f1', 'f2']);
    });

    it('CH13-21 a Board with nothing drawn counts nothing as shown', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
      tables.current = { golf_coach_insights: { data: [] }, golf_insight_player_feedback: { data: [] } };
      await loadPlayerCoachHelm({ playerId: p1 });
      await expect(vi.mocked(getInsightsForPlayer).mock.calls.at(-1)![1]!.drawnLater!([])).resolves.toEqual([]);
    });

    it('a failed drill read keeps the drill’s name and length, and is logged', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1)]);
      tables.current = { golf_drills: { error: { message: 'boom' } } };
      const d = await loadPlayerCoachHelm({ playerId: p1 });
      expect(d.insights.list[0]!.week).toEqual({ title: 'Downhill ladder', text: null, meta: '12 min · intermediate' });
      expect(logServer).toHaveBeenCalledWith('coachhelm', 'drills', expect.anything(), 'coachhelm');
    });

    it('CH-13304 turned off by the coach: nothing else is read; the coach’s reason is kept, a default one is not', async () => {
      vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: 'coach', disabledReason: 'Off for the offseason' });
      expect((await loadPlayerCoachHelm({ playerId: p1 })).off).toEqual({ reason: 'Off for the offseason' });
      vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: 'coach', disabledReason: 'Disabled by coach' });
      expect((await loadPlayerCoachHelm({ playerId: p1 })).off).toEqual({ reason: null });
      vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: null, disabledReason: 'CoachHelm is disabled globally' });
      expect((await loadPlayerCoachHelm({ playerId: p1 })).off).toEqual({ reason: null });
      expect(getInsightsForPlayer).not.toHaveBeenCalled();
    });

    it('CH-13201 a failed gate lookup is a failed read, not "off"', async () => {
      vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: null, disabledReason: 'Player record lookup failed' });
      expect(await loadPlayerCoachHelm({ playerId: p1 })).toMatchObject({ off: null, insights: { list: [], error: true } });
      vi.mocked(isCoachHelmEnabledForPlayer).mockRejectedValueOnce(new Error('boom'));
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights.error).toBe(true);
    });

    it('CH-13201 a feed that throws is an error, logged', async () => {
      vi.mocked(getInsightsForPlayer).mockRejectedValue(new Error('boom'));
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights).toEqual({ list: [], error: true });
      expect(logServer).toHaveBeenCalledWith('coachhelm', 'feed', expect.anything(), 'coachhelm');
    });

    it('130411 CH-13201 an empty feed with insights on file is the feed having failed (it answers [] on failure), never a first run', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
      tables.current = { golf_coach_insights: { data: [slope(p1)] }, golf_insight_player_feedback: { data: [] } };
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights).toEqual({ list: [], error: true });
    });

    it('CH-13201 an empty feed whose visible read fails is an error, and so is a failed feedback read', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
      tables.current = { golf_coach_insights: { error: { message: 'boom' } }, golf_insight_player_feedback: { data: [] } };
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights.error).toBe(true);
      tables.current = { golf_coach_insights: { data: [] }, golf_insight_player_feedback: { error: { message: 'boom' } } };
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights.error).toBe(true);
    });

    it('an empty feed where the player dismissed every insight themselves is not a failure', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
      tables.current = {
        golf_coach_insights: { data: [slope(p1)] },
        // The newest feedback per insight decides: dismissed last.
        golf_insight_player_feedback: {
          data: [
            { insight_id: 'in-slope', rating: 'dismissed', created_at: '2026-10-13' },
            { insight_id: 'in-slope', rating: 'helpful', created_at: '2026-10-01' },
          ],
        },
        golf_rounds: { data: [] },
      };
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights).toEqual({ list: [], error: false });
    });

    it('an insight the player un-dismissed, or a row the feed could not draw, counts as the right thing: only a drawable, undismissed one means failure', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
      const undrawable = { ...slope(p1), evidence: { ...slope(p1).evidence, confidence: null } };
      tables.current = { golf_coach_insights: { data: [undrawable] }, golf_insight_player_feedback: { data: [] }, golf_rounds: { data: [] } };
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights.error).toBe(false);
      tables.current = {
        golf_coach_insights: { data: [slope(p1)] },
        // Newest first, as the read asks for: dismissed once, then rated helpful, so it is no longer dismissed.
        golf_insight_player_feedback: (f) => {
          expect(f.find(([k]) => k === 'order')?.[1]).toEqual(['created_at', { ascending: false }]);
          return {
            data: [
              { insight_id: 'in-slope', rating: 'helpful', created_at: '2026-10-13' },
              { insight_id: 'in-slope', rating: 'dismissed', created_at: '2026-10-01' },
            ],
          };
        },
      };
      expect((await loadPlayerCoachHelm({ playerId: p1 })).insights.error).toBe(true);
    });

    it('CH-13301 CH-13302 a real first run counts the countable rounds posted, so the empty state can say what to do', async () => {
      vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
      const ok = { total_score: 74, front_nine: 36, back_nine: 38, holes_played: 18, total_putts: 30 };
      tables.current = {
        golf_coach_insights: { data: [] },
        golf_insight_player_feedback: { data: [] },
        golf_rounds: (f) => {
          expect(filter(f, 'eq', 'player_id')).toBe(p1);
          expect(filter(f, 'eq', 'is_test')).toBe(false);
          expect(filter(f, 'eq', 'status')).toBe('completed');
          // Two that count; the 37-stroke 18-hole round and a hole-less one don't.
          return {
            data: [
              { id: 'a', ...ok },
              { id: 'b', ...ok },
              { id: 'c', total_score: 37, front_nine: 18, back_nine: 19, holes_played: 18, total_putts: 18 },
              { id: 'd', ...ok, front_nine: null, back_nine: null },
            ],
          };
        },
      };
      // Beside the count, the rounds still to go before the pattern miner reads (its floor, the coach's 5 here, less the countable 2),
      // and the player's own course plan offered (chs-21).
      expect(await loadPlayerCoachHelm({ playerId: p1 })).toEqual({ off: null, proposals: { list: [], error: false }, insights: { list: [], error: false }, rounds: 2, roundsToGo: 3, coursePlan: true });
      tables.current = { ...tables.current, golf_rounds: { data: [] } };
      expect((await loadPlayerCoachHelm({ playerId: p1 })).rounds).toBe(0);
      tables.current = { ...tables.current, golf_rounds: { error: { message: 'boom' } } };
      const unknown = await loadPlayerCoachHelm({ playerId: p1 });
      expect(unknown.rounds).toBeNull();
      expect(unknown.insights.error).toBe(false);
    });

    describe('the Tour their insights are drawn against (Q-88)', () => {
      const standards = (asked: string[]) => (f: Filters) => {
        const tour = filter(f, 'eq', 'tour') as string;
        asked.push(tour);
        return { data: [{ metric_id: 'penalty_rate_per_round', pga_tour_value: tour === 'lpga' ? 0.4 : 0.3 }] };
      };
      const gaugeOf = async () => (await loadPlayerCoachHelm({ playerId: p1 })).insights.list[0]!.evidence.gauge;
      beforeEach(() => {
        vi.mocked(getInsightsForPlayer).mockResolvedValue([penalties(p1)]);
      });

      it('a men’s team is graded against the PGA Tour rows, and only those are read', async () => {
        const asked: string[] = [];
        tables.current = { golf_team_members: { data: { team_id: 't1', golf_teams: { gender: 'mens' } } }, golf_pga_standards: standards(asked), golf_player_focus_areas: { data: [] } };
        expect(await gaugeOf()).toMatchObject({ cmp: 'Tour 0.3', sec: null });
        expect(asked).toEqual(['pga']);
      });

      it('a women’s team is graded against the LPGA rows, never the men’s', async () => {
        const asked: string[] = [];
        tables.current = { golf_team_members: { data: { team_id: 't1', golf_teams: { gender: 'womens' } } }, golf_pga_standards: standards(asked), golf_player_focus_areas: { data: [] } };
        expect(await gaugeOf()).toMatchObject({ cmp: 'LPGA Tour 0.4', sec: null });
        expect(asked).toEqual(['lpga']);
      });

      it('a player with no team has no tour, so nothing is claimed: no Tour read and no comparison', async () => {
        const asked: string[] = [];
        tables.current = { golf_team_members: { data: null }, golf_pga_standards: standards(asked) };
        expect(await gaugeOf()).toBeNull();
        expect(asked).toEqual([]);
      });

      it('a team read that fails is logged and claims no benchmark, and the insights still load', async () => {
        const asked: string[] = [];
        tables.current = { golf_team_members: { error: { message: 'boom' } }, golf_pga_standards: standards(asked) };
        const d = await loadPlayerCoachHelm({ playerId: p1 });
        expect(d.insights.error).toBe(false);
        expect(d.insights.list[0]!.evidence.gauge).toBeNull();
        expect(asked).toEqual([]);
        expect(logServer).toHaveBeenCalledWith('coachhelm', 'playerTeam', expect.anything(), 'coachhelm');
      });

      it('a Tour read that fails is logged and draws no comparison', async () => {
        tables.current = { golf_team_members: { data: { team_id: 't1', golf_teams: { gender: 'mens' } } }, golf_pga_standards: { error: { message: 'boom' } }, golf_player_focus_areas: { data: [] } };
        expect(await gaugeOf()).toBeNull();
        expect(logServer).toHaveBeenCalledWith('coachhelm', 'tourBenchmarks', expect.anything());
      });
    });

    describe('the focus areas proposed to them (Q-77)', () => {
      const team = { data: { team_id: 't1', golf_teams: { gender: 'mens' } } };
      it('their own proposed focus areas on their team, newest first, each with the insight it came from when that insight is on the page', async () => {
        vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1)]);
        const seen: Filters[] = [];
        tables.current = {
          golf_team_members: team,
          // The proposing coach's account, for "Tell coach why" (wave 7, decision C).
          golf_coaches: { data: [{ id: 'c1', user_id: 'u-c1' }] },
          golf_player_focus_areas: (f) => {
            seen.push(f);
            return {
              data: [
                { id: 'fa-ladder', title: 'Downhill putts inside 6 ft', from_insight_id: 'in-slope', coach_id: 'c1', created_at: '2026-10-12T14:00:00Z' },
                { id: 'fa-lag', title: 'Lag putting from 30 ft', from_insight_id: null, created_at: '2026-10-10T14:00:00Z' },
                { id: 'fa-gone', title: 'From an insight no longer on the page', from_insight_id: 'in-old', created_at: '2026-10-09T14:00:00Z' },
              ],
            };
          },
        };
        const d = await loadPlayerCoachHelm({ playerId: p1 });
        expect(d.proposals).toEqual({
          list: [
            { id: 'fa-ladder', title: 'Downhill putts inside 6 ft', from: 'Downhill putts from 4–6\u00a0ft: a real penalty', coachUserId: 'u-c1' },
            { id: 'fa-lag', title: 'Lag putting from 30 ft', from: null, coachUserId: null },
            { id: 'fa-gone', title: 'From an insight no longer on the page', from: null, coachUserId: null },
          ],
          error: false,
        });
        // Only this player's, on this team or on none, that still wait for an answer (CH13-5).
        const read = seen.find((f) => filter(f, 'eq', 'player_id') === p1)!;
        expect(read.find(([k]) => k === 'or')![1]).toEqual(['team_id.is.null,team_id.eq.t1']);
        expect(filter(read, 'eq', 'team_id')).toBeUndefined();
        expect(filter(read, 'eq', 'status')).toBe('proposed');
        expect(read.find(([k]) => k === 'order')![1]).toEqual(['created_at', { ascending: false }]);
      });

      it('a first run still says what was proposed: no insights yet is not "nothing waiting"', async () => {
        vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
        tables.current = {
          golf_team_members: team,
          golf_coach_insights: { data: [] },
          golf_insight_player_feedback: { data: [] },
          golf_rounds: { data: [] },
          golf_player_focus_areas: { data: [{ id: 'fa-lag', title: 'Lag putting from 30 ft', from_insight_id: null, created_at: null }] },
        };
        const d = await loadPlayerCoachHelm({ playerId: p1 });
        expect(d.insights).toEqual({ list: [], error: false });
        expect(d.proposals).toEqual({ list: [{ id: 'fa-lag', title: 'Lag putting from 30 ft', from: null, coachUserId: null }], error: false });
      });

      it('a player with no team has nothing proposed to them, and none is read', async () => {
        vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1)]);
        const asked: Filters[] = [];
        tables.current = {
          golf_team_members: { data: null },
          golf_player_focus_areas: (f) => {
            asked.push(f);
            return { data: [{ id: 'x', title: 'x', from_insight_id: null }] };
          },
        };
        expect((await loadPlayerCoachHelm({ playerId: p1 })).proposals).toEqual({ list: [], error: false });
        // The proposals are not read (the focus areas made from the insights on the page are: those are by insight, not by player).
        expect(asked.filter((f) => filter(f, 'eq', 'player_id') !== undefined)).toEqual([]);
      });

      it('CH-13205 a failed read is an error, logged, never "nothing proposed", and the insights still load', async () => {
        vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1)]);
        tables.current = { golf_team_members: team, golf_player_focus_areas: { error: { message: 'boom' } } };
        const d = await loadPlayerCoachHelm({ playerId: p1 });
        expect(d.proposals).toEqual({ list: [], error: true });
        expect(d.insights.error).toBe(false);
        expect(logServer).toHaveBeenCalledWith('coachhelm', 'proposals', expect.anything(), 'coachhelm');
      });

      it('CH-13205 a team that could not be read leaves what was proposed unknown, and says so', async () => {
        vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1)]);
        tables.current = { golf_team_members: { error: { message: 'boom' } }, golf_player_focus_areas: { data: [] } };
        expect((await loadPlayerCoachHelm({ playerId: p1 })).proposals).toEqual({ list: [], error: true });
      });

      it('CoachHelm off for them reads nothing else, proposals included', async () => {
        vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValue({ ...on, effectivelyEnabled: false, disabledBy: 'coach', disabledReason: 'Off for the offseason' });
        const asked: Filters[] = [];
        tables.current = {
          golf_team_members: (f) => {
            asked.push(f);
            return team;
          },
          golf_player_focus_areas: (f) => {
            asked.push(f);
            return { data: [] };
          },
        };
        const d = await loadPlayerCoachHelm({ playerId: p1 });
        expect(d.proposals).toEqual({ list: [], error: false });
        expect(asked).toEqual([]);
      });
    });
  });

  describe('the coach', () => {
    const jonah = HELM_PLAYERS.jonah;
    const eli = HELM_PLAYERS.eli;
    const members = { data: [{ player_id: jonah.id }, { player_id: eli.id }] };
    const people = {
      data: [
        { id: eli.id, first_name: 'Eli', last_name: 'Brandt' },
        { id: jonah.id, first_name: 'Jonah', last_name: 'Okafor' },
      ],
    };
    const rows = [slope(jonah.id), bigNumber(jonah.id, 'in-dbl'), penalties(eli.id, 'in-pen-eli')];
    const seen: Filters[] = [];
    beforeEach(() => {
      seen.length = 0;
      vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on });
      vi.mocked(getTopInsightsForPlayers).mockResolvedValue(
        new Map([
          [jonah.id, [slope(jonah.id)]],
          [eli.id, [penalties(eli.id, 'in-pen-eli')]],
        ]),
      );
      vi.mocked(getCoachProgramPulse).mockResolvedValue(
        pulse([
          { id: 'movement-decline', headline: '2 players are scoring worse over their last three rounds', evidence: 'Jonah Okafor +2.1', tone: 'attention', weight: 80 },
          { id: 'signals-open', headline: '3 open signals across 2 players', evidence: 'x', tone: 'neutral', weight: 70 },
        ]),
      );
      tables.current = {
        golf_team_members: (f) => {
          seen.push(f);
          return members;
        },
        golf_players: people,
        golf_coach_insights: (f) => {
          seen.push(f);
          return { data: rows };
        },
        golf_drills: { data: [{ id: 'dr-ladder', description: 'Start 2 ft below the hole.' }] },
        golf_player_focus_areas: { data: [{ from_insight_id: 'in-slope', status: 'proposed' }] },
      };
    });

    it('130802 the team’s players only, each with their top insight and how many signals they have; the pulse without the signals item', async () => {
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(isCoachHelmEnabledForCoach).toHaveBeenCalledWith('c1', undefined, 't1');
      // Only this team's active members are asked for, and only their ids reach every insight read.
      expect(filter(seen[0]!, 'eq', 'team_id')).toBe('t1');
      expect(filter(seen[0]!, 'eq', 'status')).toBe('active');
      const [askedIds, askedOpts] = vi.mocked(getTopInsightsForPlayers).mock.calls[0]!;
      expect([...askedIds].sort()).toEqual([eli.id, jonah.id]);
      expect(askedOpts).toEqual({ limit: 1 });
      expect([...(filter(seen[1]!, 'in', 'player_id') as string[])].sort()).toEqual([eli.id, jonah.id]);
      expect(d.off).toBeNull();
      expect(d.roster).toEqual({ count: 2, error: false });
      expect(d.players.error).toBe(false);
      // Eli's high-priority top insight leads; Jonah has two signals (the slope finding and one strength).
      expect(d.players.list.map((p) => [p.name, p.count, p.top.id])).toEqual([
        ['Eli Brandt', 1, 'in-pen-eli'],
        ['Jonah Okafor', 2, 'in-slope'],
      ]);
      expect(d.withoutSignals).toBe(0);
      expect((await pulseLanded(d)).rows.map((r) => r.id)).toEqual(['movement-decline']);
    });

    it('a focus area already made from the top insight, and the drill’s description, come with it', async () => {
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      const top = d.players.list.find((p) => p.id === jonah.id)!.top;
      expect(top.assigned).toBe('proposed');
      expect(top.week?.text).toBe('Start 2\u00a0ft below the hole.');
      expect(d.players.list.find((p) => p.id === eli.id)!.top.assigned).toBeNull();
    });

    it('only focus areas that still stand count: one that has started, is in progress or paused reads as active, and beats a proposal of the same insight, in either order', async () => {
      const asked: unknown[] = [];
      const answer = (rows: Array<{ from_insight_id: string | null; status: string }>) => (f: Filters) => {
        asked.push(f.find(([k, a]) => k === 'in' && a[0] === 'status')?.[1][1]);
        return { data: rows };
      };
      tables.current = {
        ...tables.current,
        golf_player_focus_areas: answer([
          { from_insight_id: 'in-slope', status: 'proposed' },
          { from_insight_id: 'in-slope', status: 'in_progress' },
          { from_insight_id: 'in-pen-eli', status: 'paused' },
          { from_insight_id: null, status: 'active' },
        ]),
      };
      let d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.players.list.map((p) => [p.name, p.top.assigned])).toEqual([
        ['Eli Brandt', 'active'],
        ['Jonah Okafor', 'active'],
      ]);
      tables.current = {
        ...tables.current,
        golf_player_focus_areas: answer([
          { from_insight_id: 'in-slope', status: 'in_progress' },
          { from_insight_id: 'in-slope', status: 'proposed' },
        ]),
      };
      d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.players.list.find((p) => p.id === jonah.id)!.top.assigned).toBe('active');
      // Only the statuses that still stand are asked for: a declined or completed focus no longer blocks Assign.
      expect(asked[0]).toEqual(['proposed', 'active', 'in_progress', 'paused']);
    });

    it('a failed focus-area read leaves Assign available and is logged; the server’s duplicate guard still holds', async () => {
      tables.current = { ...tables.current, golf_player_focus_areas: { error: { message: 'boom' } } };
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.players.list.every((p) => p.top.assigned === null)).toBe(true);
      expect(logServer).toHaveBeenCalledWith('coachhelm', 'assigned', expect.anything(), 'coachhelm');
    });

    it('counts a player’s signals as the feed would draw them: par scoring rows collapse into one, the same subject once', async () => {
      const par = (n: number) => ({ ...bigNumber(jonah.id, `par${n}`), category: 'scoring' as const, evidence: { ...bigNumber(jonah.id).evidence, metric: `scoring_par_${n}` } });
      tables.current = { ...tables.current, golf_coach_insights: { data: [slope(jonah.id), par(3), par(4), par(5), { ...slope(jonah.id, 'in-slope-dup') }] } };
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.players.list.find((p) => p.id === jonah.id)!.count).toBe(2);
    });

    it('CH-13306 players with no insight yet: an empty list, every one counted as without', async () => {
      vi.mocked(getTopInsightsForPlayers).mockResolvedValue(new Map());
      tables.current = { ...tables.current, golf_coach_insights: { data: [] } };
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.players).toEqual({ list: [], error: false });
      expect(d.withoutSignals).toBe(2);
    });

    it('CH-13310 a player with no insight is counted as without, beside those who have one', async () => {
      vi.mocked(getTopInsightsForPlayers).mockResolvedValue(new Map([[jonah.id, [slope(jonah.id)]]]));
      tables.current = { ...tables.current, golf_coach_insights: { data: [slope(jonah.id)] } };
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.players.list.map((p) => p.name)).toEqual(['Jonah Okafor']);
      expect(d.withoutSignals).toBe(1);
    });

    it('CH-13202 heads that come back empty while insights are on file are the read having failed (the action answers an empty map), never "no signals"', async () => {
      vi.mocked(getTopInsightsForPlayers).mockResolvedValue(new Map());
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.players).toEqual({ list: [], error: true });
      expect(d.roster.error).toBe(false);
      vi.mocked(getTopInsightsForPlayers).mockRejectedValueOnce(new Error('boom'));
      expect((await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).players.error).toBe(true);
    });

    it('CH-13202 a failed visible read is an error, logged', async () => {
      tables.current = { ...tables.current, golf_coach_insights: { error: { message: 'boom' } } };
      expect((await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).players.error).toBe(true);
      expect(logServer).toHaveBeenCalledWith('coachhelm', 'visible', expect.anything(), 'coachhelm');
    });

    it('CH-13202 a failed roster read is an error (never an empty team), and the pulse still loads', async () => {
      tables.current = { ...tables.current, golf_team_members: { error: { message: 'boom' } } };
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.roster).toEqual({ count: 0, error: true });
      expect((await pulseLanded(d)).error).toBe(false);
      expect(logServer).toHaveBeenCalledWith('coachhelm', 'roster', expect.anything(), 'coachhelm');
      tables.current = { ...tables.current, golf_team_members: members, golf_players: { error: { message: 'boom' } } };
      expect((await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).roster.error).toBe(true);
    });

    it('CH-13307 a team with no active players is a real empty roster: nothing else is read', async () => {
      tables.current = { ...tables.current, golf_team_members: { data: [] } };
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(d.roster).toEqual({ count: 0, error: false });
      expect(getTopInsightsForPlayers).not.toHaveBeenCalled();
    });

    it('CH-13203 a pulse that could not be read is its own failure', async () => {
      vi.mocked(getCoachProgramPulse).mockResolvedValue(null);
      const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(await pulseLanded(d)).toEqual({ rows: [], error: true });
      expect(d.players.error).toBe(false);
    });

    it('CH-13305 turned off by the coach, the team, or globally: nothing else is read; a default reason is dropped', async () => {
      vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: 'team', disabledReason: 'Summer break' });
      expect((await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).off).toEqual({ by: 'team', reason: 'Summer break' });
      vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: 'user', disabledReason: 'Disabled by user' });
      expect((await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).off).toEqual({ by: 'user', reason: null });
      vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: null, disabledReason: 'CoachHelm is disabled globally' });
      expect((await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).off).toEqual({ by: 'global', reason: null });
      expect(getTopInsightsForPlayers).not.toHaveBeenCalled();
    });

    it('CH-13202 a failed gate lookup is a failed read, not "off"', async () => {
      vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValueOnce({ ...on, effectivelyEnabled: false, disabledBy: null, disabledReason: 'Coach record lookup failed' });
      vi.mocked(getCoachProgramPulse).mockClear();
      const failed = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
      expect(failed).toMatchObject({ off: null, roster: { error: true } });
      // The pulse still reads (CH-13309 is never drawn over an unread pulse).
      expect(getCoachProgramPulse).toHaveBeenCalledTimes(1);
      vi.mocked(isCoachHelmEnabledForCoach).mockRejectedValueOnce(new Error('gate down'));
      vi.mocked(getCoachProgramPulse).mockClear();
      expect(await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).toMatchObject({ off: null, roster: { error: true } });
      expect(getCoachProgramPulse).toHaveBeenCalledTimes(1);
    });

    describe('the Tour their players’ insights are drawn against (Q-88)', () => {
      const standards = (asked: string[]) => (f: Filters) => {
        const tour = filter(f, 'eq', 'tour') as string;
        asked.push(tour);
        return { data: [{ metric_id: 'penalty_rate_per_round', pga_tour_value: tour === 'lpga' ? 0.4 : 0.3 }] };
      };
      const eliGauge = async () => (await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' })).players.list.find((p) => p.id === eli.id)!.top.evidence.gauge;

      it('the team’s own tour, read for the team the coach is working in: men’s the PGA rows, women’s the LPGA rows', async () => {
        const asked: string[] = [];
        const teamsAsked: Filters[] = [];
        tables.current = {
          ...tables.current,
          golf_teams: (f) => {
            teamsAsked.push(f);
            return { data: { gender: 'mens' } };
          },
          golf_pga_standards: standards(asked),
        };
        expect(await eliGauge()).toMatchObject({ cmp: 'Tour 0.3', sec: null });
        expect(filter(teamsAsked[0]!, 'eq', 'id')).toBe('t1');
        tables.current = { ...tables.current, golf_teams: { data: { gender: 'womens' } } };
        expect(await eliGauge()).toMatchObject({ cmp: 'LPGA Tour 0.4', sec: null });
        expect(asked).toEqual(['pga', 'lpga']);
      });

      it('a team row that cannot be read claims no benchmark: it is logged, no Tour is read, and the players still load', async () => {
        const asked: string[] = [];
        tables.current = { ...tables.current, golf_teams: { error: { message: 'boom' } }, golf_pga_standards: standards(asked) };
        const d = await loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
        expect(d.players.error).toBe(false);
        expect(d.players.list.find((p) => p.id === eli.id)!.top.evidence.gauge).toBeNull();
        expect(asked).toEqual([]);
        expect(logServer).toHaveBeenCalledWith('coachhelm', 'team', expect.anything(), 'coachhelm');
      });

      it('a metric the tour has no value for draws no comparison', async () => {
        tables.current = {
          ...tables.current,
          golf_teams: { data: { gender: 'mens' } },
          golf_pga_standards: { data: [{ metric_id: 'sg_total', pga_tour_value: 0.1 }, { metric_id: 'penalty_rate_per_round', pga_tour_value: null }] },
        };
        expect(await eliGauge()).toBeNull();
      });
    });
  });
});

// ── The route ──────────────────────────────────────────────────────────────

describe('CoachHelm route', () => {
  const on = { userEnabled: true, teamEnabled: true, effectivelyEnabled: true, disabledReason: null, disabledBy: null } as const;
  beforeEach(() => {
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on });
    vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValue({ ...on });
    vi.mocked(getCoachProgramPulse).mockResolvedValue({
      items: [],
      latest_round_at: null,
      players_without_rounds: 0,
      players_with_recent_rounds: 0,
      recent_window_days: 30,
      active_roster: 1,
      as_of: '2026-10-14T12:00:00Z',
    });
    vi.mocked(getTopInsightsForPlayers).mockResolvedValue(new Map([['pl-jonah', [slope('pl-jonah')]]]));
    vi.mocked(getInsightsForPlayer).mockResolvedValue([slope('pl-jonah')]);
    tables.current = {
      golf_team_members: { data: [{ player_id: 'pl-jonah' }] },
      golf_players: { data: [{ id: 'pl-jonah', first_name: 'Jonah', last_name: 'Okafor' }] },
      golf_coach_insights: { data: [slope('pl-jonah')] },
      golf_drills: { data: [] },
      golf_player_focus_areas: { data: [] },
    };
  });

  it('?view=development (every stored dev-plan notification) lands on Stats Development, not a placeholder (swap audit §14 D4)', async () => {
    session.current = { userId: 'u2', role: 'player', coach: null, player: { id: 'pl-jonah' } };
    await expect(ClubhouseCoachHelmRoute({ view: 'development' })).rejects.toThrow('redirect:/golf/dashboard/stats?tab=dev');
  });

  it('no session renders nothing here', async () => {
    session.current = null;
    expect(await ClubhouseCoachHelmRoute()).toBeNull();
  });

  it('CH-13308 a coach with no team gets a first-run page, not an error or a redirect', async () => {
    session.current = { userId: 'u1', role: 'coach', coach: { id: 'c1', organization_id: 'org1' }, player: null };
    teamOf.current = null;
    render(wrap(await ClubhouseCoachHelmRoute()));
    expect(code('CH-13308')!.textContent).toMatch(/You aren’t on a team yet.*CoachHelm reads the rounds your players post/);
    expect(getTopInsightsForPlayers).not.toHaveBeenCalled();
  });

  it('CH-13308 a coach session whose resolved team is not a coach team is never handed a team’s players', async () => {
    session.current = { userId: 'u1', role: 'coach', coach: { id: 'c1', organization_id: 'org1' }, player: null };
    teamOf.current = { role: 'player', teamId: 't1', playerId: 'pl-jonah' };
    render(wrap(await ClubhouseCoachHelmRoute()));
    expect(code('CH-13308')).not.toBeNull();
    expect(getTopInsightsForPlayers).not.toHaveBeenCalled();
  });

  it('130803 a player needs no team: their Your week is built from the session’s own player id', async () => {
    session.current = { userId: 'u2', role: 'player', coach: null, player: { id: 'pl-jonah' } };
    teamOf.current = null;
    const out = (await ClubhouseCoachHelmRoute()) as { props: { children: { props: { playerId?: string } } } } | null;
    expect(out).not.toBeNull();
    expect(JSON.stringify(out)).toContain('pl-jonah');
  });

  const noView = { searchParams: Promise.resolve({}) };
  it('130805 the page gives a coach or player the CoachHelm screen; no session goes to sign in', async () => {
    const isRoute = (el: unknown) => (el as { type?: unknown } | null)?.type === ClubhouseCoachHelmRoute;
    gate.on = true;
    session.current = { userId: 'u1', role: 'coach', coach: { id: 'c1', organization_id: 'org1' }, player: null };
    expect(isRoute(await GolfCoachHelmPage(noView))).toBe(true);
    session.current = { userId: 'u2', role: 'player', coach: null, player: { id: 'pl-jonah' } };
    expect(isRoute(await GolfCoachHelmPage(noView))).toBe(true);
    expect(((await GolfCoachHelmPage({ searchParams: Promise.resolve({ view: 'development' }) })) as { props: { view?: string } }).props.view).toBe('development');
    session.current = null;
    await expect(GolfCoachHelmPage(noView)).rejects.toThrow('redirect:/golf/login');
  });

  it('the loading file is the CoachHelm skeleton', async () => {
    const Loading = (await import('@/app/golf/(dashboard)/dashboard/coachhelm/loading')).default;
    render(
      <ClubhouseMarker>
        <Loading />
      </ClubhouseMarker>,
    );
    expect(screen.getByRole('main', { name: 'Loading CoachHelm' }).getAttribute('data-ch-wait')).toBe('your-week');
  });
});

describe('CoachHelm · the putting card says the Tour figure once (F-0070)', () => {
  const putts = (): EvidenceInsight => {
    const b = breakBias(HELM_PLAYERS.jonah.id);
    return {
      ...b,
      title: '5-10 ft putting: 35%',
      content: 'You make 35% of putts from 5-10 ft over your last 8 rounds (30 days, 40 attempts, likely 22–50%). PGA Tour players make 62%.',
      evidence: { ...b.evidence, metric: 'putts_made_5_10ft_pct', metric_label: 'Putts Made 5-10 ft', your_value: 35, your_value_display: '35%', comparison_value: 62.2, comparison_label: 'PGA Tour make % avg', comparison_source: 'pga_baseline' },
    } as EvidenceInsight;
  };
  it('the gauge reads "PGA Tour 62%", the whole number the prose uses', () => {
    expect(toChInsight(putts()).evidence.gauge).toMatchObject({ you: '35%', cmp: 'PGA Tour 62%' });
  });
  it('the audit does not repeat the comparison the gauge already draws', () => {
    const i = toChInsight(putts(), { viewer: { role: 'coach', first: 'Owen' }, engine: { now: '2026-10-21T00:00:00Z', viewer: { role: 'coach', first: 'Owen' } } });
    const audit = (i as { engine?: { audit?: Array<{ k: string; v: string }> } }).engine?.audit ?? [];
    expect(audit.map((l) => l.v).join(' | ')).not.toContain('62');
  });
});
