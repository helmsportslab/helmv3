import { cleanup, render } from '@testing-library/react';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

import { useAskPageAtRest } from '../AskBack';

function Page() {
  const root = useRef<HTMLElement>(null);
  useAskPageAtRest(root);
  return (
    <div className="ch-canvas" data-testid="canvas">
      <main ref={root} />
    </div>
  );
}

afterEach(cleanup);

/** Owner, 22 Dec 2026: after the keyboard, the message box stood near the top over a blank page. */
describe('Ask’s page after the app’s keyboard', () => {
  it.each(['keyboardDidShow', 'keyboardDidHide'])('%s puts a moved page back at its top', (event) => {
    const { getByTestId, unmount } = render(<Page />);
    const canvas = getByTestId('canvas');
    canvas.scrollTop = 300;
    window.dispatchEvent(new Event(event));
    expect(canvas.scrollTop).toBe(0);
    unmount();
    canvas.scrollTop = 300;
    window.dispatchEvent(new Event(event));
    expect(canvas.scrollTop).toBe(300);
  });
});
