import { act, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '../ui/Toast';
import { PrivacyCard } from '../screens/settings/Account';

/** settings-11, CH-8032: "Share how I use the app" in Settings › Account, off until the person turns it on. */

const h = vi.hoisted(() => ({ metadata: {} as Record<string, unknown>, updateUser: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { user_metadata: h.metadata } } } }), updateUser: h.updateUser } }),
}));

const LABEL = 'Share how I use the app';
let signIn = 0;
const open = async (ui: ReactNode) => {
  render(
    <div className="ch-root" data-ui="clubhouse">
      <ToastProvider scope="t">{ui}</ToastProvider>
    </div>,
  );
  await act(() => new Promise<void>((r) => setTimeout(r, 20)));
};
const theSwitch = () => screen.getByLabelText(LABEL) as HTMLInputElement;
const flip = async () => {
  fireEvent.click(theSwitch());
  await act(() => new Promise<void>((r) => setTimeout(r, 20)));
};

beforeEach(() => {
  h.metadata = {};
  h.updateUser.mockReset().mockResolvedValue({ error: null });
  document.cookie = `sb-x-auth-token=${++signIn}; path=/`;
});
afterEach(() => {
  document.cookie = 'sb-x-auth-token=; Max-Age=0; path=/';
});

const { UsageShareGroup } = await import('../screens/settings/UsageShare');
describe.each([
  ['desktop', <PrivacyCard key="d" />],
  ['phone', <UsageShareGroup key="p" />],
])('CH-8032 Share how I use the app, %s', (_where, ui) => {
  it('is off until it is turned on, says what is sent and that crash reports stay, and saves the yes', async () => {
    await open(ui);
    expect(theSwitch().checked).toBe(false);
    expect(theSwitch().disabled).toBe(false);
    expect(document.body.textContent).toMatch(/which pages you open and what you tap/);
    expect(document.body.textContent).toMatch(/Crash reports are always sent/);
    await flip();
    expect(h.updateUser).toHaveBeenCalledWith({ data: { usage_share: expect.objectContaining({ status: 'yes' }) } });
    expect(theSwitch().checked).toBe(true);
  });

  it('shows a saved yes, and turning it off saves a no', async () => {
    h.metadata = { usage_share: { status: 'yes', at: '', version: 1 } };
    await open(ui);
    expect(theSwitch().checked).toBe(true);
    await flip();
    expect(h.updateUser).toHaveBeenCalledWith({ data: { usage_share: expect.objectContaining({ status: 'no' }) } });
    expect(theSwitch().checked).toBe(false);
  });

  it('goes back and says so when the save fails', async () => {
    h.updateUser.mockResolvedValue({ error: { message: 'x' } });
    await open(ui);
    await flip();
    expect(theSwitch().checked).toBe(false);
    expect(screen.getByText('Couldn’t change usage sharing')).toBeTruthy();
  });

  it('is not drawn on the demo’s shared sign-in', async () => {
    h.metadata = { is_demo: true };
    await open(ui);
    expect(screen.queryByLabelText(LABEL)).toBeNull();
  });
});
