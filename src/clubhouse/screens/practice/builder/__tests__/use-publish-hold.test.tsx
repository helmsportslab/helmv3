import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChBuilderData } from '../../../../data/practice-home-shape';
import { addBlock, emptyBody, makeBlock } from '../builder-model';
import { pickNotice } from '../call-sheet-model';
import { PUBLISH_HOLD_MS, usePublish } from '../usePublish';

const publish = vi.fn();
const toast = vi.fn();
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: (...a: unknown[]) => publish(...a) }));
vi.mock('../../../../ui/Toast', () => ({ useToast: () => toast }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn() }));

const ROSTER = ['11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'];
const base = emptyBody('Lakeside', ROSTER, false);
const body = addBlock(base, makeBlock('team', base, 't'));
const data = { planId: 'plan-1', status: 'draft', start: '2026-11-05T19:00:00Z', zone: 'America/New_York', liveBody: null } as unknown as ChBuilderData;
const save = { status: 'saved', flush: vi.fn(async () => ({ ok: true, version: 5 })), adopt: vi.fn(), markStale: vi.fn() } as never;

type Props = { body: typeof body; title: string };
const mount = () =>
  renderHook((p: Props) => usePublish({ data, body: p.body, title: p.title, save, previewing: false, tell: true }), { initialProps: { body, title: 'Thursday practice' } });

beforeEach(() => {
  vi.useFakeTimers();
  publish.mockReset();
  toast.mockReset();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the publish hold', () => {
  it('once the hold runs out, Undo is gone and does nothing: the request is already on its way', async () => {
    let finish!: (v: unknown) => void;
    publish.mockReturnValue(new Promise((r) => (finish = r)));
    const { result } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    expect(pickNotice({ status: 'saved', sending: result.current.hold?.sending })?.actions.map((a) => a.id)).toEqual(['undo']);

    await act(async () => void vi.advanceTimersByTime(PUBLISH_HOLD_MS));
    expect(publish).toHaveBeenCalledTimes(1);
    // The slow request is running: the notice still says what is being sent, without Undo or the ring.
    const notice = pickNotice({ status: 'saved', sending: result.current.hold?.sending });
    expect(notice?.actions).toEqual([]);
    expect(notice?.countdown).toBe(false);

    act(() => result.current.undo());
    expect(toast).not.toHaveBeenCalledWith(expect.objectContaining({ title: expect.stringMatching(/Not published/) }));

    await act(async () => void finish({ success: true, version: 6, recipients: 2 }));
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Published' }));
    expect(result.current.hold).toBeNull();
  });

  it('Undo inside the hold still stops it, and nothing is sent', async () => {
    const { result } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    act(() => result.current.undo());
    await act(async () => void vi.advanceTimersByTime(PUBLISH_HOLD_MS));
    expect(publish).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Not published. Nobody was told.' }));
  });

  it('an edit made during the hold is what is recorded as published, so the key reads Published, not Republish', async () => {
    publish.mockResolvedValue({ success: true, version: 6, recipients: 2 });
    const { result, rerender } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    const edited = addBlock(body, makeBlock('team', body, 'u'));
    rerender({ body: edited, title: 'Thursday practice, short game' });
    await act(async () => void vi.advanceTimersByTime(PUBLISH_HOLD_MS));
    expect(result.current.hold).toBeNull();
    expect(result.current.label).toBe('Published');
    expect(result.current.disabled).toBe(true);
    expect(result.current.liveBody).toBe(edited);
  });

  it('leaving the page inside the hold publishes at once, one time (PRAC-C7: it used to publish nothing and tell nobody)', async () => {
    publish.mockResolvedValue({ success: true, version: 6, recipients: 2 });
    const { result, unmount } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    await act(async () => void vi.advanceTimersByTime(2000));
    await act(async () => void unmount());
    expect(publish).toHaveBeenCalledTimes(1);
    expect(publish).toHaveBeenCalledWith({ planId: 'plan-1', expectedVersion: 5, notify: 'now' });
    await act(async () => void vi.advanceTimersByTime(PUBLISH_HOLD_MS));
    expect(publish).toHaveBeenCalledTimes(1);
    // The coach is on another page by now, and is still told it went out.
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Published' }));
  });

  it('a coach who left is told when another coach’s change stopped the publish', async () => {
    publish.mockResolvedValue({ success: false, stale: true, error: 'x' });
    const { result, unmount } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    await act(async () => void unmount());
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error', title: 'Couldn’t publish the plan. Nothing was sent.' }));
  });

  it('Undo, then leaving: nothing is published', async () => {
    const { result, unmount } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    act(() => result.current.undo());
    await act(async () => void unmount());
    await act(async () => void vi.advanceTimersByTime(PUBLISH_HOLD_MS));
    expect(publish).not.toHaveBeenCalled();
  });

  it.each(['pagehide', 'visibilitychange'])('closing the page or the app (%s) sends the publish in a request that outlives it, one time', async (event) => {
    const fetched = vi.fn(async () => new Response(JSON.stringify({ success: true, version: 6, recipients: 2 })));
    vi.stubGlobal('fetch', fetched);
    const hidden = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    const { result, unmount } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    await act(async () => void (event === 'pagehide' ? window : document).dispatchEvent(new Event(event)));
    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/golf/practice/publish');
    expect(init.keepalive).toBe(true);
    expect(JSON.parse(String(init.body))).toEqual({ planId: 'plan-1', expectedVersion: 5, notify: 'now' });
    await act(async () => void unmount());
    await act(async () => void vi.advanceTimersByTime(PUBLISH_HOLD_MS));
    expect(fetched).toHaveBeenCalledTimes(1);
    expect(publish).not.toHaveBeenCalled();
    hidden.mockRestore();
  });

  it('the key says Publishing until the server answers, and only then Published', async () => {
    let finish!: (v: unknown) => void;
    publish.mockReturnValue(new Promise((r) => (finish = r)));
    const { result } = mount();
    await act(async () => void (await result.current.press({ errors: 0 })));
    expect(result.current.label).toBe('Publishing');
    await act(async () => void vi.advanceTimersByTime(PUBLISH_HOLD_MS));
    expect(result.current.label).toBe('Publishing');
    await act(async () => void finish({ success: true, version: 6, recipients: 2 }));
    expect(result.current.label).toBe('Published');
  });
});
