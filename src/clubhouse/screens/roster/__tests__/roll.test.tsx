import { readFileSync } from 'node:fs';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChRosterPlayer } from '../../../data/roster';
import type { RosterClock } from '../format';
import { RosterRowCrh } from '../RosterPhoneCrh';
import { rosterPlaces } from '../sort';

// The list, its header and the page's keys in the cards' material (owner, 1 Jan 2027).

vi.mock('../../../ui/PlayerPeek', () => ({ PlayerPeek: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
afterEach(cleanup);
const CLOCK: RosterClock = { tz: 'America/New_York', day: '2027-01-01' };
const player = (id: string, avg: number | null, sgPerRound: number | null, over: Partial<ChRosterPlayer> = {}) =>
  ({
    id, name: `Player ${id}`, gradYear: 2028, classYear: 'Junior', status: 'active', availability: 'available', avg, rounds: 9, handicap: null,
    sgPerRound, sgWindow: null, trend: [], recent: [], rosterExempt: null, ...over,
  }) as unknown as ChRosterPlayer;

const TEAM = [
  player('a', 73.04, -1),
  player('b', 71.2, -3),
  player('c', 73.01, null),
  player('d', 75, -2),
  player('early', 68, 2, { rounds: 2 }),
  player('gone', 70, 1, { status: 'inactive' }),
  player('hurt', 72, 0, { availability: 'injured' }),
];

describe('a place in the list', () => {
  it('follows the order, and figures that read the same share it', () => {
    expect([...rosterPlaces(TEAM, 'avg')]).toEqual([['b', 1], ['hurt', 2], ['c', 3], ['a', 3], ['d', 5]]);
  });

  it('leaves out early reads, inactive players and a missing figure', () => {
    const sg = rosterPlaces(TEAM, 'sg');
    expect([...sg.keys()]).toEqual(['hurt', 'a', 'd', 'b']);
  });

  it('is given only by an order that is a standing', () => {
    for (const sort of ['name', 'hcp', 'rounds'] as const) expect(rosterPlaces(TEAM, sort).size).toBe(0);
  });
});

describe('the iPhone row', () => {
  const row = (p: ChRosterPlayer, mean: number | null, place?: number) =>
    render(<RosterRowCrh p={p} statsError={false} sort="avg" mean={mean} clock={CLOCK} onOpen={() => {}} place={place} />);

  it('says how far the average sits from the team\u2019s, drawn and spoken', () => {
    const { container } = row(player('b', 71.2, null), 74.7, 1);
    expect(container.querySelector('.ch-rsx-row__v')!.textContent).toBe('71.23.5 under');
    expect(container.querySelector('.ch-rs-place')!.textContent).toBe('1');
    expect(screen.getByRole('button', { name: /number 1 by scoring average.*3\.5 under the team average/ })).toBeTruthy();
  });

  it('keeps an early read\u2019s need, and says average when there is nothing to compare with', () => {
    expect(row(player('e', 68, null, { rounds: 2 }), 74.7).container.querySelector('.ch-rsx-row__v')!.textContent).toBe('68.0Needs 1 more');
    cleanup();
    expect(row(player('x', 72, null), null).container.querySelector('.ch-rsx-row__v')!.textContent).toBe('72.0average');
  });
});

describe('the last five dots', () => {
  // A dot is centred on its score, so the best and the worst of a list stand half a dot past the strip: clipping the strip cuts them.
  it('are never clipped by the strip they sit in', () => {
    const css = readFileSync('src/clubhouse/styles/roster.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    const strips = [...css.matchAll(/([^{}]*\.ch-formbars[^{}]*)\{([^{}]*)\}/g)];
    expect(strips.length).toBeGreaterThan(3);
    for (const [, selector, body] of strips) expect(body, selector).not.toMatch(/overflow|clip-path|contain:/);
  });
});
