import { useRef } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A slow page said so once, after 8 seconds, and gave nothing to press (every-page-38). */
const refresh = vi.fn();
vi.mock('next/navigation', async (original) => ({ ...(await original<typeof import('next/navigation')>()), useRouter: () => ({ refresh }) }));

import { StallLine } from '../StallLine';

const reload = vi.fn();

function Page({ loading, routeKey = '/a' }: { loading: boolean; routeKey?: string }) {
  const frame = useRef<HTMLDivElement>(null);
  return (
    <div ref={frame}>
      {loading ? <main aria-busy="true" aria-label="Loading stats" /> : <main>Stats</main>}
      <StallLine frame={frame} routeKey={routeKey} reload={reload} />
    </div>
  );
}
const wait = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
const line = () => screen.queryByText(/Still loading/);
const again = () => screen.queryByRole('button', { name: /Try again|Trying again/ });
const online = (on: boolean) => vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(on);

beforeEach(() => {
  vi.useFakeTimers();
  refresh.mockClear();
  reload.mockClear();
  online(true);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a page that takes too long', () => {
  it('says so at 4 seconds and offers Try again at 10', async () => {
    render(<Page loading />);
    await wait(3500);
    expect(line()).toBeNull();
    await wait(1000);
    expect(line()).toBeInTheDocument();
    expect(again()).toBeNull();
    await wait(4900);
    expect(again()).toBeNull();
    await wait(1100);
    expect(again()).toBeInTheDocument();
  });

  it('goes the moment the page arrives, and counts afresh on the next page', async () => {
    const { rerender } = render(<Page loading />);
    await wait(11_000);
    rerender(<Page loading={false} />);
    await wait(500);
    expect(line()).toBeNull();
    expect(again()).toBeNull();
    rerender(<Page loading routeKey="/b" />);
    await wait(3500);
    expect(line()).toBeNull();
  });

  it('Try again asks for the page inside the app first; a page still missing 10 seconds later is loaded afresh', async () => {
    render(<Page loading />);
    await wait(11_000);
    fireEvent.click(again()!);
    expect(refresh).toHaveBeenCalledTimes(1);
    fireEvent.click(again()!);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(reload).not.toHaveBeenCalled();
    await wait(11_000);
    fireEvent.click(again()!);
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('with no signal, Try again keeps the app and says to reconnect', async () => {
    render(<Page loading />);
    await wait(11_000);
    online(false);
    fireEvent.click(again()!);
    expect(refresh).not.toHaveBeenCalled();
    expect(reload).not.toHaveBeenCalled();
    expect(screen.getByText('You’re offline. Reconnect, then try again.')).toBeInTheDocument();
  });

  it('only the words are a live region, so the button is not read out with them', async () => {
    render(<Page loading />);
    await wait(11_000);
    expect(screen.getByRole('status')).toHaveTextContent('Still loading. This is taking longer than usual.');
    expect(screen.getByRole('status').querySelector('button')).toBeNull();
  });
});
