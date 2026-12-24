// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * ALL-C11: the session recorder is fetched after the page is up, on the website only. It used to be in every page's first
 * files, the iPhone app's too, where it never records.
 */
const { init, addIntegration, replayIntegration } = vi.hoisted(() => ({
  init: vi.fn(),
  addIntegration: vi.fn(),
  replayIntegration: vi.fn((options: object) => ({ name: 'Replay', options })),
}));
const nativeApp = vi.hoisted(() => ({ value: false }));
vi.mock('@sentry/nextjs', () => {
  const part = (name: string) => () => ({ name });
  return {
    init,
    addIntegration,
    replayIntegration,
    dedupeIntegration: part('Dedupe'),
    browserTracingIntegration: part('BrowserTracing'),
    browserProfilingIntegration: part('BrowserProfiling'),
    browserSessionIntegration: part('BrowserSession'),
    httpClientIntegration: part('HttpClient'),
    reportingObserverIntegration: part('ReportingObserver'),
    consoleLoggingIntegration: part('ConsoleLogging'),
    captureConsoleIntegration: part('CaptureConsole'),
    thirdPartyErrorFilterIntegration: part('ThirdPartyErrorsFilter'),
    feedbackIntegration: part('Feedback'),
    captureRouterTransitionStart: vi.fn(),
    getClient: () => undefined,
  };
});
vi.mock('@supabase/supabase-js/tracing', () => ({}));
vi.mock('@/lib/observability/native-app-ua', async (orig) => ({ ...(await orig<object>()), isNativeAppBrowser: () => nativeApp.value }));

let readyState: DocumentReadyState = 'loading';
beforeEach(() => {
  vi.resetModules();
  vi.useFakeTimers();
  readyState = 'loading';
  nativeApp.value = false;
  Object.defineProperty(document, 'readyState', { configurable: true, get: () => readyState });
});
afterEach(() => {
  vi.useRealTimers();
  vi.clearAllMocks();
});

const pageLoads = async () => {
  readyState = 'complete';
  window.dispatchEvent(new Event('load'));
  await vi.advanceTimersByTimeAsync(5000);
  await vi.dynamicImportSettled();
};

describe('the session recorder', () => {
  it('is not among the parts Sentry starts with, and is added once the page has loaded', async () => {
    await import('@/instrumentation-client');
    const names = (init.mock.calls[0]![0] as { integrations: { name: string }[] }).integrations.map((i) => i.name);
    expect(names).toContain('BrowserTracing');
    expect(names).not.toContain('Replay');
    await vi.advanceTimersByTimeAsync(5000);
    expect(replayIntegration).not.toHaveBeenCalled();
    await pageLoads();
    expect(addIntegration).toHaveBeenCalledTimes(1);
    expect(replayIntegration).toHaveBeenCalledWith({ maskAllText: true, maskAllInputs: true, blockAllMedia: false, mask: ['[data-sentry-mask]'] });
  });

  it('is never fetched in the iPhone app', async () => {
    nativeApp.value = true;
    await import('@/instrumentation-client');
    await pageLoads();
    expect(replayIntegration).not.toHaveBeenCalled();
    expect(addIntegration).not.toHaveBeenCalled();
  });

  it('no file that loads with the page names it, which alone would bring its code in', () => {
    for (const file of ['src/instrumentation-client.ts', 'src/clubhouse/lib/signal.ts', 'src/lib/error-logging.ts', 'src/lib/observability/record-once-page-is-up.ts']) {
      const code = readFileSync(file, 'utf8').replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      expect(code, file).not.toMatch(/replayIntegration|getReplay\b|from '\.\/replay-recorder'/);
    }
  });
});
