// @vitest-environment jsdom
// A sign-in link can name the page to open next (`returnTo`). Only Helm's own pages may be opened: a crafted link must not
// send someone who has just signed in, or who presses Continue, to another website.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({ returnTo: null as string | null, user: null as { id: string } | null, push: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: h.push, refresh: vi.fn() }),
  useSearchParams: () => new URLSearchParams(h.returnTo === null ? {} : { returnTo: h.returnTo }),
}));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ auth: { getUser: async () => ({ data: { user: h.user }, error: null }), signOut: vi.fn() } }),
}));
vi.mock('@/app/lifting/actions/auth', () => ({
  liftingLoginAction: async () => ({ success: true, redirectTo: '/lifting/dashboard' }),
}));

import LoginPage from '../page';

const HOSTILE = ['https://evil.example', '//evil.example', '/\\evil.example', '/lifting//evil.example', 'javascript:alert(1)'];

async function signIn() {
  render(<LoginPage />);
  fireEvent.change(await screen.findByLabelText('Email'), { target: { value: 'coach@example.com' } });
  fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'not-a-real-password' } });
  fireEvent.submit(screen.getByLabelText('Email').closest('form')!);
  await waitFor(() => expect(h.push).toHaveBeenCalled());
}

describe('Lift Lab sign in: where a link may send you', () => {
  beforeEach(() => { h.returnTo = null; h.user = null; h.push.mockClear(); });
  afterEach(cleanup);

  it.each(HOSTILE)('signing in from a link to %s opens the dashboard', async (to) => {
    h.returnTo = to;
    await signIn();
    expect(h.push.mock.calls).toEqual([['/lifting/dashboard']]);
  });

  it('signing in from an invite still returns to it', async () => {
    h.returnTo = '/lifting/join/abc123';
    await signIn();
    expect(h.push.mock.calls).toEqual([['/lifting/join/abc123']]);
  });

  it.each(HOSTILE)('already signed in, a link to %s offers the dashboard', async (to) => {
    h.returnTo = to;
    h.user = { id: 'u1' };
    render(<LoginPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue to Dashboard' }));
    expect(h.push.mock.calls).toEqual([['/lifting/dashboard']]);
  });

  it('already signed in, Continue still opens an invite', async () => {
    h.returnTo = '/lifting/join/abc123';
    h.user = { id: 'u1' };
    render(<LoginPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Continue' }));
    expect(h.push.mock.calls).toEqual([['/lifting/join/abc123']]);
  });
});
