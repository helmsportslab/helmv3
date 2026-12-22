import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coach } from '../../../crm-config';
import { pickedCoaches, sortOut } from '../recipients';
import { logGmailSend, sendFromHelm } from '../send-mail';

const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: `Coach ${id}`, email: `${id}@x.edu`, school: 'S', is_primary_contact: true, ...over }) as Coach;
const many = (n: number) => Array.from({ length: n }, (_, i) => coach(String(i)));
const reply = (status: number, body: object) => new Response(JSON.stringify(body), { status });
const post = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const sentTo = (call: number) => (JSON.parse(String(post.mock.calls[call]![1].body)) as { recipients: Array<{ id: string }> }).recipients;
const message = { subject: ' Hello ', body: 'Hi' };

beforeEach(() => { vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 }); post.mockReset(); vi.stubGlobal('fetch', post); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('who gets it', () => {
  it('treats a list of addresses as the whole selection, matched by id and then address', () => {
    const list = [coach('a'), coach('b'), coach('c')];
    expect(pickedCoaches(list, [{ email: 'x', coach_id: 'a' }, { email: 'B@x.edu' }, { email: 'new@y.edu', name: 'New' }]).map((c) => c.id)).toEqual(['a', 'b', 'adhoc:new@y.edu']);
    expect(pickedCoaches(list, [])).toHaveLength(3);
  });
  it('gives each person left out one reason', () => {
    const out = sortOut([coach('ok'), coach('none', { email: null }), coach('stop'), coach('assistant', { is_primary_contact: false })], { mainOnly: true, blocked: (c) => c.id === 'stop' });
    expect([out.to, out.noEmail, out.blocked, out.notMain].map((l) => l.map((c) => c.id))).toEqual([['ok'], ['none'], ['stop'], ['assistant']]);
  });
});

describe('sendFromHelm', () => {
  const options = { message, templateId: null, format: 'plain' as const };

  it('sends a hundred at a time, and a coach with their own version alone', async () => {
    post.mockImplementation(async (_url, init) => { const n = JSON.parse(String(init.body)).recipients.length; return reply(200, { sent: n, details: [] }); });
    const progress = vi.fn();
    const report = await sendFromHelm({ ...options, coaches: many(151), own: new Map([['7', { subject: 'For you', body: 'Hi 7' }]]) }, progress);
    expect(post.mock.calls.map((_, i) => sentTo(i).length)).toEqual([1, 100, 50]);
    expect(sentTo(0)[0]!.id).toBe('7');
    expect(report).toMatchObject({ sent: 151, failed: 0, problem: null });
    expect(progress).toHaveBeenLastCalledWith(151);
  });

  it.each([401, 403, 429])('stops at %i, because the rest would be refused too', async (status) => {
    post.mockResolvedValueOnce(reply(200, { sent: 100 })).mockResolvedValue(reply(status, {}));
    const report = await sendFromHelm({ ...options, coaches: many(300), own: new Map() }, vi.fn());
    expect(post).toHaveBeenCalledTimes(2);
    expect(report.sent).toBe(100);
    expect(report.problem).toBeTruthy();
  });

  it('leaves out and names someone who is not in the CRM, instead of losing the whole hundred', async () => {
    post.mockResolvedValue(reply(200, { sent: 1, details: [] }));
    const report = await sendFromHelm({ ...options, coaches: pickedCoaches([coach('a')], [{ email: 'a@x.edu' }, { email: 'new@y.edu', name: 'New' }]), own: new Map() }, vi.fn());
    expect(sentTo(0).map((r) => r.id)).toEqual(['a']);
    expect(report).toMatchObject({ sent: 1, skipped: 1, failed: 0, details: [{ name: 'New', email: 'new@y.edu', status: 'skipped', reason: 'Not in the CRM. Add them first.' }] });
  });

  it('adds up the ones that went but were not written down', async () => {
    post.mockResolvedValueOnce(reply(200, { sent: 100, unlogged: 2 })).mockResolvedValue(reply(200, { sent: 50, unlogged: 1 }));
    expect(await sendFromHelm({ ...options, coaches: many(150), own: new Map() }, vi.fn())).toMatchObject({ sent: 150, unlogged: 3 });
  });

  it('carries on past one bad batch and counts it as failed', async () => {
    post.mockRejectedValueOnce(new Error('offline')).mockResolvedValue(reply(200, { sent: 100 }));
    const report = await sendFromHelm({ ...options, coaches: many(200), own: new Map() }, vi.fn());
    expect(report).toMatchObject({ sent: 100, failed: 100, problem: 'The connection dropped for some of them.' });
  });
});

describe('sending from Gmail', () => {
  it('says how many it could not mark as emailed', async () => {
    post.mockResolvedValueOnce(reply(200, { logged: 98, failed: ['1@x.edu', '2@x.edu'] })).mockResolvedValueOnce(reply(500, {}));
    await expect(logGmailSend(many(130), '')).rejects.toThrow('32 of 130 weren’t marked as emailed.');
  });
});
