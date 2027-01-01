import { useRef } from 'react';
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useKeptScroll } from '../use-kept-scroll';

function Panel({ id }: { id: string | null }) {
  const ref = useRef<HTMLDivElement>(null);
  useKeptScroll(ref, id);
  return <div ref={ref} data-testid="panel" />;
}

describe('useKeptScroll', () => {
  it('opens at the top, and a Back returns the panel to where it was left', () => {
    vi.useFakeTimers();
    const first = render(<Panel id="home" />);
    const el = first.getByTestId('panel');
    el.scrollTop = 332;
    el.dispatchEvent(new Event('scroll'));
    first.unmount();

    const again = render(<Panel id="home" />);
    expect(again.getByTestId('panel').scrollTop).toBe(0);
    again.unmount();

    act(() => void window.dispatchEvent(new PopStateEvent('popstate')));
    const back = render(<Panel id="home" />);
    expect(back.getByTestId('panel').scrollTop).toBe(332);
    // A touch takes over from the hold.
    window.dispatchEvent(new Event('touchstart'));
    back.getByTestId('panel').scrollTop = 10;
    vi.advanceTimersByTime(200);
    expect(back.getByTestId('panel').scrollTop).toBe(10);
    vi.useRealTimers();
  });
});
