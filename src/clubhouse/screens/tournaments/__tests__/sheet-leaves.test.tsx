// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { EventDesk } from '../EventDesk';
import { tourRangeYear } from '../format';
import { LiveRound } from '../LiveRound';
import '../../../__tests__/dialog-polyfill';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/tournaments', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/golf/actions/tournaments', () => ({ enterTournamentScore: vi.fn(), setTournamentRoundStatus: vi.fn(), saveTournamentField: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-holes', () => ({ saveTournamentHole: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments-import', () => ({ importTournamentResults: vi.fn() }));

afterEach(cleanup);

/**
 * A sheet closes the way it came (full check 2026-12-31): Cancel and Done used to unmount the sheet, so it was gone in one
 * frame with no exit. The dialog that was open is still the one on the page once it has been told to close, and the next
 * opening is a new one with nothing left in it.
 */
const closes = (sheet: HTMLElement, key: string) => {
  const dialog = sheet.closest('dialog') ?? sheet;
  fireEvent.click(within(sheet).getByRole('button', { name: key }));
  expect(dialog.isConnected).toBe(true);
  return dialog;
};

describe('the live round’s sheets', () => {
  const live = tourFixture('live').live;
  const mount = () => render(<LiveRound data={live} load="ready" phone={false} />);

  it('Enter score stays on the page to leave, and opens again as it was saved', () => {
    mount();
    const open = () => {
      fireEvent.click(screen.getByRole('button', { name: /score for Theo/i }));
      return screen.getByRole('dialog', { name: 'Score for Theo Marchetti' });
    };
    const first = open();
    const was = (within(first).getByLabelText(/^Round total/) as HTMLInputElement).value;
    fireEvent.change(within(first).getByLabelText(/^Round total/), { target: { value: '99' } });
    closes(first, 'Cancel');
    expect((within(open()).getByLabelText(/^Round total/) as HTMLInputElement).value).toBe(was);
  });

  it('Score by hole does too', () => {
    mount();
    fireEvent.click(screen.getAllByRole('button', { name: /by hole$/i })[0]!);
    closes(screen.getByRole('dialog'), 'Done');
  });
});

it('the event page’s field sheet stays on the page to leave', () => {
  const desk = tourFixture('live').desks.e34!;
  render(<EventDesk data={desk} search={{ tab: 'overview', round: 'all', view: 'team', holes: 'to-par' }} load="ready" phone={false} />);
  fireEvent.click(screen.getByRole('button', { name: 'Tournament actions' }));
  fireEvent.click(screen.getByRole('menuitem', { name: /the field$/ }));
  closes(screen.getByRole('dialog', { name: 'The field' }), 'Cancel');
});

it('an event over New Year carries both years', () => {
  expect(tourRangeYear('2026-12-31', '2027-01-01')).toBe('Dec 31, 2026 – Jan 1, 2027');
  expect(tourRangeYear('2026-10-05', '2026-10-06')).toBe('Oct 5 – 6, 2026');
});
