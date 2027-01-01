import { cleanup, render } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useDockHeight } from '../use-dock-height';

function Page() {
  const dock = useDockHeight();
  return (
    <div className="ch-root">
      <div className="col">
        <div className="ch-ask-scroll" />
        <div ref={dock} />
      </div>
    </div>
  );
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** Full check, 31 Dec 2026: on the phone "Copied" lay over the message box and its Send. The toast reads the bar's height from the app's root. */
it('tells the column and the app’s root how tall the message bar is, and takes both back when it goes', () => {
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(120);
  const { container, rerender } = render(<Page />);
  const root = container.querySelector<HTMLElement>('.ch-root')!;
  expect(root.style.getPropertyValue('--ch-ask-toast-lift')).toBe('120px');
  expect(container.querySelector<HTMLElement>('.col')!.style.getPropertyValue('--ch-ask-dock-h')).toBe('120px');
  rerender(<div />);
  expect(root.style.getPropertyValue('--ch-ask-toast-lift')).toBe('');
});
