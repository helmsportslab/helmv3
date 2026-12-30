// @vitest-environment jsdom
// Someone already signed in gets a Continue button that opens the link's `returnTo`. Only Helm's own pages may be opened.
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ returnTo: null as string | null, push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push, replace: vi.fn(), refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(h.returnTo === null ? {} : { returnTo: h.returnTo }),
}));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { signOut: vi.fn(), onAuthStateChange: () => ({ data: { subscription: { unsubscribe: vi.fn() } } }) } }),
}));
vi.mock('@/lib/demo/gate-probe', () => ({ probeSignedIn: async () => ({ id: 'u1' }) }));
vi.mock('@/components/auth/baseball-sign-in-form', () => ({ BaseballSignInForm: () => null }));
vi.mock('@/components/auth/baseball-auth-shell', () => ({
  AuthCard: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  AuthFooterLinks: () => null,
  AuthPendingDots: () => null,
  BaseballAuthShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));

import LoginPage from '../page';

describe('BaseballHelm sign in: where Continue may send you', () => {
  beforeEach(() => { h.returnTo = null; h.push.mockClear(); });
  afterEach(cleanup);

  it.each(['https://evil.example', '//evil.example', '/\\evil.example', '/baseball//evil.example', 'javascript:alert(1)'])(
    'a link to %s offers the dashboard',
    async (to) => {
      h.returnTo = to;
      render(<LoginPage />);
      fireEvent.click(await screen.findByRole('button', { name: 'Continue to Dashboard' }));
      expect(h.push.mock.calls).toEqual([['/baseball/dashboard/command-center']]);
    },
  );

  it('an invite still opens', async () => {
    h.returnTo = '/baseball/join/ABC123';
    render(<LoginPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(h.push.mock.calls).toEqual([['/baseball/join/ABC123']]);
  });
});
