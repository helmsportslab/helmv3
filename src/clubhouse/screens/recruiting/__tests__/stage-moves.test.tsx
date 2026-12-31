import { LazyMotion, domAnimation } from 'motion/react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/recruiting' }));
vi.mock('@/app/golf/actions/recruiting', () => ({}));
vi.mock('@/app/golf/actions/recruit-documents', () => ({}));

import '../../../__tests__/dialog-polyfill';
import type { ChRecruiting, ChStage } from '../../../data/recruiting-shape';
import { PREVIEW_RECRUITING } from '../../../preview/fixtures-recruiting';
import { ClubhouseMarker } from '../../../shell/context';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { RecruitingView } from '../RecruitingView';
import type { ChRecruitingWrites } from '../writes';

/**
 * Two older faults in moving a prospect (30 Dec 2026): a second prospect's stage was dropped while another one's was being
 * saved, and an old Try again put its stage over a newer one.
 */
type Answer = { success: boolean; error?: string; data?: unknown };
const deferred = () => {
  let resolve!: (v: Answer) => void;
  const promise = new Promise<Answer>((r) => (resolve = r));
  return { promise, resolve };
};
function setup() {
  const update = vi.fn((..._args: unknown[]): Promise<Answer> => Promise.resolve({ success: true }));
  const writes = { create: vi.fn(), update, remove: vi.fn(() => Promise.resolve({ success: true })), documents: { list: () => Promise.resolve({ success: true, data: [] }) } } as unknown as ChRecruitingWrites;
  const tree = (data: ChRecruiting | null) => (
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
          <ClubhouseMarker role="coach">
            {data && <RecruitingView data={data} writes={writes} initial={{}} />}
          </ClubhouseMarker>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>
  );
  const r = render(tree(PREVIEW_RECRUITING));
  return { update, again: (data: ChRecruiting) => r.rerender(tree(data)), leave: () => r.rerender(tree(null)) };
}
const table = () => within(screen.getByRole('table'));
const rowOf = (name: string) => table().getByRole('button', { name: new RegExp(`^${name}`) });
const stageOf = (name: string) => within(rowOf(name).closest('tr')!).getByText(/^(Watched|Recruiting|Offered|Committed)$/).textContent;
const pick = async (user: ReturnType<typeof userEvent.setup>, name: string, stage: string) => {
  await user.click(rowOf(name));
  await user.click(within(screen.getByRole('complementary', { name })).getByRole('radio', { name: stage }));
};
const toast = (text: RegExp) => [...document.querySelectorAll<HTMLElement>('[data-ch-code]')].find((e) => e.closest('[role="alert"], [role="status"], .ch-toast') && text.test(e.textContent ?? ''));
const withStage = (id: string, stage: ChStage): ChRecruiting => ({ ...PREVIEW_RECRUITING, prospects: PREVIEW_RECRUITING.prospects.map((p) => (p.id === id ? { ...p, stage } : p)) });
const recruitRow = { id: 'p-mason', first_name: 'Mason', last_name: 'Reilly', hs_class: 2027, email: null, phone: null, hometown: null, state: null, notes: null, status: 'committed', created_at: '2026-08-12T15:00:00.000Z', updated_at: '2026-09-25T15:00:00.000Z' };

beforeEach(() => localStorage.clear());

describe('Recruiting · one prospect’s stage never waits on another’s', () => {
  it('CH-14909 a second prospect moved while the first is saving is moved, sent and kept', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const first = deferred();
    update.mockReturnValueOnce(first.promise);
    await pick(user, 'Mason Reilly', 'Committed');
    await pick(user, 'Caleb Nguyen', 'Offered');
    expect(stageOf('Caleb Nguyen')).toBe('Offered');
    await waitFor(() => expect(update).toHaveBeenCalledWith('p-caleb', { status: 'offered' }));
    await act(async () => first.resolve({ success: true }));
    expect(stageOf('Mason Reilly')).toBe('Committed');
    expect(stageOf('Caleb Nguyen')).toBe('Offered');
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('CH-14003 each move that fails goes back by itself, and its own Try again is about it alone', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const first = deferred();
    const second = deferred();
    update.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    await pick(user, 'Mason Reilly', 'Committed');
    await pick(user, 'Caleb Nguyen', 'Offered');
    await act(async () => second.resolve({ success: true }));
    await act(async () => first.resolve({ success: false }));
    await waitFor(() => expect(toast(/Couldn’t move Mason Reilly to Committed/)).toBeTruthy());
    expect(toast(/Couldn’t move Caleb/)).toBeUndefined();
    expect(stageOf('Mason Reilly')).toBe('Offered');
    expect(stageOf('Caleb Nguyen')).toBe('Offered');
    await user.click(within(toast(/Couldn’t move Mason Reilly to Committed/)!).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('p-mason', { status: 'committed' }, { status: 'offered' }));
    await waitFor(() => expect(stageOf('Mason Reilly')).toBe('Committed'));
    expect(stageOf('Caleb Nguyen')).toBe('Offered');
    expect(update).toHaveBeenCalledTimes(3);
  });

  it('CH-14912 a refresh keeps every stage still being saved, not only one', async () => {
    const user = userEvent.setup();
    const { update, again } = setup();
    update.mockReturnValueOnce(deferred().promise).mockReturnValueOnce(deferred().promise);
    await pick(user, 'Mason Reilly', 'Committed');
    await pick(user, 'Caleb Nguyen', 'Offered');
    again({ ...PREVIEW_RECRUITING, prospects: [...PREVIEW_RECRUITING.prospects] });
    expect(stageOf('Mason Reilly')).toBe('Committed');
    expect(stageOf('Caleb Nguyen')).toBe('Offered');
  });
});

describe('Recruiting · an old Try again never puts its stage over a newer one', () => {
  const failed = async (update: ReturnType<typeof setup>['update'], user: ReturnType<typeof userEvent.setup>) => {
    update.mockResolvedValueOnce({ success: false });
    await pick(user, 'Mason Reilly', 'Watched');
    await waitFor(() => expect(toast(/Couldn’t move Mason Reilly to Watched/)).toBeTruthy());
    return within(toast(/Couldn’t move Mason Reilly to Watched/)!).getByRole('button', { name: 'Try again' });
  };

  it('CH-14003 a stage picked since then stays, and the page says so', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const old = await failed(update, user);
    await pick(user, 'Mason Reilly', 'Committed');
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('p-mason', { status: 'committed' }));
    await user.click(old);
    await waitFor(() => expect(toast(/Mason Reilly is already in Committed/)).toBeTruthy());
    expect(update).toHaveBeenCalledTimes(2);
    expect(stageOf('Mason Reilly')).toBe('Committed');
  });

  it('CH-14003 so does one that came back to where it started', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const old = await failed(update, user);
    await pick(user, 'Mason Reilly', 'Committed');
    await pick(user, 'Mason Reilly', 'Offered');
    await waitFor(() => expect(update).toHaveBeenCalledTimes(3));
    await user.click(old);
    await waitFor(() => expect(toast(/Mason Reilly is already in Offered/)).toBeTruthy());
    expect(update).toHaveBeenCalledTimes(3);
  });

  it('CH-14003 so does one another coach picked, that a refresh brought', async () => {
    const user = userEvent.setup();
    const { update, again } = setup();
    const old = await failed(update, user);
    again(withStage('p-mason', 'recruiting'));
    await user.click(old);
    await waitFor(() => expect(toast(/Mason Reilly is already in Recruiting/)).toBeTruthy());
    expect(update).toHaveBeenCalledTimes(1);
    expect(stageOf('Mason Reilly')).toBe('Recruiting');
  });

  it('CH-14003 and one this page has not seen: the retry says what it is changing from, and takes the newer stage it is told', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const old = await failed(update, user);
    update.mockResolvedValueOnce({ success: false, error: 'This prospect changed since you opened them', data: { recruit: recruitRow, clash: ['status'] } });
    await user.click(old);
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('p-mason', { status: 'watched' }, { status: 'offered' }));
    await waitFor(() => expect(toast(/Mason Reilly is already in Committed/)).toBeTruthy());
    expect(stageOf('Mason Reilly')).toBe('Committed');
  });

  it('CH-14907 a prospect deleted since then is not written to', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    await failed(update, user);
    await user.click(screen.getByRole('button', { name: 'More for Mason Reilly' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete prospect' }));
    await user.click(within(document.querySelector('dialog[open]') as HTMLElement).getByRole('button', { name: 'Delete prospect' }));
    await waitFor(() => expect(table().queryByRole('button', { name: /^Mason Reilly/ })).toBeNull());
    // The notices move into the open question and back out, so the button is looked up again.
    await user.click(within(toast(/Couldn’t move Mason Reilly to Watched/)!).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(toast(/Mason Reilly isn’t on your list any more/)).toBeTruthy());
    expect(update).toHaveBeenCalledTimes(1);
  });

  it('CH-14003 a save that fails after the coach left the page: Try again sends it', async () => {
    const user = userEvent.setup();
    const { update, leave } = setup();
    const out = deferred();
    update.mockReturnValueOnce(out.promise);
    await pick(user, 'Mason Reilly', 'Watched');
    leave();
    await act(async () => out.resolve({ success: false }));
    await waitFor(() => expect(toast(/Couldn’t move Mason Reilly to Watched/)).toBeTruthy());
    await user.click(within(toast(/Couldn’t move Mason Reilly to Watched/)!).getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('p-mason', { status: 'watched' }, { status: 'offered' }));
    expect(toast(/already in/)).toBeUndefined();
  });

  it('CH-14003 a list that did not load is not a prospect gone: Try again sends it', async () => {
    const user = userEvent.setup();
    const { update, again } = setup();
    const old = await failed(update, user);
    again({ ...PREVIEW_RECRUITING, prospects: [], error: true });
    await user.click(old);
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('p-mason', { status: 'watched' }, { status: 'offered' }));
    expect(toast(/isn’t on your list/)).toBeUndefined();
  });

  it('CH-14909 a stage picked while a Try again is out is a new pick: it is sent whatever the server holds', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const old = await failed(update, user);
    const out = deferred();
    update.mockReturnValueOnce(out.promise);
    await user.click(old);
    await pick(user, 'Mason Reilly', 'Committed');
    await act(async () => out.resolve({ success: false }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(3));
    expect(update).toHaveBeenLastCalledWith('p-mason', { status: 'committed' });
    expect(stageOf('Mason Reilly')).toBe('Committed');
  });

  it('CH-14003 a save that fails goes back to a newer stage a refresh brought meanwhile, and offers no Try again over it', async () => {
    const user = userEvent.setup();
    const { update, again } = setup();
    const out = deferred();
    update.mockReturnValueOnce(out.promise);
    await pick(user, 'Mason Reilly', 'Watched');
    const newer = withStage('p-mason', 'committed');
    again({ ...newer, prospects: newer.prospects.map((p) => (p.id === 'p-mason' ? { ...p, updatedAt: '2099-01-01T00:00:00.000Z' } : p)) });
    expect(stageOf('Mason Reilly')).toBe('Watched');
    await act(async () => out.resolve({ success: false }));
    await waitFor(() => expect(toast(/Couldn’t move Mason Reilly to Watched/)).toBeTruthy());
    expect(stageOf('Mason Reilly')).toBe('Committed');
    expect(toast(/Couldn’t move Mason Reilly to Watched/)!.textContent).toContain('Mason Reilly is now Committed');
    expect(within(toast(/Couldn’t move Mason Reilly to Watched/)!).queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('CH-14901 a move refused offline sends its Try again as a later run, with the stage it is changing from', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await pick(user, 'Mason Reilly', 'Watched');
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Try again' }).length).toBeGreaterThan(0));
    expect(update).not.toHaveBeenCalled();
    online.mockRestore();
    await user.click(screen.getAllByRole('button', { name: 'Try again' })[0]!);
    await waitFor(() => expect(update).toHaveBeenLastCalledWith('p-mason', { status: 'watched' }, { status: 'offered' }));
  });
});

describe('Recruiting · an edit that answers while a stage is on its way', () => {
  it('CH-14909 leaves the stage where the coach put it', async () => {
    const user = userEvent.setup();
    const { update } = setup();
    const out = deferred();
    update.mockReturnValueOnce(out.promise);
    await pick(user, 'Mason Reilly', 'Watched');
    update.mockResolvedValueOnce({ success: true, data: { recruit: { ...recruitRow, status: 'offered' } } });
    await user.click(screen.getByRole('button', { name: 'Add note' }));
    await user.type(screen.getByRole('textbox', { name: 'New note on Mason Reilly' }), 'Called.');
    await user.click(screen.getByRole('button', { name: 'Save note' }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(2));
    expect(stageOf('Mason Reilly')).toBe('Watched');
    await act(async () => out.resolve({ success: true }));
    expect(stageOf('Mason Reilly')).toBe('Watched');
  });
});
