import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Where the email-change link lands (settings-13): it answers on any device, signed in there or not. */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const auth = vi.hoisted(() => ({ getSession: vi.fn(), updateUser: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth }) }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => false }));
vi.mock('../screens/auth/SceneMount', () => ({ SceneMount: () => null }));

import { chReport } from '../lib/track';
import { ConfirmEmail } from '../screens/auth/ConfirmEmail';
import { confirmEmailResult } from '../screens/auth/confirm-email-state';
import { createLiveWrites } from '../screens/settings/writes';

const CTX = { role: 'player' as const, userId: 'u1', email: 'old@unc.edu', coachId: null, playerId: 'p1', teamId: 't1', refresh: vi.fn() };
const at = (address: string) => window.history.replaceState(null, '', address);
const heading = (name: string) => screen.findByRole('heading', { name });

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('the email-change link', () => {
  it('CH-15980 a phone that never asked for the change still says it is made, and offers sign in', async () => {
    const user = userEvent.setup();
    at('/golf/confirm-email?code=abc');
    render(<ConfirmEmail />);
    await heading('Your new email is set');
    expect(screen.getByRole('status')).toHaveAttribute('data-ch-code', 'CH-15980');
    expect(screen.getByText(/Sign in with it from now on/)).toBeInTheDocument();
    // The one-time code does not stay in the address bar.
    expect(window.location.search).toBe('');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(router.push).toHaveBeenCalledWith('/golf/login');
  });

  it('CH-15980 the browser that is signed in carries on to the app', async () => {
    const user = userEvent.setup();
    auth.getSession.mockResolvedValue({ data: { session: { user: {} } }, error: null });
    at('/golf/confirm-email?code=abc');
    render(<ConfirmEmail />);
    await heading('Your new email is set');
    await user.click(screen.getByRole('button', { name: 'Continue to GolfHelm' }));
    expect(router.push).toHaveBeenCalledWith('/golf/dashboard');
  });

  it('CH-15981 the first of the two links says the other is still to be opened', async () => {
    at('/golf/confirm-email#message=Confirmation+link+accepted.+Please+proceed+to+confirm+link+sent+to+the+other+email');
    render(<ConfirmEmail />);
    await heading('One more link to open');
    expect(screen.getByText(/Until then, sign in with your old email/)).toBeInTheDocument();
    expect(window.location.hash).toBe('');
  });

  it('CH-15982 an old or used link says so, and that the new email may already work', async () => {
    at('/golf/confirm-email?error=access_denied&error_code=otp_expired#error=access_denied&error_code=otp_expired');
    render(<ConfirmEmail />);
    await heading('This link has expired');
    expect(screen.getByText(/Try your new email first/)).toBeInTheDocument();
    expect(chReport).not.toHaveBeenCalled();
  });

  it('CH-15437 holds "Checking your link" until this browser’s session is read, and a read that fails still answers', async () => {
    let fail: (err: Error) => void = () => {};
    auth.getSession.mockReturnValue(new Promise((_, no) => (fail = no)));
    at('/golf/confirm-email?code=abc');
    render(<ConfirmEmail />);
    expect(screen.getByRole('status')).toHaveTextContent('Checking your link');
    fail(new Error('storage off'));
    await heading('Your new email is set');
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeInTheDocument();
    expect(chReport).toHaveBeenCalled();
  });

  it('never calls an unproven change done: an address with no answer in it is not a success', () => {
    expect(confirmEmailResult('', '')).toBe('expired');
    expect(confirmEmailResult('?code=a&error=access_denied', '')).toBe('expired');
    expect(confirmEmailResult('', '#access_token=a&type=email_change')).toBe('done');
  });

  it('Settings sends the link to this page, not through the sign-in callback', async () => {
    auth.updateUser.mockResolvedValue({ data: {}, error: null });
    await createLiveWrites(CTX).changeEmail('new@unc.edu');
    await waitFor(() => expect(auth.updateUser).toHaveBeenCalledWith({ email: 'new@unc.edu' }, { emailRedirectTo: `${window.location.origin}/golf/confirm-email` }));
  });
});
