import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import type { ChTourLivePlayer, ChTourLiveSnapshot } from '../types';
import '../../../__tests__/dialog-polyfill';

/**
 * MO-10 and MO-14 (motion 3 Dec 2026, coach moments): the changed-wash (D-100) on what a change moved. Adding a player
 * washes the spot they took, their roster cell and the count; on the live round, a score that changes who counts washes
 * the lanes whose chip flipped and the "n of m counting in" line, and nothing else. A wash shows at once, holds 525 ms,
 * then fades on the reveal beat as opacity on a layer (never a repaint of the cell), and it never shows on first paint.
 */
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/app/golf/actions/tournaments', () => ({ setTournamentEntries: vi.fn(), publishTournamentLineup: vi.fn(), lockTournamentLineup: vi.fn(), enterTournamentScore: vi.fn(), setTournamentRoundStatus: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: vi.fn() }));
vi.mock('../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../ui/Toast')>()), useToast: () => vi.fn(), useDelayedToast: () => () => () => {} }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

const { LineupBuilder } = await import('../LineupBuilder');
const { LiveRound } = await import('../LiveRound');

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const washed = (root: ParentNode) => Array.from(root.querySelectorAll('[data-changed]'));

describe('MO-10: adding a player washes the spot, the roster cell and the count', () => {
  const fx = tourFixture('ready').lineup;
  const free = fx.players.find((p) => !p.alumni && !fx.slots.some((s) => s.playerId === p.id))!;

  it('nothing is washed on first paint', () => {
    const { container } = render(<LineupBuilder data={fx} load="ready" phone={false} />);
    expect(washed(container)).toHaveLength(0);
  });

  it('Add washes spot 5, the player’s roster cell and the "n of m set" chip, then lets go after 525 ms', () => {
    const { container } = render(<LineupBuilder data={fx} load="ready" phone={false} />);
    const row = Array.from(container.querySelectorAll('.ch-tour-lu-r')).find((li) => li.querySelector('.ch-tour-lu-r__n')?.textContent?.startsWith(free.name)) as HTMLElement;
    fireEvent.click(within(row).getByRole('button', { name: 'Add' }));
    const spot5 = (screen.getByLabelText('Spot 5') as HTMLElement).closest('.ch-tour-lu-slot')!;
    expect(spot5).toHaveAttribute('data-changed');
    expect(row.querySelector('.ch-tour-lu-r__act')).toHaveAttribute('data-changed');
    const count = Array.from(container.querySelectorAll('.ch-tour-lu-meta .ch-tour-wash--chip')).find((w) => /5 of 5 set/.test(w.textContent ?? ''));
    expect(count).toHaveAttribute('data-changed');
    // Only what changed: the other spots and the other players' cells stay still (a full lineup's "Full" keys included).
    expect(washed(container).filter((el) => el.matches('.ch-tour-lu-slot'))).toEqual([spot5]);
    expect(washed(container).filter((el) => el.matches('.ch-tour-lu-r__act'))).toHaveLength(1);
    act(() => vi.advanceTimersByTime(524));
    expect(spot5).toHaveAttribute('data-changed');
    act(() => vi.advanceTimersByTime(1));
    expect(washed(container)).toHaveLength(0);
  });

  it('a swap between spots washes both spots it changed', () => {
    const { container } = render(<LineupBuilder data={fx} load="ready" phone={false} />);
    const s1 = screen.getByLabelText('Spot 1') as HTMLSelectElement;
    const s2 = screen.getByLabelText('Spot 2') as HTMLSelectElement;
    fireEvent.change(s1, { target: { value: s2.value } });
    const slots = washed(container).filter((el) => el.matches('.ch-tour-lu-slot'));
    expect(slots).toEqual([s1.closest('.ch-tour-lu-slot'), s2.closest('.ch-tour-lu-slot')]);
  });
});

describe('MO-14: a score that changes who counts washes the chips that flipped', () => {
  const fx = tourFixture('ready').live;
  const flip = (l: ChTourLivePlayer): ChTourLivePlayer => ({ ...l, count: l.count === 'counted' ? 'dropped' : 'counted' });

  it('only the lanes whose chip changed are washed, with the counting line when its count moves', () => {
    const lanes = fx.lanes.filter((l) => l.count === 'counted' || l.count === 'dropped');
    expect(lanes.length).toBeGreaterThan(1);
    const target = lanes[0]!.playerId;
    const { container, rerender } = render(<LiveRound data={fx} load="ready" phone={false} />);
    expect(washed(container)).toHaveLength(0);
    const next: ChTourLiveSnapshot = { ...fx, lanes: fx.lanes.map((l) => (l.playerId === target ? flip(l) : l)) };
    rerender(<LiveRound data={next} load="ready" phone={false} />);
    const chips = washed(container).filter((el) => el.hasAttribute('data-ch-lane-count'));
    expect(chips).toHaveLength(1);
    expect(chips[0]!.closest('[data-ch-lane]')).toHaveAttribute('data-ch-lane', target);
    // The re-read that changes nothing washes nothing more.
    act(() => vi.advanceTimersByTime(525));
    rerender(<LiveRound data={{ ...next }} load="ready" phone={false} />);
    expect(washed(container)).toHaveLength(0);
  });

  it('switching to another round is navigation: no chip, value or counting line washes', () => {
    const { container, rerender } = render(<LiveRound data={fx} load="ready" phone={false} />);
    const r2: ChTourLiveSnapshot = {
      ...fx,
      round: { ...fx.round, number: fx.round.number + 1, roundEventId: `${fx.round.roundEventId}-r2` },
      lanes: fx.lanes.map(flip),
      team: fx.team.kind === 'live' ? { ...fx.team, counting: fx.team.counting.slice(0, -1) } : fx.team,
    };
    rerender(<LiveRound data={r2} load="ready" phone={false} />);
    expect(washed(container)).toHaveLength(0);
  });

  it('the team line’s "n of m counting in" washes when its count changes', () => {
    expect(fx.team.kind).toBe('live');
    const { container, rerender } = render(<LiveRound data={fx} load="ready" phone={false} />);
    expect(container.querySelector('[data-ch-live-counting]')).not.toHaveAttribute('data-changed');
    const team = { ...fx.team, counting: fx.team.counting.slice(0, -1) };
    rerender(<LiveRound data={{ ...fx, team }} load="ready" phone={false} />);
    expect(container.querySelector('[data-ch-live-counting]')).toHaveAttribute('data-changed');
  });
});

describe('the wash is opacity on a layer', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tournaments.css'), 'utf8');
  const block = (sel: string) => css.slice(css.indexOf(`${sel} {`), css.indexOf('}', css.indexOf(`${sel} {`)));

  it('shows at once, fades on the reveal beat on ease-out, and transitions nothing but opacity', () => {
    expect(block('.ch-tour-wash::after')).toContain('transition: opacity var(--ch-dur-reveal) var(--ch-ease-out)');
    expect(block('.ch-tour-wash::after')).toContain('opacity: 0');
    expect(block('.ch-tour-wash[data-changed]::after')).toContain('opacity: 1');
    expect(block('.ch-tour-wash[data-changed]::after')).toContain('transition: none');
    expect(block('.ch-tour-wash')).not.toMatch(/transition/);
  });
});
