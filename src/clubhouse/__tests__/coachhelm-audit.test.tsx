import { LazyMotion, domAnimation } from 'motion/react';
import type { EvidenceInsight } from '@/app/golf/actions/insight-delivery';
import { cleanup, render, screen } from '@testing-library/react';
import { Suspense } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resolved, underSwitchFrame } from './route-view';

/** The CoachHelm audit's code fixes (swap audit section 13), through the loaders, the route and the screens. */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm' }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
vi.mock('@/app/golf/actions/development', () => ({ createFocusAreaFromInsightV2: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/insight-delivery', () => ({ getInsightsForPlayer: vi.fn(), getTopInsightsForPlayers: vi.fn() }));
vi.mock('@/lib/coachhelm/core/gate', () => ({ isCoachHelmEnabledForPlayer: vi.fn(), isCoachHelmEnabledForCoach: vi.fn() }));
vi.mock('@/lib/coachhelm/v3/chat/request-cache', () => ({ getCoachProgramPulse: vi.fn(), getCoachChatContext: async () => ({ roster: [] }) }));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => Promise.resolve(teamOf.current) }));
vi.mock('../data/coachhelm-chat', () => ({ loadAskCoachHelm: vi.fn(async () => ({ status: 'noRoster', teamName: 'Finley University' })) }));
vi.mock('../screens/coachhelm/chat/Ask', () => ({ Ask: ({ load }: { load: { status: string } }) => <div data-testid="ask" data-status={load.status} /> }));

import { getInsightsForPlayer, getTopInsightsForPlayers } from '@/app/golf/actions/insight-delivery';
import { isCoachHelmEnabledForCoach, isCoachHelmEnabledForPlayer } from '@/lib/coachhelm/core/gate';
import { getCoachProgramPulse } from '@/lib/coachhelm/v3/chat/request-cache';
import { loadCoachCoachHelm, loadCoachHelmGate, loadPlayerCoachHelm } from '../data/coachhelm';
import { loadAskCoachHelm } from '../data/coachhelm-chat';
import { ClubhouseCoachHelmRoute } from '../routes/coachhelm';
import { bigNumber, HELM_PLAYERS, parType, penalties, puttBalanced, slope, teeInconclusive } from '../preview/fixtures-coachhelm';
import { ToastProvider } from '../ui/Toast';

const jonah = HELM_PLAYERS.jonah;
const eli = HELM_PLAYERS.eli;
const on = { userEnabled: true, teamEnabled: true, effectivelyEnabled: true, disabledReason: null, disabledBy: null } as const;
type Filters = Array<[string, unknown[]]>;
const filter = (f: Filters, key: string, col: string) => f.find(([k, a]) => k === key && a[0] === col)?.[1][1];

const wrap = (node: React.ReactNode) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>
      <div className="ch-root" data-ui="clubhouse">
        {node}
      </div>
    </ToastProvider>
  </LazyMotion>
);
const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
const refreshedOn = (i: EvidenceInsight, iso: string): EvidenceInsight => ({ ...i, metadata: { last_refreshed_at: iso } });
/** A read whose own window has ended, so it is dated by that day and not by the player's newest round. */
const through = (i: EvidenceInsight, window_end: string): EvidenceInsight => ({ ...i, evidence: { ...i.evidence, window_end } });
const countable = (player_id: string, round_date: string, id = `r-${round_date}`) => ({ id, player_id, round_date, total_score: 80, front_nine: 40, back_nine: 40, holes_played: 18, total_putts: 31 });

beforeEach(() => {
  logServer.mockClear();
  router.refresh.mockClear();
  vi.mocked(getInsightsForPlayer).mockReset();
  vi.mocked(getTopInsightsForPlayers).mockReset();
  vi.mocked(isCoachHelmEnabledForPlayer).mockReset();
  vi.mocked(isCoachHelmEnabledForCoach).mockReset();
  vi.mocked(getCoachProgramPulse).mockReset();
  vi.mocked(loadAskCoachHelm).mockClear();
});
afterEach(() => {
  cleanup();
  tables.current = {};
  session.current = null;
  teamOf.current = null;
});

// ── The player's loader ────────────────────────────────────────────────────

describe('the player’s board, loaded', () => {
  const p1 = jonah.id;
  beforeEach(() => {
    vi.mocked(isCoachHelmEnabledForPlayer).mockResolvedValue({ ...on });
    tables.current = { golf_team_members: { data: null }, golf_drills: { data: [] }, golf_player_focus_areas: { data: [] }, golf_rounds: { data: [] } };
  });

  it('CH13-11 a card that states no finding is not on the player’s board', async () => {
    vi.mocked(getInsightsForPlayer).mockResolvedValue([teeInconclusive(p1), parType(p1), puttBalanced(p1), slope(p1)]);
    const d = await loadPlayerCoachHelm({ playerId: p1 });
    expect(d.insights.list.map((i) => i.id)).toEqual(['in-slope']);
  });

  it('CH13-11 only notes: the first-run page (rounds counted), not an error and not a blank board', async () => {
    vi.mocked(getInsightsForPlayer).mockResolvedValue([teeInconclusive(p1), parType(p1)]);
    tables.current = { ...tables.current, golf_rounds: { data: [countable(p1, '2026-09-30'), countable(p1, '2026-09-28')] } };
    const d = await loadPlayerCoachHelm({ playerId: p1 });
    expect(d.insights).toEqual({ list: [], error: false });
    expect(d.rounds).toBe(2);
  });

  it('CH13-13 the text is the player’s own: the coach’s "have the player" is gone from the card, the reasoning and This week', async () => {
    const approach = { ...slope(p1), content: "Across your last 55 approaches you found the green 73%. Recommended: have the player log club and pin position for the next ten approaches." };
    vi.mocked(getInsightsForPlayer).mockResolvedValue([approach]);
    tables.current = { ...tables.current, golf_drills: { data: [{ id: 'dr-ladder', description: 'Have the player start 2 ft below the hole.' }] } };
    const d = await loadPlayerCoachHelm({ playerId: p1 });
    const i = d.insights.list[0]!;
    expect(i.lede).toBe('Across your last 55 approaches you found the green 73%.');
    expect(i.why).toBe('Recommended: log club and pin position for the next ten approaches.');
    expect(i.week?.text).toBe('Start 2\u00a0ft below the hole.');
    expect(JSON.stringify(i)).not.toMatch(/the player/i);
  });

  it('CH13-3 a read from before the newest completed round is marked out of date, from that round’s day; one refreshed after it is not', async () => {
    const old = through(refreshedOn(slope(p1), '2026-09-28T02:30:43Z'), '2026-09-27');
    const fresh = through(refreshedOn(penalties(p1), '2026-09-30T02:30:43Z'), '2026-09-30');
    vi.mocked(getInsightsForPlayer).mockResolvedValue([old, fresh]);
    const seen: Filters[] = [];
    tables.current = {
      ...tables.current,
      golf_rounds: (f) => {
        seen.push(f);
        return { data: [countable(p1, '2026-09-30'), countable(p1, '2026-09-29')] };
      },
    };
    const d = await loadPlayerCoachHelm({ playerId: p1 });
    expect(d.insights.list.find((i) => i.id === 'in-slope')!.stale).toEqual({ newestRound: 'Sep 30' });
    expect(d.insights.list.find((i) => i.id === 'in-pen')!.stale).toBeNull();
    // The rounds read is the player's own completed rounds, from the earliest day that could matter, and writes nothing.
    expect(filter(seen[0]!, 'in', 'player_id')).toEqual([p1]);
    expect(filter(seen[0]!, 'eq', 'status')).toBe('completed');
    expect(filter(seen[0]!, 'eq', 'is_test')).toBe(false);
    expect(filter(seen[0]!, 'gte', 'round_date')).toBe('2026-09-28');
  });

  it('CH13-3 a round that is not countable does not make a read out of date', async () => {
    vi.mocked(getInsightsForPlayer).mockResolvedValue([refreshedOn(slope(p1), '2026-09-28T02:30:43Z')]);
    tables.current = { ...tables.current, golf_rounds: { data: [{ ...countable(p1, '2026-09-30'), front_nine: null, back_nine: null }] } };
    expect((await loadPlayerCoachHelm({ playerId: p1 })).insights.list[0]!.stale).toBeNull();
  });

  it('CH13-3 a rounds read that fails is logged and leaves the reads as they are: it is never a failed page', async () => {
    vi.mocked(getInsightsForPlayer).mockResolvedValue([refreshedOn(slope(p1), '2026-09-28T02:30:43Z')]);
    tables.current = { ...tables.current, golf_rounds: { error: { message: 'boom' } } };
    const d = await loadPlayerCoachHelm({ playerId: p1 });
    expect(d.insights.error).toBe(false);
    expect(d.insights.list[0]!.stale).toBeNull();
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'newestRounds', expect.anything(), 'coachhelm');
  });

  it('CH-C30 a read that names no window end is dated by the player’s newest round, looked for a year back', async () => {
    vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1)]);
    const seen: Filters[] = [];
    tables.current = {
      ...tables.current,
      golf_rounds: (f) => {
        seen.push(f);
        return { data: [countable(p1, '2026-09-17')] };
      },
    };
    const d = await loadPlayerCoachHelm({ playerId: p1 });
    expect(d.insights.list[0]!.evidence.asOf).toBe('As of Sep 17');
    const since = seen.map((f) => filter(f, 'gte', 'round_date')).find(Boolean) as string;
    const days = (Date.now() - Date.parse(`${since}T00:00:00Z`)) / 86_400_000;
    expect(days).toBeGreaterThan(363);
    expect(days).toBeLessThan(368);
  });

  it('CH13-3 a page with no reads asks for no newest round', async () => {
    vi.mocked(getInsightsForPlayer).mockResolvedValue([]);
    const dated: Filters[] = [];
    tables.current = {
      ...tables.current,
      golf_rounds: (f) => {
        if (filter(f, 'in', 'player_id')) dated.push(f);
        return { data: [] };
      },
    };
    await loadPlayerCoachHelm({ playerId: p1 });
    expect(dated).toEqual([]);
  });

  it('CH13-16 an insight a focus area was made from reads as assigned on the player’s board too', async () => {
    vi.mocked(getInsightsForPlayer).mockResolvedValue([slope(p1), penalties(p1)]);
    tables.current = { ...tables.current, golf_player_focus_areas: { data: [{ from_insight_id: 'in-slope', status: 'proposed' }] } };
    const d = await loadPlayerCoachHelm({ playerId: p1 });
    expect(d.insights.list.map((i) => [i.id, i.assigned])).toEqual([
      ['in-slope', 'proposed'],
      ['in-pen', null],
    ]);
  });
});

// ── The coach's loader ─────────────────────────────────────────────────────

describe('the coach’s board, loaded', () => {
  const members = { data: [{ player_id: jonah.id }, { player_id: eli.id }] };
  const people = {
    data: [
      { id: eli.id, first_name: 'Eli', last_name: 'Brandt' },
      { id: jonah.id, first_name: 'Jonah', last_name: 'Okafor' },
    ],
  };
  const heads = (m: Array<[string, EvidenceInsight]>) => vi.mocked(getTopInsightsForPlayers).mockResolvedValue(new Map(m.map(([id, i]) => [id, [i]])));
  const load = (visible: EvidenceInsight[], extra: import('./supabase-fake').ChFakeTables = {}) => {
    tables.current = { golf_team_members: members, golf_players: people, golf_coach_insights: { data: visible }, golf_drills: { data: [] }, golf_player_focus_areas: { data: [] }, golf_rounds: { data: [] }, ...extra };
    return loadCoachCoachHelm({ coachId: 'c1', teamId: 't1' });
  };
  beforeEach(() => {
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on });
    vi.mocked(getCoachProgramPulse).mockResolvedValue({ items: [], latest_round_at: null, players_without_rounds: 0, players_with_recent_rounds: 0, recent_window_days: 30, active_roster: 2, as_of: '2026-10-14T12:00:00Z' });
  });

  it('CH13-4 a strength, a note and a stale read are not open signals; a player with nothing but those has none, not one', async () => {
    heads([
      [jonah.id, slope(jonah.id)],
      [eli.id, bigNumber(eli.id, 'in-dbl-eli')],
    ]);
    // Jonah: the slope finding, a strength, two notes. Eli: a strength and a note.
    const d = await load(
      [slope(jonah.id), bigNumber(jonah.id, 'in-dbl'), teeInconclusive(jonah.id), parType(jonah.id), bigNumber(eli.id, 'in-dbl-eli'), puttBalanced(eli.id)],
      { golf_teams: { data: { gender: 'mens' } }, golf_pga_standards: { data: [{ metric_id: 'big_number_rate', pga_tour_value: 2 }] } },
    );
    expect(d.players.list.map((p) => [p.name, p.top.kind, p.count])).toEqual([
      ['Jonah Okafor', 'finding', 1],
      ['Eli Brandt', 'strength', 0],
    ]);
  });

  it('CH13-4 a player’s findings are counted as the board would draw them: the Tour value, not the college cohort, decides a strength', async () => {
    heads([[jonah.id, penalties(jonah.id)]]);
    const rows = [penalties(jonah.id), bigNumber(jonah.id, 'in-dbl')];
    // Without a Tour value for big_number_rate the college comparison says nothing, so it is a finding; with one (2%, and 1.6% is under it) it is working.
    expect((await load(rows, { golf_teams: { data: { gender: 'mens' } } })).players.list[0]!.count).toBe(2);
    const withTour = await load(rows, { golf_teams: { data: { gender: 'mens' } }, golf_pga_standards: { data: [{ metric_id: 'big_number_rate', pga_tour_value: 2 }] } });
    expect(withTour.players.list[0]!.count).toBe(1);
  });

  it('CH13-11 a player whose top card states no finding is still listed, as a note, last, with no open signal', async () => {
    heads([
      [jonah.id, teeInconclusive(jonah.id)],
      [eli.id, slope(eli.id)],
    ]);
    const d = await load([teeInconclusive(jonah.id), slope(eli.id)]);
    expect(d.players.list.map((p) => [p.name, p.top.kind, p.count])).toEqual([
      ['Eli Brandt', 'finding', 1],
      ['Jonah Okafor', 'note', 0],
    ]);
    expect(d.withoutSignals).toBe(0);
  });

  it('CH13-3 a top read from before the player’s newest round is marked, does not count, and the rounds are read from the earliest day that could matter', async () => {
    const stale = through(refreshedOn(slope(jonah.id), '2026-09-28T02:30:43Z'), '2026-09-27');
    const current = through(refreshedOn(penalties(eli.id, 'in-pen-eli'), '2026-10-02T02:30:43Z'), '2026-10-01');
    heads([
      [jonah.id, stale],
      [eli.id, current],
    ]);
    const seen: Filters[] = [];
    const d = await load([stale, current], {
      golf_rounds: (f) => {
        seen.push(f);
        return { data: [countable(jonah.id, '2026-10-01'), countable(eli.id, '2026-10-01')] };
      },
    });
    const byName = Object.fromEntries(d.players.list.map((p) => [p.name, p]));
    expect(byName['Jonah Okafor']!.top.stale).toEqual({ newestRound: 'Oct 1' });
    expect(byName['Jonah Okafor']!.count).toBe(0);
    expect(byName['Eli Brandt']!.top.stale).toBeNull();
    expect(byName['Eli Brandt']!.count).toBe(1);
    expect([...(filter(seen[0]!, 'in', 'player_id') as string[])].sort()).toEqual([eli.id, jonah.id]);
    expect(filter(seen[0]!, 'gte', 'round_date')).toBe('2026-09-28');
    // The stale player sorts after the current one.
    expect(d.players.list.map((p) => p.name)).toEqual(['Eli Brandt', 'Jonah Okafor']);
  });

  it('CH13-13 the text is about the player, by their first name', async () => {
    heads([[jonah.id, slope(jonah.id)]]);
    const d = await load([slope(jonah.id)]);
    const top = d.players.list.find((p) => p.id === jonah.id)!.top;
    expect(top.lede).toMatch(/^From 4–6\u00a0ft, Jonah is making 58%/);
    expect(top.why).toContain("Jonah’s game");
    // What is drawn is about Jonah; only what a focus area is saved with (assignAs) stays the insight's own, in the second person.
    expect(JSON.stringify({ ...top, assignAs: undefined })).not.toMatch(/\byou('re)?\b/i);
    expect(top.assignAs.description).toMatch(/^From 4–6 ft, you’re making 58%/);
  });

  it('CH13-13 a player with no name on file keeps the text as written', async () => {
    heads([[jonah.id, slope(jonah.id)]]);
    const d = await load([slope(jonah.id)], { golf_players: { data: [{ id: jonah.id, first_name: null, last_name: null }] } });
    expect(d.players.list[0]!.name).toBe('Player');
    expect(d.players.list[0]!.top.lede).toMatch(/you're making 58%/);
  });
});

// ── The gate, for the board and for Ask ────────────────────────────────────

describe('CH13-20 CoachHelm on, off or unread for a coach', () => {
  it('on, off by the coach, the team or GolfHelm, and a lookup that failed', async () => {
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on });
    expect(await loadCoachHelmGate('c1')).toEqual({ status: 'on' });
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on, effectivelyEnabled: false, userEnabled: false, disabledBy: 'user', disabledReason: 'Offseason' });
    expect(await loadCoachHelmGate('c1')).toEqual({ status: 'off', off: { by: 'user', reason: 'Offseason' } });
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on, effectivelyEnabled: false, teamEnabled: false, disabledBy: 'team', disabledReason: 'Disabled by team' });
    expect(await loadCoachHelmGate('c1')).toEqual({ status: 'off', off: { by: 'team', reason: null } });
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on, effectivelyEnabled: false, disabledBy: null, disabledReason: 'CoachHelm is disabled globally' });
    expect(await loadCoachHelmGate('c1')).toEqual({ status: 'off', off: { by: 'global', reason: null } });
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on, effectivelyEnabled: false, disabledBy: null, disabledReason: 'Coach record lookup failed' });
    expect(await loadCoachHelmGate('c1')).toEqual({ status: 'failed' });
    vi.mocked(isCoachHelmEnabledForCoach).mockRejectedValue(new Error('down'));
    expect(await loadCoachHelmGate('c1')).toEqual({ status: 'failed' });
    expect(logServer).toHaveBeenCalledWith('coachhelm', 'gate', expect.anything(), 'coachhelm');
  });
});

describe('CH13-20 the Ask address respects the CoachHelm switch, as the board does', () => {
  const asCoach = () => {
    session.current = { userId: 'u1', role: 'coach', coach: { id: 'c1', organization_id: 'org1' }, player: null };
    teamOf.current = { role: 'coach', teamId: 't1', coachId: 'c1' };
  };

  it('CoachHelm on: the chat (its own Suspense, which draws the Ask skeleton while the chat reads)', async () => {
    asCoach();
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on });
    // Under the coach's one switch, mounted above the view (N13C-67).
    const el = underSwitchFrame(await ClubhouseCoachHelmRoute({ view: 'ask' })) as { type: unknown; props: { fallback: unknown } };
    expect(el.type).toBe(Suspense);
    expect(el.props.fallback).not.toBeNull();
    // The gate is read inside the boundary, after the page has been handed back, and before the chat is.
    expect(isCoachHelmEnabledForCoach).not.toHaveBeenCalled();
    await resolved(el);
    expect(isCoachHelmEnabledForCoach).toHaveBeenCalledWith('c1', undefined, expect.any(String));
    expect(loadAskCoachHelm).toHaveBeenCalledTimes(1);
  });

  it('CH-13305 CoachHelm off for the coach, their team or GolfHelm: the board’s own "CoachHelm is off" page, no chat read, no tab strip', async () => {
    asCoach();
    vi.mocked(isCoachHelmEnabledForCoach).mockResolvedValue({ ...on, effectivelyEnabled: false, teamEnabled: false, disabledBy: 'team', disabledReason: 'Disabled by team' });
    render(wrap(await resolved(await ClubhouseCoachHelmRoute({ view: 'ask' }))));
    expect(code('CH-13305')!.textContent).toMatch(/CoachHelm is off.*Your team has turned CoachHelm off/);
    expect(screen.queryByTestId('ask')).toBeNull();
    expect(loadAskCoachHelm).not.toHaveBeenCalled();
    expect(code('CH-13923')).toBeNull();
  });

  it('a lookup that failed is Ask’s own "did not load", never an open chat', async () => {
    asCoach();
    vi.mocked(isCoachHelmEnabledForCoach).mockRejectedValue(new Error('down'));
    render(wrap(await resolved(await ClubhouseCoachHelmRoute({ view: 'ask' }))));
    expect(screen.getByTestId('ask').getAttribute('data-status')).toBe('failed');
    expect(loadAskCoachHelm).not.toHaveBeenCalled();
  });
});
