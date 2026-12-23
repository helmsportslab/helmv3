// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** settings-11: the browser's Sentry is really wired to "Share how I use the app" (lib/observability/sentry-usage-gate.ts). */
const initMock = vi.fn();
const sent: unknown[] = [];
vi.mock('@sentry/nextjs', () => ({
  init: initMock,
  getReplay: () => undefined,
  makeFetchTransport: () => ({ send: async (e: unknown) => (sent.push(e), { statusCode: 200 }), flush: async () => true }),
  dedupeIntegration: () => ({ name: 'Dedupe' }),
  replayIntegration: () => ({ name: 'Replay' }),
  browserTracingIntegration: () => ({ name: 'BrowserTracing' }),
  browserProfilingIntegration: () => ({ name: 'BrowserProfiling' }),
  browserSessionIntegration: () => ({ name: 'BrowserSession' }),
  httpClientIntegration: () => ({ name: 'HttpClient' }),
  reportingObserverIntegration: () => ({ name: 'ReportingObserver' }),
  consoleLoggingIntegration: () => ({ name: 'ConsoleLogging' }),
  captureConsoleIntegration: () => ({ name: 'CaptureConsole' }),
  thirdPartyErrorFilterIntegration: () => ({ name: 'ThirdPartyErrorsFilter' }),
  feedbackIntegration: () => ({ name: 'Feedback' }),
  captureRouterTransitionStart: vi.fn(),
}));
vi.mock('@supabase/supabase-js/tracing', () => ({}));

beforeEach(() => vi.stubEnv('NODE_ENV', 'production'));
afterEach(() => vi.unstubAllEnvs());

it('starts by recording no visit, keeps the minute before a crash, and sends an error but no page timing', async () => {
  await import('@/instrumentation-client');
  const options = initMock.mock.calls.at(-1)![0];
  expect(options.replaysSessionSampleRate).toBe(0);
  expect(options.replaysOnErrorSampleRate).toBe(1);

  const transport = options.transport({});
  await transport.send([{}, [[{ type: 'transaction' }, {}]]]);
  expect(sent).toEqual([]);
  const crash = [{}, [[{ type: 'event' }, {}]]];
  await transport.send(crash);
  expect(sent).toEqual([crash]);
});
