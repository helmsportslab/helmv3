import { LazyMotion, domAnimation } from 'motion/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** ALL-C10: opened before its cards or its search have arrived, the shell shows that it heard, and says so if they can't be fetched. */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('../command/palette-open', async (orig) => ({ ...(await orig<object>()), useCommandDesktop: () => true }));
vi.mock('../../data/palette-people', () => ({ getPaletteEvents: vi.fn(async () => null), getPalettePeople: vi.fn(async () => null) }));
const net = vi.hoisted(() => ({ down: true }));
vi.mock('../BellSheet', () => ({
  get BellSheet() {
    if (net.down) throw new Error('no signal');
    return () => <p>the cards</p>;
  },
}));
vi.mock('../command/GlassSearch', () => ({
  get GlassSearch() {
    if (net.down) throw new Error('no signal');
    return ({ open }: { open: boolean }) => (open ? <p>the search</p> : null);
  },
}));

import { BellPane } from '../BellPane';
import { CommandLayer } from '../command/CommandLayer';
import { ToastProvider } from '../../ui/Toast';

afterEach(() => {
  net.down = true;
});

const nothing = () => {};

describe('a shell part that has not arrived', () => {
  it('the bell opens on its loading list, says it didn’t load, and Try again brings the cards', async () => {
    render(<BellPane open items={null} failed={false} olderUnread={0} activeTeamId={null} markAllPending={false} onRetry={nothing} onMarkAll={nothing} onOpen={nothing} onClear={nothing} />);
    expect(screen.getByRole('heading', { name: 'Notifications' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Loading notifications' })).toBeInTheDocument();
    expect(await screen.findByText('Notifications didn’t load')).toBeInTheDocument();
    net.down = false;
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText('the cards')).toBeInTheDocument();
  });

  it('Cmd K says the search didn’t open, and the next press opens it', async () => {
    const role = 'player' as const;
    render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <CommandLayer role={role} pathname="/golf/dashboard" userId="u1" teamId="t1" />
        </ToastProvider>
      </LazyMotion>,
    );
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    });
    expect((await screen.findAllByText('Search didn’t open')).length).toBeGreaterThan(0);
    net.down = false;
    await act(async () => {
      fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
    });
    expect(await screen.findByText('the search')).toBeInTheDocument();
  });

  it('a fetch ahead that failed says nothing, and the first press after it opens the search', async () => {
    const role = 'player' as const;
    vi.resetModules();
    const { CommandLayer: Fresh } = await import('../command/CommandLayer');
    const { ToastProvider: Toasts } = await import('../../ui/Toast');
    const { glassSearch } = await import('../command/CommandLayer');
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      render(
        <LazyMotion features={domAnimation}>
          <Toasts>
            <Fresh role={role} pathname="/golf/dashboard" userId="u1" teamId="t1" />
          </Toasts>
        </LazyMotion>,
      );
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(glassSearch.state().failed).toBe(true);
      expect(screen.queryAllByText('Search didn’t open')).toEqual([]);
      net.down = false;
      await act(async () => {
        fireEvent.keyDown(document.body, { key: 'k', metaKey: true });
      });
      expect(await screen.findByText('the search')).toBeInTheDocument();
      expect(screen.queryAllByText('Search didn’t open')).toEqual([]);
    } finally {
      vi.useRealTimers();
    }
  });
});
