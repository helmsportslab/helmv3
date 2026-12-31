import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn() }), usePathname: () => '/golf/player', useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/golf/actions/auth', () => ({}));
vi.mock('@/app/golf/actions/onboarding', () => ({}));

import { Onboard } from '../Onboard';

describe('the finished step', () => {
  it('draws on the server, where there is no window to ask about notifications', () => {
    expect(typeof window).toBe('undefined');
    expect(renderToString(createElement(Onboard, { start: 'done', seed: { first: 'Theo', last: 'Marchetti', accountMade: true, joinedTeam: true }, fixedHour: 9 }))).toContain('Go to your dashboard');
  });
});
