import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { haptic } from '../../lib/haptics';
import { Segmented } from '../Segmented';

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true }) }));

const animate = vi.fn();
beforeEach(() => {
  animate.mockClear();
  (HTMLElement.prototype as unknown as { animate: typeof animate }).animate = animate;
  // Each option sits 80px further along: the thumb has somewhere to slide from.
  vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
    const b = this.closest('[role="radio"]');
    return b ? Array.from(b.parentElement!.children).indexOf(b) * 80 : 0;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(80);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(32);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

type View = 'day' | 'month' | 'list';
function Harness({ onChange }: { onChange?: (v: View) => void }) {
  const [v, setV] = useState<View>('day');
  return (
    <Segmented
      label="View"
      value={v}
      options={[
        { value: 'day', label: 'Day' },
        { value: 'month', label: 'Month' },
        { value: 'list', label: 'List' },
      ]}
      onChange={(n) => {
        setV(n);
        onChange?.(n);
      }}
    />
  );
}

const frame = () => act(() => new Promise<void>((r) => requestAnimationFrame(() => r())));

describe('Segmented (B17)', () => {
  it('the arrow keys move the choice, aria-checked follows it, and there is one Tab stop', async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const group = screen.getByRole('radiogroup', { name: 'View' });
    const day = within(group).getByRole('radio', { name: 'Day' });
    expect(day.getAttribute('aria-checked')).toBe('true');
    fireEvent.keyDown(day, { key: 'ArrowRight' });
    expect(onChange).toHaveBeenLastCalledWith('month');
    const month = within(group).getByRole('radio', { name: 'Month' });
    expect(month.getAttribute('aria-checked')).toBe('true');
    expect(day.getAttribute('aria-checked')).toBe('false');
    expect(document.activeElement).toBe(month);
    // It wraps, as a native segmented control does.
    fireEvent.keyDown(day, { key: 'ArrowLeft' });
    expect(onChange).toHaveBeenLastCalledWith('list');
    expect(within(group).getAllByRole('radio').filter((r) => r.tabIndex === 0)).toHaveLength(1);
  });

  it('the thumb slides from the option it left as a transform', async () => {
    render(<Harness />);
    await frame();
    fireEvent.click(screen.getByRole('radio', { name: 'List' }));
    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes] = animate.mock.calls[0]!;
    expect(keyframes[0].transform).toMatch(/^translate\(-160px, 0px\)/);
    expect(keyframes[1].transform).toBe('none');
    expect(screen.getByRole('radio', { name: 'List' }).querySelector('.ch-seg__pill')).not.toBeNull();
  });

  // MOTION-AND-VISUAL 3.3 and 4.2's motion line: the thumb over the base beat on the iOS curve (a translate, with the width between the options shown by a clip: F-29, no layout property),
  // the content swapping at once, and a selection haptic on each change, none on a tap of the current option.
  it('the thumb takes 300 ms on the iOS curve, and each change ticks the selection haptic', async () => {
    vi.mocked(haptic).mockClear();
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await frame();
    fireEvent.click(screen.getByRole('radio', { name: 'Day' }));
    expect(haptic).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('radio', { name: 'Month' }));
    expect(onChange).toHaveBeenLastCalledWith('month');
    expect(animate).toHaveBeenCalledTimes(1);
    const [keyframes, options] = animate.mock.calls[0]!;
    expect(options).toMatchObject({ duration: 300, easing: 'cubic-bezier(0.29, 0.51, 0.03, 1)' });
    expect(Object.keys(keyframes[0])).toContain('transform');
    expect(Object.keys(keyframes[0])).not.toContain('width');
    expect(vi.mocked(haptic).mock.calls).toEqual([['select']]);
  });
});

describe('Segmented: one toggle (Nick, 15 Nov 2026)', () => {
  const opts = [
    { value: 'a', label: 'Last 5' },
    { value: 'b', label: 'Last 10' },
  ] as const;

  it('is one toggle: the green chip in the recessed well for a filter or sort as for a mode', () => {
    render(<Segmented label="Rounds shown" value="b" options={opts} onChange={() => {}} />);
    const well = screen.getByRole('radiogroup', { name: 'Rounds shown' });
    expect(well.className.split(' ')).toEqual(expect.arrayContaining(['ch-seg', 'ch-well']));
    expect(well.className).not.toContain('ch-seg--filter');
    expect(within(well).getByRole('radio', { name: 'Last 10' })).toHaveAttribute('aria-checked', 'true');
    expect(within(well).getByRole('radio', { name: 'Last 10' }).querySelector('.ch-seg__pill')).not.toBeNull();
  });
});
