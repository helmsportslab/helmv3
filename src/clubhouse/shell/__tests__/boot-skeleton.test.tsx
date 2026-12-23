import { cleanup, render, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const path = vi.hoisted(() => ({ current: '/golf/dashboard/roster' }));
vi.mock('next/navigation', () => ({
  usePathname: () => path.current,
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }),
}));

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

  // STAT-C23: the dashboard's loading file wraps every route under it, and drew Home's cards for the ones with none.
  it.each(['/golf/dashboard/courses', '/golf/dashboard/intelligence'])('%s inside the shell: never Home’s cards', async (at) => {
    path.current = at;
    const { container } = render(<DashboardLoading />);
    await Promise.resolve();
    expect(container.querySelector('.ch-boot-page')).not.toBeNull();
    expect(container.querySelector('.ch-h-board')).toBeNull();
  });
});
