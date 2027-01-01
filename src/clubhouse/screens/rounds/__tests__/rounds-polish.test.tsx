import { readFileSync } from 'node:fs';
import path from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Rounds' small fixes (root causes, Dec 2026): each test is named by its cause. */
const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/golf/dashboard/rounds',
}));

import '../../../__tests__/dialog-polyfill';
import { PREVIEW_ROUNDS } from '../../../preview/fixtures-rounds';
import { PREVIEW_TEAM_ROUNDS, previewTeamRounds } from '../../../preview/fixtures-team-rounds';
import { CrumbProvider } from '../../../shell/crumbs';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { RoundsLibrary } from '../RoundsLibrary';
import { bestRound, TeamRounds, type TeamView } from '../TeamRounds';
import { countsTowardAverage } from '../../../data/rounds-shape';
import type { ChTeamRounds } from '../../../data/team-rounds-shape';

const css = readFileSync(path.join(process.cwd(), 'src/clubhouse/styles/rounds.css'), 'utf8');
const rule = (sel: string) => {
  const at = css.indexOf(`\n${sel} {`);
  if (at < 0) throw new Error(`no rule ${sel}`);
  return css.slice(at, css.indexOf('}', at));
};
const shell = (node: React.ReactNode, onPhone = false) => {
  phone.on = onPhone;
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <CrumbProvider>
          <PhoneChromeProvider>
            <div className="ch-root" data-ui="clubhouse">
              {node}
            </div>
          </PhoneChromeProvider>
        </CrumbProvider>
      </ToastProvider>
    </LazyMotion>,
  );
};
const team = (data: ChTeamRounds, view: TeamView, onPhone = false) => shell(<TeamRounds data={data} teamId="t1" initial={{ view }} />, onPhone);

afterEach(() => {
  cleanup();
  phone.on = false;
  sessionStorage.clear();
});

describe('Rounds · small fixes', () => {
  it('EAR-C86: a team round on the phone leads with the score, to par under it, and only to par is colored', () => {
    team(PREVIEW_TEAM_ROUNDS, 'all', true);
    const r = PREVIEW_TEAM_ROUNDS.rounds.list[0]!;
    const cell = document.querySelector('.ch-trd-score')!;
    expect(cell.querySelector('b')!.textContent).toBe(String(r.score));
    expect(cell.querySelector('b')!.getAttribute('data-ch-share')).toBe('round-score');
    expect(cell.querySelector('em')!.textContent).toMatch(/^([+−]\d+|E|No data)$/);
    expect(rule('.ch-trd-score.is-under em')).toContain('--ch-score-under');
    expect(css).not.toContain('.ch-trd-score.is-under b');
  });

  it('EAR-C84: a month’s group holds the height of its own rows until it is drawn', () => {
    team(PREVIEW_TEAM_ROUNDS, 'all');
    const groups = [...document.querySelectorAll<HTMLElement>('.ch-trd-tbl > [role="rowgroup"][aria-labelledby]')];
    expect(groups.length).toBeGreaterThan(1);
    for (const g of groups) expect(g.style.getPropertyValue('--ch-trd-n')).toBe(String(g.querySelectorAll('[role="row"]:not(.ch-trd-grp)').length));
    expect(rule(".ch-trd-tbl > [role='rowgroup'][aria-labelledby]")).toContain('var(--ch-trd-n');
  });

  it('RND-C40: even par over eighteen beats 1 under over nine; with nines only, the best nine stands', () => {
    const r = PREVIEW_TEAM_ROUNDS.rounds.list[0]!;
    const full = { ...r, id: 'full', holes: 18, toPar: 0, score: 72 };
    const nine = { ...r, id: 'nine', holes: 9, toPar: -1, score: 35 };
    expect(bestRound([nine, full])!.id).toBe('full');
    expect(bestRound([{ ...nine, id: 'worse', toPar: 2, score: 38 }, nine])!.id).toBe('nine');
  });

  it('EAR-C31: Practice stands beside who is moving, and with none nobody gets an empty column', () => {
    const data = previewTeamRounds(undefined);
    team(data, 'events');
    // 1 Jan 2027: what made the score has the place beside the event, and Practice the one under it.
    expect(document.querySelector('.ch-trb-top')!.textContent).toContain('Behind the score');
    expect(document.querySelector('.ch-trw-pair')!.children).toHaveLength(2);
    expect(document.querySelector('.ch-trw-pair')!.textContent).toContain('Practice');
    cleanup();
    const list = data.rounds.list.filter((r) => countsTowardAverage(r));
    team({ ...data, rounds: { ...data.rounds, list } }, 'events');
    expect(document.querySelector('.ch-trb-top')!.children).toHaveLength(2);
    expect(document.querySelector('.ch-trw-pair')!.children).toHaveLength(1);
    expect(document.querySelector('.ch-trw-pair')!.textContent).not.toContain('Practice');
  });

  it('EAR-C58: a course’s heading reads its count and average, then where it goes', () => {
    sessionStorage.clear();
    shell(<RoundsLibrary data={PREVIEW_ROUNDS} playerId="p1" />);
    const byCourse = screen.getByRole('radio', { name: /course/i });
    byCourse.click();
    return vi.waitFor(() => {
      const link = document.querySelector<HTMLElement>('.ch-rd-grp__h.is-link')!;
      expect(link).not.toBeNull();
      expect(link).toHaveAccessibleName(/\d+ rounds?.*Your history here$/);
    });
  });

  it('RND-C34: the dispersion tip fades where it stands', () => {
    const tip = rule('.ch-rzl__tip');
    expect(tip.slice(tip.indexOf('transition'))).not.toContain('translate var');
  });
});
