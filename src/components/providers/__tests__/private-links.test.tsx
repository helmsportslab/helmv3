import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * login-06 and settings-12. Reset, join and invite links hold a working code in their address, and PostHog, Datadog and
 * Vercel were sent the whole address, plus the words on whatever was pressed (a roster row's words are a player's name).
 */

const h = vi.hoisted(() => ({
  posthog: { init: vi.fn(), capture: vi.fn(), has_opted_out_capturing: () => false },
  rumInit: vi.fn(),
  logsInit: vi.fn(),
  vercel: {} as Record<string, (event: { type: string; url: string }) => unknown>,
}));
vi.mock('next/navigation', () => ({
  usePathname: () => window.location.pathname,
  useSearchParams: () => new URLSearchParams(window.location.search),
}));
vi.mock('posthog-js', () => ({ default: h.posthog }));
vi.mock('@datadog/browser-rum', () => ({ datadogRum: { init: h.rumInit } }));
vi.mock('@datadog/browser-logs', () => ({ datadogLogs: { init: h.logsInit } }));
// Everyone here turned on "Share how I use the app"; usage-share.test.tsx beside this has the people who did not.
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getSession: async () => ({ data: { session: { user: { user_metadata: { usage_share: { status: 'yes', at: '', version: 1 } } } } } }) } }),
}));
vi.mock('@vercel/analytics/next', () => ({
  Analytics: (p: { beforeSend: (typeof h.vercel)[string] }) => ((h.vercel.analytics = p.beforeSend), null),
}));
vi.mock('@vercel/speed-insights/next', () => ({
  SpeedInsights: (p: { beforeSend: (typeof h.vercel)[string] }) => ((h.vercel.speed = p.beforeSend), null),
}));

const ORIGIN = 'https://app.example.test';
const PRIVATE_PAGES = [
  '/golf/reset-password?token_hash=abc&type=recovery',
  '/golf/confirm-email?code=abc',
  '/golf/forgot-password',
  '/golf/login?returnTo=%2Fgolf%2Fjoin%2FABC123',
  '/golf/join/ABC123',
  '/golf/staff/join/tok_1',
  '/golf/signup?joinCode=ABC123',
  '/baseball/reset-password?token_hash=abc',
  '/baseball/join/ABC123',
  '/baseball/staff/join/ABC123',
  '/baseball/packet/tok_1',
  '/lifting/join/tok_1',
];
/** Every code and value used above and below; none may appear in anything that leaves. */
const SECRETS = /ABC123|tok_1|abc|jordan@example\.test/;

/** The app's own address bar, on a real-looking host (the tools never start on localhost). */
function openPage(path: string) {
  const url = new URL(path, ORIGIN);
  vi.stubGlobal('location', url);
  Object.defineProperty(window, 'location', { value: url, configurable: true, writable: true });
}
const realLocation = window.location;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  vi.stubEnv('NEXT_PUBLIC_POSTHOG_KEY', 'phc_x');
  vi.stubEnv('NEXT_PUBLIC_DD_APPLICATION_ID', 'app');
  vi.stubEnv('NEXT_PUBLIC_DD_CLIENT_TOKEN', 'client');
  vi.stubGlobal('requestIdleCallback', (run: () => void) => run());
  document.cookie = 'sb-x-auth-token=1; path=/';
});
afterEach(() => {
  document.cookie = 'sb-x-auth-token=; Max-Age=0; path=/';
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  Object.defineProperty(window, 'location', { value: realLocation, configurable: true, writable: true });
});

async function openWithPostHog(path: string) {
  openPage(path);
  const { PostHogProvider } = await import('../PostHogProvider');
  render(<PostHogProvider />);
  await new Promise((r) => setTimeout(r, 20));
}

async function openWithDatadog(path: string) {
  openPage(path);
  const { DatadogProvider } = await import('../DatadogProvider');
  render(<DatadogProvider>page</DatadogProvider>);
  await new Promise((r) => setTimeout(r, 20));
}

describe('PostHog', () => {
  it.each(PRIVATE_PAGES)('is not started and counts nothing on %s', async (path) => {
    await openWithPostHog(path);
    expect(h.posthog.init).not.toHaveBeenCalled();
    expect(h.posthog.capture).not.toHaveBeenCalled();
  });

  it('counts a normal page without its query, and keeps campaign fields', async () => {
    await openWithPostHog('/golf/dashboard/roster?search=jordan%40example.test&utm_source=mail');
    expect(h.posthog.capture).toHaveBeenCalledWith('$pageview', { $current_url: `${ORIGIN}/golf/dashboard/roster?utm_source=mail` });
  });

  it('cleans the addresses posthog-js adds by itself, wherever they are in the event', async () => {
    await openWithPostHog('/golf/dashboard');
    const send = h.posthog.init.mock.calls[0]![1].before_send;
    const sent = send({
      uuid: '1',
      event: '$autocapture',
      properties: {
        $current_url: `${ORIGIN}/golf/dashboard?email=jordan@example.test#abc`,
        $referrer: `${ORIGIN}/golf/reset-password?token_hash=abc`,
        $session_entry_url: `${ORIGIN}/golf/join/ABC123`,
        $prev_pageview_pathname: '/golf/staff/join/tok_1',
        $elements: [{ tag_name: 'a', attr__href: '/golf/join/ABC123' }],
        $elements_chain: 'a:href="/golf/join/ABC123"nth-child="1"',
        $set_once: { $initial_current_url: `${ORIGIN}/golf/join/ABC123` },
        $initial_referrer: '$direct',
        distinct_id: 'u1',
      },
      $set_once: { $initial_current_url: `${ORIGIN}/golf/reset-password?token_hash=abc` },
    });
    expect(JSON.stringify(sent)).not.toMatch(SECRETS);
    expect(sent.properties).toMatchObject({ $current_url: `${ORIGIN}/golf/dashboard`, $initial_referrer: '$direct', distinct_id: 'u1' });
  });

  it('drops an event it makes after moving to a private link page', async () => {
    await openWithPostHog('/golf/dashboard');
    const send = h.posthog.init.mock.calls[0]![1].before_send;
    openPage('/golf/reset-password?token_hash=abc');
    expect(send({ uuid: '1', event: '$pageleave', properties: {} })).toBeNull();
  });
});

describe('Datadog', () => {
  it.each(PRIVATE_PAGES)('is not started on %s', async (path) => {
    await openWithDatadog(path);
    expect(h.rumInit).not.toHaveBeenCalled();
    expect(h.logsInit).not.toHaveBeenCalled();
  });

  async function rum() {
    await openWithDatadog('/golf/dashboard/roster');
    expect(h.rumInit).toHaveBeenCalledTimes(1);
    return { options: h.rumInit.mock.calls[0]![0], logs: h.logsInit.mock.calls[0]![0] };
  }

  it('does not record the words on what was pressed', async () => {
    const { options } = await rum();
    expect(options.enablePrivacyForActionName).toBe(true);
    const row = { type: 'action', action: { type: 'click', target: { name: 'Jordan Sample, Jr' } }, _dd: { action: { name_source: 'text_content' } } };
    options.beforeSend(row);
    expect(JSON.stringify(row)).not.toContain('Jordan');
  });

  it('keeps a name the button itself was given for Datadog', async () => {
    const { options } = await rum();
    const save = { type: 'action', action: { type: 'click', target: { name: 'save-round' } }, _dd: { action: { name_source: 'custom_attribute' } } };
    options.beforeSend(save);
    expect(save.action.target.name).toBe('save-round');
  });

  it('cleans every address in page views, requests, errors and logs', async () => {
    const { options, logs } = await rum();
    const event = {
      type: 'error',
      view: { url: `${ORIGIN}/golf/join/ABC123?x=abc`, referrer: `${ORIGIN}/golf/reset-password?token_hash=abc` },
      resource: { url: 'https://db.example.test/rest/v1/golf_players?email=eq.jordan@example.test' },
      error: { message: `Fetch error GET ${ORIGIN}/api/calendar/feeds/tok_1`, resource: { url: `${ORIGIN}/baseball/packet/tok_1` } },
    };
    const log = { message: `GET ${ORIGIN}/golf/reset-password?token_hash=abc failed`, view: { url: `${ORIGIN}/golf/join/ABC123` }, http: { url: `${ORIGIN}/x?y=abc` } };
    expect(options.beforeSend(event)).toBe(true);
    expect(logs.beforeSend(log)).toBe(true);
    expect(JSON.stringify([event, log])).not.toMatch(SECRETS);
    expect(event.resource.url).toBe('https://db.example.test/rest/v1/golf_players');
    expect(log.message).toBe(`GET ${ORIGIN}/golf/reset-password failed`);
  });
});

describe('Datadog, already running when a private link page opens', () => {
  it('drops everything but the page view, which Datadog always sends, and cleans that', async () => {
    await openWithDatadog('/golf/dashboard');
    const { beforeSend } = h.rumInit.mock.calls[0]![0];
    openPage('/golf/join/ABC123');
    expect(beforeSend({ type: 'resource', resource: { url: `${ORIGIN}/x` } })).toBe(false);
    const view = { type: 'view', view: { url: `${ORIGIN}/golf/join/ABC123` } };
    expect(beforeSend(view)).toBe(true);
    expect(view.view.url).toBe(`${ORIGIN}/golf/join/[code]`);
  });
});

describe('Vercel page counts and speed', () => {
  it('sends nothing from a private link page and no query from the rest', async () => {
    openPage('/golf/dashboard?email=jordan@example.test');
    const { VercelAnalyticsProvider } = await import('../VercelAnalyticsProvider');
    render(<VercelAnalyticsProvider />);
    await vi.waitFor(() => expect(h.vercel.analytics).toBeTypeOf('function'));
    for (const send of [h.vercel.analytics!, h.vercel.speed!]) {
      expect(send({ type: 'pageview', url: `${ORIGIN}/golf/dashboard?email=jordan@example.test` })).toEqual({ type: 'pageview', url: `${ORIGIN}/golf/dashboard` });
      expect(send({ type: 'pageview', url: `${ORIGIN}/golf/join/ABC123` })).toBeNull();
    }
  });
});
