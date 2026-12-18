import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import type { ChScoringPoint } from '../../../data/player-home';
import { PREVIEW_PLAYER_HOME } from '../../../preview/fixtures-player-home';
import { ToastProvider } from '../../../ui/Toast';
import { PlayerScoringTile } from '../ScoringTile';

afterEach(cleanup);

const point = (i: number, score: number): ChScoringPoint => ({ id: `r${i}`, label: `R${i}`, score, par: 72 });
const show = (phone: boolean, points?: ChScoringPoint[], scoringLast10?: { avg: number | null; n: number } | null) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <PlayerScoringTile
            fail={false}
            phone={phone}
            data={{ scoring: points ? { points, error: false } : PREVIEW_PLAYER_HOME.scoring, scoringLast10: scoringLast10 === undefined ? PREVIEW_PLAYER_HOME.scoringLast10 : scoringLast10 }}
          />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const meta = () => document.querySelector('[data-tile="scoring"] .ch-h-tile__meta')!.textContent;
const verdict = () => document.querySelector('[data-tile="scoring"] .ch-h-verdict')!.textContent;

const TEN = [80, 81, 79, 80, 82, 80, 79, 81, 80, 80].map((s, i) => point(i, s));
const BETTER = [71, 72, 70, 71, 72, 71, 70, 72, 71, 71].map((s, i) => point(10 + i, s));

// Prod audit 2026-11-15, PL-HOME-01, PL-HOME-02, PL-HOME-03, carried onto the Tile board (RD-002): the figure is the last ten rounds
// (figure-window.ts, QA-1), never "this season", and the card names its window once.
describe('Your scoring names its window', () => {
  it('PL-HOME-01 the card says Last 10 and nowhere "this season", on the desk and the phone', () => {
    show(false);
    expect(meta()).toBe('Last 10');
    expect(document.body.textContent).not.toMatch(/this season/i);
    cleanup();
    show(true);
    expect(meta()).toBe('Last 10');
    expect(document.body.textContent).not.toMatch(/this season/i);
  });

  it('PL-HOME-03 the meta counts the rounds the line draws: Last 10 at most, fewer while there are fewer', () => {
    show(true, [...TEN, ...BETTER]);
    expect(meta()).toBe('Last 10');
    cleanup();
    show(true, [...TEN.slice(0, 4)]);
    expect(meta()).toBe('Last 4');
  });

  it('PL-HOME-02 the average says the change against the ten before it, signed, and says only its window without one', () => {
    show(false, [...TEN, ...BETTER]);
    expect(verdict()).toMatch(/^−\d+\.\d · Better than previous 10$/);
    cleanup();
    // Fewer than three earlier rounds: nothing to set it against, so no change is claimed.
    show(false, TEN);
    expect(verdict()).toBe('Your average over your last rounds');
    expect(verdict()).not.toMatch(/[−+]\d/);
  });

  // The presentation gate (cramped-text, home-player at 390): the caption ran to three lines in a half-width cell with the window in it.
  // The title row's meta says Last 10, so the caption says only the change, as coach Home's does.
  it('on the phone the meta names the average’s window and its caption carries only the change', () => {
    show(true, [...TEN, ...BETTER]);
    expect(meta()).toBe('Last 10');
    expect(verdict()).toMatch(/−\d+\.\d · Better than previous 10$/);
    expect(verdict()).not.toMatch(/Last/);
  });

  it('the figure is the page’s Last 10 average when it is loaded, else the line’s own mean', () => {
    show(false, [...TEN, ...BETTER], { avg: 71.4, n: 10 });
    expect(document.querySelector('.ch-h-avg b .ch-sr-only')!.textContent).toBe('71.4');
    cleanup();
    // The newest ten here are BETTER: their mean is 71.1.
    show(false, [...TEN, ...BETTER], null);
    expect(document.querySelector('.ch-h-avg b .ch-sr-only')!.textContent).toBe('71.1');
  });
});
