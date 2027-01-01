import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { seasonFrom, type ChLibraryRound, type ChRoundsLibrary } from '../../../data/rounds-shape';
import { PREVIEW_ROUNDS_IDLE, PREVIEW_ROUNDS_NO_SEASON, previewRoundId } from '../../../preview/fixtures-rounds';
import { RoundsLibrary } from '../RoundsLibrary';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/dashboard/rounds', useSearchParams: () => new URLSearchParams() }));

/** The cards around the player's list (SeasonStory.tsx): what they say, where they go, and what they say when something didn't load. */

const show = (data: ChRoundsLibrary) => render(<RoundsLibrary data={data} playerId="p1" />);
const one = PREVIEW_ROUNDS_IDLE.rounds.list[0]!;
const season = (scores: number[], over: (i: number) => Partial<ChLibraryRound> = () => ({})): ChRoundsLibrary => {
  const list = scores.map((score, i): ChLibraryRound => ({ ...one, id: previewRoundId(50 + i), date: `2026-09-${String(28 - i).padStart(2, '0')}`, score, toPar: score - 72, ...over(i) }));
  return { ...PREVIEW_ROUNDS_IDLE, rounds: { list, error: false }, season: seasonFrom(list, '2026-08-01'), extras: { holes: Object.fromEntries(list.map((r) => [r.id, { birdies: 2, pars: 11, bogeys: 5, doubles: 0 }])), events: {} } };
};
const tile = (title: string) => screen.getByRole('heading', { name: title }).closest('section')!;

beforeEach(() => {
  sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(cleanup);

describe('the last rounds', () => {
  it('sets the last five beside the season before them, and each part opens that part of My stats', () => {
    show(season([70, 71, 72, 70, 72, 78, 79, 77]));
    const card = tile('Last 5 counted rounds');
    expect(within(card).getByText('Better than 78.0 over the 3 before')).toBeTruthy();
    const href = (name: RegExp) => within(card).getByRole('link', { name }).getAttribute('href');
    expect(href(/^Fairways 64% of fairways hit/)).toBe('/golf/dashboard/stats?tab=game&window=season#gm-tee');
    expect(href(/^Greens/)).toBe('/golf/dashboard/stats?tab=game&window=season#gm-approach');
    expect(href(/^Putts/)).toBe('/golf/dashboard/stats?tab=game&window=season#gm-putting');
    expect(href(/^Birdies/)).toBe('/golf/dashboard/stats?tab=game&window=season#gm-scoring');
    // Oldest first, as the chart above them reads.
    expect([...card.querySelectorAll('.ch-rd-tik b')].map((b) => b.textContent)).toEqual(['72', '70', '72', '71', '70']);
  });

  it('never calls an ordinary wobble a change', () => {
    show(season([72, 74, 71, 73, 72, 73, 72, 74]));
    expect(within(tile('Last 5 counted rounds')).getByText('No clear change from 73.0 over the 3 before')).toBeTruthy();
  });

  it('with too few rounds to compare says when it will, and claims nothing until then', () => {
    show(season([72, 76, 70]));
    const card = tile('Last 3 counted rounds');
    expect(card.textContent).toContain('70 to 76');
    expect(card.textContent).toContain('5 more counted rounds');
    expect(card.querySelector('.ch-delta')).toBeNull();
    expect(within(card).getByRole('heading', { name: 'What your best round had' })).toBeTruthy();
  });

  it('one counted round is its own plaque and nothing is compared; none at all draws no card', () => {
    show(season([74]));
    expect(screen.getByRole('heading', { name: 'First counted round' })).toBeTruthy();
    expect(document.querySelector('.ch-rd-recent, .ch-rd-parts, .ch-rd-lowmark')).toBeNull();
    cleanup();
    show(PREVIEW_ROUNDS_NO_SEASON);
    expect(document.querySelector('.ch-rd-story, .ch-rd-parts')).toBeNull();
  });
});

describe('what changed', () => {
  it('gives no verdict on a part with too few rounds behind it to judge', () => {
    show(season([70, 71, 72, 70, 72, 78, 79, 77], (i) => ({ putts: i < 5 ? 28 + (i % 3) : 34 + (i % 2) })));
    const card = tile('Last 5 counted rounds');
    expect(within(card).getByRole('link', { name: /^Putts/ }).textContent).not.toMatch(/Level|no clear change/);
    expect(card.querySelector('.ch-rd-moves .ch-delta')).toBeNull();
  });

  it('on the phone shows three and opens the rest in place', () => {
    const wide = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: q.includes('max-width') || q.includes('820'), media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {} })) as unknown as typeof window.matchMedia;
    try {
      show(season([70, 71, 72, 70, 72, 78, 79, 77]));
      const card = tile('Last 5 counted rounds');
      expect(card.querySelectorAll('.ch-rd-move')).toHaveLength(3);
      fireEvent.click(within(card).getByRole('button', { name: 'Show all 5' }));
      expect(card.querySelectorAll('.ch-rd-move')).toHaveLength(5);
      expect(within(card).getByRole('button', { name: 'Show fewer' }).getAttribute('aria-expanded')).toBe('true');
    } finally {
      window.matchMedia = wide;
    }
  });
});

describe('a refresh that loses the reads beside the list', () => {
  it('keeps the hole results and event names it had, and still takes the new list', () => {
    const data = season([72, 69, 74]);
    const id = data.rounds.list[0]!.id;
    const named = { ...data, extras: { ...data.extras!, events: { [id]: { name: 'Fall qualifying', round: 2 } } } };
    const { rerender } = show(named);
    rerender(<RoundsLibrary data={{ ...named, extras: { holes: null, events: null } }} playerId="p1" />);
    expect(tile('Your usual 18').querySelector('.ch-rd-marks')).not.toBeNull();
    expect(document.querySelector('.ch-rd-book a')!.textContent).toContain('Fall qualifying');
    // Another player's page keeps nothing of them.
    rerender(<RoundsLibrary data={{ ...named, extras: { holes: null, events: null } }} playerId="p2" />);
    expect(tile('Your usual 18').textContent).toContain('didn’t load');
  });
});

describe('the season’s low', () => {
  it('opens its round, says how far ahead it is, and is marked in the list', () => {
    const data = season([72, 69, 74]);
    show(data);
    const low = screen.getByRole('heading', { name: 'Season best' }).closest('section')!;
    const link = within(low).getByRole('link');
    expect(link.getAttribute('href')).toBe(`/golf/dashboard/rounds/${data.rounds.list[1]!.id}`);
    expect(link.textContent).toContain('3 strokes better to par than the next');
    expect(document.querySelectorAll('.ch-rd-lowmark')).toHaveLength(1);
    expect(document.querySelector('.ch-rd-lowmark')!.closest('a')!.getAttribute('href')).toBe(link.getAttribute('href'));
  });
});

describe('what the season is made of', () => {
  it('draws eighteen marks, and opens My stats for each kind of round', () => {
    show(season([72, 69, 74], (i) => (i === 2 ? { type: 'tournament' } : {})));
    expect(tile('Your usual 18').querySelectorAll('.ch-rd-marks:not(.is-key) > i')).toHaveLength(18);
    expect(within(tile('By event')).getByRole('link', { name: /^Tournament/ }).getAttribute('href')).toBe('/golf/dashboard/stats?window=season&type=tournament');
  });

  it('says so when the hole results didn’t load, and never draws a zero for them', () => {
    const data = season([72, 69, 74]);
    show({ ...data, extras: { holes: null, events: null } });
    const card = tile('Your usual 18');
    expect(card.textContent).toContain('Your hole results didn’t load');
    expect(within(card).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(card.querySelector('.ch-rd-marks')).toBeNull();
    expect(tile('Last 3 counted rounds').textContent).toContain('Birdies and doubles didn’t load.');
  });

  it('All courses clears a search and turns the list to courses', () => {
    const names = ['Finley GC', 'Hope Valley CC', 'Carolina GC', 'Old Chatham GC'];
    show(season([72, 69, 74, 75], (i) => ({ course: names[i], courseRaw: names[i], courseId: null })));
    fireEvent.change(screen.getByRole('searchbox'), { target: { value: 'Hope' } });
    fireEvent.click(screen.getByRole('button', { name: 'All 4 courses' }));
    expect((screen.getByRole('searchbox') as HTMLInputElement).value).toBe('');
    expect(screen.getByRole('radio', { name: 'By course' })).toBe(document.activeElement);
    expect(document.querySelector('.ch-rd-list')!.getAttribute('data-by')).toBe('course');
  });
});

it('a row says which event its round was in', () => {
  const data = season([72, 69]);
  show({ ...data, extras: { ...data.extras!, events: { [data.rounds.list[0]!.id]: { name: 'Fall qualifying', round: 2 } } } });
  expect(document.querySelector('.ch-rd-book a')!.textContent).toContain('Qualifier, Fall qualifying, round\u00a02');
});
