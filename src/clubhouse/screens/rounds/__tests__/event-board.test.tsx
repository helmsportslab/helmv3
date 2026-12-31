import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));

import { previewTeamRounds } from '../../../preview/fixtures-team-rounds';
import type { ChTeamEvent } from '../../../data/team-rounds-shape';
import { shortName } from '../../../lib/names';
import { dateRange, EventBoard, ninesNote, RoundPlate, teamLow, unrankedNote, type EventBoardProps } from '../EventBoard';
import { teamRoundsLinks } from '../TeamRounds';

const events = (state?: string) => previewTeamRounds(state).events;
const byName = (list: ChTeamEvent[], name: string) => list.find((e) => e.name === name)!;
const draw = (props: Partial<EventBoardProps> & { event: ChTeamEvent }) =>
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root ch-trd" data-ui="clubhouse">
        <EventBoard rowHref={teamRoundsLinks.review} {...props} />
      </div>
    </LazyMotion>,
  );

afterEach(cleanup);

describe('EventBoard · the board', () => {
  it('draws one row per player in the order the data ranks them, ties as T2 (A-2, CH-11809)', () => {
    const e = byName(events(), 'Fall Finale');
    draw({ event: e });
    const rows = within(screen.getByRole('list', { name: 'Fall Finale leaderboard, team order' })).getAllByRole('listitem');
    expect(rows).toHaveLength(e.board.length);
    const positions = rows.map((r) => r.querySelector('.ch-trl-pos')!.textContent);
    expect(positions[0]).toBe('1');
    expect(positions.filter((p) => p === 'T2')).toHaveLength(2);
    expect(rows[0]!.querySelector('.is-lead')).toBeTruthy();
  });

  it('opens the only round a player has straight away, with Back reading Rounds (A-5)', () => {
    const whole = byName(events(), 'Fall Finale');
    const e = { ...whole, board: whole.board.map((x) => ({ ...x, rounds: x.rounds.slice(0, 1) })) };
    draw({ event: e });
    const first = e.board[0]!;
    const latest = first.rounds[first.rounds.length - 1]!;
    const link = screen.getAllByRole('link').find((a) => a.getAttribute('href')?.includes(latest.roundId))!;
    expect(link.getAttribute('href')).toBe(`/golf/dashboard/rounds/${latest.roundId}?from=rounds`);
    // The row itself is the link, and carries the shared figure's mark.
    expect(link.getAttribute('data-ch-share')).toBe('round-score');
    expect(link.querySelector('.ch-trl-pos')).toBeTruthy();
  });

  it('RND-C40: on desktop every round is its own link, the latest one covering the row, and total strokes stand under to par', () => {
    const whole = byName(events(), 'Fall Finale');
    const first = whole.board[0]!;
    const rounds = [1, 2, 3].map((n) => ({ n, roundId: `00000000-0000-4000-8000-00000000000${n}`, score: 70 + n, toPar: n - 2, holes: 18 }));
    draw({ event: { ...whole, roundsPlanned: 3, board: [{ ...first, rounds, total: 216, toPar: 0 }] }, desk: true });
    const row = document.querySelector<HTMLElement>('.ch-trb-rows .ch-trl-br')!;
    const links = within(row).getAllByRole('link');
    expect(links.map((a) => a.getAttribute('href'))).toEqual(rounds.map((r) => `/golf/dashboard/rounds/${r.roundId}?from=rounds`));
    expect(links[0]).toHaveAccessibleName(`Round 1, ${first.player}, −1`);
    expect(links.map((a) => a.classList.contains('is-row'))).toEqual([false, false, true]);
    expect(row.querySelector('.ch-trl-tot small')!.textContent).toBe('216 strokes');
  });

  it('RND-C40: on the phone a row of three rounds opens to three links, and closes again', () => {
    const whole = byName(events(), 'Fall Finale');
    const first = whole.board[0]!;
    const rounds = [1, 2, 3].map((n) => ({ n, roundId: `00000000-0000-4000-8000-00000000000${n}`, score: n === 3 ? 36 : 70 + n, toPar: n - 2, holes: n === 3 ? 9 : 18 }));
    draw({ event: { ...whole, roundsPlanned: 3, board: [{ ...first, rounds }] } });
    expect(document.querySelectorAll('.ch-trb-rows a')).toHaveLength(0);
    const row = document.querySelector<HTMLElement>('.ch-trb-rows button.ch-trl-br')!;
    expect(row.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(row);
    const list = screen.getByRole('list', { name: `${first.player}, rounds` });
    expect(within(list).getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(rounds.map((r) => `/golf/dashboard/rounds/${r.roundId}?from=rounds`));
    expect(within(list).getByRole('link', { name: `Round 3, ${first.player}, +1, 9 holes` })).toBeTruthy();
    expect(screen.getByText(/^9 holes: \w+ round 3\.$/)).toBeTruthy();
    fireEvent.click(row);
    expect(row.getAttribute('aria-expanded')).toBe('false');
  });

  it('a row is plain, not a link, when its review is not rebuilt', () => {
    draw({ event: byName(events(), 'Fall Finale'), rowHref: () => null });
    expect(document.querySelectorAll('.ch-trb-rows a')).toHaveLength(0);
    expect(document.querySelectorAll('.ch-trb-rows .ch-trl-br')).toHaveLength(5);
  });
});

describe('EventBoard · the header', () => {
  it('links the whole title row to the event, with a chevron, when the coach can open it (A-4)', () => {
    const e = byName(events(), 'Springfield Invitational');
    draw({ event: e });
    const link = screen.getByRole('link', { name: 'Springfield Invitational' });
    expect(link.getAttribute('href')).toBe(e.href);
    expect(e.href).toBe(`/golf/dashboard/tournaments/${e.id}`);
    expect(link.querySelector('svg')).toBeTruthy();
  });

  it('is plain text with no chevron when the event page is not open to this coach (A-4)', () => {
    draw({ event: { ...byName(events(), 'Springfield Invitational'), href: null } });
    expect(screen.queryByRole('link', { name: 'Springfield Invitational' })).toBeNull();
    const title = screen.getByRole('heading', { name: 'Springfield Invitational' });
    expect(title.querySelector('svg')).toBeNull();
  });

  it('a qualifier reads Qualifier and opens the qualifier page', () => {
    const e = byName(events(), 'Pinehurst qualifier');
    draw({ event: e });
    // The approved card (design A) shows no kind beside the dates, so it is said, not drawn.
    expect(document.querySelector('.ch-trl-sub p')!.textContent).toBe('Sep 22–29, Pinehurst No. 8, qualifier');
    expect(screen.getByRole('link', { name: 'Pinehurst qualifier' }).getAttribute('href')).toBe(`/golf/dashboard/qualifiers/${e.id}`);
  });
});

describe('EventBoard · rows, the picked player and the expand row', () => {
  it('shows the top rows, then All N players, which opens the rest and turns into Show top N', () => {
    const e = byName(events(), 'Pinehurst qualifier');
    draw({ event: e, limit: 5 });
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    fireEvent.click(screen.getByRole('button', { name: /All 8 players/ }));
    expect(screen.getAllByRole('listitem').length).toBeGreaterThanOrEqual(8);
    expect(screen.getByRole('button', { name: /Show top 5/ })).toBeTruthy();
  });

  it('keeps the picked player on screen after a gap row when they sit below the cut (A-10)', () => {
    const e = byName(events(), 'Pinehurst qualifier');
    const last = e.board[e.board.length - 1]!;
    draw({ event: e, limit: 3, picked: last.playerId });
    const items = [...document.querySelectorAll('.ch-trb-rows > li')];
    expect(items).toHaveLength(5);
    expect(items[3]!.textContent).toBe('…');
    expect(items[4]!.querySelector('.ch-trl-br')!.className).toContain('is-me');
    expect(items[4]!.textContent).toContain(last.player.split(' ')[0]);
  });

  it('tints the picked row without a gap when they are already in the top rows', () => {
    const e = byName(events(), 'Fall Finale');
    draw({ event: e, limit: 5, picked: e.board[0]!.playerId });
    expect(document.querySelectorAll('.ch-trl-gap')).toHaveLength(0);
    expect(document.querySelectorAll('.ch-trl-br.is-me')).toHaveLength(1);
  });
});

describe('EventBoard · withdrawals (CH-11926)', () => {
  it('sorts a WD last, says WD after N, and adds the footnote that WD and DQ rounds do not rank', () => {
    const e = byName(events('wd'), 'Fall Finale');
    draw({ event: e });
    const rows = screen.getAllByRole('listitem');
    const lastRow = rows[rows.length - 1]!;
    expect(lastRow.querySelector('.ch-trl-pos')!.textContent).toBe('WD');
    expect(within(lastRow).getByText('WD after 11')).toBeTruthy();
    // The design's footnote words: which round, and that it doesn't rank.
    // Nobody ranks a round that wasn't finished, so its total is a dash (approved design A).
    expect(lastRow.querySelector('.ch-trl-tot')!.textContent).toBe('Total –');
    expect(screen.getByText('WD: withdrew during round 2, not ranked.')).toBeTruthy();
  });

  it('draws a dash for the round walked off, never for a finished one before it', () => {
    const e = byName(events('wd'), 'Fall Finale');
    const tyler = e.board.find((b) => b.status === 'wd')!;
    const plates = () => [...screen.getAllByRole('listitem').at(-1)!.querySelectorAll('.ch-trl-cell')].map((c) => c.textContent!.trim());
    const { unmount } = draw({ event: e });
    expect(plates()[1]).toContain('–');
    unmount();
    // The coach marked the withdrawal and there is no second card: the first round was finished, so it keeps its score.
    draw({ event: { ...e, board: e.board.map((b) => (b === tyler ? { ...b, rounds: b.rounds.slice(0, 1) } : b)) } });
    expect(plates()[0]).not.toContain('–');
  });

  it('draws no footnote on a board with nobody withdrawn', () => {
    draw({ event: byName(events(), 'Fall Finale') });
    expect(screen.queryByText(/not ranked\./)).toBeNull();
  });
});

describe('EventBoard · the fold', () => {
  it('folds in JSX for an event of 5 or more rounds, and only then; Text Size folds in CSS by container query', () => {
    const e = byName(events(), 'Fall Finale');
    const { unmount } = draw({ event: e, folded: e.roundsPlayed >= 5 });
    expect(document.querySelector('.ch-trb-board.is-fold')).toBeNull();
    unmount();
    draw({ event: { ...e, roundsPlanned: 5 }, folded: true });
    expect(document.querySelector('.ch-trb-board.is-fold')).toBeTruthy();
  });
});

describe('EventBoard · the newest event’s card (approved design A, CH-11927)', () => {
  it('reads the name, the dates and course, the team low and “All N players” in the foot', () => {
    const e = byName(events(), 'Fall Finale');
    draw({ event: e, as: 'latest', limit: 3 });
    expect(screen.getByRole('heading', { name: 'Fall Finale' })).toBeTruthy();
    expect(screen.getByText(/^Nov 9–10, Finley Golf Club/)).toBeTruthy();
    expect(screen.getByText(/^Team low −?\d|^Team low E/)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Fall Finale' }).getAttribute('href')).toBe(e.href);
    expect(screen.queryByRole('link', { name: /Open tournament/ })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(document.querySelector('[data-ctl="CTL-P011-191"]')!.textContent).toBe('All 5 players');
  });

  it('prints every name in full, on the phone and on desktop', () => {
    const e = byName(events(), 'Fall Finale');
    const { unmount } = draw({ event: e, as: 'latest', limit: 3 });
    expect(screen.getByText('Theo Marchetti')).toBeTruthy();
    unmount();
    draw({ event: e, as: 'latest', limit: 5, desk: true });
    expect(screen.getByText('Theo Marchetti')).toBeTruthy();
  });

  it('marks the leader’s row and keeps “All N players” a toggle when the event has no page', () => {
    draw({ event: { ...byName(events(), 'Fall Finale'), href: null }, as: 'latest', limit: 3 });
    expect(document.querySelectorAll('.ch-trl-br.is-lead')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /All 5 players/ }));
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
  });

  it('inside an Earlier events row it is the board alone, with the way to the event’s page', () => {
    const e = byName(events(), 'Springfield Invitational');
    draw({ event: e, as: 'inside', desk: true });
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByRole('link', { name: 'Open the event' }).getAttribute('href')).toBe(e.href);
    cleanup();
    draw({ event: { ...e, href: null }, as: 'inside', desk: true });
    expect(screen.queryByRole('link', { name: 'Open the event' })).toBeNull();
  });
});

describe('EventBoard · small helpers', () => {
  it('tints a round by its to par', () => {
    const step = (toPar: number | null) => {
      const { container } = render(<RoundPlate toPar={toPar} />);
      return container.querySelector('.ch-rf-plate')!.getAttribute('data-step') ?? container.querySelector('.ch-rf-plate')!.className;
    };
    const [u3, u2, u1, lv, o1, o2, o3, o8] = [-3, -2, -1, 0, 1, 2, 3, 8].map(step);
    expect(u3).toBe(u2);
    expect(o1).toBe(o2);
    expect(o3).toBe(o8);
    expect(new Set([u2, u1, lv, o1, o3, step(null)]).size).toBe(6);
  });
  it('writes a date range', () => {
    expect(dateRange('2026-11-09', '2026-11-10')).toBe('Nov 9–10');
    expect(dateRange('2026-10-30', '2026-11-02')).toBe('Oct 30–Nov 2');
    expect(dateRange('2026-11-09', '2026-11-09')).toBe('Nov 9');
  });
  it('shortens a name as the design’s phone feature does, and words the unranked footnote', () => {
    expect(shortName('Theo Marchetti')).toBe('Theo M.');
    expect(shortName('Alexander Montgomery-Whitfield')).toBe('Alexander M.');
    expect(shortName('Cher')).toBe('Cher');
    expect(unrankedNote(byName(events(), 'Fall Finale'))).toBeNull();
    expect(unrankedNote(byName(events('wd'), 'Fall Finale'))).toBe('WD: withdrew during round 2, not ranked.');
  });
  it('RND-C40: a nine is never the team low while someone has a full round, and says 9 holes when it is', () => {
    const e = byName(events(), 'Fall Finale');
    const of = (rs: Array<[string, number, number]>) => ({ ...e, board: rs.map(([player, toPar, holes], i) => ({ ...e.board[0]!, player, playerId: `p${i}`, rounds: [{ n: 1, roundId: `r${i}`, score: 70, toPar, holes }] })) });
    expect(teamLow(of([['Cole Example', 0, 18], ['Theo Example', -1, 9]]))).toBe('Team low E, Cole, round 1');
    expect(teamLow(of([['Cole Example', 2, 9], ['Theo Example', -1, 9]]))).toBe('Team low −1, Theo, round 1, 9 holes');
    expect(ninesNote(of([['Cole Example', 0, 18], ['Theo Example', -1, 9]]))).toBe('9 holes: Theo round 1.');
    expect(ninesNote(of([['Cole Example', 2, 9], ['Theo Example', -1, 9]]))).toBe('Every round was 9 holes.');
    expect(ninesNote(of([['Cole Example', 0, 18]]))).toBeNull();
  });
  it('finds the team low', () => {
    expect(teamLow(byName(events(), 'Fall Finale'))).toMatch(/^Team low .+, \w+, round [12]$/);
  });
});
