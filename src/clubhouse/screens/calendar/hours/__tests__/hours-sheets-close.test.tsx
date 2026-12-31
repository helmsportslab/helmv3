import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

/**
 * Practice hours, stage 2 of the approved Calendar design (30 Dec 2026). Limits and Adjust ask before they close with
 * changes (wiring rows W48 and W49: both closed without asking), a save in flight holds them open, and Export is a word
 * on the iPhone, not an icon with a word painted beside it.
 */
const phone = vi.hoisted(() => ({ on: false }));
const saveSettings = vi.fn();
const saveAdjustment = vi.fn();
vi.mock('../../../../lib/use-phone', async (orig) => ({ ...(await orig<typeof import('../../../../lib/use-phone')>()), useChPhone: () => phone.on }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('../../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../../ui/Toast')>()), useToast: () => vi.fn(), useDelayedToast: () => () => () => {} }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/golf/dashboard/calendar/hours',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/app/golf/actions/hours', () => ({ saveHoursSettings: (i: unknown) => saveSettings(i), saveHoursAdjustment: (i: unknown) => saveAdjustment(i) }));

const { PracticeHours } = await import('../PracticeHours');
const { PREVIEW_HOURS, PREVIEW_HOURS_PLAYER } = await import('../../../../preview/fixtures-hours');
const { CrumbProvider } = await import('../../../../shell/crumbs');
const { PhoneChromeProvider } = await import('../../../../shell/phone-chrome');

const page = (data = PREVIEW_HOURS) =>
  render(
    <LazyMotion features={domAnimation}>
      <CrumbProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <PracticeHours data={data} />
          </div>
        </PhoneChromeProvider>
      </CrumbProvider>
    </LazyMotion>,
  );

const LIMITS = 'Practice hour limits';
const ask = () => screen.findByRole('dialog', { name: 'Discard your changes?' });
const noAsk = () => expect(screen.queryByRole('dialog', { name: 'Discard your changes?' })).toBeNull();
const untimed = (d: HTMLElement) => within(d).getByLabelText('Hours an untimed practice counts');
const openLimits = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole('button', { name: 'Limits' }));
  return screen.findByRole('dialog', { name: LIMITS });
};
const openAdjust = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getAllByRole('button', { name: 'Change how Team practice counts' })[0]!);
  return screen.findByRole('dialog', { name: 'How Team practice counts' });
};

beforeEach(() => {
  phone.on = false;
  saveSettings.mockReset().mockResolvedValue({ success: true });
  saveAdjustment.mockReset().mockResolvedValue({ success: true });
});
afterEach(cleanup);

describe('Practice hours sheets ask before losing changes', () => {
  it('CH-8509 Limits with a change asks, and Keep editing brings it back as typed', async () => {
    const user = userEvent.setup();
    page();
    const d = await openLimits(user);
    await user.type(untimed(d), '2.5');
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    const q = await ask();
    expect(q.getAttribute('data-ch-code')).toBe('CH-8509');
    await user.click(within(q).getByRole('button', { name: 'Keep editing' }));
    expect(untimed(await screen.findByRole('dialog', { name: LIMITS }))).toHaveProperty('value', '2.5');
    expect(saveSettings).not.toHaveBeenCalled();
  });

  it('CH-8509 Limits’ Close asks too, and Discard drops the change', async () => {
    const user = userEvent.setup();
    page();
    const d = await openLimits(user);
    await user.type(untimed(d), '2.5');
    await user.click(within(d).getByRole('button', { name: 'Close' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(untimed(await openLimits(user))).toHaveProperty('value', '');
    expect(saveSettings).not.toHaveBeenCalled();
  });

  it('CH-6080 a save that fails says so inside Limits, with the change kept; pressed again it saves', async () => {
    const user = userEvent.setup();
    saveSettings.mockResolvedValueOnce({ success: false, error: 'nope' });
    page();
    const d = await openLimits(user);
    await user.type(untimed(d), '2.5');
    await user.click(within(d).getByRole('button', { name: 'Save limits' }));
    expect((await within(d).findByRole('alert')).textContent).toMatch(/Couldn’t save your limits/);
    expect(untimed(d)).toHaveProperty('value', '2.5');
    await user.click(within(d).getByRole('button', { name: 'Save limits' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(saveSettings).toHaveBeenCalledTimes(2);
  });

  it('Limits with nothing changed closes without asking', async () => {
    const user = userEvent.setup();
    page();
    await user.click(within(await openLimits(user)).getByRole('button', { name: 'Cancel' }));
    noAsk();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: LIMITS })).toBeNull());
  });

  it('CH-8509 Adjust with a change asks, and Keep editing brings it back as typed', async () => {
    const user = userEvent.setup();
    page();
    const d = await openAdjust(user);
    await user.click(within(d).getByRole('radio', { name: 'Doesn’t count' }));
    await user.type(within(d).getByLabelText('Note'), 'Rain');
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Keep editing' }));
    expect(within(await screen.findByRole('dialog', { name: 'How Team practice counts' })).getByLabelText('Note')).toHaveProperty('value', 'Rain');
    expect(saveAdjustment).not.toHaveBeenCalled();
  });

  it('a save on its way holds the sheet: Cancel neither closes nor asks, and a landed save closes without asking', async () => {
    let land: (v: { success: true }) => void = () => {};
    saveSettings.mockImplementation(() => new Promise((r) => (land = r)));
    const user = userEvent.setup();
    page();
    const d = await openLimits(user);
    await user.type(untimed(d), '2');
    await user.click(within(d).getByRole('button', { name: 'Save limits' }));
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    noAsk();
    expect(screen.getByRole('dialog', { name: LIMITS })).toBeTruthy();
    land({ success: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(saveSettings).toHaveBeenCalledTimes(1);
  });
});

describe('Practice hours on the iPhone', () => {
  it.each([
    ['coach', PREVIEW_HOURS],
    ['player', PREVIEW_HOURS_PLAYER],
  ])('Export is its word for a %s', (_who, data) => {
    phone.on = true;
    page(data);
    expect(screen.getByRole('button', { name: 'Export' }).textContent).toBe('Export');
  });

  it('Adjust put back to As drafted has nothing to lose, so it closes and has nothing to save', async () => {
    const user = userEvent.setup();
    page();
    const d = await openAdjust(user);
    await user.click(within(d).getByText('Set hours'));
    const f = within(d).getByLabelText(/Hours for each player/);
    await user.clear(f);
    await user.type(f, '5');
    await user.click(within(d).getByText('As drafted'));
    expect(within(d).getByRole('button', { name: /^Save/ }).hasAttribute('disabled')).toBe(true);
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    noAsk();
  });

  it('a problem goes with the figures that were discarded', async () => {
    const user = userEvent.setup();
    page();
    let d = await openLimits(user);
    await user.type(untimed(d), 'abc');
    await user.click(within(d).getByRole('button', { name: /^Save/ }));
    expect(within(d).getByText(/Write the hours as a number/)).toBeTruthy();
    await user.click(within(d).getByRole('button', { name: 'Cancel' }));
    await user.click(within(await ask()).getByRole('button', { name: 'Discard' }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: LIMITS })).toBeNull());
    d = await openLimits(user);
    expect(within(d).queryByText(/Write the hours as a number/)).toBeNull();
  });
});
