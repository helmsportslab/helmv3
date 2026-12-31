import { act, cleanup, render, waitFor } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToReadableStream } from 'react-dom/server.browser';
import { afterEach, describe, expect, it, vi } from 'vitest';

const path = vi.hoisted(() => ({ current: '/golf/dashboard/roster' }));
vi.mock('next/navigation', () => ({
  usePathname: () => path.current,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));
// The app's own `dynamic` (a Suspense boundary round a lazy part). Outside a Next build the name means the older one.
vi.mock('next/dynamic', async () => ({ default: (await import('next/dist/shared/lib/app-dynamic')).default }));

import DashboardLoading from '@/app/golf/(dashboard)/dashboard/loading';
import { BootSkeleton } from '../BootSkeleton';

afterEach(() => {
  cleanup();
  path.current = '/golf/dashboard/roster';
});

/**
 * A cold entry's first frame (`/golf/loading.tsx`): Home draws Home's skeleton; any other route the empty page frame, never a
 * generic title bar and rows, which were the shape of no page and jumped when the route's own page or skeleton landed.
 */
describe('BootSkeleton', () => {
  it.each(['/golf/dashboard/roster', '/golf/dashboard/calendar', '/golf/dashboard/practice/plan/p1'])('%s: the empty page frame, busy, with no title bar or rows', (at) => {
    path.current = at;
    const { container } = render(<BootSkeleton />);
    const main = container.querySelector('main')!;
    expect(main.className).toBe('ch-boot-page');
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.getAttribute('aria-label')).toBe('Loading');
    expect(main.children).toHaveLength(0);
    expect(container.querySelector('.ch-skel, .ch-skel-rows, .ch-boot-page__card')).toBeNull();
  });

  it('Home: Home’s own skeleton (CH-2401), the tile board', async () => {
    path.current = '/golf/dashboard';
    const { container } = render(<BootSkeleton />);
    // Fetched apart, so no other page waits for Home's stylesheet (ALL-C28): the empty frame until it is there.
    await waitFor(() => expect(container.querySelector('[data-ch-code="CH-2401"]')).not.toBeNull());
    const main = container.querySelector('[data-ch-code="CH-2401"]')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    expect(main.querySelector('.ch-h-board')).not.toBeNull();
    expect(container.querySelector('.ch-boot-page')).toBeNull();
  });

  it('opened on Home: the shapes from this module’s own first frame, never the empty frame between the server’s shapes and ours', async () => {
    path.current = '/golf/dashboard';
    window.history.replaceState(null, '', '/golf/dashboard');
    vi.resetModules();
    const fresh = await import('../BootSkeleton');
    await import('../../screens/home/HomeSkeleton');
    await new Promise((done) => setTimeout(done, 0));
    const { container } = render(<fresh.BootSkeleton />);
    expect(container.querySelector('[data-ch-code="CH-2401"]')).not.toBeNull();
    expect(container.querySelector('.ch-boot-page')).toBeNull();
    window.history.replaceState(null, '', '/');
  });

  it('the server sends the shapes themselves, with no empty frame in front of them', async () => {
    path.current = '/golf/dashboard';
    const html = await new Response(await renderToReadableStream(<BootSkeleton />)).text();
    expect(html).toContain('data-ch-code="CH-2401"');
    expect(html).not.toContain('ch-boot-page');
    // No boundary of its own: a large one is sent as its stand-in first, whatever is ready.
    expect(html).not.toMatch(/<!--\$/);
  });

  it('a mount that takes over the server’s shapes keeps them, without a mismatch', async () => {
    path.current = '/golf/dashboard';
    const box = document.createElement('div');
    box.innerHTML = await new Response(await renderToReadableStream(<BootSkeleton />)).text();
    document.body.append(box);
    const shapes = box.querySelector('[data-ch-code="CH-2401"]');
    const wrong = vi.fn();
    const root = await act(async () => hydrateRoot(box, <BootSkeleton />, { onRecoverableError: wrong }));
    expect(wrong).not.toHaveBeenCalled();
    expect(box.querySelector('[data-ch-code="CH-2401"]')).toBe(shapes);
    act(() => root.unmount());
    box.remove();
  });

  // STAT-C23: the dashboard's loading file wraps every route under it, and drew Home's cards for the ones with none.
  it.each(['/golf/dashboard/courses', '/golf/dashboard/intelligence'])('%s inside the shell: never Home’s cards', async (at) => {
    path.current = at;
    const { container } = render(<DashboardLoading />);
    await Promise.resolve();
    expect(container.querySelector('.ch-boot-page')).not.toBeNull();
    expect(container.querySelector('.ch-h-board')).toBeNull();
  });
});
