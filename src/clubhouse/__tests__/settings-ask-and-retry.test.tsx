import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn(), chSignal: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn(() => ({ auth: { updateUser: vi.fn(async () => ({ error: null })) } })) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));
vi.mock('@/app/golf/actions/round-live', () => ({ setLiveShare: vi.fn(), setLivePrefs: vi.fn(), setNextLiveShare: vi.fn() }));

import './dialog-polyfill';
import type { LiveSharePorts } from '../live/share-ports';
import { PrivacyCard } from '../screens/settings/Account';
import { LiveRoundsCard } from '../screens/settings/LiveRounds';
import { CoachHelmConsentProvider } from '../shell/CoachHelmConsent';
import { ToastProvider } from '../ui/Toast';

afterEach(cleanup);

describe('Settings asks before it takes something back, and keeps a card whose read failed', () => {
  it('CH-8515 Keep it on closes the question and leaves the permission as it was', async () => {
    const user = userEvent.setup();
    const save = vi.fn(async () => true);
    render(
      <ToastProvider>
        <CoachHelmConsentProvider initial="granted" viewer="coach" save={save}>
          <PrivacyCard />
        </CoachHelmConsentProvider>
      </ToastProvider>,
    );
    await user.click(screen.getByRole('button', { name: 'Withdraw' }));
    const ask = screen.getByRole('dialog', { name: 'Withdraw permission?' });
    expect(ask).toHaveAttribute('data-ch-code', 'CH-8515');
    await user.click(within(ask).getByRole('button', { name: 'Keep it on' }));
    expect(screen.queryByRole('dialog', { name: 'Withdraw permission?' })).toBeNull();
    expect(save).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Withdraw' })).toBeTruthy();
  });

  it('CH-8220 Live rounds that can’t be read again still offers Try again', async () => {
    const user = userEvent.setup();
    const loadPrefs = vi.fn(async (): Promise<never> => {
      throw new Error('offline');
    });
    const { container } = render(
      <ToastProvider>
        <LiveRoundsCard ports={{ loadPrefs, loadRoundShare: vi.fn(), setNext: vi.fn(), setShare: vi.fn(), setPrefs: vi.fn() } as LiveSharePorts} />
      </ToastProvider>,
    );
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(loadPrefs).toHaveBeenCalledTimes(2);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(container.querySelector('[data-ch-code="CH-8220"]')).not.toBeNull();
  });
});
