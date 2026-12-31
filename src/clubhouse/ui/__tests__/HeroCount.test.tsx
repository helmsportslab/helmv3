import { act, cleanup, render } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CH_EASE_IOS_CSS, CH_HERO_COUNT, CH_DUR_MS, CH_LINE_DRAW } from '../../lib/motion';
import { FinalFigures, countFloor, countFrame, countParts } from '../../lib/hero-count';
import { firstViewKey, resetFirstViews, useFirstViewDraw } from '../../lib/motion-glide';
import { Ribbon } from '../../screens/stats/ShsBlocks';
import { Line } from '../charts/Line';
import { DigitRoll } from '../DigitRoll';
import { HeroCount } from '../HeroCount';

/**
 * The owner's premium pass (Nick, 2026-12-16: "Alright let's get all the premium shit in there"): a hero figure counts up
 * once per screen per session on a view the client renders, and a trend line draws in the same way (CH_HERO_COUNT,
 * CH_LINE_DRAW; docs/clubhouse/DESIGN_RULES.md). Final value always in the label, never under Reduce Motion or Animations
 * off, never on a revisit.
 */
const animate = vi.fn((..._args: unknown[]) => ({ cancel: vi.fn() }) as unknown as Animation);
let clock = 1000;

beforeEach(() => {
  clock = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  sessionStorage.clear();
  resetFirstViews();
  document.documentElement.removeAttribute('data-motion');
  animate.mockClear();
  Object.assign(Element.prototype, { animate });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  delete (Element.prototype as Partial<Element>).animate;
});

describe('the count itself', () => {
  it('reads one plain figure and leaves anything else alone', () => {
    expect(countParts('74.3')).toEqual({ head: '', value: 74.3, decimals: 1, grouped: false, tail: '' });
    expect(countParts('−1.2')).toMatchObject({ head: '−', value: 1.2, decimals: 1 });
    expect(countParts('68%')).toMatchObject({ value: 68, decimals: 0, tail: '%' });
    expect(countParts('1,204')).toMatchObject({ value: 1204, grouped: true });
    for (const t of ['E', '—', '3 of 7', '']) expect(countParts(t)).toBeNull();
  });

  it('counts from 0, or from 90% of a large decimal figure, and ends exactly on the figure', () => {
    const avg = countParts('74.3')!;
    expect(countFloor(avg)).toBeCloseTo(74.3 * CH_HERO_COUNT.floorShare);
    expect(countFrame('74.3', avg, 0)).toBe('66.9');
    expect(countFrame('74.3', avg, 1)).toBe('74.3');
    expect(countFrame('68%', countParts('68%')!, 0)).toBe('0%');
    // A sign shows only once the counting figure is not zero.
    expect(countFrame('−1.2', countParts('−1.2')!, 0)).toBe('0.0');
    expect(countFrame('−1.2', countParts('−1.2')!, 0.9)).toMatch(/^−1\.\d$/);
    expect(countFrame('1,204', countParts('1,204')!, 0.999)).toMatch(/^1,\d{3}$/);
  });
});

describe('HeroCount on a view the client renders', () => {
  it('starts at the floor before the first paint, with the final figure as the accessible text and a hidden copy holding its width', () => {
    const { container } = render(<HeroCount value="74.3" screen="t-home" />);
    expect(container.querySelector('.ch-sr-only')!.textContent).toBe('74.3');
    expect(container.querySelector('.ch-count__ghost')!.textContent).toBe('74.3');
    expect(container.querySelector('.ch-count__run')!.textContent).toBe('66.9');
    expect(container.querySelector('.ch-count__face')!.getAttribute('aria-hidden')).toBe('true');
    expect(sessionStorage.getItem(firstViewKey('count:t-home'))).toBe('1');
  });

  it('figures that mount together share the first view; a later visit in the session shows the figure at once', () => {
    const first = render(
      <>
        <HeroCount value="74.3" screen="t-stats" />
        <HeroCount value="68%" screen="t-stats" />
      </>,
    );
    expect(first.container.querySelectorAll('.ch-count')).toHaveLength(2);
    first.unmount();
    clock += 5000;
    const again = render(<HeroCount value="74.3" screen="t-stats" />);
    expect(again.container.querySelector('.ch-count')).toBeNull();
    expect(again.container.textContent).toBe('74.3');
  });

  it('never counts under Animations off or Reduce Motion', () => {
    document.documentElement.setAttribute('data-motion', 'off');
    const off = render(<HeroCount value="74.3" screen="t-off" />);
    expect(off.container.querySelector('.ch-count')).toBeNull();
    off.unmount();
    document.documentElement.removeAttribute('data-motion');
    const had = window.matchMedia;
    window.matchMedia = ((q: string) => ({ matches: /reduce/.test(q), media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof window.matchMedia;
    try {
      const reduced = render(<HeroCount value="74.3" screen="t-reduced" />);
      expect(reduced.container.querySelector('.ch-count')).toBeNull();
      expect(reduced.container.textContent).toBe('74.3');
    } finally {
      window.matchMedia = had;
    }
  });

  it('shows the loaded coach value immediately even with full motion', () => {
    const { container } = render(
      <FinalFigures.Provider value>
        <HeroCount value="74.3" screen="coach-score" />
      </FinalFigures.Provider>,
    );
    expect(container.textContent).toBe('74.3');
    expect(sessionStorage.getItem(firstViewKey('count:coach-score'))).toBeNull();
  });

  it('a DigitRoll with countIn counts on the first view and rolls nothing over it', () => {
    const { container } = render(<DigitRoll value="74.3" countIn="t-roll" />);
    expect(container.querySelector('.ch-count__run')!.textContent).toBe('66.9');
    expect(container.querySelector('.ch-digitroll__face')).toBeNull();
    expect(animate).not.toHaveBeenCalled();
  });

  it('a new value mid-count stops it on the new value', () => {
    const { container, rerender } = render(<HeroCount value="74.3" screen="t-change" />);
    expect(container.querySelector('.ch-count')).not.toBeNull();
    act(() => rerender(<HeroCount value="73.9" screen="t-change" />));
    expect(container.querySelector('.ch-count')).toBeNull();
    expect(container.textContent).toBe('73.9');
  });

  it('a DigitRoll given a new value mid-count shows it at once: no roll from a figure the count never reached', () => {
    const { container, rerender } = render(<DigitRoll value="74.3" countIn="t-roll-cut" />);
    expect(container.querySelector('.ch-count')).not.toBeNull();
    act(() => rerender(<DigitRoll value="73.9" countIn="t-roll-cut" />));
    expect(container.querySelector('.ch-count')).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    expect(container.querySelector('.ch-digitroll')!.getAttribute('class')).toContain('ch-num');
    // A later change, with the count long gone, rolls as before.
    act(() => rerender(<DigitRoll value="73.4" countIn="t-roll-cut" />));
    expect(animate).toHaveBeenCalled();
  });

  it('a signed to-par figure counts from a bare zero and keeps its sign in the label', () => {
    const { container } = render(
      <>
        <HeroCount value="−1.2" screen="t-par" />
        <HeroCount value="+1.3" screen="t-par" />
      </>,
    );
    const runs = [...container.querySelectorAll('.ch-count__run')].map((n) => n.textContent);
    expect(runs).toEqual(['0.0', '0.0']);
    expect([...container.querySelectorAll('.ch-sr-only')].map((n) => n.textContent)).toEqual(['−1.2', '+1.3']);
  });

  it('unmounting mid-count cancels its frame, and the session’s count is spent', () => {
    const cancel = vi.spyOn(window, 'cancelAnimationFrame');
    const { unmount } = render(<HeroCount value="74.3" screen="t-unmount" />);
    unmount();
    expect(cancel).toHaveBeenCalled();
    clock += 5000;
    const again = render(<HeroCount value="74.3" screen="t-unmount" />);
    expect(again.container.querySelector('.ch-count')).toBeNull();
  });

  it('a page the server drew never counts, and it spends the session’s count: never on a revisit', () => {
    const container = document.createElement('div');
    document.body.appendChild(container);
    container.innerHTML = renderToString(<HeroCount value="74.3" screen="t-hydrate" />);
    render(<HeroCount value="74.3" screen="t-hydrate" />, { container, hydrate: true });
    expect(container.querySelector('.ch-count')).toBeNull();
    expect(container.textContent).toBe('74.3');
    expect(sessionStorage.getItem(firstViewKey('count:t-hydrate'))).toBe('1');
    cleanup();
    clock += 5000;
    const later = render(<HeroCount value="74.3" screen="t-hydrate" />);
    expect(later.container.querySelector('.ch-count')).toBeNull();
  });
});

describe('a line chart’s first view', () => {
  const points = [
    { x: 'a', y: 72 },
    { x: 'b', y: 74 },
    { x: 'c', y: 71 },
  ];

  it('draws the path along a unit length on the iOS curve, then fades each point as the line reaches it, once per session', () => {
    const { container, unmount } = render(<Line points={points} label="Trend." firstView="t-line" />);
    const path = container.querySelector('.ch-line__path')!;
    expect(path.getAttribute('pathLength')).toBe('1');
    const calls = animate.mock.calls as unknown as Array<[Keyframe[], KeyframeAnimationOptions]>;
    const draw = calls.find(([k]) => 'strokeDashoffset' in k[0]!)!;
    expect(draw[0]).toEqual([
      { strokeDasharray: '1 1', strokeDashoffset: 1 },
      { strokeDasharray: '1 1', strokeDashoffset: 0 },
    ]);
    expect(draw[1]).toMatchObject({ delay: CH_LINE_DRAW.startMs, duration: CH_LINE_DRAW.ms, easing: CH_EASE_IOS_CSS, fill: 'backwards' });
    // Transform, opacity and path length only.
    const props = calls.flatMap(([k]) => k.flatMap((f) => Object.keys(f)));
    expect(props.filter((p) => !/^(?:opacity|transform|strokeDashoffset|strokeDasharray)$/.test(p))).toEqual([]);
    unmount();
    animate.mockClear();
    clock += 5000;
    render(<Line points={points} label="Trend." firstView="t-line" />);
    expect(animate).not.toHaveBeenCalled();
  });

  it('a wash fades in to its own resting opacity, not to 1', () => {
    function Chart() {
      const ref = useFirstViewDraw<SVGSVGElement>('t-wash');
      return (
        <svg ref={ref}>
          {/* jsdom computes an inline style, not an SVG presentation attribute; WebKit reads both. */}
          <path d="M0 0" style={{ opacity: 0.14 }} data-ch-draw-fade="" />
        </svg>
      );
    }
    animate.mockClear();
    render(<Chart />);
    const calls = animate.mock.calls as unknown as Array<[Keyframe[], KeyframeAnimationOptions]>;
    expect(calls).toHaveLength(1);
    expect(calls[0]![0]).toEqual([{ opacity: 0 }, { opacity: '0.14' }]);
  });

  it('the Ribbon fades in on quick, never wipes (RD-011; its stroke cannot follow pathLength), and marks nothing without firstView', () => {
    const pts = [
      { label: 'a', value: 72 },
      { label: 'b', value: 74 },
      { label: 'c', value: 71 },
    ];
    const plain = render(<Ribbon points={pts} />);
    expect(plain.container.querySelector('[data-ch-draw],[data-ch-draw-fade],[data-ch-draw-at],[data-ch-draw-quick],[pathLength]')).toBeNull();
    expect(animate).not.toHaveBeenCalled();
    plain.unmount();
    const { container } = render(<Ribbon points={pts} firstView="t-rib" />);
    expect(container.querySelector('svg')!.hasAttribute('data-ch-draw-quick')).toBe(true);
    expect(container.querySelector('[data-ch-draw],[pathLength]')).toBeNull();
    const calls = animate.mock.calls as unknown as Array<[Keyframe[], KeyframeAnimationOptions]>;
    expect(calls.some(([k]) => 'clipPath' in k[0]!)).toBe(false);
    const fade = calls.find(([, o]) => o.duration === CH_DUR_MS.quick)!;
    expect(fade[0].map((k) => Object.keys(k))).toEqual([['opacity'], ['opacity']]);
    expect(fade[1]).toMatchObject({ delay: CH_LINE_DRAW.startMs, easing: CH_EASE_IOS_CSS, fill: 'backwards' });
  });

  it('a line without firstView never draws in (Q-153 holds everywhere else)', () => {
    const { container } = render(<Line points={points} label="Trend." />);
    expect(container.querySelector('.ch-line__path')!.hasAttribute('pathLength')).toBe(false);
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('who may count and draw in', () => {
  const root = join(process.cwd(), 'src/clubhouse');
  const sources = (readdirSync(root, { recursive: true }) as string[])
    .filter((f) => /\.tsx?$/.test(f) && !f.includes('__tests__'))
    .map((f) => ({ file: `src/clubhouse/${f.split(sep).join('/')}`, src: readFileSync(join(root, f), 'utf8') }));
  const using = (re: RegExp) =>
    sources
      .filter(({ src }) => re.test(src))
      .map(({ file }) => file)
      .sort();

  // A new counting figure is a new named figure: add it to the rules and here together, or not at all.
  it('only the named hero figures count: Home, the Stats team and player heroes, and the one lead number in the Rounds masthead', () => {
    expect(using(/<HeroCount\b|countIn="/)).toEqual([
      // RD-002: Home's one Scoring tile counts the team's average and the player's, the figures PlayerGame and TeamScoring counted.
      'src/clubhouse/screens/home/ScoringTile.tsx',
      'src/clubhouse/screens/stats/StatsPlayerPhoneShs.tsx',
      'src/clubhouse/screens/stats/StatsTeamPhoneShs.tsx',
      'src/clubhouse/screens/stats/TeamTape.tsx',
    ]);
    // Rounds approved design A (31 Dec 2026, plan section 7): one lead number per page settles from 90%, drawn by the masthead alone.
    // The lists' and the course page's averages pass one; a round's own score travels from its row and never counts.
    expect(using(/useLeadCount\(/)).toEqual(['src/clubhouse/screens/rounds/frame/RoundsHead.tsx', 'src/clubhouse/screens/rounds/frame/lead-count.ts']);
    expect(using(/\bcountTo:/)).toEqual(['src/clubhouse/screens/rounds/CoursePage.tsx', 'src/clubhouse/screens/rounds/RoundsLibrary.tsx', 'src/clubhouse/screens/rounds/TeamRounds.tsx']);
  });

  it('only the main Stats trends and the player scoring trend draw in', () => {
    expect(using(/useFirstViewDraw[<(]|firstView="/)).toEqual([
      'src/clubhouse/lib/motion-glide.ts',
      'src/clubhouse/screens/stats/OverviewZones.tsx',
      'src/clubhouse/screens/stats/ScoringFeatureChart.tsx',
      'src/clubhouse/screens/stats/ShsBlocks.tsx',
      'src/clubhouse/screens/stats/StatsPlayerPhoneShs.tsx',
      'src/clubhouse/screens/stats/StatsTeamIslands.tsx',
      'src/clubhouse/screens/stats/StatsTeamPhoneShs.tsx',
      'src/clubhouse/screens/stats/RoundTrend.tsx',
      'src/clubhouse/screens/stats/TeamTrendChart.tsx',
      'src/clubhouse/ui/charts/Line.tsx',
    ].sort());
  });

  it('the rules record the owner’s decision', () => {
    const rules = readFileSync(join(process.cwd(), 'docs/clubhouse/BUILD_NOTES.md'), 'utf8');
    expect(rules).toContain("Alright let's get all the premium shit in there");
    expect(rules).toMatch(/An eighth \(owner, 2026-12-16/);
  });
});
