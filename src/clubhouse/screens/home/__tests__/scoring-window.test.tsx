import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Team scoring says which rounds each window reads, opens Stats on it, and offers the same choices on the phone (HOME-C7, C9, C31). */

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('next/link', () => ({
  default: ({ children, href, prefetch: _p, ...rest }: { children: React.ReactNode; href: string; prefetch?: boolean }) => <a href={href} {...rest}>{children}</a>,
  useLinkStatus: () => ({ pending: false }),
}));

import { parseFilter } from '../../../data/stats-filter';
import type { ChFormWindow } from '../../../data/span';
import { PREVIEW_HOME } from '../../../preview/fixtures';
import { TeamScoringTile } from '../ScoringTile';

afterEach(cleanup);

const form = { ...PREVIEW_HOME.phone.form!, delta: null, deltaSe: null };
const mount = (win: ChFormWindow, phone = false) => render(<TeamScoringTile fail={false} phone={phone} form={form} win={win} />);
const href = () => screen.getByRole('link', { name: 'Open team stats' }).getAttribute('href')!;

describe('Team scoring’s window', () => {
  it('says All time counts every kind of round and Season leaves practice out', () => {
    expect(mount('all').container.querySelector('.ch-h-verdict')!.textContent).toContain('every round type');
    cleanup();
    expect(mount('season').container.querySelector('.ch-h-verdict')!.textContent).toContain('practice left out');
  });

  it('opens Stats on the window the card shows, as Stats reads its own address', () => {
    const read = () => parseFilter(Object.fromEntries(new URL(href(), 'https://x.test').searchParams));
    mount('season');
    expect(read()).toMatchObject({ window: 'season' });
    cleanup();
    mount('all');
    expect(read().span).toBe('all');
    cleanup();
    mount('last10');
    expect(href()).toBe('/golf/dashboard/stats');
  });

  it('offers Last 10, Season and All time on the phone too', () => {
    const { container } = mount('season', true);
    const group = container.querySelector('[data-ch-span="season"]') as HTMLElement;
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Last 10', 'Season', 'All time']);
  });
});
