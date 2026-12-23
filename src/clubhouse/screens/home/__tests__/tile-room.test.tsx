import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));

import { PREVIEW_HOME } from '../../../preview/fixtures';
import { ScoreLine } from '../ScoreLine';
import { WeekTile } from '../WeekTile';

afterEach(cleanup);

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/home.css'), 'utf8');
const rule = (selector: string) => {
  const at = css.indexOf(`\n${selector} {`);
  return at < 0 ? '' : css.slice(at, css.indexOf('}', at));
};
const DAYS = PREVIEW_HOME.week.days;
const week = (title: string) => render(<WeekTile days={DAYS} note={{ weekday: 'Friday', title }} fail={false} />).container;

describe('Home cards keep room for what they hold', () => {
  it('the last score sits in a column of its own beside the line, not hung past the line’s edge', () => {
    const points = [
      { day: '2026-09-02', value: 101.4 },
      { day: '2026-10-13', value: 100.2 },
    ] as unknown as Parameters<typeof ScoreLine>[0]['points'];
    const { container } = render(<ScoreLine points={points} format={(v) => v.toFixed(1)} label="Scoring" />);
    const end = container.querySelector('.ch-h-line__end')!;
    expect(end.textContent).toBe('100.2');
    expect(end.closest('.ch-h-line__plot')).toBeNull();
    expect(end.parentElement!.classList.contains('ch-h-line__endcol')).toBe(true);
    expect(rule('.ch-h-line')).toMatch(/grid-template: minmax\(0, 1fr\) auto \/ minmax\(0, 1fr\) auto/);
    expect(rule('.ch-h-line__end')).not.toMatch(/position: absolute/);
  });

  it('a long event name takes the full width, whole; a short one keeps the half card', () => {
    const long = week('Saturday Spring Preview Tournament');
    expect(long.querySelector('[data-tile="week"]')!.classList.contains('is-long')).toBe(true);
    expect(long.querySelector('.ch-h-wk__line')!.textContent).toBe('Fri Saturday Spring Preview Tournament');
    cleanup();
    expect(week('Qualifier · Pinehurst No. 2').querySelector('[data-tile="week"]')!.classList.contains('is-long')).toBe(false);
  });

  it('on a phone, an empty or long half card gives both half cards a row of their own', () => {
    expect(rule(".ch-h-board.is-phone:has(> :is([data-tile='week'], [data-tile='queue']):is(.is-empty, .is-long))")).toMatch(/grid-template-columns: minmax\(0, 1fr\)/);
  });
});
