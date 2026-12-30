// @vitest-environment jsdom
import { renderHook } from '@testing-library/react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * CH-1955 end to end: an error a Clubhouse page didn't catch goes through the real window handlers, the shell's
 * reporter and the real signal queue. On Dec 1, 2026 a coach's Recruiting page threw from a keydown listener: the
 * handlers wrote the error, but the Bridge session read as clean (failure count 0), because nothing told the queue.
 */

const sentry = vi.hoisted(() => ({
  captureException: vi.fn(),
  withScope: vi.fn((run: (scope: unknown) => void) => run({ setLevel: vi.fn(), setContext: vi.fn(), setTag: vi.fn(), setExtra: vi.fn() })),
  getClient: () => undefined,
}));
vi.mock('@sentry/nextjs', () => sentry);
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => false }));
vi.mock('next/web-vitals', () => ({ useReportWebVitals: vi.fn() }));

import { setupGlobalErrorHandlers } from '@/lib/error-logging';
import { flushSignals, resetSignalsForTests, SIGNAL_ENDPOINT } from '../../lib/signal';
import { useChSignals } from '../use-signals';

const TEAM = '66666666-7777-4888-9999-000000000000';
let fetchMock: ReturnType<typeof vi.fn>;
let beacon: ReturnType<typeof vi.fn>;

/** The rows the window handlers wrote (/api/log-error). */
function rows(): Array<{ message: string; severity: string; context: Record<string, unknown> }> {
  return fetchMock.mock.calls
    .filter(([url]) => url === '/api/log-error')
    .map(([, init]) => JSON.parse((init as { body: string }).body) as { message: string; severity: string; context: Record<string, unknown> });
}

/** The failure envelopes the queue sent, after a flush. */
function crashes(): Array<Record<string, unknown>> {
  flushSignals();
  return beacon.mock.calls
    .filter(([url]) => url === SIGNAL_ENDPOINT)
    .flatMap(([, blob]) => (JSON.parse((blob as { text: string }).text) as { signals: Array<Record<string, unknown>> }).signals)
    .filter((s) => s.kind === 'crash');
}

function throwUncaught(error: Error): void {
  window.dispatchEvent(new ErrorEvent('error', { error, message: error.message }));
}

function rejectUnhandled(reason: unknown): void {
  const event = new Event('unhandledrejection');
  Object.defineProperty(event, 'reason', { value: reason });
  window.dispatchEvent(event);
}

const onRecruiting = () => renderHook(() => useChSignals({ enabled: true, role: 'coach', teamId: TEAM, pathname: '/golf/dashboard/recruiting', search: '' }));

describe('an error a Clubhouse page did not catch (CH-1955)', () => {
  beforeAll(() => {
    setupGlobalErrorHandlers();
  });

  beforeEach(() => {
    resetSignalsForTests();
    sessionStorage.clear();
    fetchMock = vi.fn().mockResolvedValue({ ok: true });
    vi.stubGlobal('fetch', fetchMock);
    // jsdom's Blob can't be read synchronously: keep the text it was made from.
    vi.stubGlobal(
      'Blob',
      class {
        text: string;
        constructor(parts: string[]) {
          this.text = parts.join('');
        }
      },
    );
    beacon = vi.fn(() => true);
    Object.defineProperty(navigator, 'sendBeacon', { value: beacon, configurable: true });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('counts as a failure of the session, and the row the handlers write carries that signal', () => {
    onRecruiting();
    throwUncaught(new TypeError("Cannot read properties of undefined (reading 'toLowerCase')"));

    const [crash] = crashes();
    expect(crash).toMatchObject({
      kind: 'crash',
      code: 'CH-1955',
      page: 'P014',
      reported: true,
      message: "Cannot read properties of undefined (reading 'toLowerCase')",
    });
    expect(rows()).toEqual([
      expect.objectContaining({
        severity: 'high',
        context: expect.objectContaining({
          component: 'GlobalErrorHandler',
          chSignal: { sessionId: crash!.sessionId, seq: crash!.seq, page: 'P014', code: 'CH-1955' },
        }),
      }),
    ]);
  });

  it('counts a promise nobody caught the same way', () => {
    onRecruiting();
    rejectUnhandled(new Error('Could not load the recruit board'));
    expect(crashes()).toEqual([expect.objectContaining({ code: 'CH-1955', message: 'Could not load the recruit board', reported: true })]);
    expect(rows()[0]!.context.chSignal).toMatchObject({ code: 'CH-1955' });
  });

  it('does not count what is written as a warning: a dropped request recovers by itself', () => {
    onRecruiting();
    rejectUnhandled(new TypeError('Failed to fetch'));
    expect(rows()).toEqual([expect.objectContaining({ message: 'Failed to fetch', severity: 'medium' })]);
    expect(rows()[0]!.context).not.toHaveProperty('chSignal');
    expect(crashes()).toEqual([]);
  });

  it('does not count browser noise the handlers do not write', () => {
    onRecruiting();
    throwUncaught(new Error('ResizeObserver loop completed with undelivered notifications.'));
    expect(rows()).toEqual([]);
    expect(crashes()).toEqual([]);
  });

  it('counts nothing once the shell is gone or while signals are off: the error is written as before', () => {
    onRecruiting().unmount();
    throwUncaught(new Error('Thrown after the shell left'));
    renderHook(() => useChSignals({ enabled: false, role: 'coach', teamId: TEAM, pathname: '/golf/dashboard/recruiting', search: '' }));
    throwUncaught(new Error('Thrown with signals off'));
    expect(rows().map((r) => r.message)).toEqual(['Thrown after the shell left', 'Thrown with signals off']);
    for (const row of rows()) expect(row.context).not.toHaveProperty('chSignal');
    expect(crashes()).toEqual([]);
  });
});
