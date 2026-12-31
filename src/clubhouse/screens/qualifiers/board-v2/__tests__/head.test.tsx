import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { ToastProvider } from '../../../../ui/Toast';
import { QualifierDetail } from '../../QualifierDetail';
import { pillOf } from '../BoardV2Head';
import { DETAIL_INDEX, previewDetail } from '../../../../preview/fixtures-qualifiers';

const PHONE = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)';
const real = window.matchMedia;
beforeEach(() => {
  window.matchMedia = ((q: string) => ({ ...real(q), matches: q === PHONE })) as typeof window.matchMedia;
});
afterEach(() => {
  window.matchMedia = real;
  cleanup();
});

const wrap = (node: ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const writes = () => ({ create: vi.fn(), saveEdit: vi.fn(), saveRules: vi.fn(async () => ({ success: true })), setStatus: vi.fn(async () => ({ success: true })), courses: vi.fn(async () => []), tees: vi.fn(async () => []) });
const live = () => previewDetail(DETAIL_INDEX.live!, 'coach');
const closed = () => previewDetail(DETAIL_INDEX.completed!, 'coach');
/** The closed sample once the coach confirmed the players on score, which is what lets the board say who made it. */
const confirmed = () => {
  const d = closed();
  d.selectionState = 'selected';
  for (const r of d.board!.rows) if (r.state === 'qualified') r.state = 'selected';
  return d;
};

describe('the board v2 head', () => {
  it('flag off: today’s head and facts, none of the v2 band', () => {
    wrap(<QualifierDetail data={live()} writes={writes()} live={false} />);
    expect(document.querySelector('.ch-qv2-head')).toBeNull();
    expect(document.querySelector('.ch-qfm-head')).not.toBeNull();
    expect(document.querySelector('.ch-qfm-facts')).not.toBeNull();
  });

  it('flag on: the band replaces the head and the facts, and its figures are the loader’s', () => {
    const data = live();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    expect(document.querySelector('.ch-qfm-head')).toBeNull();
    expect(document.querySelector('.ch-qfm-facts')).toBeNull();
    const head = document.querySelector<HTMLElement>('.ch-qv2-head')!;
    expect(within(head).getByRole('heading', { level: 1 }).textContent).toBe(data.name);
    expect(within(head).getByText('Live')).toBeTruthy();
    const tile = (k: string) => head.querySelector(`[data-tile="${k}"]`)!.textContent;
    expect(tile('entrants')).toBe(`${data.entrants}Entrants`);
    expect(tile('rounds')).toContain(String(data.numRounds));
    const due = data.entrants * data.numRounds;
    expect(tile('in')).toContain(`${data.board!.submitted}/${due}`);
    // The squad includes the coach's picks, so the tile shows the places decided on score and the picks beside them: 4+1, not 5+1.
    expect(tile('spots')).toBe(`${data.squad - data.picks}${data.picks ? `+${data.picks}` : ''}Spots`);
    // A live qualifier shows no winner and no lock row.
    expect(document.querySelector('.ch-qv2-winner')).toBeNull();
    expect(document.querySelector('.ch-qv2-lock')).toBeNull();
  });

  it('concluded and confirmed: the winner, who made the team and the lock row with Reopen', () => {
    const data = confirmed();
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const head = document.querySelector<HTMLElement>('.ch-qv2-head')!;
    expect(within(head).getByText('Finished')).toBeTruthy();
    expect(head.querySelector('.ch-qv2-winner b')!.textContent).toBe(data.board!.rows[0]!.name);
    expect(head.querySelector('.ch-qv2-made')!.textContent).toContain(`Made the team${data.board!.rows.filter((r) => r.state === 'selected').length} of ${data.squad}`);
    expect(head.querySelector('.ch-qv2-lock')!.textContent).toContain('Closed to new rounds.');
    expect(screen.getByRole('button', { name: 'Reopen' })).toBeTruthy();
    // The old closed note is gone, not drawn twice.
    expect(document.querySelectorAll('.ch-qf-note')).toHaveLength(0);
  });

  it('closed but not confirmed: the avatars are the places on score, not the team', () => {
    const data = closed();
    data.selectionState = 'closed';
    data.board!.rows.forEach((r, i) => {
      r.state = i < 2 ? 'qualified' : null;
    });
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const head = document.querySelector<HTMLElement>('.ch-qv2-head')!;
    expect(head.querySelector('.ch-qv2-made')!.textContent).toBe(`On score2 of ${data.squad - data.picks} places`);
    expect(head.textContent).not.toContain('Made the team');
  });

  it('Reopen asks first, then runs the page’s own reopen write', async () => {
    const w = writes();
    const data = closed();
    wrap(<QualifierDetail data={data} writes={w} live={false} boardV2 />);
    await userEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    expect(w.setStatus).not.toHaveBeenCalled();
    const sheet = await screen.findByRole('dialog', { name: 'Reopen this qualifier?' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Reopen qualifier' }));
    await waitFor(() => expect(w.setStatus).toHaveBeenCalledWith(data.id, 'in_progress'));
  });

  it('Cancel leaves it closed', async () => {
    const w = writes();
    wrap(<QualifierDetail data={closed()} writes={w} live={false} boardV2 />);
    await userEvent.click(screen.getByRole('button', { name: 'Reopen' }));
    const sheet = await screen.findByRole('dialog', { name: 'Reopen this qualifier?' });
    await userEvent.click(within(sheet).getByRole('button', { name: 'Cancel' }));
    expect(w.setStatus).not.toHaveBeenCalled();
  });

  it('a player never gets the band, whatever the flag says', () => {
    wrap(<QualifierDetail data={previewDetail(DETAIL_INDEX.live!, 'player')} writes={writes()} live={false} boardV2={false} />);
    expect(document.querySelector('.ch-qv2-head')).toBeNull();
  });

  it('the pill says the shared state words as the coach reads them, and Offline while the feed is down', () => {
    expect(pillOf('live', false)).toEqual({ tone: 'live', label: 'Live' });
    expect(pillOf('past', false)).toEqual({ tone: 'past', label: 'Needs closing' });
    expect(pillOf('finished', false)).toEqual({ tone: 'finished', label: 'Finished' });
    expect(pillOf('upcoming', false)).toEqual({ tone: 'upcoming', label: 'Upcoming' });
    expect(pillOf('today', false)).toEqual({ tone: 'today', label: 'Today' });
    expect(pillOf('live', true)).toEqual({ tone: 'offline', label: 'Offline' });
  });

  it('one still marked upcoming after its last day needs closing, and has no live dot', () => {
    const data = previewDetail(DETAIL_INDEX.upcoming!, 'coach');
    wrap(<QualifierDetail data={{ ...data, today: '2099-01-01' }} writes={writes()} live={false} boardV2 />);
    expect(document.querySelector('.ch-qv2-pill')!.textContent).toBe('Needs closing');
    expect(document.querySelector('.ch-qv2-dot')).toBeNull();
  });
});

describe('the coach’s phone page keeps the rest of the qualifier under the board (QUAL-C24)', () => {
  it('pairings, courses and rules are there while it is live, after the leaderboard', () => {
    const data = { ...live(), rules: 'Lowest 54 holes.' };
    wrap(<QualifierDetail data={data} writes={writes()} live={false} boardV2 />);
    const sheet = document.querySelector<HTMLElement>('.ch-qv2-sheet')!;
    const rules = within(sheet).getByRole('heading', { name: 'Scoring rules' });
    const courses = within(sheet).getByRole('heading', { name: /course/i });
    expect(within(sheet).getByRole('heading', { name: /group|pairing/i })).toBeTruthy();
    const board = within(sheet).getAllByRole('heading')[0]!;
    expect(board.compareDocumentPosition(courses) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(courses.compareDocumentPosition(rules) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    // What the band says is not said twice.
    expect(document.querySelector('.ch-qfm-facts')).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-09901"]')).toBeNull();
  });

  it('the confirmed squad is there once', () => {
    wrap(<QualifierDetail data={confirmed()} writes={writes()} live={false} boardV2 />);
    expect(screen.getAllByRole('heading', { name: 'Squad' })).toHaveLength(1);
  });
});
