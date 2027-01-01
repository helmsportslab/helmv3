import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * Practice hours, the full check of 31 Dec 2026: what a slow or a quick hand can do to a save or a step. A save someone
 * stopped waiting for lands later without closing whatever is open by then; two questions that both save the team's
 * limits never write over each other; and a second press of the week arrows goes a second week.
 */
const offers = vi.hoisted(() => ({ cancel: null as null | (() => void), again: null as null | (() => void) }));
const replace = vi.hoisted(() => vi.fn());
const saveSettings = vi.fn();
const saveAdjustment = vi.fn();
vi.mock('../../../../lib/use-phone', async (orig) => ({ ...(await orig<typeof import('../../../../lib/use-phone')>()), useChPhone: () => false }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('../../../../ui/Toast', async (orig) => ({
  ...(await orig<typeof import('../../../../ui/Toast')>()),
  // A failure's Try again, held the same way.
  useToast: () => (t: { action?: { label: string; run: () => void } }) => {
    if (t.action?.label === 'Try again') offers.again = t.action.run;
  },
  // CH-1990's Cancel, held for the test to press as a coach does after 20 seconds.
  useDelayedToast: () => (t: { code?: string; action?: { run: () => void } }) => {
    if (t.code === 'CH-1990') offers.cancel = t.action!.run;
    return () => {};
  },
}));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace, back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/golf/dashboard/calendar/hours',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/golf/actions/hours', () => ({ saveHoursSettings: (i: unknown) => saveSettings(i), saveHoursAdjustment: (i: unknown) => saveAdjustment(i) }));

const { PracticeHours } = await import('../PracticeHours');
const { PREVIEW_HOURS } = await import('../../../../preview/fixtures-hours');
const { CrumbProvider } = await import('../../../../shell/crumbs');
const { PhoneChromeProvider } = await import('../../../../shell/phone-chrome');

const tree = (data = PREVIEW_HOURS) => (
  <LazyMotion features={domAnimation}>
    <CrumbProvider>
      <PhoneChromeProvider>
        <div className="ch-root" data-ui="clubhouse">
          <PracticeHours data={data} />
        </div>
      </PhoneChromeProvider>
    </CrumbProvider>
  </LazyMotion>
);
type User = ReturnType<typeof userEvent.setup>;
const LIMITS = 'Practice hour limits';
const ADJUST = 'How Team practice counts';
const openLimits = async (user: User) => {
  await user.click(screen.getByRole('button', { name: 'Limits' }));
  return screen.findByRole('dialog', { name: LIMITS });
};
const openAdjust = async (user: User) => {
  await user.click(screen.getAllByRole('button', { name: 'Change how Team practice counts' })[0]!);
  return screen.findByRole('dialog', { name: ADJUST });
};
/** Presses Cancel on "taking longer than usual", then leaves the sheet and its changes. */
const stopAndLeave = async (user: User, d: HTMLElement) => {
  await act(async () => offers.cancel!());
  await user.click(within(d).getByRole('button', { name: 'Cancel' }));
  await user.click(within(await screen.findByRole('dialog', { name: 'Discard your changes?' })).getByRole('button', { name: 'Discard' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
};
const held = () => {
  let land: (v: { success: boolean }) => void = () => {};
  const answer = new Promise<{ success: boolean }>((r) => (land = r));
  return { answer, land: (v = { success: true }) => act(async () => land(v)) };
};

beforeEach(() => {
  offers.cancel = null;
  offers.again = null;
  replace.mockReset();
  saveSettings.mockReset().mockResolvedValue({ success: true });
  saveAdjustment.mockReset().mockResolvedValue({ success: true });
});
afterEach(cleanup);

describe('a save that lands after the coach stopped waiting', () => {
  it('Limits: the sheet opened since stays open, with what was typed', async () => {
    const user = userEvent.setup();
    const slow = held();
    saveSettings.mockReturnValue(slow.answer);
    render(tree());
    const limits = await openLimits(user);
    await user.type(within(limits).getByLabelText('Hours an untimed practice counts'), '2');
    await user.click(within(limits).getByRole('button', { name: 'Save limits' }));
    await stopAndLeave(user, limits);
    const again = await openLimits(user);
    await user.type(within(again).getByLabelText('Hours an untimed practice counts'), '3');
    await slow.land();
    expect(within(screen.getByRole('dialog', { name: LIMITS })).getByLabelText('Hours an untimed practice counts')).toHaveProperty('value', '3');
  });

  it('Limits: what the late save changed shows in the sheet opened since, and its own save keeps it', async () => {
    const user = userEvent.setup();
    const slow = held();
    saveSettings.mockReturnValueOnce(slow.answer);
    render(tree());
    const limits = await openLimits(user);
    await user.click(within(limits).getByRole('switch', { name: 'Autonomy conference rules' }));
    await user.click(within(limits).getByRole('button', { name: 'Save limits' }));
    await stopAndLeave(user, limits);
    const again = await openLimits(user);
    await user.type(within(again).getByLabelText('Hours an untimed practice counts'), '3');
    await slow.land();
    expect(within(again).getByRole('switch', { name: 'Autonomy conference rules' })).toHaveProperty('checked', true);
    await user.click(within(again).getByRole('button', { name: 'Save limits' }));
    await waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(2));
    expect(saveSettings.mock.calls[1]![0]).toMatchObject({ settings: { autonomy: true }, untimedHours: 3 });
  });

  it('How an event counts: the sheet opened since stays open', async () => {
    const user = userEvent.setup();
    const slow = held();
    saveAdjustment.mockReturnValue(slow.answer);
    render(tree());
    const first = await openAdjust(user);
    await user.click(within(first).getByRole('radio', { name: 'Doesn’t count' }));
    await user.click(within(first).getByRole('button', { name: 'Save' }));
    await stopAndLeave(user, first);
    const again = await openAdjust(user);
    await user.click(within(again).getByRole('radio', { name: 'Doesn’t count' }));
    await user.type(within(again).getByLabelText('Note'), 'Rain');
    await slow.land();
    expect(within(screen.getByRole('dialog', { name: ADJUST })).getByLabelText('Note')).toHaveProperty('value', 'Rain');
  });
});

describe('the two questions that save the team’s limits', () => {
  const idea = { fall: { from: '2026-09-01', to: '2026-11-20' }, spring: null };
  const data = { ...PREVIEW_HOURS, seasonIdea: idea };

  it('an answer to the second while the first is on its way waits for it and keeps it', async () => {
    const user = userEvent.setup();
    const slow = held();
    saveSettings.mockReturnValueOnce(slow.answer);
    render(tree(data));
    await user.clear(screen.getByLabelText('Count it as'));
    await user.type(screen.getByLabelText('Count it as'), '2.5');
    await user.click(screen.getByRole('button', { name: 'Use these dates' }));
    await user.click(screen.getByRole('button', { name: 'Count it' }));
    expect(saveSettings).toHaveBeenCalledTimes(1);
    await slow.land();
    await waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(2));
    expect(saveSettings.mock.calls[1]![0]).toMatchObject({ settings: { fall: idea.fall }, untimedHours: 2.5 });
  });

  it('a failed save is not carried into the next one', async () => {
    const user = userEvent.setup();
    saveSettings.mockResolvedValueOnce({ success: false, error: 'nope' });
    render(tree(data));
    await user.click(screen.getByRole('button', { name: 'Use these dates' }));
    await user.clear(screen.getByLabelText('Count it as'));
    await user.type(screen.getByLabelText('Count it as'), '2');
    await user.click(screen.getByRole('button', { name: 'Count it' }));
    await waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(2));
    expect(saveSettings.mock.calls[1]![0]).toMatchObject({ settings: { fall: null }, untimedHours: 2 });
  });
});

describe('an old notice’s Try again', () => {
  it('sends its own answer again and leaves what was saved since', async () => {
    const user = userEvent.setup();
    const idea = { fall: { from: '2026-09-01', to: '2026-11-20' }, spring: null };
    saveSettings.mockResolvedValueOnce({ success: false, error: 'nope' });
    render(tree({ ...PREVIEW_HOURS, seasonIdea: idea }));
    await user.click(screen.getByRole('button', { name: 'Use these dates' }));
    await waitFor(() => expect(offers.again).not.toBeNull());
    await user.clear(screen.getByLabelText('Count it as'));
    await user.type(screen.getByLabelText('Count it as'), '2.5');
    await user.click(screen.getByRole('button', { name: 'Count it' }));
    await waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(2));
    await act(async () => offers.again!());
    expect(saveSettings.mock.calls[2]![0]).toMatchObject({ settings: { fall: idea.fall }, untimedHours: 2.5 });
  });
});

describe('the week arrows', () => {
  it('a figure being typed stays through a step to another week', async () => {
    const user = userEvent.setup();
    const { rerender } = render(tree());
    await user.clear(screen.getByLabelText('Count it as'));
    await user.type(screen.getByLabelText('Count it as'), '1.75');
    const later = (d: string) => new Date(Date.parse(`${d}T12:00:00Z`) + 7 * 86_400_000).toISOString().slice(0, 10);
    rerender(tree({ ...PREVIEW_HOURS, days: PREVIEW_HOURS.days.map(later), events: PREVIEW_HOURS.events.map((e) => ({ ...e, date: later(e.date), span: null })) }));
    const now = screen.getAllByLabelText('Count it as').find((e) => !e.closest('[inert]'));
    expect(now).toHaveProperty('value', '1.75');
  });


  it('a second press before the week arrives goes on from the week asked for', async () => {
    const user = userEvent.setup();
    // The router's own wait: the page stays in its transition until the week arrives.
    let arrive: (v?: unknown) => void = () => {};
    const wait = new Promise((r) => (arrive = r));
    replace.mockReturnValue(wait);
    const { rerender } = render(tree());
    const next = screen.getByRole('button', { name: 'Next week' });
    await user.click(next);
    await user.click(next);
    expect(replace.mock.calls.map(([u]) => u)).toEqual(['/golf/dashboard/calendar/hours?date=2026-11-16', '/golf/dashboard/calendar/hours?date=2026-11-23']);
    // The week arrives; the next press counts from it.
    const days = ['2026-11-23', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'];
    await act(async () => arrive());
    rerender(tree({ ...PREVIEW_HOURS, days, events: [] }));
    await user.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(replace.mock.calls.at(-1)![0]).toBe('/golf/dashboard/calendar/hours?date=2026-11-16');
  });
});
