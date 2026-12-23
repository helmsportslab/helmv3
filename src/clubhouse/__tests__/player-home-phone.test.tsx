import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Player Home on the phone, on the Tile board (RD-002): Scoring is one card with its window said once as the title row's meta (the
 * phone has no picker), the head's margins beat the base reset, and the change on the average is toned by which way it moved.
 * The pure helpers are tested on their own.
 */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import type { ChPlayerHome } from '../data/player-home';
import { PlayerHome } from '../screens/home/PlayerHome';
import { changeTone } from '../lib/format';
import { PhoneChromeProvider } from '../shell/phone-chrome';
import { ToastProvider } from '../ui/Toast';
import './dialog-polyfill';
import { PREVIEW_HOME_NOW } from '../preview/fixtures';
import { PREVIEW_PLAYER_HOME } from '../preview/fixtures-player-home';

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/home.css'), 'utf8');

const real = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' })) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = real;
});

function show(over: Partial<ChPlayerHome> = {}, now = PREVIEW_HOME_NOW) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <PlayerHome data={{ ...PREVIEW_PLAYER_HOME, ...over }} now={now} />
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
}
const points = (rows: Array<[string, number, number | null]>) => rows.map(([label, score, par], i) => ({ id: `p${i}`, label, score, par }));

describe('the scoring average change', () => {
  it('is green when it moved the good way, amber when the other, and plain when it rounds to zero as shown', () => {
    expect(changeTone(-0.8, true)).toBe('is-gain');
    expect(changeTone(1.4, true)).toBe('is-loss');
    expect(changeTone(0.04, true)).toBe('');
    expect(changeTone(-0.049, true)).toBe('');
    expect(changeTone(null, true)).toBe('');
    // Where more is better the same change reads the other way.
    expect(changeTone(2, false)).toBe('is-gain');
    expect(changeTone(-0.05, false)).toBe('is-loss');
    // Greens move in whole points: 0.4 shows as "0", 0.5 as "+1".
    expect(changeTone(0.4, false, 0)).toBe('');
    expect(changeTone(0.5, false, 0)).toBe('is-gain');
    expect(changeTone(0, false)).toBe('');
  });
});

describe('Scoring, on the phone', () => {
  it('gives the scoring card no picker, only its window as the title row’s meta', () => {
    show();
    expect(screen.queryByRole('radiogroup', { name: 'Rounds shown' })).toBeNull();
    expect(document.querySelector('[data-tile="scoring"] .ch-h-tile__meta')!.textContent).toBe('Last 10');
  });

  it('gives the scoring card no picker while there is nothing to draw', () => {
    // One round is one round: its score, with nothing to switch between.
    show({ scoring: { error: false, points: points([['Jul 2', 73, 72]]) } });
    expect(screen.queryByRole('radiogroup', { name: 'Rounds shown' })).toBeNull();
    expect(document.querySelector('[data-tile="scoring"]')!.getAttribute('data-ch-mode')).toBe('ready');
    cleanup();
    show({ scoring: { error: false, points: [] } });
    expect(screen.queryByRole('radiogroup', { name: 'Rounds shown' })).toBeNull();
    expect(document.querySelector('[data-tile="scoring"]')!.getAttribute('data-ch-mode')).toBe('empty');
    cleanup();
    show({ scoring: { error: true, points: [] } });
    expect(screen.queryAllByRole('radiogroup', { name: 'Rounds shown' })).toHaveLength(0);
    expect(document.querySelector('[data-tile="scoring"]')!.getAttribute('data-ch-mode')).toBe('failed');
  });
});

describe('spacing the base reset can’t take away', () => {
  it('draws the brief under the greeting whole, never cut to two lines', () => {
    const rule = css.match(/\.ch-hm > \.ch-h-bhead > p,[^{]*{([^}]*)}/)![1]!;
    expect(rule).toContain('margin: var(--ch-space-1) 0 0');
    expect(rule).not.toMatch(/line-clamp|overflow/);
  });

  // base.css's `.ch-root p, h1, h2 { margin: 0 }` is two selectors deep: one class loses to it and two tie it, so load order decided.
  it('sets the head’s greeting and Up next’s title above the reset, with the card’s own ink three deep', () => {
    expect(css).toMatch(/\.ch-hm > \.ch-h-bhead > h1\s*{\s*margin: 0;/);
    expect(css).toMatch(/\.ch-h-bhead > \.ch-brief,\s*\.ch-h-bhead > p\s*{[^}]*margin: var\(--ch-space-1\) 0 0;/);
    // The green card's title ink: three deep so main[data-canopy] h2's section ink can't put dark ink on the green.
    expect(css).toMatch(/\[data-ui='clubhouse'\] main\[data-canopy\] \.ch-h-up \.ch-h-up__t,\s*\.ch-h-up \.ch-h-up__t\s*{\s*color: var\(--ch-on-green-ink\);/);
    expect(css).not.toMatch(/\n\s*\.ch-h-bhead h1\s*{/);
  });

  it('keeps the card title’s own margin at zero so the 44 pt title row sets the spacing', () => {
    expect(css).toMatch(/\.ch-h-tile__title\s*{\s*margin: 0;/);
  });
});
