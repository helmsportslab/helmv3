import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { previewCreateForm, previewEditForm } from '../../../preview/fixtures-qualifiers';
import { ToastProvider } from '../../../ui/Toast';
import { chAskToLeave } from '../../../lib/leave-guard';
import { QualifierForm } from '../QualifierForm';
import { ruleMoves, ruleMovesText, type ChQRuleField } from '../model';
import type { ChQWrites } from '../writes';
import '../../../__tests__/dialog-polyfill';

// The mocks of src/clubhouse/__tests__/qualifier-f06.test.tsx, which mounts this form.
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/track-server', () => ({ chLogServer: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ channel: vi.fn(), removeChannel: vi.fn() }) }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-rules', () => ({ saveQualifierRules: vi.fn() }));
vi.mock('@/app/golf/actions/course-library', () => ({ getCourseDetail: vi.fn(), getTeamSavedCourses: vi.fn(), listCoursesStrict: vi.fn() }));

afterEach(cleanup);

function wrap(node: ReactNode) {
  return render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {node}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
}
const writes = () => ({
  create: vi.fn<ChQWrites['create']>(async () => ({ success: true, data: { qualifierId: 'q-new' } })),
  saveEdit: vi.fn<ChQWrites['saveEdit']>(async () => ({ success: true })),
  saveRules: vi.fn<ChQWrites['saveRules']>(async () => ({ success: true })),
  setStatus: vi.fn<ChQWrites['setStatus']>(async () => ({ success: true })),
  courses: vi.fn<ChQWrites['courses']>(async () => []),
  tees: vi.fn<ChQWrites['tees']>(async () => []),
});
const more = () => document.querySelector<HTMLDetailsElement>('details.ch-qf-more')!;
const outside = (sel: string) => [...document.querySelectorAll(sel)].filter((el) => !more().contains(el));

describe('the short form (QUAL-C44)', () => {
  it('a new qualifier shows its name, dates, rounds and players; everything else waits closed under More settings', () => {
    wrap(<QualifierForm data={previewCreateForm()} writes={writes()} />);
    expect(more().open).toBe(false);
    expect(outside('label.ch-field__label, .ch-qf-col:first-child .ch-field > label').map((l) => l.textContent!.replace(/ ?Optional$/, ''))).toEqual(['Qualifier name', 'Start date', 'End date', 'Rounds']);
    for (const id of ['qf-desc', 'qf-course', 'qf-rules', 'qf-squad', 'qf-picks', 'qf-tie', 'qf-count']) expect(more().contains(document.getElementById(id))).toBe(true);
  });

  it('nothing wrong and nothing set: no field note shows, and each is still tied to its field', () => {
    const data = previewCreateForm();
    wrap(<QualifierForm data={data} writes={writes()} />);
    expect([...document.querySelectorAll('.ch-field__help')].map((el) => el.textContent)).toEqual([]);
    const end = document.getElementById('qf-end')!;
    expect(document.getElementById(end.getAttribute('aria-describedby')!)?.className).toBe('ch-sr-only');
  });

  it('the closed row says what it holds', () => {
    wrap(<QualifierForm data={previewCreateForm()} writes={writes()} />);
    expect(within(more()).getByText('Squad of 5, 1 coach’s pick · ties go to the lower last round · Finley GC')).toBeTruthy();
  });

  it('a problem inside a closed More settings opens it and takes the focus', async () => {
    const data = previewCreateForm();
    data.initial = { ...data.initial, name: 'Fall', startDate: '2026-10-19', squad: '3', picks: '9' };
    const w = writes();
    wrap(<QualifierForm data={data} writes={w} />);
    await userEvent.click(screen.getByRole('button', { name: 'Create qualifier' }));
    expect(more().open).toBe(true);
    expect(document.activeElement?.id).toBe('qf-picks');
    expect(w.create).not.toHaveBeenCalled();
  });

  it('an edit opens More settings', () => {
    wrap(<QualifierForm data={previewEditForm()} writes={writes()} />);
    expect(more().open).toBe(true);
  });

  it('with every place a coach’s pick, the readout leaves out “0 on score”', () => {
    const data = previewCreateForm();
    data.initial = { ...data.initial, squad: '3', picks: '3' };
    wrap(<QualifierForm data={data} writes={writes()} />);
    const readout = document.querySelector('.ch-qf-readout')!.textContent;
    expect(readout).not.toMatch(/on score/);
    expect(readout).toMatch(/3 coach’s picks/);
  });

  it('the rules placeholder names no tie rule, which has its own control (QUAL-C36)', () => {
    wrap(<QualifierForm data={previewCreateForm()} writes={writes()} />);
    expect(document.getElementById('qf-rules')!.getAttribute('placeholder')).not.toMatch(/tie|playoff|aggregate/i);
  });
});

describe('who a new rule moves (QUAL-C9)', () => {
  const round = (playerId: string, number: number, toPar: number) => ({ id: `${playerId}-${number}`, playerId, number, total: 72 + toPar, toPar, date: `2026-10-0${number}`, course: null, holesPlayed: 18 });
  // Ann: +1 and +9. Bea: +4 and +4. All rounds: Bea +8 leads Ann +10. Best one: Ann +1 leads.
  const field: ChQRuleField = {
    entrants: [
      { playerId: 'a', name: 'Ann Cole', classYear: null },
      { playerId: 'b', name: 'Bea Diaz', classYear: null },
    ],
    rounds: [round('a', 1, 1), round('a', 2, 9), round('b', 1, 4), round('b', 2, 4)],
    status: 'in_progress',
    selectionState: 'open',
  };

  it('counting the best round swaps the two, named in the new order', () => {
    const moves = ruleMoves(field, { tieRule: 'coach', countBest: null, numRounds: 2 }, { tieRule: 'coach', countBest: 1, numRounds: 2 });
    expect(ruleMovesText(moves)).toBe('This moves 2 players: Ann Cole from 2 to 1 and Bea Diaz from 1 to 2.');
  });

  it('a rule that changes no place says so', () => {
    expect(ruleMovesText(ruleMoves(field, { tieRule: 'coach', countBest: null, numRounds: 2 }, { tieRule: 'last_round', countBest: null, numRounds: 2 }))).toBe('On the rounds in so far, this moves nobody.');
  });

  it('the form says it before the save, and only once the rule differs from the saved one', async () => {
    const data = { ...previewEditForm(), standings: field };
    data.initial = { ...data.initial, rounds: '3', tieRule: 'coach', countBest: null };
    wrap(<QualifierForm data={data} writes={writes()} />);
    expect(document.querySelector('.ch-qf-moves')).toBeNull();
    await userEvent.selectOptions(document.getElementById('qf-count')!, '1');
    expect(document.querySelector('.ch-qf-moves')!.textContent).toBe('This moves 2 players: Ann Cole from 2 to 1 and Bea Diaz from 1 to 2.');
  });

  it('rounds that didn’t load are said, never read as nobody moving', async () => {
    const data = { ...previewEditForm(), standings: 'error' as const };
    wrap(<QualifierForm data={data} writes={writes()} />);
    await userEvent.selectOptions(document.getElementById('qf-count')!, '1');
    expect(document.querySelector('.ch-qf-moves')!.textContent).toBe('The rounds didn’t load, so we can’t say who this moves.');
  });
});

describe('a page opened from search, the bell or a link over the form (CH-09502)', () => {
  const question = () => document.querySelector<HTMLElement>('dialog[open][data-ch-code="CH-09502"]');

  it('opens with nothing typed; asks first with something typed; a landed save never asks', async () => {
    const user = userEvent.setup();
    const w = writes();
    const go = vi.fn();
    wrap(<QualifierForm data={previewEditForm()} writes={w} />);
    act(() => chAskToLeave(go));
    expect(go).toHaveBeenCalledTimes(1);

    const name = document.getElementById('qf-name') as HTMLInputElement;
    await user.type(name, ' two');
    act(() => chAskToLeave(go));
    expect(go).toHaveBeenCalledTimes(1);
    await user.click(within(question()!).getByRole('button', { name: 'Keep editing' }));
    expect(name.value).toMatch(/ two$/);

    act(() => chAskToLeave(go));
    await user.click(within(question()!).getByRole('button', { name: 'Discard' }));
    expect(go).toHaveBeenCalledTimes(2);
  });
});
