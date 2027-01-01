/** The live board on its page: a row that crosses a line keeps its columns, offline is said, and who re-reads on a clock. */
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

const live = vi.hoisted(() => ({ use: vi.fn((..._a: unknown[]) => ({ feed: 'live', refresh: vi.fn() })) }));
vi.mock('../live', async (real) => ({ ...(await real<object>()), useLiveStandings: live.use }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/qualifiers' }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn(), setQualifierRoundCourses: vi.fn(), updateGolfQualifierDetails: vi.fn(), updateQualifierStatus: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: vi.fn(), setQualifierSquadSize: vi.fn() }));

import { DETAIL_INDEX, previewDetail } from '../../../preview/fixtures-qualifiers';
import { ToastProvider } from '../../../ui/Toast';
import { PLAYER_REREAD_MS } from '../live';
import { QualifierDetail } from '../QualifierDetail';

const writes = { create: vi.fn(), saveEdit: vi.fn(), saveRules: vi.fn(), setStatus: vi.fn(), courses: vi.fn(async () => []), tees: vi.fn(async () => []) };
type Data = ReturnType<typeof previewDetail>;
const page = (data: Data) => (
  <ToastProvider>
    <div className="ch-root" data-ui="clubhouse">
      <QualifierDetail data={data} writes={writes as never} />
    </div>
  </ToastProvider>
);
const board = (role: 'coach' | 'player') => previewDetail(DETAIL_INDEX.live!, role);
beforeEach(() => void live.use.mockClear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it('a row that crosses the line keeps the place as its first cell: its columns are set by position', () => {
  const data = board('coach');
  const { container, rerender } = render(page(data));
  const rows = [...data.board!.rows];
  rows.unshift(rows.pop()!);
  rerender(page({ ...data, board: { ...data.board!, rows } } as Data));
  const crossed = container.querySelector('.ch-qf-lbrow[data-cross]')!;
  expect(crossed.querySelector('.ch-qf-crosswash')).toBeTruthy();
  expect([...crossed.children].slice(0, 8).map((c) => c.getAttribute('role'))).toEqual(['cell', 'rowheader', 'cell', 'cell', 'cell', 'cell', 'cell', 'cell']);
});

it('offline, the board says so with no Refresh to press; back online it is Live again', () => {
  const { container } = render(page(board('coach')));
  const chip = () => container.querySelector('.ch-qf-feed')!;
  expect(chip().textContent).toMatch(/^Live/);
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  act(() => void window.dispatchEvent(new Event('offline')));
  expect(chip().textContent).toMatch(/^Offline/);
  expect(chip().querySelector('button')).toBeNull();
  online.mockReturnValue(true);
  act(() => void window.dispatchEvent(new Event('online')));
  expect(chip().textContent).toMatch(/^Live/);
});

it('a player’s page reads again on a clock, a coach’s does not, and neither does one left open past its last day', () => {
  const clock = () => live.use.mock.lastCall![4];
  render(page(board('player')));
  expect(clock()).toEqual({ everyMs: PLAYER_REREAD_MS });
  render(page(board('coach')));
  expect(clock()).toBeUndefined();
  const late = board('player');
  render(page({ ...late, today: '2099-01-01' } as Data));
  expect(clock()).toBeUndefined();
});
