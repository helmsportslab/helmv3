// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  __resetShellBridgeForTests,
  addEventToCalendar,
  CALENDAR_SHEET_TIMEOUT_MS,
  clearShellForSignOut,
  hasShellCapability,
  keepAwakeWhileScoring,
  setAppBadge,
  setQuickActions,
  shellBridge,
} from '../helm-shell';
import { hasNativeCapability } from '../capabilities';

/**
 * The shell bridge, the page's side (native premium pass, 2026-12-16). A fake `helmBridge` handler stands in for
 * GolfBridgeViewController.swift: it reads each request envelope and answers through `window.__helmBridge.receive`, as
 * native does. Old binaries have no handler or don't announce a capability: then nothing is posted and nothing throws.
 */

type Req = { v: number; kind: string; id: string; method: string; params: Record<string, unknown> };
type W = Window & {
  webkit?: { messageHandlers?: Record<string, { postMessage(body: unknown): void } | undefined> };
  __helmNative?: { bridge?: number; caps?: readonly string[] };
  __helmBridge?: { receive(raw: string): void };
};
const w = window as W;

let sent: Req[] = [];
let answer: (req: Req) => { ok: true; result: unknown } | { ok: false; error: { code: string; message: string } } | null;

function install(caps: string[], { handler = true } = {}) {
  w.__helmNative = { bridge: 1, caps };
  if (handler) {
    w.webkit = {
      messageHandlers: {
        helmBridge: {
          postMessage(body: unknown) {
            const req = JSON.parse(body as string) as Req;
            sent.push(req);
            const a = answer(req);
            if (a) queueMicrotask(() => w.__helmBridge?.receive(JSON.stringify({ v: 1, kind: 'response', id: req.id, ...a })));
          },
        },
      },
    };
  }
}

const ALL = ['badgeV1', 'quickActionsV1', 'keepAwakeV1', 'appIntentsV1', 'webcalV1', 'handoffV1', 'calendarEventV1'];

beforeEach(() => {
  sent = [];
  answer = () => ({ ok: true, result: null });
  __resetShellBridgeForTests();
});

afterEach(() => {
  delete w.webkit;
  delete w.__helmNative;
  delete w.__helmBridge;
  vi.useRealTimers();
});

describe('capabilities: announced by the installed binary, true exactly where the Swift is', () => {
  it('none on the web, and none on a build with no helmBridge handler even if something set the list', async () => {
    expect(hasShellCapability('badgeV1')).toBe(false);
    install(ALL, { handler: false });
    expect(hasShellCapability('badgeV1')).toBe(false);
    expect(await setAppBadge(3)).toBe(false);
    expect(shellBridge()).toBeNull();
  });

  it('a build answers what it announces; capabilities.ts reads the same probe', async () => {
    install(['badgeV1', 'quickActionsV1']);
    expect(hasShellCapability('badgeV1')).toBe(true);
    expect(hasShellCapability('calendarEventV1')).toBe(false);
    expect(await hasNativeCapability('quickActionsV1')).toBe(true);
    expect(await hasNativeCapability('keepAwakeV1')).toBe(false);
  });

  it('a capability the build doesn’t announce posts nothing', async () => {
    install(['badgeV1']);
    expect(await setQuickActions([{ title: 'Calendar', route: '/golf/dashboard/calendar' }])).toBe(false);
    expect(await keepAwakeWhileScoring(true)).toBeNull();
    expect(await addEventToCalendar({ title: 'x', allDay: false, start: '2026-12-05T15:00:00Z' })).toBeNull();
    expect(sent).toEqual([]);
  });
});

describe('requests: contract v1 envelopes through helmBridge, answers through __helmBridge.receive', () => {
  it('the badge: a whole count from 0 to 9999', async () => {
    install(ALL);
    expect(await setAppBadge(3.7)).toBe(true);
    await setAppBadge(-2);
    await setAppBadge(Number.NaN);
    await setAppBadge(123_456);
    expect(sent.map((r) => [r.v, r.kind, r.method, r.params.count])).toEqual([
      [1, 'request', 'badge.set', 3],
      [1, 'request', 'badge.set', 0],
      [1, 'request', 'badge.set', 0],
      [1, 'request', 'badge.set', 9999],
    ]);
    expect(new Set(sent.map((r) => r.id)).size).toBe(4);
  });

  it('quick actions: at most four go to native', async () => {
    install(ALL);
    answer = (req) => ({ ok: true, result: { count: (req.params.items as unknown[]).length } });
    const items = ['a', 'b', 'c', 'd', 'e'].map((t) => ({ title: t, route: `/golf/dashboard/${t}` }));
    expect(await setQuickActions(items)).toBe(true);
    expect((sent[0]!.params.items as unknown[]).length).toBe(4);
  });

  it('keep awake: no argument reads it, a boolean sets it; the answer is the setting now', async () => {
    install(ALL);
    let stored = true;
    answer = (req) => {
      if (typeof req.params.enabled === 'boolean') stored = req.params.enabled;
      return { ok: true, result: { enabled: stored } };
    };
    expect(await keepAwakeWhileScoring()).toBe(true);
    expect(sent[0]!.params).toEqual({});
    expect(await keepAwakeWhileScoring(false)).toBe(false);
    expect(sent[1]!.params).toEqual({ enabled: false });
  });

  it('a refused request reads as nothing done, never a throw', async () => {
    install(ALL);
    answer = () => ({ ok: false, error: { code: 'unsupported', message: 'no' } });
    expect(await setAppBadge(1)).toBe(false);
    expect(await keepAwakeWhileScoring(true)).toBeNull();
  });

  it('a stray or foreign answer is ignored; only the request’s own id settles it', async () => {
    install(ALL);
    answer = () => null;
    const p = keepAwakeWhileScoring();
    w.__helmBridge!.receive('not json');
    w.__helmBridge!.receive(JSON.stringify({ v: 2, kind: 'response', id: sent[0]!.id, ok: true, result: { enabled: false } }));
    w.__helmBridge!.receive(JSON.stringify({ v: 1, kind: 'response', id: 'w999', ok: true, result: { enabled: false } }));
    w.__helmBridge!.receive(JSON.stringify({ v: 1, kind: 'response', id: sent[0]!.id, ok: true, result: { enabled: true } }));
    expect(await p).toBe(true);
  });

  it('sign-out clears the quick actions and the badge', async () => {
    install(ALL);
    await clearShellForSignOut();
    expect(sent.map((r) => [r.method, r.params])).toEqual([
      ['quickActions.set', { items: [] }],
      ['badge.set', { count: 0 }],
    ]);
  });

  it('sign-out on the web does nothing and resolves', async () => {
    await expect(clearShellForSignOut()).resolves.toBeUndefined();
    expect(sent).toEqual([]);
  });
});

describe('Add to Calendar: iOS’s New Event sheet', () => {
  const draft = { title: 'Qualifier, round 1', location: 'Stonewall Links', allDay: false as const, start: '2026-12-05T15:00:00.000Z', end: '2026-12-05T20:00:00.000Z' };

  it('saved and cancelled are the person’s answers; a refusal is a failure', async () => {
    install(ALL);
    answer = () => ({ ok: true, result: { saved: true } });
    expect(await addEventToCalendar(draft)).toBe('saved');
    expect(sent[0]).toMatchObject({ method: 'calendar.addEvent', params: draft });
    answer = () => ({ ok: true, result: { saved: false } });
    expect(await addEventToCalendar(draft)).toBe('cancelled');
    answer = () => ({ ok: false, error: { code: 'invalid_params', message: 'no' } });
    expect(await addEventToCalendar(draft)).toBe('failed');
  });

  it('waits on the person far past the bridge’s 8 s, then gives up', async () => {
    vi.useFakeTimers();
    install(ALL);
    answer = () => null;
    const p = addEventToCalendar(draft);
    await vi.advanceTimersByTimeAsync(60_000);
    let settled = false;
    void p.then(() => (settled = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(CALENDAR_SHEET_TIMEOUT_MS);
    expect(await p).toBe('failed');
  });
});
