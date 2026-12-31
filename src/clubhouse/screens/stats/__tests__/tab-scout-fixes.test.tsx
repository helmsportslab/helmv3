import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/stats' }));
vi.mock('@/app/golf/actions/development', () => ({ createFocusArea: vi.fn(), acceptFocusArea: vi.fn(), declineFocusArea: vi.fn() }));

import { PREVIEW_PLAYER, PREVIEW_TEAM_STATS as TEAM } from '../../../preview/fixtures-stats';
import { previewShsPlayer } from '../../../preview/fixtures-stats-redesign';
import { GameDetail } from '../GameDetail';
import { partRails, scrubSgWords } from '../StatsPlayerPhoneShs';
import { rankedCount, teamLegScale } from '../StatsTeamPhoneShs';
import { StatsTeam } from '../StatsTeam';
import { asDesktop, asPhone, browserBack, detailShown, painted, resetAddress, showPlayer, showTeam, tree } from './_shs-harness';

/** The Stats tab scout's five bugs (2026-12-03), each pinned where it was found. */

beforeEach(() => {
  asPhone();
  resetAddress();
});
afterEach(() => {
  cleanup();
  asDesktop();
});

// 200–225 had a shot, so the old `200_225 ?? 225Plus` read 100% and every approach from 225 and out vanished.
const s200 = { ...PREVIEW_PLAYER.stats!, girPct200_225: 100, girPct225Plus: 0, girPct200Plus: 40, approachProx200_225: 20, approachProx225Plus: 60, approachProx200Plus: 44 };

describe('1. "200+" is everything from 200 yards out', () => {
  it('the phone Approach card’s 200+ rail reads the combined band', () => {
    const rails = partRails({ ...PREVIEW_PLAYER, stats: s200 }, 'approach')!;
    expect(rails.rows.find((r) => r.label === '200+')!.value).toBe(40);
  });

  it('Game detail’s greens and proximity ladders read the combined band', () => {
    render(
      <div className="ch-root" data-ui="clubhouse">
        <GameDetail s={s200} x={PREVIEW_PLAYER.extra} bench={PREVIEW_PLAYER.bench} first="Jonah" rounds={PREVIEW_PLAYER.win.rounds} window={PREVIEW_PLAYER.window} />
      </div>,
    );
    const cells = [...document.querySelectorAll('#gm-approach .ch-lad__c')].filter((c) => c.querySelector('.ch-lad__b')?.textContent === '200+');
    expect(cells.map((c) => c.querySelector('.ch-lad__v')!.textContent)).toEqual(['40%', '44 ft']);
  });
});

describe('2. a coach opening a player with no rounds reads about the player', () => {
  it('says the player’s first name and "their", not "Your"', async () => {
    const empty = previewShsPlayer('empty')!;
    showPlayer({ ...empty, viewer: 'coach' });
    const title = await screen.findByRole('heading', { name: `${empty.firstName}’s stats start with their first round` });
    expect(title.closest('section')!.textContent).toContain(`When ${empty.firstName} finishes a round with shot tracking`);
    expect(document.body.textContent).not.toMatch(/Your stats start|your scoring average/);
  });

  it('the player still reads it as theirs', async () => {
    showPlayer(previewShsPlayer('empty')!);
    expect(await screen.findByRole('heading', { name: 'Your stats start with your first round' })).toBeTruthy();
  });
});

describe('3. Team strokes gained bars scale to the data', () => {
  it('a −5.8 total sets a ±6 scale; small figures keep a floor of 1', () => {
    expect(teamLegScale({ legTotals: [-1.2, -2.1, -0.9, -1.6], team: { ...TEAM.team, sgMean: -5.8 } })).toBe(6);
    expect(teamLegScale({ legTotals: [0.2, -0.3, 0.1, null], team: { ...TEAM.team, sgMean: 0 } })).toBe(1);
    expect(teamLegScale({ legTotals: [null, null, null, null], team: { ...TEAM.team, sgMean: null } })).toBe(1);
  });

  it('the drill’s total bar is not cut off, and its ticks name the scale', async () => {
    showTeam({ ...TEAM, legTotals: [-1.2, -2.1, -0.9, -1.6], team: { ...TEAM.team, sgMean: -5.8 } });
    fireEvent.click(await painted('tgame'));
    await waitFor(() => expect(document.querySelector('.ch-shs-drow.is-total')).not.toBeNull());
    const total = document.querySelector<HTMLElement>('.ch-shs-drow.is-total .ch-shs-bar')!;
    // −5.8 of ±6: 48.3% of the rail, short of the end (it filled the whole half at ±4).
    expect(parseFloat(total.style.width)).toBeCloseTo((5.8 / 6) * 50, 1);
    expect([...document.querySelectorAll('.ch-shs-scale > span:nth-child(2) > span')].map((t) => t.textContent)).toEqual(['−6', '0', '+6']);
  });
});

describe('4. the Players drill counts the ranked players, as the overview card does', () => {
  it('a player with no strokes gained is not counted in either', async () => {
    const grid = TEAM.grid.map((g, i) => (i === 0 ? { ...g, total: null } : g));
    const n = rankedCount(grid);
    expect(n).toBeLessThan(grid.length);
    showTeam({ ...TEAM, grid });
    const c = await painted('tplayers');
    expect(c.querySelector('.ch-shs-ah__meta')!.textContent).toBe(`${n} ranked`);
    fireEvent.click(c);
    await waitFor(() => expect(detailShown()).toBe('sd-team-players'));
    expect(document.querySelector('.ch-shs-d-hero__fig')!.textContent).toBe(String(n));
    expect(document.querySelector('.ch-shs-d-hero__cap')!.textContent).toMatch(/^Players ranked · /);
  });
});

describe('5. a scrubbed round with no strokes gained says so', () => {
  it('never prints "— SG"', () => {
    expect(scrubSgWords(null)).toBe('No strokes gained for this round');
    expect(scrubSgWords(undefined)).toBe('No strokes gained for this round');
    expect(scrubSgWords(1.2)).toMatch(/^\+1\.2 SG$/);
  });

  it('a round the coverage policy left out says how much was tracked, in Home’s words', () => {
    expect(scrubSgWords(null, { n: 11, of: 18 })).toBe('Tracked 11 of 18');
    expect(scrubSgWords(null, { n: 5, of: 9 })).toBe('Tracked 5 of 9');
    // A round with strokes gained shows it; the chip is only for one without.
    expect(scrubSgWords(-0.4, { n: 11, of: 18 })).toMatch(/SG$/);
  });
});

describe('a window change with a team detail open', () => {
  it('keeps the detail one Back above the summary, in the new window', async () => {
    const view = showTeam(TEAM);
    (await painted('tgame')).click();
    await waitFor(() => expect(detailShown()).not.toBeNull());
    const open = detailShown();
    // The router's own push of the new window: no hash, none of our state.
    window.history.pushState(null, '', '/golf/dashboard/stats?window=season');
    view.rerender(tree(<StatsTeam data={{ ...TEAM, window: 'season' }} />));
    await waitFor(() => expect(window.history.state).toMatchObject({ chPhone: 1 }));
    expect(detailShown()).toBe(open);
    await browserBack();
    await waitFor(() => expect(detailShown()).toBeNull());
    expect(window.location.search).toBe('?window=season');
  });
});
