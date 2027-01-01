import { render } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const motion = vi.hoisted(() => ({ reduced: false }));
vi.mock('../../lib/reduced-motion', () => ({ useChReducedMotion: () => motion.reduced }));

import { CH_DUR_MS, CH_EASE_IOS_CSS } from '../../lib/motion';
import { DigitRoll } from '../DigitRoll';

/** W12, decision 3 (motion audit 2026-12-03): a named hero figure rolls only its changed digits, only after mount. */
const animate = vi.fn((..._args: unknown[]) => ({ cancel: vi.fn() }) as unknown as Animation);
const getAnimations = vi.fn((): Animation[] => []);

beforeEach(() => {
  motion.reduced = false;
  animate.mockClear();
  getAnimations.mockReset().mockReturnValue([]);
  Object.assign(HTMLElement.prototype, { animate, getAnimations });
});
afterEach(() => {
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
});

const face = (c: HTMLElement) => c.querySelector('.ch-digitroll__face');

describe('DigitRoll', () => {
  it('first paint is the figure as plain text, with no columns and no motion', () => {
    const { container } = render(<DigitRoll value="72.4" />);
    const root = container.querySelector('.ch-digitroll')!;
    expect(root.textContent).toBe('72.4');
    expect(face(container)).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it('rolls only the changed digits, 280 ms on the iOS curve, transform only', () => {
    const { container, rerender } = render(<DigitRoll value="72.4" />);
    rerender(<DigitRoll value="71.9" />);
    expect(animate).toHaveBeenCalledTimes(2);
    for (const [frames, timing] of animate.mock.calls as unknown as [Keyframe[], KeyframeAnimationOptions][]) {
      expect(frames.every((f) => Object.keys(f).every((k) => k === 'transform'))).toBe(true);
      expect(timing).toEqual({ duration: CH_DUR_MS.release, easing: CH_EASE_IOS_CSS });
    }
    const targets = animate.mock.contexts as unknown as HTMLElement[];
    expect(targets.map((t) => [t.dataset.chRollFrom, t.dataset.chRollTo])).toEqual([
      ['2', '1'],
      ['4', '9'],
    ]);
    expect((animate.mock.calls[0]![0] as Keyframe[])[0]).toEqual({ transform: 'translateY(-20%)' });
    expect((animate.mock.calls[0]![0] as Keyframe[])[1]).toEqual({ transform: 'translateY(-10%)' });
    expect(face(container)!.getAttribute('aria-hidden')).toBe('true');
  });

  it('the final figure is always the accessible text', () => {
    const { container, rerender } = render(<DigitRoll value={12} />);
    rerender(<DigitRoll value={13} />);
    expect(container.querySelector('.ch-sr-only')!.textContent).toBe('13');
    expect(container.querySelector('.ch-digitroll__face')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('signs and separators never roll, and a digit with no old digit in its place shows at once', () => {
    const { container, rerender } = render(<DigitRoll value="−9.5" />);
    rerender(<DigitRoll value="−10.5" />);
    const targets = animate.mock.contexts as unknown as HTMLElement[];
    // From the right: 5 = 5, . = ., 9 -> 0 rolls, the new 1 has nothing under it.
    expect(targets.map((t) => [t.dataset.chRollFrom, t.dataset.chRollTo])).toEqual([['9', '0']]);
    const plain = [...face(container)!.children].filter((c) => !c.classList.contains('ch-digitroll__cell')).map((c) => c.textContent);
    expect(plain).toEqual(['−', '.']);
  });

  it('holds still while scrubbing, and never replays that change when the scrub ends', () => {
    const { rerender } = render(<DigitRoll value="40" still />);
    rerender(<DigitRoll value="41" still />);
    expect(animate).not.toHaveBeenCalled();
    rerender(<DigitRoll value="41" />);
    expect(animate).not.toHaveBeenCalled();
    rerender(<DigitRoll value="42" />);
    expect(animate).toHaveBeenCalledTimes(1);
  });

  it('under Reduce Motion or Animations off the new figure shows at once, as plain text', () => {
    motion.reduced = true;
    const { container, rerender } = render(<DigitRoll value="3" />);
    rerender(<DigitRoll value="4" />);
    expect(animate).not.toHaveBeenCalled();
    expect(face(container)).toBeNull();
    expect(container.textContent).toBe('4');
  });

  it('a change mid-roll cancels the running roll and starts from where the column stands', () => {
    const cancel = vi.fn();
    const { rerender } = render(<DigitRoll value="1" />);
    rerender(<DigitRoll value="5" />);
    getAnimations.mockReturnValue([{ cancel } as unknown as Animation]);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix(1, 0, 0, 1, 0, -30)' } as CSSStyleDeclaration);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(100);
    vi.stubGlobal('DOMMatrixReadOnly', class {
      m42: number;
      constructor(s: string) {
        this.m42 = Number(/,\s*(-?[\d.]+)\)$/.exec(s)![1]);
      }
    });
    try {
      rerender(<DigitRoll value="8" />);
      expect(cancel).toHaveBeenCalled();
      expect((animate.mock.calls.at(-1)![0] as Keyframe[])[0]).toEqual({ transform: 'translateY(-30%)' });
      expect((animate.mock.calls.at(-1)![0] as Keyframe[])[1]).toEqual({ transform: 'translateY(-80%)' });
    } finally {
      vi.unstubAllGlobals();
      vi.restoreAllMocks();
    }
  });

  it('its styles live in motion.css, its figures are tabular through .ch-num, and nothing animates a layout property', () => {
    const { container } = render(<DigitRoll value="8" />);
    expect(container.querySelector('.ch-digitroll')!.classList.contains('ch-num')).toBe(true);
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/motion.css'), 'utf8');
    expect(css).toMatch(/\.ch-digitroll \{\s*white-space: nowrap;/);
    expect(css).toMatch(/\.ch-digitroll__cell \{[^}]*clip-path: inset\(0\);/);
    const src = readFileSync(join(process.cwd(), 'src/clubhouse/ui/DigitRoll.tsx'), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    expect(src).not.toMatch(/linear\(|@property|requestAnimationFrame/);
  });

  // PRAC-9 (owner, 3 Dec 2026): the roll is only for the named figures in `docs/clubhouse/BUILD_NOTES.md`. A new importer is a new
  // named figure: add it to the rules' list and here together, or not at all.
  it('only the named figures import it, and the rules name Run’s changed times among them', () => {
    const root = join(process.cwd(), 'src/clubhouse');
    const importers = (readdirSync(root, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'))
      .filter((f) => /from '[^']*\/DigitRoll'/.test(readFileSync(join(root, f), 'utf8')))
      .map((f) => `src/clubhouse/${f.split(sep).join('/')}`)
      .sort();
    expect(importers).toEqual([
      'src/clubhouse/screens/calendar/Calendar.tsx', // the desktop's count of what needs attention (Calendar approved design)
      'src/clubhouse/screens/calendar/hours/HoursBoard.tsx', // practice hours: the one figure the page leads with (1 Jan 2027)
      'src/clubhouse/screens/calendar/hours/WeekFigure.tsx', // practice hours
      'src/clubhouse/screens/calendar/my-tasks.tsx', // a player's "N to accept" (Nick, 30 Dec 2026)
      'src/clubhouse/screens/calendar/phone-head.tsx', // the masthead's count of what needs attention (Calendar approved design A)
      'src/clubhouse/screens/home/ScoringTile.tsx', // the scoring average on Home's Scoring tile, the team's and the player's (RD-002; was TeamScoring)
      'src/clubhouse/screens/practice/RunTime.tsx', // Run's changed times (PRAC-9)
      'src/clubhouse/screens/qualifiers/parts.tsx', // a standing
      'src/clubhouse/screens/rounds/RoundReview.tsx', // a round's SG total (was drawn through ui/Zone)
      'src/clubhouse/screens/rounds/RoundsLibrary.tsx', // the counted rounds and the season's score to par (MO-3)
      'src/clubhouse/screens/stats/StatsPlayerPhoneShs.tsx', // a player's SG total
      'src/clubhouse/screens/stats/StatsTeamPhoneShs.tsx', // the team scoring average
      'src/clubhouse/screens/stats/TeamTape.tsx', // the team scoring average
      'src/clubhouse/shell/SectionMenu.tsx', // the section menu's tile figures (owner, 12 Dec 2026)
      'src/clubhouse/ui/Zone.tsx', // the shared hero figure the named figures draw through
    ]);
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/BUILD_NOTES.md'), 'utf8');
    expect(rules).toContain("A named hero figure (the team scoring average, practice hours, a player's SG total, a standing, and a player's season figures on Rounds");
    expect(rules).toContain("and Run's times that a move of the rest of practice changed, PRAC-9");
    expect(rules).toContain('Calendar’s two counts, "N to accept" (Nick, 30 Dec 2026) and what needs attention');
    expect(rules).toContain('the section menu’s tile figures (`shell/SectionMenu.tsx`, owner 12 Dec 2026)');
  });
});
