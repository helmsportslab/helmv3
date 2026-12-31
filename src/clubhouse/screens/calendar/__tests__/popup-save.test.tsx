import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActionCopy, ActionResult } from '../../../lib/use-action';

/**
 * Which pop-up a failed save belongs to, when its answer is late (approved design, 30 Dec 2026). `useAction` is stood in for by
 * its own gate: one save out at a time, a second press refused, the button free again once the coach stops waiting.
 */
const gate = vi.hoisted(() => ({ busy: false, land: (_: unknown) => {} }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));
vi.mock('../../../lib/use-action', async (orig) => ({
  ...(await orig<typeof import('../../../lib/use-action')>()),
  useAction: (_: string, action: (...a: unknown[]) => Promise<ActionResult<unknown>>, copy: ActionCopy, refine: (r: ActionResult<unknown>, c: ActionCopy) => ActionCopy) => ({
    pending: false,
    run: async (...args: unknown[]) => {
      if (gate.busy) return { success: false, error: 'busy' };
      gate.busy = true;
      const res = await action(...args);
      gate.busy = false;
      told.push(refine(res, copy));
      return res;
    },
  }),
}));
const told: ActionCopy[] = [];
const { usePopupSave } = await import('../save-failed');

const COPY = { done: 'Cancelled', failed: 'Couldn’t cancel it', hint: 'It’s still on the calendar. Try again.' };
const hook = () =>
  renderHook(({ open }) => usePopupSave('calendar.x', () => new Promise<ActionResult<unknown>>((r) => (gate.land = r as never)), COPY, { open }), { initialProps: { open: true } });
const fail = () => act(async () => gate.land({ success: false, error: 'nope' }));

beforeEach(() => {
  gate.busy = false;
  told.length = 0;
});

describe('usePopupSave', () => {
  it('a failure is the strip in the pop-up it was sent from', async () => {
    const h = hook();
    act(() => void h.result.current.run());
    await fail();
    expect(h.result.current.failure?.title).toBe(COPY.failed);
    expect(told[0]!.quiet).toBe(true);
  });

  it('a press refused while an earlier save is still out does not make that save’s failure this pop-up’s', async () => {
    const h = hook();
    act(() => void h.result.current.run());
    h.rerender({ open: false });
    h.rerender({ open: true });
    // The coach stopped waiting for the first: the button is free, and the gate refuses.
    act(() => void h.result.current.run());
    await fail();
    expect(h.result.current.failure).toBeNull();
    expect(told[0]!.quiet).toBeFalsy();
  });

  it('a failure set while the pop-up was closed is not waiting in the next one', async () => {
    const h = hook();
    h.rerender({ open: false });
    act(() => h.result.current.setFailure({ title: 'Old', body: '' }));
    h.rerender({ open: true });
    expect(h.result.current.failure).toBeNull();
  });
});
