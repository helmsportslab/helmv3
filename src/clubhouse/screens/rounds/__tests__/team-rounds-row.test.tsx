import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** The phone row of Team rounds: every round has one structure, a name, the course, then the tee and what kind of round it was. */
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), useSearchParams: () => new URLSearchParams(), usePathname: () => '/golf/dashboard/rounds' }));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_TEAM_ROUNDS } from '../../../preview/fixtures-team-rounds';
import { CrumbProvider } from '../../../shell/crumbs';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { TeamRounds } from '../TeamRounds';

const show = () =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              <TeamRounds data={PREVIEW_TEAM_ROUNDS} teamId="t1" initial={{ view: 'all' }} />
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/rounds.css'), 'utf8');
const rule = (sel: string) => {
  const at = css.indexOf(`\n${sel} {`);
  if (at < 0) throw new Error(`no rule ${sel}`);
  return css.slice(at, css.indexOf('}', at));
};

afterEach(cleanup);

describe('Team rounds · the phone row keeps one structure', () => {
  it('a name, the course, then what kind of round it was, each on its own line, so nothing is squeezed beside the score', () => {
    show();
    // Eli Brooks at Carolina GC. The approved phone row (design A, 31 Dec 2026) leaves the tee to the round's own page.
    const row = screen.getByRole('link', { name: /^Sep 26 Eli Brooks Carolina GC/ });
    const lines = [...row.querySelector('.ch-trl-row__txt')!.children];
    expect(lines.map((l) => l.tagName)).toEqual(['B', 'SMALL', 'SMALL']);
    expect(lines[0]!.textContent).toBe('Eli Brooks');
    expect(lines[1]!.textContent).toBe('Carolina GC');
    expect(row.textContent).not.toContain('Championship');
    // A long name wraps inside its own column; it is never cut.
    expect(rule('.ch-trl-row__txt')).toContain('min-width: 0');
    expect(css).not.toMatch(/\.ch-trl-row__txt[^{]*\{[^}]*text-overflow/);
  });

  it('the score column is in tabular numerals, so a +3 over a 75 lines up with an E over a 72', () => {
    show();
    const scores = [...document.querySelectorAll('.ch-trd-score')];
    expect(scores.length).toBe(PREVIEW_TEAM_ROUNDS.rounds.list.length);
    for (const s of scores) {
      expect(s.querySelector('b')!.classList.contains('ch-num')).toBe(true);
      const em = s.querySelector('em')!;
      expect(em.querySelector('.ch-num') != null || em.textContent === 'No data').toBe(true);
    }
    // The season's sentence and each month's caption carry figures too.
    expect(document.querySelector('.ch-rf .ch-num')).toBeTruthy();
    expect([...document.querySelectorAll('.ch-trl-month__h')].every((n) => n.querySelector('.ch-num') != null)).toBe(true);
  });
});
