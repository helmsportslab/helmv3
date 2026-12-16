import { act, cleanup, render } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { haptic } from '../haptics';
import { tabSwipeBlockedAt, useTabSwipe } from '../tab-swipe';
import { chSegFollow, Segmented } from '../../ui/Segmented';

vi.mock('../haptics', () => ({ haptic: vi.fn() }));
vi.mock('../haptic-prepare', () => ({ hapticPrepare: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true }) }));

/** A pointer event as a finger sends it (jsdom has no PointerEvent). */
function finger(target: Element, type: string, x: number, y: number, t: number) {
  const ev = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: 0 });
  Object.defineProperties(ev, { pointerId: { value: 7 }, pointerType: { value: 'touch' }, isPrimary: { value: true }, timeStamp: { value: t } });
  act(() => {
    target.dispatchEvent(ev);
  });
}

/** A drag in `steps` moves, `ms` apart, let go `hold` ms after the last (past 80 ms, it is no flick). */
function swipe(target: Element, from: [number, number], to: [number, number], { steps = 6, ms = 16, hold = 0 } = {}) {
  finger(target, 'pointerdown', ...from, 0);
  for (let i = 1; i <= steps; i++) finger(target, 'pointermove', from[0] + ((to[0] - from[0]) * i) / steps, from[1] + ((to[1] - from[1]) * i) / steps, i * ms);
  finger(target, 'pointerup', ...to, steps * ms + hold);
}

const TABS = ['home', 'ann', 'travel'] as const;

function Harness({ reduced = false }: { reduced?: boolean }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>('ann');
  const area = useRef<HTMLDivElement>(null);
  const at = TABS.indexOf(tab);
  useTabSwipe(area, {
    pageKey: tab,
    canPrev: at > 0,
    canNext: at < TABS.length - 1,
    onTurn: (dir) => setTab(TABS[at + dir]!),
    reduced,
    enabled: true,
  });
  return (
    <div ref={area} data-testid="area">
      <Segmented label="Sections" value={tab} onChange={setTab} panel={(v) => `p-${v}`} options={TABS.map((v) => ({ value: v, label: v, id: `t-${v}` }))} />
      <p data-testid="tab">{tab}</p>
    </div>
  );
}

beforeEach(() => {
  vi.mocked(haptic).mockClear();
});
afterEach(cleanup);

describe('swiping between peer tabs (useTabSwipe)', () => {
  it('turns to the next tab on a swipe left past the mark, with the selection tick', () => {
    const { getByTestId } = render(<Harness />);
    swipe(getByTestId('tab'), [300, 200], [40, 205]);
    expect(getByTestId('tab').textContent).toBe('travel');
    expect(document.getElementById('t-travel')!.getAttribute('aria-selected')).toBe('true');
    expect(document.getElementById('t-ann')!.getAttribute('aria-selected')).toBe('false');
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('select');
  });

  it('turns back on a swipe right, and still turns under Reduce Motion', () => {
    const { getByTestId } = render(<Harness reduced />);
    swipe(getByTestId('tab'), [60, 200], [330, 198]);
    expect(getByTestId('tab').textContent).toBe('home');
  });

  it('leaves the left edge to Back, a vertical move to the scroll, and a short drag where it was', () => {
    const { getByTestId } = render(<Harness />);
    swipe(getByTestId('tab'), [12, 200], [300, 200]);
    swipe(getByTestId('tab'), [200, 100], [190, 400]);
    swipe(getByTestId('tab'), [200, 200], [170, 200], { steps: 3, ms: 100, hold: 120 });
    expect(getByTestId('tab').textContent).toBe('ann');
    expect(haptic).not.toHaveBeenCalled();
  });

  it('never takes a finger that lands on a control that reads a sideways finger', () => {
    const { container, getByTestId } = render(<Harness />);
    swipe(container.querySelector('.ch-seg')!, [300, 200], [40, 200]);
    expect(getByTestId('tab').textContent).toBe('ann');
  });
});

describe('a turn the screen holds back (onTurn returns false: the hole swipe while a question is asked first)', () => {
  function Held({ onTurn }: { onTurn: (dir: 1 | -1) => boolean }) {
    const area = useRef<HTMLDivElement>(null);
    useTabSwipe(area, { pageKey: 'h3', canPrev: true, canNext: true, onTurn, reduced: false, enabled: true });
    return (
      <div ref={area} data-testid="area">
        <p data-testid="hole">h3</p>
      </div>
    );
  }

  it('asks the handler, then springs home with no tick when it says the turn did not happen', () => {
    const onTurn = vi.fn(() => false);
    const { getByTestId } = render(<Held onTurn={onTurn} />);
    swipe(getByTestId('hole'), [300, 200], [40, 205]);
    expect(onTurn).toHaveBeenCalledWith(1);
    expect(haptic).not.toHaveBeenCalled();
    expect(getByTestId('area').style.translate).toBe('');
  });

  it('ticks once when the handler lets the turn happen', () => {
    const onTurn = vi.fn(() => true);
    const { getByTestId } = render(<Held onTurn={onTurn} />);
    swipe(getByTestId('hole'), [60, 200], [330, 198]);
    expect(onTurn).toHaveBeenCalledWith(-1);
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).toHaveBeenCalledWith('select');
  });
});

describe('the click a swipe swallows', () => {
  it('a swipe with no closing click never eats the next tap, even one on a blocked target', () => {
    const { container, getByTestId } = render(<Harness />);
    swipe(getByTestId('tab'), [300, 200], [40, 205]);
    expect(getByTestId('tab').textContent).toBe('travel');
    // No click came after the pan. The next press lands on the segmented control (a blocked target) and taps it.
    const onClick = vi.fn();
    const target = container.querySelector('.ch-seg')!;
    target.addEventListener('click', onClick);
    finger(target, 'pointerdown', 200, 40, 500);
    finger(target, 'pointerup', 200, 40, 560);
    act(() => {
      (target as HTMLElement).click();
    });
    expect(onClick).toHaveBeenCalledTimes(1);
  });
});

describe('a tab swipe the browser takes back, and unmounting', () => {
  it('a pointercancel mid-swipe turns nothing, ticks nothing and leaves the panel at rest', () => {
    const { getByTestId } = render(<Harness />);
    const area = getByTestId('area');
    finger(getByTestId('tab'), 'pointerdown', 300, 200, 0);
    for (let i = 1; i <= 6; i++) finger(getByTestId('tab'), 'pointermove', 300 - i * 30, 200, i * 16);
    expect(area.style.translate).not.toBe('');
    finger(getByTestId('tab'), 'pointercancel', 120, 200, 112);
    expect(getByTestId('tab').textContent).toBe('ann');
    expect(haptic).not.toHaveBeenCalled();
    expect(area.style.translate).toBe('');
  });

  it('takes its listeners off the area when it unmounts', () => {
    const { getByTestId, unmount } = render(<Harness />);
    const area = getByTestId('area');
    const off = vi.spyOn(area, 'removeEventListener');
    unmount();
    const types = off.mock.calls.map(([t]) => t);
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click']) expect(types).toContain(t);
  });
});

describe('what keeps its own sideways finger (tabSwipeBlockedAt)', () => {
  it('blocks a segmented control, a field, an opt-out and a sideways scroller with room', () => {
    const root = document.createElement('div');
    root.innerHTML = `<div class="ch-seg"><b id="a"></b></div><input id="b"/><div data-ch-no-pager><i id="c"></i></div>
      <div id="s" style="overflow-x: auto"><i id="d"></i></div><p id="e">row</p>`;
    document.body.append(root);
    const scroller = root.querySelector<HTMLElement>('#s')!;
    Object.defineProperty(scroller, 'scrollWidth', { value: 800 });
    Object.defineProperty(scroller, 'clientWidth', { value: 300 });
    for (const id of ['a', 'b', 'c', 'd']) expect(tabSwipeBlockedAt(root.querySelector(`#${id}`), root)).toBe(true);
    expect(tabSwipeBlockedAt(root.querySelector('#e'), root)).toBe(false);
    root.remove();
  });
});

describe('the chip follows a tab swipe (chSegFollow)', () => {
  beforeEach(() => {
    (HTMLElement.prototype as unknown as { animate: () => void }).animate = vi.fn();
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      const b = this.closest('[role="tab"]');
      return b ? Array.from(b.parentElement!.children).indexOf(b) * 80 : 0;
    });
  });

  it('moves the chosen chip part of the way to its neighbour, and home again', () => {
    const { container } = render(
      <Segmented label="Sections" value="ann" onChange={() => {}} panel={(v) => `p-${v}`} options={TABS.map((v) => ({ value: v, label: v }))} />,
    );
    const well = container.querySelector<HTMLElement>('.ch-seg')!;
    const pill = () => container.querySelector<HTMLElement>('.is-on > .ch-seg__pill')!;
    chSegFollow(well, 1, 0.5);
    expect(pill().style.translate).toBe('40px');
    chSegFollow(well, -1, 0.25);
    expect(pill().style.translate).toBe('-20px');
    chSegFollow(well, -1, 0, true);
    expect(pill().style.translate).toBe('');
    expect(pill().style.transition).toContain('translate');
  });
});
