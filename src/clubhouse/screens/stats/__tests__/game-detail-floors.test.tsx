// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * A7 on Game detail: a new player's rates say what they need instead of 0% or 100%; between the floors a rate keeps its value,
 * untoned, with the early-read tag; from the steady floor it reads as before.
 */

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));

import { PREVIEW_PLAYER } from '../../../preview/fixtures-stats';
import { GameDetail } from '../GameDetail';

beforeEach(() => window.sessionStorage.clear());
afterEach(cleanup);

const base = PREVIEW_PLAYER.stats!;
const draw = (over: Partial<typeof base>, rounds: number) =>
  render(
    <div className="ch-root" data-ui="clubhouse">
      <GameDetail s={{ ...base, ...over }} x={PREVIEW_PLAYER.extra} bench={{ ...PREVIEW_PLAYER.bench, scrambling_pct_sand: 50 }} first="Jonah" rounds={rounds} window={PREVIEW_PLAYER.window} />
    </div>,
  );
/** A figure's value cell and the line under it, by its label. */
const fig = (label: string) => {
  const dt = [...document.querySelectorAll('.ch-gm__figs dt')].find((d) => d.textContent === label)!;
  const [value, note] = [...dt.parentElement!.querySelectorAll('dd')];
  return { value: value!, note: note?.textContent ?? null };
};

describe('rate floors on Game detail (A7)', () => {
  it('one bunker shot, one scramble and one round: each says what it needs, never 100%', () => {
    draw({ sandSaveAttempts: 1, sandSavesMade: 1, sandSavePercentage: 100, scrambleAttempts: 1, scramblesMade: 1, scramblingPercentage: 100 }, 1);
    expect(fig('Sand saves').value.textContent).toBe('Needs 10 chances');
    expect(fig('Sand saves').value.className).toBe('ch-gm__none');
    expect(fig('Scrambling').value.textContent).toBe('Needs 10 chances');
    expect(fig('Fairways hit').value.textContent).toBe('Needs 2 rounds');
    expect(fig('Greens in regulation').value.textContent).toBe('Needs 2 rounds');
    expect(document.querySelector('#gm-short .ch-gm__t p')!.textContent).not.toMatch(/100%/);
  });

  it('twelve sand attempts are an early read: the value, untoned, with its tag', () => {
    draw({ sandSaveAttempts: 12, sandSavesMade: 9, sandSavePercentage: 75, scrambleAttempts: 40, scramblesMade: 20, scramblingPercentage: 50 }, 12);
    const sand = fig('Sand saves');
    expect(sand.value.textContent).toBe('75%');
    expect(sand.value.className).toBe('ch-num');
    expect(sand.note).toBe('Early read · 12 chances · Tour 50%');
  });

  it('forty attempts read plain, toned against the Tour', () => {
    draw({ sandSaveAttempts: 40, sandSavesMade: 30, sandSavePercentage: 75, scrambleAttempts: 40, scramblesMade: 20, scramblingPercentage: 50 }, 12);
    const sand = fig('Sand saves');
    expect(sand.value.textContent).toBe('75%');
    expect(sand.value.className).toBe('ch-num ch-gain');
    expect(sand.note).toBe('Tour 50%');
  });
});

/** One or two shots never read as a rate, and never as advice (Stats root causes, stats-09). */
describe('a rate from a lie, a distance or a miss', () => {
  const panel = (title: string) => [...document.querySelectorAll('#gm-approach *, #gm-short *')].filter((e) => e.childElementCount === 0 && e.textContent === title).map((e) => e.parentElement!.parentElement!.textContent).join(' ');
  const text = () => document.querySelector('.ch-root')!.textContent!;

  it('one missed green prints no club advice and no bare 100%', () => {
    draw({ approachMissTotal: 1, approachMissShortPct: 100, approachMissLongPct: 0, approachMissLeftPct: 0, approachMissRightPct: 0 }, 1);
    expect(text()).not.toMatch(/one more club|Clubbing down/);
    expect(text()).toContain('Too few missed greens to read yet');
    expect(fig('Missed short').value.textContent).toBe('Needs 20 missed greens');
  });

  it('between the floors the lean is an early read; from 50 it is advice', () => {
    draw({ approachMissTotal: 24, approachMissShortPct: 70, approachMissLongPct: 20 }, 4);
    expect(text()).toContain('Most misses so far finish short. Early read from 24 missed greens.');
    expect(text()).not.toMatch(/one more club/);
    expect(fig('Missed short').value.className).toBe('ch-num');
    cleanup();
    draw({ approachMissTotal: 60, approachMissShortPct: 70, approachMissLongPct: 20 }, 10);
    expect(text()).toContain('Taking one more club is the simplest change.');
  });

  it('one shot from sand, from the rough and from 175 yards: the count and what it needs, never 100%', () => {
    draw(
      {
        girPctFromSand: 100, girCountFromSand: 1, girPctFromRough: 100, girCountFromRough: 1,
        girPct175_200: 100, girCountByDistance: { ...base.girCountByDistance, '175_200': 1 },
        scramblingPct0_10: 100, scrambleCountByDistance: { ...base.scrambleCountByDistance, '0_10': 1 },
        scramblingPctFringe: 100, scrambleFringeAttempts: 1, scramblingPctRough: 100, scrambleRoughAttempts: 1,
      },
      6,
    );
    for (const p of ['Greens hit by distance', 'Greens hit by lie', 'Up and down by lie', 'Up and down by distance']) {
      expect(panel(p), p).not.toBe('');
      expect(panel(p), p).not.toContain('100%');
    }
    expect(panel('Greens hit by lie')).toContain('1 approach, needs 10');
    expect(panel('Up and down by distance')).toContain('1 attempt, needs 10');
    expect(fig('Inside 10 yds').value.textContent).toBe('Needs 10 chances');
    expect(document.querySelector('#gm-short .ch-gm__t p')!.textContent).not.toMatch(/From the rough/);
  });
});

/** The putting lead names the range that costs the most putts, not the widest gap in rate (Stats root causes, stats-04). */
describe('the range that costs the most', () => {
  const lead = () => document.querySelector('#gm-putting .ch-gm__t p')!.textContent!;
  const band = (label: string, made: number, attempts: number, bench: number) => ({ label, made, attempts, bench });
  const putts = (bands: Array<ReturnType<typeof band>>, holesPlayed: number) =>
    render(
      <div className="ch-root" data-ui="clubhouse">
        <GameDetail s={{ ...base, holesPlayed }} x={PREVIEW_PLAYER.extra} puttBands={bands} bench={PREVIEW_PLAYER.bench} first="Jonah" rounds={6} window={PREVIEW_PLAYER.window} />
      </div>,
    );
  it('60 putts losing 9.6 outrank 10 putts losing 3.1, and the cost is said', () => {
    putts([band('5–10 ft', 24, 60, 56), band('10–15 ft', 0, 10, 31)], 108);
    expect(lead()).toBe('From 5–10 feet Jonah makes 40%. The Tour rate is 56%, so that range costs the most, about 1.6 putts a round.');
  });
  it('under 30 putts it is an early read', () => {
    putts([band('5–10 ft', 8, 20, 56)], 108);
    expect(lead()).toMatch(/costs the most, about 0\.5 putts a round\. An early read from 20 putts\.$/);
  });
});
