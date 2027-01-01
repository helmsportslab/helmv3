import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

let role: 'coach' | 'player' = 'coach';
vi.mock('../../../shell/context', async (orig) => ({ ...(await orig<Record<string, unknown>>()), useClubhouseRole: () => role }));

import { HomeSkeleton } from '../HomeSkeleton';

afterEach(cleanup);

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/home.css'), 'utf8');
const draw = (who: 'coach' | 'player') => {
  role = who;
  return render(<HomeSkeleton />).container;
};
/** Parts that stand side by side: as tall as their tallest. Everything else stacks, 12 apart. */
const BESIDE = '.ch-h-skrow, .ch-h-skwk, .ch-h-figs, .ch-h-rd__cards';
const tallOf = (e: Element): number => {
  if (e.matches('.ch-skel')) return parseFloat((e as HTMLElement).style.height);
  // A row, a chart or a round in waiting carries its loaded height itself; the blocks inside it only give it its shape.
  const { height, minHeight } = (e as HTMLElement).style;
  if (height || minHeight) return parseFloat(height || minHeight);
  const own = [...e.children].map(tallOf);
  return e.matches(BESIDE) ? Math.max(...own) : own.reduce((s, h) => s + h + 12, -12);
};
/** The room a card's blocks take as drawn, by card. */
const room = (root: Element) => Object.fromEntries([...root.querySelectorAll('.ch-h-tile[data-tile]')].map((t) => [t.getAttribute('data-tile'), tallOf(t.querySelector('.ch-h-tile__body')!)]));

/*
 * The loading Home stands where the loaded Home will (ALL-C29). Heights are the loaded cards' own, measured in the running app at
 * 390 and 1440; a card's blocks sit 12 apart, as its lines do.
 */
describe('Home loading: the cards stand where the loaded ones will', () => {
  it('a Live card with nobody live takes no room above Up next, on a phone or a wide screen', () => {
    expect(css).toMatch(/\.ch-h-live:empty \{\n {2}display: none;/);
    for (const page of ['CoachHome', 'PlayerHome']) {
      const tsx = readFileSync(join(process.cwd(), `src/clubhouse/screens/home/${page}.tsx`), 'utf8');
      expect(tsx).toMatch(/className=\{phone \? 'ch-h-live' : 'ch-h-live ch-lv-deskwrap'\}>\s*<(?:LiveNowCard|OwnLiveCard) /);
    }
  });

  it('on a phone the head’s bars stand in boxes as tall as the date, the greeting and what follows it', () => {
    const lines = (who: 'coach' | 'player') => [...draw(who).querySelectorAll<HTMLElement>('.ch-h-bskel .ch-h-bhead > *')].map((e) => e.className);
    expect(lines('coach')).toEqual(['ch-h-skl is-date', 'ch-h-skl is-greet', 'ch-h-skl is-brief']);
    cleanup();
    expect(lines('player')).toEqual(['ch-h-skl is-date', 'ch-h-skl is-greet', 'ch-h-skl is-keys']);
    for (const [name, lh] of [['date', 20], ['greet', 41], ['brief', 44]] as const) expect(css).toMatch(new RegExp(`\\.ch-h-skl\\.is-${name} \\{[^}]*block-size: calc\\(${lh} \\* var\\(--ch-type-k\\)\\)`));
  });

  it('each card’s blocks add up to the loaded card’s height, for a coach and for a player', () => {
    // Measured beside the loaded cards at 402 and 1440 on 1 Jan 2027, when the board took its new order and cards: each card stands
    // within 14 of its loaded height on the phone, and each row of cards within 15 of its own on the desk. The desk's seven days keep
    // their height in the stylesheet, since an empty day is as tall as a full one.
    expect(css).toMatch(/\.ch-h-board:not\(\.is-phone\) \.ch-h-skwk > span \{[^}]*min-height: 168px/);
    expect(css).toMatch(/\[data-who='coach'\]:not\(\.is-phone\) \.ch-h-skwk > span \{[^}]*min-height: 202px/);
    const boards = (who: 'coach' | 'player') => {
      const root = draw(who);
      return [root.querySelector('.ch-h-board.is-phone')!, root.querySelector('.ch-h-board:not(.is-phone)')!].map(room);
    };
    expect(boards('coach')).toEqual([
      { plan: 205, week: 289, queue: 341, scoring: 509, game: 676, players: 353, rounds: 320 },
      { plan: 215, week: 122, queue: 341, scoring: 536, game: 428, players: 268, rounds: 208 },
    ]);
    cleanup();
    expect(boards('player')).toEqual([
      { plan: 223, week: 289, queue: 264, scoring: 365, game: 412, rounds: 362 },
      { plan: 201, week: 73, queue: 264, scoring: 443, game: 372, rounds: 329 },
    ]);
  });

  it('a wide screen’s head is the loaded one’s card for both, with the brief held for the coach at the two lines it loads with', () => {
    const head = (who: 'coach' | 'player') => draw(who).querySelector('header.ch-h-head')!;
    const coach = head('coach');
    expect(coach.classList.contains('ch-h-head--card')).toBe(true);
    expect(coach.querySelectorAll(':scope > :not(.ch-h-head__actions)')).toHaveLength(3);
    // Date, greeting, two brief lines (they wrap at 1440, WebKit, 2026-12-23) and the two actions.
    expect(coach.querySelectorAll('.ch-skel')).toHaveLength(6);
    cleanup();
    expect(head('player').classList.contains('ch-h-head--card')).toBe(true);
  });
});
