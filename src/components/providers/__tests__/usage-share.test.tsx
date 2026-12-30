import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** settings-11: with no choice saved, none of the three usage tools starts. A yes starts them, and a no stops them. */

const h = vi.hoisted(() => ({
  metadata: {} as Record<string, unknown>,
  path: '/golf/dashboard',
  posthog: { init: vi.fn(), capture: vi.fn(), reset: vi.fn(), opt_out_capturing: vi.fn(), opt_in_capturing: vi.fn(), has_opted_out_capturing: vi.fn(() => false) },
  rum: { init: vi.fn(), setTrackingConsent: vi.fn() },
  logs: { init: vi.fn(), setTrackingConsent: vi.fn() },
  vercel: vi.fn(),
  beforeSend: null as null | ((event: { type: string; url: string }) => unknown),
}));
vi.mock('next/navigation', () => ({ usePathname: () => h.path, useSearchParams: () => new URLSearchParams() }));
vi.mock('posthog-js', () => ({ default: h.posthog }));
vi.mock('@datadog/browser-rum', () => ({ datadogRum: h.rum }));
vi.mock('@datadog/browser-logs', () => ({ datadogLogs: h.logs }));
vi.mock('@vercel/analytics/next', () => ({ Analytics: (p: { beforeSend: typeof h.beforeSend }) => ((h.beforeSend = p.beforeSend), h.vercel('analytics'), (<i data-testid="vercel" />)) }));
vi.mock('@vercel/speed-insights/next', () => ({ SpeedInsights: () => (h.vercel('speed'), null) }));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { user_metadata: h.metadata } } } }), updateUser: async () => ({ error: null }) } }),
}));

const YES = { usage_share: { status: 'yes', at: '', version: 1 } };
const realLocation = window.location;
const settle = () => act(() => new Promise<void>((r) => setTimeout(r, 30)));

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  h.metadata = {};
  h.path = '/golf/dashboard';
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_x');
  vi.stubEnv('NEXT_PUBLIC_DD_APPLICATION_ID', 'app');
  vi.stubEnv('NEXT_PUBLIC_DD_CLIENT_TOKEN', 'client');
  vi.stubGlobal('requestIdleCallback', (run: () => void) => run());
  // The tools never start on localhost.
  Object.defineProperty(window, 'location', { value: new URL('https://app.example.test/golf/dashboard'), configurable: true, writable: true });
  document.cookie = 'sb-x-auth-token=1; path=/';
});
afterEach(() => {
  document.cookie = 'sb-x-auth-token=; Max-Age=0; path=/';
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  Object.defineProperty(window, 'location', { value: realLocation, configurable: true, writable: true });
});

async function openApp() {
  const [{ PostHogProvider }, { DatadogProvider }, { VercelAnalyticsProvider }] = await Promise.all([import('../PostHogProvider'), import('../DatadogProvider'), import('../VercelAnalyticsProvider')]);
  const app = () => (
    <DatadogProvider>
      <PostHogProvider />
      <VercelAnalyticsProvider />
    </DatadogProvider>
  );
  const view = render(app());
  await settle();
  return { ...view, again: async () => (view.rerender(app()), settle()) };
}

function nothingStarted() {
  expect(h.posthog.init).not.toHaveBeenCalled();
  expect(h.posthog.capture).not.toHaveBeenCalled();
  expect(h.rum.init).not.toHaveBeenCalled();
  expect(h.logs.init).not.toHaveBeenCalled();
  expect(h.vercel).not.toHaveBeenCalled();
}

describe('the usage tools', () => {
  it('none of the three starts with no choice saved', async () => {
    await openApp();
    nothingStarted();
  });

  it('none of the three starts for a saved no', async () => {
    h.metadata = { usage_share: { status: 'no', at: '', version: 1 } };
    await openApp();
    nothingStarted();
  });

  it('none of the three starts with nobody signed in', async () => {
    document.cookie = 'sb-x-auth-token=; Max-Age=0; path=/';
    h.metadata = YES;
    await openApp();
    nothingStarted();
  });

  it('all three start for a saved yes', async () => {
    h.metadata = YES;
    await openApp();
    expect(h.posthog.capture).toHaveBeenCalledWith('$pageview', expect.anything());
    expect(h.rum.init).toHaveBeenCalledWith(expect.objectContaining({ trackingConsent: 'granted' }));
    expect(h.logs.init).toHaveBeenCalledWith(expect.objectContaining({ trackingConsent: 'granted' }));
    expect(h.vercel).toHaveBeenCalledWith('analytics');
    expect(h.vercel).toHaveBeenCalledWith('speed');
  });

  it('turning it on in Settings starts them there and then, and turning it off stops them', async () => {
    const { queryByTestId } = await openApp();
    const { saveUsageShare } = await import('@/lib/observability/usage-share');
    await act(async () => void (await saveUsageShare(true)));
    await settle();
    expect(h.posthog.init).toHaveBeenCalledTimes(1);
    expect(h.rum.init).toHaveBeenCalledTimes(1);
    expect(queryByTestId('vercel')).not.toBeNull();

    await act(async () => void (await saveUsageShare(false)));
    await settle();
    expect(h.posthog.opt_out_capturing).toHaveBeenCalled();
    expect(h.posthog.reset.mock.invocationCallOrder[0]!).toBeLessThan(h.posthog.opt_out_capturing.mock.invocationCallOrder[0]!);
    expect(h.posthog.init.mock.calls[0]![1].before_send({ uuid: '1', event: '$autocapture', properties: {} })).toBeNull();
    expect(h.rum.setTrackingConsent).toHaveBeenLastCalledWith('not-granted');
    expect(h.logs.setTrackingConsent).toHaveBeenLastCalledWith('not-granted');
    expect(queryByTestId('vercel')).toBeNull();
    // Vercel's script stays on the page, so its last check has to say no as well.
    expect(h.beforeSend!({ type: 'pageview', url: 'https://app.example.test/golf/dashboard' })).toBeNull();
  });

  it('signing out stops them on the next page', async () => {
    h.metadata = YES;
    const { again } = await openApp();
    document.cookie = 'sb-x-auth-token=; Max-Age=0; path=/';
    h.path = '/golf/login';
    await again();
    expect(h.rum.setTrackingConsent).toHaveBeenLastCalledWith('not-granted');
    expect(h.posthog.opt_out_capturing).toHaveBeenCalled();
  });

  it('a yes after an earlier no starts PostHog counting again', async () => {
    h.metadata = YES;
    h.posthog.has_opted_out_capturing.mockReturnValueOnce(true);
    await openApp();
    expect(h.posthog.opt_in_capturing).toHaveBeenCalledWith({ captureEventName: false });
  });
});
