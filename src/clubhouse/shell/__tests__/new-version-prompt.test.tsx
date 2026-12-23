import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Stale bundles after a deploy (2026-12-10): a long-open tab and the iPhone app kept the old JS, and nothing told the person.
 * A new service worker, or an old chunk the coordinator would not reload over, now shows one calm Clubhouse toast with Reload.
 */

const sw = vi.hoisted(() => ({ options: null as null | { onUpdateAvailable?: () => void }, registration: null as null | { update: ReturnType<typeof vi.fn> } }));
vi.mock('@/hooks/golf/use-service-worker', () => ({
  useServiceWorker: (options: { onUpdateAvailable?: () => void }) => {
    sw.options = options;
    return { registration: sw.registration };
  },
}));
vi.mock('@/lib/offline/sync-engine', () => ({ getSyncEngine: () => ({ setCallbacks: vi.fn(), initialize: vi.fn(async () => {}), syncAll: vi.fn(), stopAutoSync: vi.fn(), wake: vi.fn() }) }));
vi.mock('@/stores/offline-sync-store', () => ({ useOfflineSyncStore: { getState: () => ({ setReady: vi.fn(), refreshPendingCounts: vi.fn(async () => {}) }) } }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn() }));

import { NEW_VERSION_EVENT } from '@/lib/recovery/boot-recovery-source';
import { ToastProvider } from '../../ui/Toast';
import { CH_UPDATE_CHECK_MS, announceNewVersion } from '../../lib/new-version';
import { NewVersionPrompt } from '../NewVersionPrompt';
import { OfflineSync } from '../OfflineSync';

const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);
const TITLE = 'A new version of GolfHelm is ready';
const reload = vi.fn();

beforeEach(() => {
  delete window.__helmNewVersion;
  sw.options = null;
  sw.registration = null;
  reload.mockReset();
  vi.stubGlobal('location', { ...window.location, reload });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('NewVersionPrompt', () => {
  it('shows the prompt once when a new version is announced, and Reload reloads', async () => {
    const view = render(<NewVersionPrompt />, { wrapper: Wrap });
    expect(screen.queryByText(TITLE)).toBeNull();
    act(() => announceNewVersion('worker'));
    expect(screen.getAllByText(TITLE)).toHaveLength(1);
    // A second deploy signal, or a re-render, never stacks a second prompt.
    act(() => announceNewVersion('stale-asset'));
    view.rerender(<NewVersionPrompt />);
    act(() => window.dispatchEvent(new CustomEvent(NEW_VERSION_EVENT)));
    expect(screen.getAllByText(TITLE)).toHaveLength(1);
    expect(reload).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('a version seen before it mounted (the boot coordinator runs first) still shows', () => {
    window.__helmNewVersion = 'stale-asset';
    render(<NewVersionPrompt />, { wrapper: Wrap });
    expect(screen.getByText(TITLE)).toBeTruthy();
  });
});

describe('OfflineSync finds a new version', () => {
  it('a new worker installing announces it', () => {
    render(
      <>
        <OfflineSync />
        <NewVersionPrompt />
      </>,
      { wrapper: Wrap },
    );
    expect(sw.options?.onUpdateAvailable).toBe(announceNewVersion);
    act(() => sw.options!.onUpdateAvailable!());
    expect(screen.getByText(TITLE)).toBeTruthy();
  });

  it('a long-open page asks the worker for a new version when it comes back into view, at most every half hour', () => {
    vi.useFakeTimers();
    sw.registration = { update: vi.fn(async () => undefined) };
    render(<OfflineSync />, { wrapper: Wrap });
    const visible = () => document.dispatchEvent(new Event('visibilitychange'));
    visible();
    expect(sw.registration.update).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(CH_UPDATE_CHECK_MS));
    expect(sw.registration.update).toHaveBeenCalledTimes(1);
    visible();
    expect(sw.registration.update).toHaveBeenCalledTimes(1);
    act(() => void vi.advanceTimersByTime(CH_UPDATE_CHECK_MS));
    visible();
    expect(sw.registration.update).toHaveBeenCalledTimes(2);
  });
});
