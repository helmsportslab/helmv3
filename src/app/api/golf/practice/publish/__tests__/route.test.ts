import { beforeEach, describe, expect, it, vi } from 'vitest';

const publish = vi.fn();
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: (...a: unknown[]) => publish(...a) }));
vi.mock('@/lib/server-error-logger', () => ({ logServerError: vi.fn(async () => undefined) }));

import { POST } from '../route';

const PLAN = '11111111-1111-4111-8111-111111111111';
const post = (body: unknown, headers: Record<string, string> = {}) =>
  POST(new Request('http://x/api/golf/practice/publish', { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) }) as never);

beforeEach(() => {
  publish.mockReset();
});

describe('POST /api/golf/practice/publish', () => {
  it('publishes through the same action the page uses, with only the three fields it takes', async () => {
    publish.mockResolvedValue({ success: true, version: 6, recipients: 2 });
    const res = await post({ planId: PLAN, expectedVersion: 5, notify: 'now', extra: 'x' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true, version: 6, recipients: 2 });
    expect(publish).toHaveBeenCalledWith({ planId: PLAN, expectedVersion: 5, notify: 'now' });
  });

  it.each([
    ['not JSON', '{'],
    ['no plan', { expectedVersion: 5, notify: 'now' }],
    ['a plan id that is not one', { planId: 'plan', expectedVersion: 5, notify: 'now' }],
    ['no version', { planId: PLAN, notify: 'now' }],
    ['a notify the page never sends', { planId: PLAN, expectedVersion: 5, notify: 'defer' }],
  ])('refuses %s and publishes nothing', async (_name, body) => {
    expect((await post(body)).status).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });

  it('refuses a post from another site', async () => {
    expect((await post({ planId: PLAN, expectedVersion: 5, notify: 'now' }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    expect(publish).not.toHaveBeenCalled();
  });

  it('answers in words the page can show when the publish throws', async () => {
    publish.mockRejectedValue(new Error('down'));
    const res = await post({ planId: PLAN, expectedVersion: 5, notify: 'now' });
    expect(res.status).toBe(500);
    expect((await res.json()).success).toBe(false);
  });
});
