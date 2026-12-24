import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../../__tests__/dialog-polyfill';

/** CH-3503 (calendar-11): one question when a player joins, and nothing added until the coach says so. */
const actions = vi.hoisted(() => ({ newPlayerEvents: vi.fn(), addPlayerToComingEvents: vi.fn() }));
const report = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/new-player-events', () => actions);
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: report, chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }),
  useSearchParams: () => new URLSearchParams(window.location.search),
}));

import { ToastProvider } from '../../../ui/Toast';
import { NewPlayerEvents, askNewPlayerEvents } from '../NewPlayerEvents';

const mount = () =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <NewPlayerEvents />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );

beforeEach(() => {
  report.mockReset();
  actions.newPlayerEvents.mockReset().mockResolvedValue({ success: true, data: { firstName: 'Sam', count: 14 } });
  actions.addPlayerToComingEvents.mockReset().mockResolvedValue({ success: true, data: { added: 14 } });
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

describe('CH-3503 a player joined', () => {
  it('the notice’s link asks once, with the count, and adds nothing by itself', async () => {
    window.history.replaceState(null, '', '/golf/dashboard/roster?newPlayer=p-1');
    mount();
    expect(await screen.findByText('Add Sam to 14 coming events?')).toBeTruthy();
    expect(actions.newPlayerEvents).toHaveBeenCalledTimes(1);
    expect(actions.newPlayerEvents).toHaveBeenCalledWith('p-1');
    expect(window.location.search).toBe('');
    expect(actions.addPlayerToComingEvents).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    act(() => askNewPlayerEvents('p-1'));
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
    expect(actions.newPlayerEvents).toHaveBeenCalledTimes(1);
    expect(actions.addPlayerToComingEvents).not.toHaveBeenCalled();
  });

  it('Add all adds that player and says so', async () => {
    mount();
    act(() => askNewPlayerEvents('p-1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add all' }));
    expect(await screen.findByText('Sam added to 14 coming events')).toBeTruthy();
    expect(actions.addPlayerToComingEvents).toHaveBeenCalledExactlyOnceWith('p-1');
    await waitFor(() => expect(document.querySelector('dialog[open]')).toBeNull());
  });

  it('CH-3012: a failure keeps the question open and says nothing was changed', async () => {
    actions.addPlayerToComingEvents.mockResolvedValue({ success: false, error: 'down' });
    mount();
    act(() => askNewPlayerEvents('p-1'));
    fireEvent.click(await screen.findByRole('button', { name: 'Add all' }));
    expect(await screen.findByText('Couldn’t add Sam to your events')).toBeTruthy();
    expect(document.querySelector('dialog[open]')).not.toBeNull();
  });

  it('two players approved together are asked about one after the other', async () => {
    actions.newPlayerEvents.mockImplementation(async (id: string) => ({ success: true, data: { firstName: id === 'p-1' ? 'Sam' : 'Grace', count: id === 'p-1' ? 14 : 1 } }));
    mount();
    act(() => {
      askNewPlayerEvents('p-1');
      askNewPlayerEvents('p-2');
    });
    expect(await screen.findByText('Add Sam to 14 coming events?')).toBeTruthy();
    expect(actions.newPlayerEvents).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Not now' }));
    expect(await screen.findByText('Add Grace to 1 coming event?')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add' })).toBeTruthy();
  });

  it.each([
    ['no such event', async () => ({ success: true, data: { firstName: 'Sam', count: 0 } })],
    ['a refused read', async () => ({ success: false, error: 'x' })],
    ['a dropped connection', async () => Promise.reject(new Error('down'))],
  ])('asks nothing on %s', async (_what, answer) => {
    actions.newPlayerEvents.mockImplementation(answer);
    mount();
    act(() => askNewPlayerEvents('p-1'));
    await waitFor(() => expect(actions.newPlayerEvents).toHaveBeenCalled());
    await act(async () => {});
    expect(document.querySelector('dialog[open]')).toBeNull();
  });
});
