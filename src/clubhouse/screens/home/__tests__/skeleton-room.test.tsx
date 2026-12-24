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
/** A card's blocks as drawn: each height, the two rows of a list added up with the gap between them. */
const blocks = (root: Element, tile: string) =>
  [...root.querySelectorAll(`[data-tile="${tile}"] .ch-h-tile__body > *`)].map((e) => {
    const own = [...e.querySelectorAll<HTMLElement>('.ch-skel')];
    return own.length ? own.reduce((s, b) => s + parseFloat(b.style.height), 0) + 12 * (own.length - 1) : parseFloat((e as HTMLElement).style.height);
  });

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
    const tall = (root: Element, tile: string) => blocks(root, tile).reduce((s, h) => s + h + 12, -12);
    const phone = (who: 'coach' | 'player') => {
      const root = draw(who).querySelector('.is-phone')!;
      return Object.fromEntries(['plan', 'scoring', 'rounds', 'queue'].map((t) => [t, tall(root, t)]));
    };
    expect(phone('coach')).toEqual({ plan: 205, scoring: 280, rounds: 258, queue: 120 });
    cleanup();
    expect(phone('player')).toEqual({ plan: 223, scoring: 236, rounds: 276, queue: 108 });
    cleanup();
    const wide = draw('coach').querySelector('.ch-h-board:not(.is-phone)')!;
    expect({ scoring: tall(wide, 'scoring'), rounds: tall(wide, 'rounds') }).toEqual({ scoring: 278, rounds: 255 });
    cleanup();
    const desk = draw('player').querySelector('.ch-h-board:not(.is-phone)')!;
    expect({ plan: tall(desk, 'plan'), scoring: tall(desk, 'scoring'), rounds: tall(desk, 'rounds') }).toEqual({ plan: 205, scoring: 248, rounds: 255 });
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
