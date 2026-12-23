import { describe, expect, it } from 'vitest';
import { buildClientSentryOptions, type ClientSentryOptionsEnv } from '@/lib/sentry-client-options';
import { isNativeAppUserAgent, NATIVE_APP_UA_MARKER } from '../native-app-ua';

import { datadogReplaySampleRate } from '@/lib/datadog';

/**
 * No session replay in the iOS app (App Store 5.1.2): its screens carry team messages and player data. The app is told
 * apart by the marker its web view appends to the user agent (capacitor.config.ts), the one src/proxy.ts keys on.
 */

const PROD_ENV: ClientSentryOptionsEnv = { NODE_ENV: 'production', VERCEL: '1', VERCEL_ENV: 'production' };
const IOS_APP_UA = `Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 ${NATIVE_APP_UA_MARKER}`;
const SAFARI_UA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1';

describe('the iOS app’s user agent', () => {
  it('is the app’s web view only with the marker capacitor.config.ts appends', () => {
    expect(isNativeAppUserAgent(IOS_APP_UA)).toBe(true);
    expect(isNativeAppUserAgent(SAFARI_UA)).toBe(false);
    expect(isNativeAppUserAgent(undefined)).toBe(false);
  });

  it('is the marker the proxy and capacitor.config.ts use', async () => {
    const { readFileSync } = await import('node:fs');
    expect(readFileSync('capacitor.config.ts', 'utf8')).toContain(`appendUserAgent: '${NATIVE_APP_UA_MARKER}'`);
    expect(readFileSync('src/proxy.ts', 'utf8')).toContain(`NATIVE_UA_MARKER = '${NATIVE_APP_UA_MARKER}'`);
  });
});

describe('Sentry session replay', () => {
  it('records nothing in the iOS app, neither sampled sessions nor sessions with an error', () => {
    const options = buildClientSentryOptions({ ...PROD_ENV, NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE: '0.9' }, 'golfhelm.app', { nativeApp: true });
    expect(options.replaysSessionSampleRate).toBe(0);
    expect(options.replaysOnErrorSampleRate).toBe(0);
  });

  it('is unchanged on the web', () => {
    const options = buildClientSentryOptions(PROD_ENV, 'golfhelm.app', { nativeApp: false });
    expect(options.replaysSessionSampleRate).toBe(0.1);
    expect(options.replaysOnErrorSampleRate).toBe(1.0);
  });

  it('the recorder is not loaded in the app at all', async () => {
    const { readFileSync } = await import('node:fs');
    // instrumentation-client-recorder.test.ts runs it: the app never fetches the recorder.
    expect(readFileSync('src/instrumentation-client.ts', 'utf8')).toMatch(/!isDev && !nativeAppShell\) recordOncePageIsUp\(recordings\.arrived\)/);
  });
});

describe('Datadog session replay', () => {
  it('records no session in the iOS app and keeps the web’s 20%', () => {
    expect(datadogReplaySampleRate(true)).toBe(0);
    expect(datadogReplaySampleRate(false)).toBe(20);
  });
});
