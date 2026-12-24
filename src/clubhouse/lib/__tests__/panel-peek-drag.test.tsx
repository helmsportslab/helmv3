import { act, cleanup, render } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { haptic } from '../haptics';
import { panelRestKey, usePanelDrag, type ChPanelDetent } from '../panel-drag';
import { usePeekDrag } from '../peek-drag';

vi.mock('../haptics', () => ({ haptic: vi.fn() }));
vi.mock('../haptic-prepare', () => ({ hapticPrepare: vi.fn() }));

/** A pointer event as a finger sends it, at time `t` (jsdom has no PointerEvent). */
function finger(target: EventTarget, type: string, y: number, t: number, x = 200) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(ev, { pointerId: { value: 5 }, pointerType: { value: 'touch' }, isPrimary: { value: true }, timeStamp: { value: t } });
  act(() => {
    target.dispatchEvent(ev);
  });
}

/** Down on `target`, then `steps` moves `ms` apart to `y1`, let go `hold` ms after the last move (past 80 ms, no flick). */
function drag(target: Element, y0: number, y1: number, { steps = 6, ms = 16, hold = 0, end = 'pointerup' } = {}) {
  finger(target, 'pointerdown', y0, 0);
  for (let i = 1; i <= steps; i++) finger(window, 'pointermove', y0 + ((y1 - y0) * i) / steps, i * ms);
  finger(window, end, y1, steps * ms + hold);
}

// The panel: 492 px tall in an 874 px view with a 68 px bar, so it rests at 0 (raised), 212 (middle) or 424 (folded).
const REST: Record<ChPanelDetent, number> = { expanded: 0, medium: 212, collapsed: 424 };
const order: string[] = [];

function Panel({ reduced = true, onDetent }: { reduced?: boolean; onDetent?: (d: ChPanelDetent) => void }) {
  const ref = useRef<HTMLElement>(null);
  const [detent, setDetent] = useState<ChPanelDetent>('collapsed');
  const [shown, setShown] = useState(68);
  const drag = usePanelDrag(ref, {
    peek: () => 68,
    view: () => 874,
    onDetent: (d, px) => {
      onDetent?.(d);
      setDetent(d);
      setShown(px);
    },
    rest: panelRestKey(detent, shown),
    reduced,
  });
  return (
    <section ref={ref} data-testid="panel" data-detent={detent}>
      <button
        type="button"
        data-testid="grab"
        onPointerDown={drag.onPointerDown}
        onClick={() => {
          if (drag.wasDrag()) return;
          setDetent((d) => (d === 'collapsed' ? 'expanded' : 'collapsed'));
        }}
      >
        grab
      </button>
    </section>
  );
}

const realStyle = window.getComputedStyle;
beforeEach(() => {
  vi.mocked(haptic).mockClear();
  order.length = 0;
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(492);
  // The class's place where the test page has no stylesheet: the panel sits where its detent's class would put it.
  vi.spyOn(window, 'getComputedStyle').mockImplementation((el: Element, pseudo?: string | null) => {
    const real = realStyle(el, pseudo);
    if (!(el instanceof HTMLElement) || el.dataset.testid !== 'panel') return real;
    const y = el.style.transform || `translateY(${REST[el.dataset.detent as ChPanelDetent]}px)`;
    return { ...real, transform: y, translate: '', getPropertyValue: real.getPropertyValue.bind(real) } as CSSStyleDeclaration;
  });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('a panel dragged between detents (usePanelDrag)', () => {
  it('a press that barely moves is a tap: the click toggles it, and no drag was made', () => {
    const { getByTestId } = render(<Panel />);
    drag(getByTestId('grab'), 800, 802, { steps: 2 });
    act(() => getByTestId('grab').click());
    expect(getByTestId('panel').dataset.detent).toBe('expanded');
    expect(haptic).not.toHaveBeenCalled();
  });

  it('a drag lands on a detent, and the click after it is not a tap', () => {
    const { getByTestId } = render(<Panel />);
    // Slowly up 212 px from folded, held still before letting go: the middle.
    drag(getByTestId('grab'), 800, 588, { steps: 10, ms: 30, hold: 120 });
    act(() => getByTestId('grab').click());
    expect(getByTestId('panel').dataset.detent).toBe('medium');
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('snap');
  });

  it('a flick goes on one detent the way it was thrown', () => {
    const { getByTestId } = render(<Panel />);
    // A quick 60 px flick up from folded: on to the middle, not all the way up.
    drag(getByTestId('grab'), 800, 740, { steps: 4, ms: 12 });
    expect(getByTestId('panel').dataset.detent).toBe('medium');
    expect(haptic).toHaveBeenCalledWith('snap');
  });

  it('a drag that returns to its own detent snaps nothing', () => {
    const { getByTestId } = render(<Panel />);
    drag(getByTestId('grab'), 800, 760, { steps: 6, ms: 30, hold: 120 });
    expect(getByTestId('panel').dataset.detent).toBe('collapsed');
    expect(haptic).not.toHaveBeenCalled();
  });

  it('a pointercancel lands it back home with no haptic', () => {
    const { getByTestId } = render(<Panel />);
    drag(getByTestId('grab'), 800, 500, { steps: 6, ms: 12, end: 'pointercancel' });
    expect(getByTestId('panel').dataset.detent).toBe('collapsed');
    expect(getByTestId('panel').style.transform).toBe('');
    expect(haptic).not.toHaveBeenCalled();
  });

  it('a landing at once (Reduce Motion) holds its place until its class is on, then clears', () => {
    const { getByTestId } = render(<Panel reduced />);
    const panel = getByTestId('panel');
    const seen = new MutationObserver(() => {});
    seen.observe(panel, { attributes: true, attributeFilter: ['style', 'data-detent'], attributeOldValue: true });
    drag(getByTestId('grab'), 800, 588, { steps: 10, ms: 30, hold: 120 });
    const records = seen.takeRecords();
    seen.disconnect();
    // Replay the attributes forward.
    const style = (i: number) => {
      const next = records.slice(i + 1).find((r) => r.attributeName === 'style');
      return next ? (next.oldValue ?? '') : (panel.getAttribute('style') ?? '');
    };
    const detentAt = (i: number) => {
      const next = records.slice(i + 1).find((r) => r.attributeName === 'data-detent');
      return next ? next.oldValue : panel.dataset.detent;
    };
    // Each time the inline transform is cleared (it had one, and now has none), the new class must already be on.
    const bare = records.map((_, i) => i).filter((i) => records[i]!.attributeName === 'style' && /translateY/.test(records[i]!.oldValue ?? '') && !/translateY/.test(style(i)));
    expect(bare.length).toBeGreaterThan(0);
    for (const i of bare) expect(detentAt(i)).toBe('medium');
    expect(panel.style.transform).toBe('');
    expect(panel.dataset.detent).toBe('medium');
  });
});

function Peek({ open, onClose, size = 200 }: { open: boolean; onClose: () => void; size?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = usePeekDrag(ref, { open, ready: () => true, onClose, reduced: true });
  return (
    <dialog open={open || undefined} data-testid="dialog">
      <div ref={ref} data-testid="card" data-size={size} onPointerDown={drag.onPointerDown}>
        card
      </div>
    </dialog>
  );
}

describe("a peek's card pulled away (usePeekDrag)", () => {
  it('closes past a quarter of its height, with one light tap', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Peek open onClose={onClose} />);
    vi.spyOn(getByTestId('card'), 'offsetHeight', 'get').mockReturnValue(200);
    drag(getByTestId('card'), 300, 380, { steps: 8, ms: 30, hold: 120 });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('press');
  });

  it('closes on a flick short of the quarter', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Peek open onClose={onClose} />);
    vi.spyOn(getByTestId('card'), 'offsetHeight', 'get').mockReturnValue(200);
    drag(getByTestId('card'), 300, 340, { steps: 4, ms: 12 });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('springs home from a short slow pull, closing nothing', () => {
    const onClose = vi.fn();
    const { getByTestId } = render(<Peek open onClose={onClose} />);
    vi.spyOn(getByTestId('card'), 'offsetHeight', 'get').mockReturnValue(200);
    drag(getByTestId('card'), 300, 330, { steps: 6, ms: 30, hold: 120 });
    expect(onClose).not.toHaveBeenCalled();
    expect(haptic).not.toHaveBeenCalled();
    expect(getByTestId('card').style.translate ?? '').toBe('');
  });

  it('closed some other way mid-drag, its release closes nothing again', () => {
    const onClose = vi.fn();
    const { getByTestId, rerender } = render(<Peek open onClose={onClose} />);
    const card = getByTestId('card');
    vi.spyOn(card, 'offsetHeight', 'get').mockReturnValue(200);
    finger(card, 'pointerdown', 300, 0);
    for (let i = 1; i <= 6; i++) finger(window, 'pointermove', 300 + i * 20, i * 30);
    // Esc or the dim closes it while the finger is still down.
    rerender(<Peek open={false} onClose={onClose} />);
    finger(window, 'pointerup', 420, 300);
    expect(onClose).not.toHaveBeenCalled();
    expect(haptic).not.toHaveBeenCalled();
  });
});
