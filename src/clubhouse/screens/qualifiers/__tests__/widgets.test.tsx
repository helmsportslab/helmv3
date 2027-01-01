// @vitest-environment jsdom
/** The qualifier widgets by role: what each says, where it opens, and what a player is never told. */
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { previewList } from '../../../preview/fixtures-qualifiers';
import { briefOf, roundSpreads } from '../brief';
import { buildBoard, type ChQRound } from '../model';
import { ClosingSquad, FieldLine, FormPreview, QualifierStrip, ResultLine, RoundSpreads, SeasonWidget, SquadBoard, type StripItem } from '../QualifierWidgets';

afterEach(cleanup);

const FIELD = [
  ['theo', 'Theo Marchetti'],
  ['eli', 'Eli Brandt'],
  ['ava', 'Ava Lindqvist'],
  ['sam', 'Sam Duarte'],
].map(([playerId, name]) => ({ playerId: playerId!, name: name!, classYear: null }));
const round = (playerId: string, number: number, toPar: number): ChQRound => ({ id: `${playerId}-${number}`, playerId, number, total: 72 + toPar, toPar, date: '2026-09-21', course: 'Oak Hollow', holesPlayed: 18 });
const ROUNDS = [round('theo', 1, 2), round('theo', 2, -2), round('eli', 1, 1), round('eli', 2, 0), round('ava', 1, 6), round('ava', 2, 3)];
const board = (rounds = ROUNDS) => buildBoard({ entrants: FIELD, rounds, squad: 3, picks: 1, status: 'in_progress', selectionState: 'open', selections: null, numRounds: 3 });
const item: StripItem = { id: 'q1', status: 'in_progress', startDate: '2026-09-21', endDate: '2026-09-28', numRounds: 3, squad: 3, picks: 1, entrants: 4, submitted: 6, owed: 6 };
const brief = (coach: boolean, viewerId: string | null = null, rounds = ROUNDS) => briefOf(board(rounds), { status: 'in_progress', selectionState: 'open', numRounds: 3, coach, viewerId });
const card = (name: string) => screen.getByRole('region', { name }) as HTMLElement;

describe('the highlights, for a coach', () => {
  it('each opens the place its figure comes from', () => {
    render(<QualifierStrip item={item} brief={brief(true)} coach from="list" />);
    expect(within(card('The last spot')).getByRole('link', { name: 'Manage selections' }).getAttribute('href')).toBe('/golf/dashboard/qualifiers/q1/selection');
    expect(card('Still to come').textContent).toContain('6roundsSam 3, Theo 1, Eli 1 and 1 more');
    expect(within(card('Still to come')).getByRole('link').getAttribute('href')).toBe('/golf/dashboard/qualifiers/q1');
    expect(card('Low round').textContent).toContain('Theo Marchetti\u00a0· Round\u00a02');
    expect(within(card('Low round')).getByRole('link').getAttribute('href')).toBe('/golf/dashboard/rounds/theo-2');
  });
  it('on the qualifier’s own page gives the margin as a figure', () => {
    render(<QualifierStrip item={item} brief={brief(true)} coach from="detail" />);
    expect(card('The last spot').textContent).toContain('4shots a roundEli Brandt ahead of Ava Lindqvist');
  });
  it('names players level for the last spot, with no margin to give', () => {
    const level = [round('theo', 1, 0), round('eli', 1, 2), round('ava', 1, 2)];
    const { unmount } = render(<QualifierStrip item={item} brief={brief(true, null, level)} coach from="list" />);
    expect(card('The last spot').textContent).toContain('Ava and Eli are level for the last spot.');
    unmount();
    render(<QualifierStrip item={item} brief={brief(true, null, level)} coach from="detail" />);
    expect(screen.queryByRole('region', { name: 'The last spot' })).toBeNull();
  });
  it('says when it starts, who is in and the seats to win before the first score', () => {
    render(<QualifierStrip item={{ ...item, status: 'upcoming', submitted: 0, owed: 12 }} brief={brief(true, null, [])} coach today="2026-09-18" from="list" />);
    expect(card('Starts in').textContent).toContain('3days');
    expect(card('The field').textContent).toContain('4players12 rounds to come in');
    expect(card('Seats to win').textContent).toContain('2 on score, 1 coach’s pick');
  });
});

describe('the highlights, for a player', () => {
  it('never name whose low round it is or who owes rounds, and offer no coach’s page', () => {
    render(<QualifierStrip item={item} brief={brief(false, 'ava')} coach={false} viewerId="ava" from="list" />);
    expect(card('You and the line').textContent).toMatch(/Outside by 8 strokes/);
    expect(card('Low round').textContent).not.toMatch(/Theo/);
    expect(card('Still to come').textContent).toContain('6 of 12 in');
    expect(card('Still to come').textContent).not.toMatch(/Sam/);
    expect(screen.queryAllByRole('link')).toEqual([]);
  });
  it('opens the low round when it is their own', () => {
    render(<QualifierStrip item={item} brief={brief(false, 'theo')} coach={false} viewerId="theo" from="detail" field={{ gap: -1.7, rounds: 2 }} />);
    expect(card('Low round').textContent).toContain('Yours\u00a0· Round\u00a02');
    expect(screen.getByRole('link', { name: 'Open the round' }).getAttribute('href')).toBe('/golf/dashboard/rounds/theo-2');
    expect(card('You and the field').textContent).toContain('1.7shots a round betterAgainst the field’s average in your 2 rounds');
  });
  it('a round’s row opens only their own card', () => {
    render(<RoundSpreads spreads={roundSpreads(board(), 3, { coach: false, playerId: 'ava' })} coach={false} markName="You" />);
    expect(screen.getAllByRole('link').map((a) => a.getAttribute('href'))).toEqual(['/golf/dashboard/rounds/ava-1', '/golf/dashboard/rounds/ava-2']);
    expect(document.body.textContent).not.toMatch(/Theo|Eli/);
  });
  it('the season is their own finishes, never the squads', () => {
    render(<SeasonWidget data={previewList('player')} />);
    expect(screen.queryByText('Squads made')).toBeNull();
  });
});

describe('the squad drawn as seats', () => {
  it('names who holds each, and leaves the coach’s own open until picked', () => {
    render(<SquadBoard onScore={[{ playerId: 'theo', name: 'Theo Marchetti', place: '1', toPar: 0 }]} picks={[]} scoreSeats={2} pickSeats={1} confirmed={false} />);
    expect(screen.getByText('1 of 3 filled')).toBeTruthy();
    expect(screen.getAllByRole('listitem').map((li) => li.querySelector('b')!.textContent + [...li.querySelectorAll('small')].map((x) => x.textContent).join(''))).toEqual(['Theo', 'OpenOn score', 'OpenPick']);
  });
  it('still shows a pick beyond the coach’s own seats', () => {
    const p = (playerId: string, name: string) => ({ playerId, name, place: null, toPar: null });
    render(<SquadBoard onScore={[p('theo', 'Theo Marchetti')]} picks={[p('ava', 'Ava Lindqvist'), p('sam', 'Sam Duarte')]} scoreSeats={1} pickSeats={1} confirmed={false} />);
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
  it('the question that closes it says who is on score, and who is level', () => {
    render(<ClosingSquad board={board([round('theo', 1, 0), round('eli', 1, 2), round('ava', 1, 2)])} squad={3} picks={1} />);
    expect(screen.getByText('On score now, with Ava and Eli level for the rest')).toBeTruthy();
    cleanup();
    const { container } = render(<ClosingSquad board={board([])} squad={3} picks={1} />);
    expect(container.textContent).toBe('');
  });
});

it('a finished row says who finished first and the squad', () => {
  const done = buildBoard({ entrants: FIELD, rounds: ROUNDS, squad: 3, picks: 1, status: 'completed', selectionState: 'selected', selections: null, numRounds: 3 });
  render(<ResultLine brief={briefOf(done, { status: 'completed', selectionState: 'selected', numRounds: 3, coach: true, squadIds: ['theo', 'sam'] })} />);
  expect(document.body.textContent).toContain('Theo MarchettiWon by 1 shot');
  expect(screen.getByText('Squad: Theo Marchetti, Sam Duarte')).toBeTruthy();
});

it('the new qualifier’s preview counts the rounds to expect, and asks for what is missing', () => {
  const { rerender } = render(<FormPreview squad={5} picks={1} players={7} rounds={3} countBest={2} startDate="2026-09-21" endDate="2026-09-23" />);
  expect(document.body.textContent).toMatch(/Rounds to expect147 players, best 2 of 3 each.*3 days/);
  rerender(<FormPreview squad={5} picks={1} players={7} rounds={3} countBest={null} startDate="2026-09-21" endDate="" />);
  expect(document.body.textContent).toMatch(/Rounds to expect217 players, 3 rounds each.*Runs1 day/);
  rerender(<FormPreview squad={5} picks={1} players={7} rounds={3} countBest={null} startDate="2026-09-21" endDate="2026-09-20" />);
  expect(document.body.textContent).toMatch(/Runs—The last day is before the first/);
  rerender(<FormPreview squad={5} picks={1} players={0} rounds={3} countBest={null} startDate="" endDate="" />);
  expect(document.body.textContent).toMatch(/Add players and rounds.*All 3 count.*Pick a start date/);
});

it('draws every player on the line, level ones one above the other', () => {
  const b = brief(true, null, [round('theo', 1, 0), round('eli', 1, 2), round('ava', 1, 2)]);
  const { container } = render(<FieldLine race={b.race!} />);
  const dots = [...container.querySelectorAll<HTMLElement>('.ch-qf-fl__dot')].map((d) => `${d.style.left} ${d.style.top}`);
  expect(new Set(dots).size).toBe(3);
});

it('calls the card the last spot for a player with no place of their own', () => {
  render(<QualifierStrip item={item} brief={brief(false, 'sam')} coach={false} viewerId="sam" from="list" />);
  expect(screen.queryByRole('region', { name: 'You and the line' })).toBeNull();
  expect(card('The last spot')).toBeTruthy();
});
