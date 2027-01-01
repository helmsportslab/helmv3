import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Rounds (P011) review: every numbered state in docs/clubhouse/catalog/rounds.md for /rounds/[id], found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }));
const redirectSpy = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  }),
);
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/rounds/x', redirect: redirectSpy }));
const logServer = vi.hoisted(() => vi.fn());
vi.mock('../lib/track-server', () => ({ chLogServer: logServer }));
const tables = vi.hoisted(() => ({ current: {} as import('./supabase-fake').ChFakeTables }));
vi.mock('@/lib/supabase/server', async () => (await import('./supabase-fake')).fakeServer(tables));
const session = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('@/lib/auth/session', () => ({ getGolfSessionProfile: () => Promise.resolve(session.current) }));
const teamOf = vi.hoisted(() => ({ current: null as unknown }));
vi.mock('../routes/team', () => ({ resolveClubhouseTeam: () => Promise.resolve(teamOf.current) }));

const debrief = vi.hoisted(() => ({ read: vi.fn(() => Promise.resolve(null as unknown)) }));
vi.mock('../data/round-debrief', () => ({ loadRoundDebrief: debrief.read }));

import { loadRoundReview } from '../data/round-review';
import { distribution, nineOf, toHoles, toShot, type ChRoundReview, type ChShotRow } from '../data/round-review-shape';
import { HISTORY_FAILED } from '../data/round-history-shape';
import { ClubhouseRoundReviewRoute } from '../routes/round-review';
import { firstHole, RoundReview } from '../screens/rounds/RoundReview';
import { isRebuilt } from '../shell/nav';
import { ToastProvider } from '../ui/Toast';
import { ClubhouseMarker } from '../shell/context';
import ReviewLoading from '@/app/golf/(dashboard)/dashboard/rounds/[id]/loading';
import {
  PREVIEW_REVIEW,
  PREVIEW_REVIEW_COACH,
  PREVIEW_REVIEW_HOLE_BY_HOLE,
  PREVIEW_REVIEW_HOLES,
  PREVIEW_REVIEW_NO_HOLES,
  PREVIEW_REVIEW_NO_SHOTS,
  PREVIEW_REVIEW_ROUND,
  PREVIEW_REVIEW_SHOTS,
  PREVIEW_REVIEW_TOTAL_ONLY,
} from '../preview/fixtures-round-review';

const code = (c: string) => document.querySelector(`[data-ch-code="${c}"]`);
async function expectCode(c: string, text?: RegExp) {
  await waitFor(() => expect(code(c)).not.toBeNull());
  if (text) expect(code(c)!.textContent).toMatch(text);
}
const wrap = (node: React.ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const show = (r: ChRoundReview) => wrap(<RoundReview review={r} />);
/** The chosen hole, as its card names it: "Hole 2, Par 5, 518 yards". */
const holeTitle = () => {
  const h = screen.getByRole('heading', { level: 2, name: /^Hole \d+$/ });
  return `${h.textContent}, ${h.closest('.ch-rv-hole')!.querySelector('.ch-rv-sub')!.textContent}`;
};
const scorecard = () => document.getElementById('ch-rcard')!;

beforeEach(() => {
  // jsdom has no layout to scroll: a chip and the chart bring the hole's card into view.
  Element.prototype.scrollIntoView = vi.fn();
  hapticSpy.mockClear();
  router.refresh.mockClear();
  logServer.mockClear();
  redirectSpy.mockClear();
});
afterEach(() => {
  tables.current = {};
});

describe('112401 Round review, on screen', () => {
  it('110102 the hero: date and type, course, tees with yards, rating and slope, then the score and to par', () => {
    show(PREVIEW_REVIEW);
    const hero = screen.getByRole('banner');
    expect(within(hero).getByText('Oct 14, practice')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Finley GC' })).toBeTruthy();
    expect(within(scorecard()).getByText('Blue tees, 6,984 yds · 73.1 / 133')).toBeTruthy();
    expect(within(hero).getByText('74')).toBeTruthy();
    expect(within(hero).getByText('+2 to par')).toBeTruthy();
  });

  it('under par, level, and nine holes each read in words', () => {
    const line = () => document.querySelector('.ch-rf__line')!.textContent;
    const first = show({ ...PREVIEW_REVIEW, score: 70, toPar: -2 });
    expect(line()).toBe('−2 to par');
    first.unmount();
    const second = show({ ...PREVIEW_REVIEW, score: 72, toPar: 0 });
    expect(line()).toBe('Level par');
    second.unmount();
    show({ ...PREVIEW_REVIEW, holes: PREVIEW_REVIEW.holes.slice(0, 9), holesPlayed: 9, score: 37, toPar: 1 });
    expect(line()).toBe('+1, 9 holes');
  });

  // W47 (12 Nov): the score was said three times: the hero, the card's head, and a strip of the card's own totals (front,
  // back, putts, fairways, greens). The hero says it; the card's head is its name and tees; the strip is gone while the
  // card is drawn (the zones below say the rest: the distribution, the putting split).
  it('111811 W47 with the card drawn, the score is said once: no total in the card head, no strip of its totals', () => {
    show(PREVIEW_REVIEW);
    expect(within(screen.getByRole('banner')).getByText('74')).toBeTruthy();
    expect(within(scorecard()).getByRole('heading', { name: 'Scorecard' }).closest('.ch-rcard-wrap, section')!.querySelector('.ch-rv-sub')!.textContent).not.toMatch(/\b74\b/);
    expect(document.querySelector('.ch-rv-figs')).toBeNull();
    for (const k of ['Front 9', 'Back 9', 'Putts', 'Fairways', 'Greens']) expect(screen.queryByText(k, { selector: 'dt' })).toBeNull();
    // Zone 1's read keeps its headline, not the card's Out and In again.
    expect(screen.queryByText(/^Out \d+ · In \d+$/)).toBeNull();
  });

  it('111811 a round posted as a total keeps the five figures: there is no card to say them', () => {
    show(PREVIEW_REVIEW_TOTAL_ONLY);
    for (const k of ['Front 9', 'Back 9', 'Putts', 'Fairways', 'Greens']) expect(screen.getByText(k, { selector: 'dt' })).toBeTruthy();
  });

  it('110102 opens on the first hole over par, with every shot: club, distances, where it finished, the miss and the read', () => {
    show(PREVIEW_REVIEW);
    expect(holeTitle()).toBe('Hole 2, Par 5, 518 yards');
    const shots = [...document.querySelectorAll('.ch-rv-shots > li')].map((li) => li.textContent!.replaceAll('\u00a0', ' '));
    // Three shots to the green and the three putts that finish the hole, in one row.
    expect(shots).toHaveLength(4);
    expect(shots[0]).toBe('1Rough, Tee from 518 yds Driver, missed right238 yds left');
    expect(shots[3]).toMatch(/^43 putts/);
    expect(shots[3]).toMatch(/3 ft, straight, level$/);
  });

  it('CH-11704 picking a hole on the card, or stepping, shows its shots with the selection haptic', async () => {
    const user = userEvent.setup();
    show(PREVIEW_REVIEW);
    await user.click(screen.getByRole('button', { name: 'Hole 5' }));
    expect(holeTitle()).toBe('Hole 5, Par 4, 425 yards');
    expect(screen.getByRole('button', { name: 'Hole 5' }).getAttribute('aria-pressed')).toBe('true');
    expect(hapticSpy).toHaveBeenCalledWith('select');
    hapticSpy.mockClear();
    await user.click(screen.getByRole('button', { name: 'Next hole' }));
    expect(holeTitle()).toMatch(/^Hole 6,/);
    expect(hapticSpy).toHaveBeenCalledWith('select');
    await user.click(screen.getByRole('button', { name: 'Hole 1' }));
    expect((screen.getByRole('button', { name: 'Previous hole' }) as HTMLButtonElement).disabled).toBe(true);
    await user.click(screen.getByRole('button', { name: 'Hole 18' }));
    expect((screen.getByRole('button', { name: 'Next hole' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('CH-11704 a tap on a score picks that hole too, as the hole number does; the Tot cell picks nothing', async () => {
    const user = userEvent.setup();
    show(PREVIEW_REVIEW);
    // The score is a real button filling its cell (role and press), out of the tab order: the hole number is the keyboard's stop.
    const score = document.querySelector<HTMLButtonElement>('.ch-rv-nine .is-score td[data-hole="12"] > button')!;
    expect(score.tagName).toBe('BUTTON');
    expect(score.tabIndex).toBe(-1);
    // VoiceOver still reaches it by swipe: its name says the hole, and the mark inside is no image (MAC-20).
    expect(score.getAttribute('aria-label')).toMatch(/^Hole 12, /);
    expect(score.querySelector('[role="img"]')).toBeNull();
    await user.click(score);
    expect(holeTitle()).toMatch(/^Hole 12,/);
    expect(score.getAttribute('aria-pressed')).toBe('true');
    expect(screen.getByRole('button', { name: 'Hole 12' }).getAttribute('aria-pressed')).toBe('true');
    expect(hapticSpy).toHaveBeenCalledWith('select');
    const tot = document.querySelector('.ch-rv-nine .is-score td:last-child')!;
    expect(tot.hasAttribute('data-hole')).toBe(false);
    await user.click(tot);
    expect(holeTitle()).toMatch(/^Hole 12,/);
  });

  it('CH-11804 the card is one captioned table on a desk; a par 3 has no fairway; the hole’s card is announced', () => {
    show(PREVIEW_REVIEW);
    const table = within(scorecard()).getByRole('table');
    expect(table.querySelector('caption')!.textContent).toMatch(/by hole/);
    const fairway = within(table).getByRole('row', { name: /^Fairway/ });
    // Hole 3 is a par 3; hole 1's cell follows the row's own header.
    const cell = (n: number) => fairway.querySelectorAll('td')[n - 1]!;
    expect(cell(3).textContent).toContain('Not applicable');
    expect(within(cell(1)).getByRole('img').getAttribute('aria-label')).toMatch(/^(Hit|Missed)$/);
    expect(document.getElementById('ch-rz-card')!.getAttribute('aria-live')).toBe('polite');
  });

  it('the scoring distribution counts every scored hole', () => {
    show(PREVIEW_REVIEW);
    const rows = within(screen.getByRole('list', { name: 'Scoring distribution' })).getAllByRole('listitem');
    expect(rows.map((li) => li.textContent)).toEqual(['2 Birdies', '12 Pars', '4 Bogeys']);
  });

  it('the recap and the player’s notes, when there are any; a coach sees whose notes they are and whose round', () => {
    show(PREVIEW_REVIEW);
    expect(screen.getByRole('region', { name: 'Round recap' }).textContent).toContain('four bogeys undid two birdies');
    // D13/D14: the clause the figures contradict (putting −0.9) is gone, and the author is named in words.
    expect(screen.getByRole('region', { name: 'Round recap' }).textContent).not.toContain('putter held steady');
    expect(screen.getByText('Written by CoachHelm from 18 holes')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Your notes' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Rounds/ }).getAttribute('href')).toBe('/golf/dashboard/rounds');
    // Wave 9 (row 12): the player reads about their own notes in the second person (the heading; #2930 dropped the zone's
    // definition sentence that also said it).
    expect(screen.getByRole('heading', { name: 'Your notes' })).toBeTruthy();
  });

  it('wave 9: no reading guide; every hole over par is a key that says its hole and score, and opens that hole', async () => {
    const user = userEvent.setup();
    show(PREVIEW_REVIEW);
    // #2930 replaced the reading guide ("… A lower score is better.") with nothing: the zone reads title, figure, chart.
    expect(document.body.textContent).not.toMatch(/is better/);
    const keys = within(screen.getByRole('list', { name: 'Holes over par' })).getAllByRole('button');
    // What decided it, 1 Jan 2027: the dearest hole first, then in the order they were played.
    const over = PREVIEW_REVIEW.holes.filter((h) => h.score! > h.par!).sort((a, b) => b.score! - b.par! - (a.score! - a.par!) || a.n - b.n);
    expect(keys).toHaveLength(over.length);
    keys.forEach((k, i) => expect(k.textContent).toMatch(new RegExp(`^Hole ${over[i]!.n}, .*, ${over[i]!.score}${over[i]!.score}$`)));
    await user.click(keys[1]!);
    expect(holeTitle()).toMatch(new RegExp(`^Hole ${over[1]!.n},`));
  });

  it('110102 a coach viewing: the player’s name is the title over the course and the day, "Jonah’s notes", and back to that player’s rounds on Stats', () => {
    show(PREVIEW_REVIEW_COACH);
    expect(screen.getByRole('heading', { level: 1, name: 'Jonah Okafor' })).toBeTruthy();
    const sub = document.querySelector('.ch-rv-day')!;
    expect(sub.textContent).toContain('Finley GC');
    expect(sub.textContent).toContain('Oct 14, practice');
    expect(screen.getByRole('heading', { name: "Jonah’s notes" })).toBeTruthy();
    // #2930 dropped the In words zone's definition sentence ("… what the player wrote …"); the heading names whose notes.
    expect(document.body.textContent).not.toContain('what the player wrote when posting it');
    expect(screen.getByRole('link', { name: /Jonah Okafor/ }).getAttribute('href')).toBe('/golf/dashboard/stats?player=preview-player&tab=rounds');
  });

  it('CH-11204 the card fails to load: said so with Try again; the hero and figures stay', async () => {
    const user = userEvent.setup();
    show(PREVIEW_REVIEW_NO_HOLES);
    await expectCode('CH-11204', /The scorecard didn’t load/);
    expect(screen.getByRole('heading', { level: 1, name: 'Finley GC' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    await user.click(within(code('CH-11204') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('CH-11205 the shots fail to load: said in the hole card; the card still shows', async () => {
    show(PREVIEW_REVIEW_NO_SHOTS);
    await expectCode('CH-11205', /The shots for this round didn’t load/);
    expect(within(scorecard()).getByRole('table')).toBeTruthy();
    expect(code('CH-11306')).toBeNull();
  });

  it('CH-11305 a round posted as a total says so instead of an empty card', async () => {
    show(PREVIEW_REVIEW_TOTAL_ONLY);
    await expectCode('CH-11305', /Posted as a total/);
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('region', { name: 'Round recap' })).toBeNull();
  });

  it('CH-11306 a hole scored without shots says it was scored as a total', async () => {
    show(PREVIEW_REVIEW_HOLE_BY_HOLE);
    await expectCode('CH-11306', /No shots were tracked on this hole/);
  });
});

describe('Round review, shaping', () => {
  const shot = (over: Partial<ChShotRow>): ChShotRow => ({ ...PREVIEW_REVIEW_SHOTS[0]!, ...over });

  it('a penalty, a putt read, a miss and feet or yards each read plainly', () => {
    expect(toShot(shot({ shot_type: 'penalty', result: 'penalty', is_penalty: true }))).toMatchObject({ kind: 'Penalty', penalty: true, lie: 'penalty' });
    expect(toShot(shot({ shot_type: 'putting', club_type: 'putter', putt_break: 'multiple', putt_slope: 'severe', result: 'green' }))).toMatchObject({
      kind: 'Putt',
      club: null,
      read: 'Multiple breaks · severe',
    });
    expect(toShot(shot({ miss_direction: 'short_right' })).miss).toBe('missed short right');
    expect(toShot(shot({ distance_to_hole_after: 24.4, distance_unit_after: 'feet', result: 'green' })).to).toBe('24\u00a0ft');
    expect(toShot(shot({ result: 'hole' })).to).toBeNull();
    expect(toShot(shot({ result: 'lipout' })).lie).toBe('other');
  });

  it('111502 a nine with a hole unscored has no total, rather than a short one', () => {
    const holes = toHoles(
      PREVIEW_REVIEW_HOLES.map((h) => (h.hole_number === 4 ? { ...h, score: null } : h)),
      [],
    );
    expect(nineOf(holes, 1, 9)).toEqual({ score: null, toPar: null });
    expect(nineOf(holes, 10, 18).score).toBe(37);
  });

  it('111502 a par 3 never counts a fairway, whatever was stored', () => {
    const holes = toHoles([{ hole_number: 3, par: 3, yardage: 170, score: 3, putts: 2, fairway_hit: false, gir: true, penalty_strokes: 0 }], []);
    expect(holes[0]!.fairway).toBeNull();
  });

  it('110102 the review opens on the first hole over par, or the first hole', () => {
    expect(firstHole(PREVIEW_REVIEW.holes)).toBe(2);
    expect(firstHole(PREVIEW_REVIEW.holes.map((h) => ({ ...h, score: h.par })))).toBe(1);
    expect(distribution([]).every((d) => d.count === 0)).toBe(true);
  });
});

describe('Round review loader', () => {
  type Filters = Array<[string, unknown[]]>;
  const eq = (f: Filters, col: string) => f.find(([k, a]) => k === 'eq' && a[0] === col)?.[1][1];
  const round = (over: Record<string, unknown> = {}) => ({ ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'completed', tee_id: 't1', is_test: false, ...over });
  const full = (over: Record<string, unknown> = {}) => ({
    golf_rounds: { data: round(over) },
    golf_team_members: (f: Filters) => ({ data: eq(f, 'player_id') === 'p1' && eq(f, 'team_id') === 'team1' ? [{ id: 'm1' }] : [] }),
    golf_holes: { data: PREVIEW_REVIEW_HOLES },
    golf_shots: { data: PREVIEW_REVIEW_SHOTS },
    golf_course_tees: { data: { total_yards: 6984 } },
    golf_players: { data: { first_name: 'Jonah', last_name: 'Okafor' } },
  });

  it('the player who played it sees it, with holes, shots and tee yards; no name is read for them', async () => {
    tables.current = full();
    const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1' });
    expect(r.kind).toBe('ok');
    if (r.kind !== 'ok') return;
    expect(r.review).toMatchObject({ score: 74, toPar: 2, teeFacts: '6,984 yds · 73.1 / 133', playerName: null, holesError: false, shotsError: false });
    expect(r.review.holes).toHaveLength(18);
    expect(r.review.holes[1]!.shots).toHaveLength(6);
  });

  it('111501 the total is the canonical one: front plus back over a stale total_score', async () => {
    tables.current = full({ total_score: 71, score_to_par: -1 });
    const r = await loadRoundReview('x', { role: 'player', playerId: 'p1' });
    expect(r.kind === 'ok' && [r.review.score, r.review.toPar]).toEqual([74, 2]);
  });

  it('110802 another player’s round is "not found", never confirmed', async () => {
    tables.current = full();
    expect(await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p2' })).toEqual({ kind: 'notFound' });
  });

  it('110802 a coach sees a round of a player on their team, with the player’s name; off the team is "not found"', async () => {
    tables.current = full();
    const ok = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'coach', teamId: 'team1' });
    expect(ok.kind === 'ok' && ok.review.playerName).toBe('Jonah Okafor');
    expect(await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'coach', teamId: 'team2' })).toEqual({ kind: 'notFound' });
  });

  it('RND-C37 a coach reads a round a player who left posted for this team: named Former member, Back to Rounds, nothing to change', async () => {
    const round = (full().golf_rounds as { data: Record<string, unknown> }).data;
    tables.current = { ...full(), golf_rounds: { data: { ...round, team_id: 'team1' } }, golf_team_members: { data: [] }, golf_players: { data: null } };
    const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'coach', teamId: 'team1' });
    expect(r.kind).toBe('ok');
    if (r.kind !== 'ok') return;
    expect([r.review.playerName, r.review.playerFormer, r.review.playerError, r.typeEdit]).toEqual([null, true, undefined, null]);
    show(r.review);
    expect(screen.getByRole('heading', { level: 1, name: 'Former member' })).toBeTruthy();
    expect(screen.getByRole('link', { name: /Rounds/ }).getAttribute('href')).toBe('/golf/dashboard/rounds');
    expect(screen.queryByRole('button', { name: /note/i })).toBeNull();
    // The same player's round for another team stays that team's.
    tables.current = { ...tables.current, golf_rounds: { data: { ...round, team_id: 'team9' } } };
    expect(await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'coach', teamId: 'team1' })).toEqual({ kind: 'notFound' });
  });

  it('112301 110802 a failed membership check is an error, not a permission answer', async () => {
    tables.current = { ...full(), golf_team_members: { error: { message: 'down' } } };
    expect(await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'coach', teamId: 'team1' })).toEqual({ kind: 'error' });
    expect(logServer).toHaveBeenCalledWith('rounds.review', 'membership', expect.anything());
  });

  it('110802 a missing or test round is "not found"; a failed read is an error; a round still being played is in progress', async () => {
    tables.current = { ...full(), golf_rounds: { data: null } };
    expect((await loadRoundReview('x', { role: 'player', playerId: 'p1' })).kind).toBe('notFound');
    tables.current = full({ is_test: true });
    expect((await loadRoundReview('x', { role: 'player', playerId: 'p1' })).kind).toBe('notFound');
    tables.current = { ...full(), golf_rounds: { error: { message: 'boom' } } };
    expect((await loadRoundReview('x', { role: 'player', playerId: 'p1' })).kind).toBe('error');
    tables.current = full({ status: 'in_progress' });
    expect(await loadRoundReview('x', { role: 'player', playerId: 'p1' })).toEqual({ kind: 'inProgress', playerId: 'p1' });
  });

  it('110619 failed hole or shot reads each flag only their part', async () => {
    tables.current = { ...full(), golf_shots: { error: { message: 'boom' } } };
    const a = await loadRoundReview('x', { role: 'player', playerId: 'p1' });
    expect(a.kind === 'ok' && [a.review.holes.length, a.review.shotsError, a.review.holesError]).toEqual([18, true, false]);
    tables.current = { ...full(), golf_holes: { error: { message: 'boom' } } };
    const b = await loadRoundReview('x', { role: 'player', playerId: 'p1' });
    expect(b.kind === 'ok' && [b.review.holes.length, b.review.holesError, b.review.score]).toEqual([0, true, 74]);
  });
});

/**
 * Owner rules (2026-10-01), rule 1: a missing total is never "0 strokes"; a supporting read that failed is said, with a retry,
 * instead of the page quietly drawing different content (a coach seeing "Player", a missing yardage, a dropped baseline).
 */
describe('Round review: never a wrong figure or a silent difference', () => {
  type Filters = Array<[string, unknown[]]>;
  const eq = (f: Filters, col: string) => f.find(([k, a]) => k === 'eq' && a[0] === col)?.[1][1];
  const round = (over: Record<string, unknown> = {}) => ({ ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'completed', tee_id: 't1', is_test: false, ...over });
  const base = (over: Record<string, unknown> = {}) => ({
    golf_rounds: { data: round(over) },
    golf_team_members: (f: Filters) => ({ data: eq(f, 'player_id') === 'p1' && eq(f, 'team_id') === 'team1' ? [{ id: 'm1' }] : [] }),
    golf_holes: { data: PREVIEW_REVIEW_HOLES },
    golf_shots: { data: PREVIEW_REVIEW_SHOTS },
    golf_course_tees: { data: { total_yards: 6984 } },
    golf_players: { data: { first_name: 'Jonah', last_name: 'Okafor' } },
    golf_teams: { data: { gender: 'mens' } },
  });
  const heroScore = () => document.querySelector('.ch-rf__n')!.textContent;

  it('110102 a round with no total shows an em dash and "Score not recorded", never 0 strokes', async () => {
    tables.current = base({ total_score: null, front_nine: null, back_nine: null, score_to_par: null });
    const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1', teamId: 'team1' });
    expect(r.kind === 'ok' && r.review.score).toBeNull();
    if (r.kind !== 'ok') return;
    show(r.review);
    expect(heroScore()).toBe('—');
    const hero = within(screen.getByRole('banner'));
    expect(hero.getByText('Score not recorded')).toBeTruthy();
    expect(hero.queryByText(/to par/)).toBeNull();
    expect(hero.queryByText('0')).toBeNull();
  });

  it('110102 a round with a total still shows it as before (the em dash is only for no total)', () => {
    show(PREVIEW_REVIEW);
    expect(heroScore()).toBe('74');
    expect(screen.getByText('+2 to par')).toBeTruthy();
  });

  it('CH-11216 a failed tee read says the tee’s yardage is missing, with Try again; the scores stay', async () => {
    const user = userEvent.setup();
    tables.current = { ...base(), golf_course_tees: { error: { message: 'down' } } };
    const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1', teamId: 'team1' });
    expect(r.kind === 'ok' && [r.review.teeError, r.review.teeFacts]).toEqual([true, '73.1 / 133']);
    if (r.kind !== 'ok') return;
    show(r.review);
    await expectCode('CH-11216', /Some details of this round didn’t load.*The tee’s yardage is missing; the scores are right/);
    expect(heroScore()).toBe('74');
    await user.click(within(code('CH-11216') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('CH-11290 a history read that failed is said once, with Try again; the round’s own figures stay (GAP-S-27)', async () => {
    const user = userEvent.setup();
    wrap(<RoundReview review={{ ...PREVIEW_REVIEW, history: undefined }} history={Promise.resolve(HISTORY_FAILED)} />);
    await expectCode('CH-11290', /History didn’t load.*Records and past rounds are left out\. This round’s own figures are unaffected/);
    expect(document.querySelectorAll('[data-ch-code="CH-11290"]')).toHaveLength(1);
    expect(screen.queryByRole('list', { name: 'Records' })).toBeNull();
    await user.click(within(code('CH-11290') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('CH-11216 a good tee read says nothing; a round with no tee on file says nothing either (that is not a failure)', async () => {
    tables.current = base({ tee_id: null });
    const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1', teamId: 'team1' });
    expect(r.kind === 'ok' && r.review.teeError).toBeFalsy();
    if (r.kind !== 'ok') return;
    show(r.review);
    expect(code('CH-11216')).toBeNull();
  });

  it('CH-11216 a coach whose read of the player’s name failed sees no invented "Player": a notice, Back still goes to Stats, the notes are "The player’s"', async () => {
    tables.current = { ...base(), golf_players: { error: { message: 'down' } } };
    const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'coach', teamId: 'team1' });
    expect(r.kind === 'ok' && [r.review.playerName, r.review.coachView, r.review.playerError]).toEqual([null, true, true]);
    if (r.kind !== 'ok') return;
    show(r.review);
    await expectCode('CH-11216', /The player’s name is missing/);
    expect(within(screen.getByRole('banner')).getByText('Oct 14, practice')).toBeTruthy();
    expect(screen.getByRole('heading', { level: 1, name: 'Finley GC' })).toBeTruthy();
    expect(screen.queryByText(/^Player\b/)).toBeNull();
    expect(screen.getByRole('link', { name: /Stats/ }).getAttribute('href')).toBe('/golf/dashboard/stats?player=p1&tab=rounds');
    expect(screen.getByRole('heading', { name: 'The player’s notes' })).toBeTruthy();
  });

  it('CH-11216 a coach whose player read worked but found no player row gets the same notice, never an invented "Player"; a player’s own round never does', async () => {
    tables.current = { ...base(), golf_players: { data: null } };
    const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'coach', teamId: 'team1' });
    expect(r.kind === 'ok' && [r.review.playerName, r.review.coachView, r.review.playerError]).toEqual([null, true, true]);
    if (r.kind !== 'ok') return;
    const { unmount } = show(r.review);
    await expectCode('CH-11216', /The player’s name is missing/);
    expect(screen.queryByText(/^Player\b/)).toBeNull();
    expect(screen.getByRole('link', { name: /Stats/ }).getAttribute('href')).toBe('/golf/dashboard/stats?player=p1&tab=rounds');
    unmount();

    tables.current = { ...base(), golf_players: { data: null } };
    const own = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1', teamId: 'team1' });
    expect(own.kind === 'ok' && [own.review.playerName, own.review.coachView, own.review.playerError]).toEqual([null, false, undefined]);
  });

  it('CH-11216 both missing at once are said in one notice', () => {
    show({ ...PREVIEW_REVIEW_COACH, playerName: null, coachView: true, teeError: true, playerError: true });
    expect(code('CH-11216')!.textContent).toMatch(/The tee’s yardage and the player’s name are missing/);
  });

  it('CH-11216 corrections that couldn’t be read are said, so a coach never takes silence for none', () => {
    show({ ...PREVIEW_REVIEW_COACH, correctionsError: true });
    expect(code('CH-11216')!.textContent).toMatch(/The corrections asked for are missing/);
  });

  it('the Tour a review names is the team’s own baseline setting, else its gender’s; an old stored value is no baseline', async () => {
    const tourOf = async (settings: Record<string, unknown>, gender = 'mens') => {
      tables.current = { ...base(), golf_teams: { data: { gender } }, golf_team_settings: settings };
      const r = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1', teamId: 'team1' });
      return r.kind === 'ok' ? r.review.tour : 'not ok';
    };
    expect(await tourOf({ data: null })).toBe('pga');
    expect(await tourOf({ data: null }, 'womens')).toBe('lpga');
    // The coach chose the other Tour for this team: the stored figures were recomputed at it.
    expect(await tourOf({ data: { sg_baseline: 'womens' } })).toBe('lpga');
    expect(await tourOf({ data: { sg_baseline: 'pga_tour' } }, 'womens')).toBe('pga');
    // Scratch and the NCAA divisions were removed (sg-benchmarks.ts): a stale value falls back to the gender's Tour.
    expect(await tourOf({ data: { sg_baseline: 'd1' } })).toBe('pga');
    // A failed settings read is no reason to drop the label: the gender's Tour stands.
    expect(await tourOf({ error: { message: 'down' } })).toBe('pga');
  });

  it('CH-11217 a failed team read says which baseline is unknown, with Try again; a player with no team gets no notice (no team is not a failure)', async () => {
    const user = userEvent.setup();
    tables.current = { ...base(), golf_teams: { error: { message: 'down' } } };
    const failed = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1', teamId: 'team1' });
    expect(failed.kind === 'ok' && [failed.review.tour, failed.review.tourError]).toEqual([null, true]);
    if (failed.kind !== 'ok') return;
    const { unmount } = show(failed.review);
    await expectCode('CH-11217', /Which Tour this is measured against didn’t load/);
    await user.click(within(code('CH-11217') as HTMLElement).getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    unmount();

    tables.current = base();
    const none = await loadRoundReview(PREVIEW_REVIEW_ROUND.id, { role: 'player', playerId: 'p1', teamId: null });
    expect(none.kind === 'ok' && none.review.tourError).toBeFalsy();
    if (none.kind !== 'ok') return;
    show(none.review);
    expect(code('CH-11217')).toBeNull();
  });

  it('CH-11217 a round with no strokes gained draws no baseline notice (it claims no baseline)', () => {
    show({ ...PREVIEW_REVIEW, strokesGained: null, tourError: true });
    expect(code('CH-11217')).toBeNull();
    expect(code('CH-11313')).not.toBeNull();
  });

  it('a Try again that lands on the scorecard opens it on the first hole over par, not on the hole 1 an empty card defaulted to', () => {
    const { rerender } = render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <RoundReview review={PREVIEW_REVIEW_NO_HOLES} />
        </ToastProvider>
      </LazyMotion>,
    );
    expect(code('CH-11204')).not.toBeNull();
    rerender(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <RoundReview review={PREVIEW_REVIEW} />
        </ToastProvider>
      </LazyMotion>,
    );
    expect(code('CH-11204')).toBeNull();
    expect(holeTitle()).toBe('Hole 2, Par 5, 518 yards');
  });

  it('a hole the player picked stays picked when the page refreshes under them', async () => {
    const user = userEvent.setup();
    const ui = (r: ChRoundReview) => (
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <RoundReview review={r} />
        </ToastProvider>
      </LazyMotion>
    );
    const { rerender } = render(ui(PREVIEW_REVIEW));
    await user.click(screen.getByRole('button', { name: 'Hole 5' }));
    rerender(ui({ ...PREVIEW_REVIEW }));
    expect(holeTitle()).toMatch(/^Hole 5,/);
  });

  it('CH-11206 the failed-round page retries through the shared refresh', async () => {
    const user = userEvent.setup();
    const { ReviewLoadFailed } = await import('../screens/rounds/ReviewLoadFailed');
    render(<ReviewLoadFailed />);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
});

describe('Round review route', () => {
  it('CH-11307 a player on someone else’s round gets "This round isn’t here" and a way back to their rounds', async () => {
    session.current = { userId: 'u2', coach: null, player: { id: 'p2' } };
    teamOf.current = { role: 'player', teamId: 'team1', playerId: 'p2' };
    tables.current = { golf_rounds: { data: { ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'completed', is_test: false } } };
    wrap(await ClubhouseRoundReviewRoute({ id: PREVIEW_REVIEW_ROUND.id }));
    await expectCode('CH-11307', /This round isn’t here.*It may have been deleted, or the link is wrong\./);
    expect(screen.getByRole('link', { name: 'Go to your rounds' }).getAttribute('href')).toBe('/golf/dashboard/rounds');
  });

  it('CH-11307 a coach off the player’s team gets the same one voice (GAP-S-24) and a way back to Stats', async () => {
    session.current = { userId: 'u1', coach: { id: 'c1' }, player: null };
    teamOf.current = { role: 'coach', teamId: 'team2', coachId: 'c1' };
    tables.current = { golf_rounds: { data: { ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'completed', is_test: false } }, golf_team_members: { data: [] } };
    wrap(await ClubhouseRoundReviewRoute({ id: PREVIEW_REVIEW_ROUND.id }));
    await expectCode('CH-11307', /This round isn’t here.*It may have been deleted, or the link is wrong\./);
    expect(screen.getByRole('link', { name: 'Go to Stats' })).toBeTruthy();
  });

  it('111402 CH-11206 the round didn’t load: said so, and Try again asks the server again', async () => {
    const user = userEvent.setup();
    session.current = { userId: 'u2', coach: null, player: { id: 'p1' } };
    teamOf.current = null;
    tables.current = { golf_rounds: { error: { message: 'boom' } } };
    wrap(await ClubhouseRoundReviewRoute({ id: PREVIEW_REVIEW_ROUND.id }));
    await expectCode('CH-11206', /This round didn’t load/);
    await user.click(screen.getByRole('button', { name: /Try again/ }));
    expect(router.refresh).toHaveBeenCalled();
  });

  it('RND-C28 a debrief that never finishes does not hold the page: the player’s score and card are drawn', async () => {
    session.current = { userId: 'u2', coach: null, player: { id: 'p1' } };
    teamOf.current = { role: 'player', teamId: 'team1', playerId: 'p1' };
    tables.current = { golf_rounds: { data: { ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'completed', is_test: false } }, golf_holes: { data: PREVIEW_REVIEW_HOLES }, golf_shots: { data: [] } };
    debrief.read.mockReturnValueOnce(new Promise(() => {}));
    wrap(await ClubhouseRoundReviewRoute({ id: PREVIEW_REVIEW_ROUND.id }));
    expect(document.querySelector('.ch-rf__n')!.textContent).toBe('74');
    expect(screen.getByTestId('debrief-pending')).toBeTruthy();
  });

  it('110109 a round still being played goes to be continued, as on the legacy page', async () => {
    session.current = { userId: 'u2', coach: null, player: { id: 'p1' } };
    teamOf.current = null;
    tables.current = { golf_rounds: { data: { ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'in_progress', is_test: false } } };
    await expect(ClubhouseRoundReviewRoute({ id: 'r-live' })).rejects.toThrow('NEXT_REDIRECT /golf/dashboard/rounds/continue/r-live');
  });

  it('110109 a coach on a teammate’s round still being played follows it on Live, never the player’s continue page', async () => {
    session.current = { userId: 'u1', coach: { id: 'c1' }, player: null };
    teamOf.current = { role: 'coach', teamId: 'team1', coachId: 'c1' };
    tables.current = { golf_rounds: { data: { ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'in_progress', is_test: false } }, golf_team_members: { data: [{ id: 'm1' }] } };
    await expect(ClubhouseRoundReviewRoute({ id: 'r-live' })).rejects.toThrow('NEXT_REDIRECT /golf/dashboard/live?player=p1');
  });

  it('110109 a coach off the player’s team still gets "not found" for a round being played, not Live', async () => {
    session.current = { userId: 'u1', coach: { id: 'c1' }, player: null };
    teamOf.current = { role: 'coach', teamId: 'team2', coachId: 'c1' };
    tables.current = { golf_rounds: { data: { ...PREVIEW_REVIEW_ROUND, player_id: 'p1', status: 'in_progress', is_test: false } }, golf_team_members: { data: [] } };
    wrap(await ClubhouseRoundReviewRoute({ id: 'r-live' }));
    await expectCode('CH-11307', /This round isn’t here/);
  });

  it('110801 110105 the review and the Rounds list are rebuilt for both roles (a coach’s is Team rounds)', () => {
    const id = PREVIEW_REVIEW_ROUND.id;
    expect([isRebuilt(`/golf/dashboard/rounds/${id}`, 'coach'), isRebuilt(`/golf/dashboard/rounds/${id}`, 'player')]).toEqual([true, true]);
    expect([isRebuilt('/golf/dashboard/rounds', 'coach'), isRebuilt('/golf/dashboard/rounds', 'player')]).toEqual([true, true]);
    expect([isRebuilt(`/golf/dashboard/rounds/${id}/review`, 'player'), isRebuilt('/golf/dashboard/rounds/new', 'coach')]).toEqual([false, false]);
  });
});

describe('Round review · loading', () => {
  it('CH-11406 Bridge 110206 the review loads in its own shape', () => {
    render(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <ClubhouseMarker role="player">
        <ReviewLoading />
      </ClubhouseMarker>,
    );
    expect(document.querySelector('[data-ch-code="CH-11406"]')!.getAttribute('aria-busy')).toBe('true');
  });

  it('Bridge 110206 the old /review address is a redirect to the review, so it never draws a loading of its own', async () => {
    // A computed specifier, so check:cycles (madge) does not walk from this test into next.config.mjs's build-only imports.
    const { default: config } = (await import(pathToFileURL(join(process.cwd(), 'next.config.mjs')).href)) as { default: { redirects: () => Promise<Array<{ source: string; destination: string }>> } };
    const rules = await config.redirects();
    expect(rules.find((r) => r.source === '/golf/dashboard/rounds/:id/review')?.destination).toBe('/golf/dashboard/rounds/:id');
  });
});
