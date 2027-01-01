// @vitest-environment jsdom
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), back: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/rounds/x' }));

import { toReviewHistory, type ChHistoryRoundRow, type ChReviewHistory, type ChUsualFigures } from '../../../data/round-history-shape';
import type { ChReviewHole, ChReviewShot, ChRoundReview } from '../../../data/round-review-shape';
import { PREVIEW_REVIEW, PREVIEW_REVIEW_COACH, PREVIEW_REVIEW_HISTORY, PREVIEW_REVIEW_NINE, PREVIEW_REVIEW_NO_HOLES } from '../../../preview/fixtures-round-review';
import { ToastProvider } from '../../../ui/Toast';
import { RoundReview } from '../RoundReview';
import { headFigures, rankWords, scoreAxis } from '../RoundStory';
import { againstUsual, decided, missedGreens, whyOver, whyWon } from '../round-story';

Element.prototype.scrollIntoView = vi.fn();
afterEach(cleanup);

const show = (review: ChRoundReview) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <RoundReview review={review} />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const card = (name: string) => screen.getByRole('heading', { level: 2, name }).closest<HTMLElement>('.ch-tile')!;
const holeTitle = () => document.querySelector('#ch-rz-card h2')?.textContent ?? '';

const shot = (kind: string, lie: ChReviewShot['lie'], from: string | null, more: Partial<ChReviewShot> = {}) => ({ kind, lie, from, miss: null, penalty: false, ...more }) as unknown as ChReviewShot;
const hole = (n: number, par: number, score: number, shots: ChReviewShot[], more: Partial<ChReviewHole> = {}) => ({ n, par, score, putts: shots.filter((s) => s.kind === 'Putt').length || null, fairway: null, gir: null, shots, ...more }) as unknown as ChReviewHole;

describe('why a hole went the way it did, from its own shots', () => {
  it('names the two dearest things in the order they happened', () => {
    const h = hole(4, 4, 6, [shot('Tee', 'rough', '400 yds', { miss: 'missed left' }), shot('Approach', 'rough', '150 yds', { miss: 'missed right' }), shot('Around green', 'green', '20 yds'), shot('Putt', 'green', '30 ft'), shot('Putt', 'green', '5 ft'), shot('Putt', 'hole', '2 ft')], { fairway: false, gir: false });
    expect(whyOver(h)).toBe('Approach missed right, then 3 putts from 30 ft');
  });
  it('a lay-up that stayed short is not a missed approach', () => {
    const h = hole(5, 5, 6, [shot('Tee', 'fairway', '520 yds'), shot('Approach', 'rough', '270 yds', { miss: 'missed left' }), shot('Approach', 'green', '100 yds'), shot('Putt', 'green', '30 ft'), shot('Putt', 'green', '5 ft'), shot('Putt', 'hole', '2 ft')], { gir: false });
    expect(whyOver(h)).toBe('3 putts from 30 ft');
  });
  it('says nothing for a hole without shots', () => {
    expect(whyOver(hole(1, 4, 5, []))).toBeNull();
    expect(whyWon(hole(1, 4, 3, []))).toBeNull();
  });
  it('a close approach, a long putt, an up and down, and a hole-out each have their words', () => {
    const won = (...s: ChReviewShot[]) => whyWon(hole(1, 4, 3, s));
    expect(won(shot('Tee', 'fairway', '400 yds'), shot('Approach', 'green', '150 yds'), shot('Putt', 'hole', '4 ft'))).toBe('Hit it to 4 ft');
    expect(won(shot('Tee', 'fairway', '400 yds'), shot('Approach', 'green', '150 yds'), shot('Putt', 'hole', '18 ft'))).toBe('Holed a putt from 18 ft');
    expect(won(shot('Tee', 'rough', '300 yds'), shot('Around green', 'green', '20 yds'), shot('Putt', 'hole', '3 ft'))).toBe('Up and down from 20 yds in the rough');
    expect(won(shot('Tee', 'fairway', '400 yds'), shot('Approach', 'hole', '150 yds'))).toBe('Holed out from 150 yds');
  });
  it('the strokes on both sides add up to the score against par', () => {
    const { gave, earned } = decided(PREVIEW_REVIEW.holes);
    expect(gave - earned).toBe(PREVIEW_REVIEW.holes.reduce((a, h) => a + h.score! - h.par!, 0));
  });
  it('a missed green is saved at par or better', () => {
    expect(missedGreens([hole(1, 4, 4, [], { gir: false }), hole(2, 4, 5, [], { gir: false }), hole(3, 4, 4, [], { gir: true })]).map((g) => [g.n, g.saved])).toEqual([[1, true], [2, false]]);
  });
  it('lower is better, and half a stroke is about the usual', () => {
    expect(againstUsual(74, 76.3, 'your').words).toBe('2.3 better than usual');
    expect(againstUsual(78, 76, 'your').words).toBe('2 worse than usual');
    expect(againstUsual(76, 76.3, 'their').words).toBe('about their usual');
  });
});

const row = (id: string, date: string, score: number, more: Partial<ChHistoryRoundRow> = {}): ChHistoryRoundRow => ({ id, course_id: null, course_name: 'Finley GC', tees_played: 'Blue', tee_id: null, round_date: date, holes_played: 18, total_score: score, front_nine: null, back_nine: null, total_putts: 30, round_type: 'qualifier', ...more });

describe('the usual and the rounds here, from the other rounds', () => {
  const card18 = (over: number) => Array.from({ length: 18 }, (_, i) => ({ n: i + 1, par: 4, score: i < over ? 5 : 4, putts: 2, fairway: i < 9, gir: i >= over })) as never;
  const build = (n: number, of: Partial<ChHistoryRoundRow> = {}) => {
    const list = Array.from({ length: n }, (_, i) => row(`r${i}`, `2026-10-${String(i + 1).padStart(2, '0')}`, 74 + i, { strokes_gained_tee: i < 4 ? 1 : null, strokes_gained_putting: -0.5 }));
    return toReviewHistory({ round: row('me', '2026-11-01', 75, of), list, holes: new Map(list.map((r, i) => [r.id, card18(i + 2)])), seasonStart: '2026-08-01' });
  };
  it('a figure stored on fewer than five rounds is no usual', () => {
    const f = build(5).figures!;
    expect(f.score).toBe(76);
    expect(f.sg.putting).toBe(-0.5);
    expect(f.sg.tee).toBeNull();
    expect(f.fairways).toBe(0.5);
    expect(f.par[3]).toBeNull();
    expect(build(4).figures).toBeNull();
  });
  it('places the round among the others, and needs three', () => {
    const p = build(5).played!;
    expect([p.rank, p.tied, p.of, p.average]).toEqual([2, true, 6, 76]);
    expect(rankWords(p)).toBe('Ties the 2nd lowest of 6 rounds here');
    expect(rankWords({ rank: 1, tied: false, of: 6 })).toBe('Lowest of 6 rounds here');
    expect(p.rounds.at(-1)).toEqual({ id: 'me', date: '2026-11-01', score: 75, here: true });
    expect(build(1).played).toBeNull();
  });
  it('a nine has neither', () => {
    const h = build(6, { holes_played: 9 });
    expect([h.figures, h.played]).toEqual([null, null]);
  });
  it('the axis is whole strokes that hold every score', () => {
    for (const scores of [[76, 76], [68, 77, 98, 61], [70, 71]]) {
      const { lo, hi, ticks } = scoreAxis(scores);
      expect(lo).toBeLessThanOrEqual(Math.min(...scores));
      expect(hi).toBeGreaterThanOrEqual(Math.max(...scores));
      expect(ticks.length).toBeGreaterThan(2);
      expect(ticks.length).toBeLessThan(7);
      expect(ticks.every(Number.isInteger)).toBe(true);
    }
  });
});

const FIGURES: ChUsualFigures = { rounds: 9, practice: false, score: 76.3, fairways: 0.5, greens: 0.6, putts: 31.2, saves: 0.4, sg: { total: 0, tee: 0.3, approach: -0.4, around: 0.1, putting: -0.2 }, par: { 3: 0.2, 4: 0.3, 5: -0.1 } };
const history = { ...(PREVIEW_REVIEW_HISTORY.history as ChReviewHistory), figures: FIGURES };

describe('the round’s story on the page', () => {
  it('a hole in What decided it, and one in Around the green, opens that hole', async () => {
    const user = userEvent.setup();
    show(PREVIEW_REVIEW);
    const won = within(within(card('What decided it')).getByRole('list', { name: 'Holes won or saved' })).getAllByRole('button')[0]!;
    await user.click(won);
    expect(holeTitle()).toContain(won.textContent!.match(/^Hole \d+/)![0]);
    const missed = within(card('Around the green')).getAllByRole('button')[0]!;
    await user.click(missed);
    expect(holeTitle()).toContain(missed.textContent!.match(/^Hole \d+/)![0]);
  });

  it('the usual is said beside each figure, and named for the player to a coach', () => {
    show({ ...PREVIEW_REVIEW, history });
    expect(card('Strokes gained').textContent).toContain('usually +0.3');
    expect(card('Strokes gained').textContent).toContain('Your usual, last 9 rounds');
    expect(card('By par').textContent).toContain('usually +0.30');
    expect(document.querySelector('.ch-rf__line')!.textContent).toMatch(/than usual|About your usual/);
    cleanup();
    show({ ...PREVIEW_REVIEW_COACH, history });
    expect(card('Where the strokes went').textContent).toContain('Jonah’s usual');
  });

  it('the costliest part opens the player’s season, and for a coach that player’s', () => {
    show(PREVIEW_REVIEW);
    expect(document.querySelector('[data-ctl="CTL-P011-275"]')!.getAttribute('href')).toMatch(/^\/golf\/dashboard\/stats\?tab=game#gm-(tee|approach|short|putting)$/);
    cleanup();
    show(PREVIEW_REVIEW_COACH);
    expect(document.querySelector('[data-ctl="CTL-P011-275"]')!.getAttribute('href')).toMatch(/stats\?player=preview-player&tab=game#gm-/);
    cleanup();
    show({ ...PREVIEW_REVIEW_COACH, playerName: null, playerFormer: true, coachView: true });
    expect(document.querySelector('[data-ctl="CTL-P011-275"]')).toBeNull();
  });

  it('Rounds here: every other round is a link, this one is not, and the course opens for the same player', () => {
    show({ ...PREVIEW_REVIEW_COACH, history });
    const here = card('Rounds here');
    expect(here.querySelectorAll('[data-ctl="CTL-P011-273"]')).toHaveLength(history.played!.rounds.length - 1);
    expect(here.querySelector('.is-here a')).toBeNull();
    expect(within(here).getByRole('link', { name: 'Course history' }).getAttribute('href')).toContain('player=preview-player');
  });

  it('what a round has no figures for is left out: no usual, a nine, a card that didn’t load', () => {
    show(PREVIEW_REVIEW);
    expect(document.querySelectorAll('.ch-rv-usual')).toHaveLength(0);
    expect(screen.queryByRole('heading', { name: 'Rounds here' })).toBeNull();
    cleanup();
    show(PREVIEW_REVIEW_NINE);
    expect(screen.getByRole('heading', { name: 'What decided it' })).toBeTruthy();
    cleanup();
    show(PREVIEW_REVIEW_NO_HOLES);
    for (const name of ['What decided it', 'By par', 'Around the green']) expect(screen.queryByRole('heading', { name })).toBeNull();
  });

  it('the masthead’s figures: the usual, its held line while waiting, or the share without one', () => {
    const r = { ...PREVIEW_REVIEW, fairways: { hit: 8, of: 14 }, greens: null, putts: 36, holesPlayed: 18 } as ChRoundReview;
    expect(headFigures(r, FIGURES, false).map((f) => [f.label, f.value, f.note])).toEqual([['Fairways', '8/14', 'usually 7.0'], ['Putts', '36', 'usually 31.2']]);
    expect(headFigures(r, null, false).map((f) => f.note)).toEqual(['57%', '2.0 a hole']);
    expect(headFigures(r, null, true).every((f) => f.note === '\u00a0')).toBe(true);
  });

  it('past four holes the rest wait behind one key, which hands its focus to the first of them', async () => {
    const user = userEvent.setup();
    const holes = PREVIEW_REVIEW.holes.map((h) => ({ ...h, score: h.par! + 1 }));
    show({ ...PREVIEW_REVIEW, holes });
    const box = card('What decided it');
    expect(within(box).getAllByRole('button')).toHaveLength(5);
    await user.click(within(box).getByRole('button', { name: 'Show 14 more' }));
    expect(within(box).getAllByRole('button')).toHaveLength(18);
    expect(document.activeElement!.textContent).toMatch(/^Hole 5, /);
  });
});
