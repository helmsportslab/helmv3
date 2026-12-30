// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Report a problem (CH-1912): what goes to Sentry. Players may be minors, so the payload carries the person's own words
 * (emails masked, capped), the screen and their last steps, and never a name, an email or a contact field.
 */
type Listener = (event: { event_id?: string }, response?: { statusCode?: number }) => void;

const sentry = vi.hoisted(() => {
  const state = {
    listeners: [] as Array<(event: { event_id?: string }, response?: { statusCode?: number }) => void>,
    contexts: {} as Record<string, unknown>,
    processors: [] as Array<(event: Record<string, unknown>) => unknown>,
    status: 200 as number | undefined,
    answer: true,
    client: true,
  };
  const client = {
    on: (hook: string, cb: Listener) => {
      if (hook !== 'afterSendEvent') return () => undefined;
      state.listeners.push(cb);
      return () => {
        state.listeners = state.listeners.filter((l) => l !== cb);
      };
    },
  };
  const captureFeedback = vi.fn((_params: unknown, _hint: unknown, _scope: unknown) => {
    const id = 'f'.repeat(32);
    if (state.answer) queueMicrotask(() => state.listeners.forEach((l) => l({ event_id: id }, { statusCode: state.status })));
    return id;
  });
  return { state, client, captureFeedback };
});

vi.mock('@sentry/nextjs', () => ({
  getClient: () => (sentry.state.client ? sentry.client : undefined),
  withScope: (cb: (scope: unknown) => void) =>
    cb({
      setContext: (key: string, value: unknown) => {
        sentry.state.contexts[key] = value;
      },
      addEventProcessor: (fn: (event: Record<string, unknown>) => unknown) => {
        sentry.state.processors.push(fn);
      },
    }),
  captureFeedback: sentry.captureFeedback,
}));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => false }));

import { noteSignalTrail, resetSignalsForTests } from '../signal';
import { REPORT_MAX, firstDelivered, reportMessage, reportTags, scrubReportEvent, sendProblemReport } from '../report-problem';

const place = { role: 'player' as const, pathname: '/golf/dashboard/rounds', search: '' };

beforeEach(() => {
  resetSignalsForTests();
  sentry.captureFeedback.mockClear();
  sentry.state.listeners = [];
  sentry.state.contexts = {};
  sentry.state.processors = [];
  sentry.state.status = 200;
  sentry.state.answer = true;
  sentry.state.client = true;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('sendProblemReport', () => {
  it('sends the words as feedback with the Clubhouse tags and the trail, and no name or email', async () => {
    for (let i = 1; i <= 15; i += 1) noteSignalTrail(`step ${i}`);
    await expect(sendProblemReport('  The 7th hole shows a 9, I made a 5  ', place)).resolves.toBe(true);

    expect(sentry.captureFeedback).toHaveBeenCalledTimes(1);
    const [params, hint] = sentry.captureFeedback.mock.calls[0]!;
    const sent = params as Record<string, unknown>;
    expect(sent.message).toBe('The 7th hole shows a 9, I made a 5');
    expect(sent).not.toHaveProperty('name');
    expect(sent).not.toHaveProperty('email');
    expect(sent.url).toBe('/golf/dashboard/rounds');
    expect(hint).toEqual({ includeReplay: true });
    const tags = sent.tags as Record<string, string>;
    expect(tags).toMatchObject({ ui: 'clubhouse', role: 'player', surface: 'shell.report' });
    expect(tags.page).toMatch(/^P\d{3}$/);
    expect(tags.page).toBe(reportTags(place).page);
    expect(Object.values(tags).join(' ')).not.toMatch(/@/);

    const trail = sentry.state.contexts.clubhouse_trail as { steps: string[]; count: number };
    expect(trail.count).toBe(12);
    expect(trail.steps).toEqual(Array.from({ length: 12 }, (_, i) => `step ${i + 4}`));
  });

  it('carries the screen’s route key when the address names one', () => {
    const tags = reportTags({ role: 'coach', pathname: '/golf/dashboard/roster', search: '' });
    expect(tags).toMatchObject({ ui: 'clubhouse', role: 'coach' });
    expect(tags.route).toEqual(expect.any(String));
  });

  it('masks every email in the words and caps them at 2000 characters after masking', async () => {
    expect(reportMessage('Coach said email nick@example.com about it')).toBe('Coach said email n***@example.com about it');
    const long = `a@b.co ${'x'.repeat(3000)}`;
    const message = reportMessage(long);
    expect(message.length).toBe(REPORT_MAX);
    expect(message.startsWith('a***@b.co ')).toBe(true);

    await sendProblemReport(`Write to me at kid.player@school.edu ${'y'.repeat(2500)}`, place);
    const sent = sentry.captureFeedback.mock.calls[0]![0] as { message: string };
    expect(sent.message).not.toContain('kid.player@');
    expect(sent.message).toContain('k***@school.edu');
    expect(sent.message.length).toBe(REPORT_MAX);
  });

  it('masks emails in the trail it sends', async () => {
    noteSignalTrail('settings email jo@team.edu');
    await sendProblemReport('it broke', place);
    const trail = sentry.state.contexts.clubhouse_trail as { steps: string[] };
    expect(trail.steps.join(' ')).not.toContain('jo@team.edu');
    expect(trail.steps.join(' ')).toContain('j***@team.edu');
  });

  it('strips the person from the event before it leaves: only the opaque id, no name, email or query', async () => {
    await sendProblemReport('it broke', place);
    expect(sentry.state.processors).toHaveLength(1);
    const event = {
      type: 'feedback',
      user: { id: 'u-1', email: 'kid@school.edu', username: 'kiddo', ip_address: '1.2.3.4', name: 'Kid' },
      request: { url: 'https://golfhelm.test/golf/dashboard/rounds?token=abc#x', query_string: 'token=abc', cookies: { a: 'b' } },
      contexts: { feedback: { message: 'mail me at kid@school.edu', name: 'Kid', contact_email: 'kid@school.edu', url: 'https://golfhelm.test/x?y=1' } },
    };
    const out = sentry.state.processors[0]!(event) as typeof event;
    expect(out.user).toEqual({ id: 'u-1' });
    expect(out.request.url).toBe('https://golfhelm.test/golf/dashboard/rounds');
    expect(out.request).not.toHaveProperty('query_string');
    expect(out.request).not.toHaveProperty('cookies');
    expect(out.contexts.feedback).not.toHaveProperty('name');
    expect(out.contexts.feedback).not.toHaveProperty('contact_email');
    expect(out.contexts.feedback.url).toBe('https://golfhelm.test/x');
    expect(out.contexts.feedback.message).toBe('mail me at k***@school.edu');
    expect(JSON.stringify(out)).not.toContain('kid@school.edu');
  });

  it('drops a user with no id', () => {
    const out = scrubReportEvent({ type: 'feedback', user: { email: 'a@b.co' } } as never) as { user?: unknown };
    expect(out.user).toBeUndefined();
  });

  it('resolves false when Sentry refuses it, so the sheet keeps the words', async () => {
    sentry.state.status = 500;
    await expect(sendProblemReport('it broke', place)).resolves.toBe(false);
  });

  it('resolves false when Sentry never answers in time', async () => {
    vi.useFakeTimers();
    sentry.state.answer = false;
    const pending = sendProblemReport('it broke', place, 1000);
    await vi.advanceTimersByTimeAsync(1001);
    await expect(pending).resolves.toBe(false);
    expect(sentry.state.listeners).toHaveLength(0);
  });

  it('resolves false, never throws, with no Sentry client, an empty report or a capture that throws', async () => {
    sentry.state.client = false;
    await expect(sendProblemReport('it broke', place)).resolves.toBe(false);
    sentry.state.client = true;
    await expect(sendProblemReport('   ', place)).resolves.toBe(false);
    sentry.captureFeedback.mockImplementationOnce(() => {
      throw new Error('sdk gone');
    });
    await expect(sendProblemReport('it broke', place)).resolves.toBe(false);
  });
});

describe('firstDelivered', () => {
  const never = () => new Promise<boolean>(() => undefined);
  afterEach(() => {
    vi.useRealTimers();
  });

  it('is true as soon as one send lands, without waiting on one still going', async () => {
    await expect(firstDelivered([never(), Promise.resolve(true)])).resolves.toBe(true);
    await expect(firstDelivered([Promise.resolve(false), Promise.resolve(true)])).resolves.toBe(true);
  });

  it('is false once every send has failed, a throw counting as failed', async () => {
    await expect(firstDelivered([Promise.resolve(false), Promise.reject(new Error('network'))])).resolves.toBe(false);
    await expect(firstDelivered([])).resolves.toBe(false);
  });

  it('gives up after the wait when nothing lands, even with a send still hanging', async () => {
    vi.useFakeTimers();
    let settled: boolean | undefined;
    void firstDelivered([never(), Promise.resolve(false)], 12_000).then((ok) => {
      settled = ok;
    });
    await vi.advanceTimersByTimeAsync(11_999);
    expect(settled).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    expect(settled).toBe(false);
  });
});
