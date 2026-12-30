import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Sign-in and first-time setup say only what is known: a check that could not run is never an answer. Synthetic data only. */
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, redirect: vi.fn() }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => false }));
vi.mock('@/app/golf/actions/access-code', () => ({ validateAccessCode: vi.fn() }));
vi.mock('@/app/golf/actions/auth', () => ({ signupAction: vi.fn(), loginAction: vi.fn(), requestPasswordResetAction: vi.fn() }));
vi.mock('@/app/golf/actions/onboarding', () => ({ completePlayerOnboarding: vi.fn(), completeCoachOnboarding: vi.fn() }));
vi.mock('@/app/golf/actions/coach-entry', () => ({ getGolfCoachEntry: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ createTeamJoinRequest: vi.fn() }));
vi.mock('@/app/actions/demo-request', () => ({ submitDemoRequest: vi.fn() }));
const getUser = vi.hoisted(() => vi.fn());
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ auth: { getUser } }) }));
vi.mock('../screens/auth/SceneMount', () => ({ SceneMount: () => null }));
vi.mock('@/lib/motion/load-features', async () => {
  const { domAnimation, domMax } = await import('motion/react');
  return { loadFeatures: () => Promise.resolve(domAnimation), loadMaxFeatures: () => Promise.resolve(domMax) };
});

import { validateAccessCode } from '@/app/golf/actions/access-code';
import { ResetPassword } from '../screens/auth/ResetPassword';
import type { ResetWrites } from '../screens/auth/reset-writes';
import { SignedInReset } from '../screens/auth/SignedInReset';
import { SignIn } from '../screens/auth/SignIn';
import { CoachOnboard } from '../screens/onboard/CoachOnboard';
import { browserCoachGuard, resolveCoachEntry, type CoachGuardDeps } from '../screens/onboard/coach-guard';
import { Onboard } from '../screens/onboard/Onboard';
import type { Draft } from '../screens/onboard/flow';
import { checkCode } from '../screens/onboard/writes';

const GOOD = 'Birdie#2026';
const SENT = { success: true, message: 'ok' };
const writes = (over: Partial<ResetWrites> = {}): ResetWrites => ({
  verifyLink: vi.fn(async () => ({ ok: true as const, email: 'player@example.test', previous: null })),
  savePassword: vi.fn(async () => ({ ok: true as const })),
  revokeOthers: vi.fn(async () => true),
  requestReset: vi.fn(async () => SENT),
  ...over,
});
const heading = (name: string | RegExp) => screen.findByRole('heading', { name });

beforeEach(() => {
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
  window.sessionStorage.clear();
  window.history.replaceState(null, '', '/golf/reset-password?token_hash=abc123');
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('a reset link that could not be checked', () => {
  it('CH-15293 keeps the link, offers Try again, and the next try opens the form', async () => {
    const user = userEvent.setup();
    const verifyLink = vi.fn().mockResolvedValueOnce({ ok: false, unchecked: true }).mockResolvedValueOnce({ ok: false, unchecked: true }).mockResolvedValue({ ok: true, email: 'player@example.test', previous: null });
    const { container } = render(<ResetPassword writes={writes({ verifyLink })} />);
    await heading('We couldn’t check your link');
    expect(container.querySelector('[data-ch-code="CH-15293"]')).not.toBeNull();
    expect(screen.queryByText(/expired/i)).toBeNull();
    expect(window.location.search).toBe('?token_hash=abc123');
    await user.click(screen.getByRole('button', { name: /try again/i }));
    await waitFor(() => expect(verifyLink).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole('button', { name: /try again/i }));
    await heading('Choose a new password');
    expect(verifyLink.mock.calls).toEqual([['abc123'], ['abc123'], ['abc123']]);
    expect(window.location.search).toBe('');
  });
});

describe('after a new password is saved', () => {
  const saveWith = async (revoked: boolean) => {
    const user = userEvent.setup();
    render(<ResetPassword writes={writes({ revokeOthers: vi.fn(async () => revoked) })} initial={{ stage: 'form', email: 'player@example.test' }} />);
    await user.type(screen.getByLabelText('New password'), GOOD);
    await user.type(screen.getByLabelText('Confirm new password'), GOOD);
    await user.click(screen.getByRole('button', { name: /^save password/i }));
    await heading('Password updated');
  };

  it('CH-15932 says other devices were signed out only when they were', async () => {
    await saveWith(true);
    expect(screen.getByText('For your security, your other devices were signed out.')).toBeInTheDocument();
  });

  it('CH-15932 says so when they could not be', async () => {
    await saveWith(false);
    expect(screen.queryByText(/were signed out/)).toBeNull();
    expect(screen.getByText('We couldn’t sign out your other devices. They may still be signed in.')).toBeInTheDocument();
  });
});

describe('the way out of the new-password form', () => {
  it('goes to the dashboard, because the link already signed this device in', () => {
    render(<ResetPassword writes={writes()} initial={{ stage: 'form', email: 'player@example.test' }} />);
    expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Go to your dashboard' })).toHaveAttribute('href', '/golf/dashboard');
  });

  it('is still sign in while nobody is signed in', () => {
    render(<ResetPassword writes={writes()} initial={{ stage: 'expired' }} />);
    expect(screen.queryByRole('link', { name: /dashboard/i })).toBeNull();
    expect(screen.getAllByText(/sign in/i).length).toBeGreaterThan(0);
  });
});

describe('after asking for a reset link', () => {
  const askSignedIn = async (address: string) => {
    const user = userEvent.setup();
    const { container } = render(<SignedInReset email={address} requestReset={vi.fn(async () => SENT)} />);
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    await heading('Check your email');
    return { user, container };
  };

  it('CH-15921 never says a link was sent, only that one is on its way if there is an account', async () => {
    const { container } = await askSignedIn('player@example.test');
    expect(container.textContent).toContain('If this address has an account, a link is on its way');
    expect(container.textContent).toContain('player@example.test');
    expect(container.textContent).not.toMatch(/we sent/i);
  });

  it('CH-15921 a mistyped address can be fixed without typing it again', async () => {
    const { user } = await askSignedIn('playr@example.test');
    await user.click(screen.getByRole('button', { name: 'Change it' }));
    await heading('Reset password');
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('playr@example.test');
  });

  it('CH-15921 the same from sign in, and from a link that has expired', async () => {
    const user = userEvent.setup();
    window.history.replaceState(null, '', '/golf/login?view=forgot');
    const signIn = render(<SignIn signIn={vi.fn()} requestReset={vi.fn(async () => SENT)} />);
    await heading('Reset password');
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'playr@example.test');
    await user.click(screen.getByRole('button', { name: /send reset link/i }));
    await user.click(await screen.findByRole('button', { name: 'Change it' }));
    await heading('Reset password');
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('playr@example.test');
    signIn.unmount();

    render(<ResetPassword writes={writes()} initial={{ stage: 'expired' }} />);
    await user.type(screen.getByRole('textbox', { name: 'Email' }), 'playr@example.test');
    await user.click(screen.getByRole('button', { name: /send a new link/i }));
    await user.click(await screen.findByRole('button', { name: 'Change it' }));
    await heading('This link has expired');
    expect(screen.getByRole('textbox', { name: 'Email' })).toHaveValue('playr@example.test');
  });
});

describe('a new coach whose account could not be checked', () => {
  const COACH = { id: 'u1', email: 'coach@example.test', user_metadata: { first_name: 'Sam', last_name: 'Lee' } };
  const deps = (getUserDep: CoachGuardDeps['getUser']): CoachGuardDeps => ({ getUser: getUserDep, entry: async () => ({ path: '/golf/coach' }), hasCoachRow: async () => false, hasPlayerRow: async () => false, wait: async () => undefined });

  it('CH-15290 is offered Try again, never sent to Sign in, and gets the questions once the check answers', async () => {
    const read = vi.fn().mockResolvedValueOnce('timeout').mockResolvedValueOnce({ user: null, failed: true }).mockResolvedValue({ user: COACH, failed: false });
    const user = userEvent.setup();
    const { container } = render(<CoachOnboard deps={deps(read)} />);
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(container.querySelector('[data-ch-code="CH-15290"]')).not.toBeNull();
    await waitFor(() => expect(read).toHaveBeenCalledTimes(2));
    await user.click(await screen.findByRole('button', { name: 'Try again' }));
    expect(await heading('Set up your program.')).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('CH-15290 a check that throws is a failed check, not an endless wait', async () => {
    render(<CoachOnboard deps={deps(vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))} />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('waits for a slow answer', async () => {
    vi.useFakeTimers();
    getUser.mockImplementation(() => new Promise((resolve) => setTimeout(() => resolve({ data: { user: COACH }, error: null }), 5000)));
    const asked = browserCoachGuard().getUser();
    await vi.advanceTimersByTimeAsync(5000);
    expect(await asked).toEqual({ user: COACH, failed: false });
  });

  it('CH-15952 only a signed-out person goes to Sign in', async () => {
    const ask = async (error: unknown) => {
      getUser.mockResolvedValue({ data: { user: null }, error });
      return resolveCoachEntry({ ...deps(browserCoachGuard().getUser) });
    };
    const signIn = { kind: 'go', to: '/golf/login' };
    expect(await ask({ name: 'AuthSessionMissingError', status: 400 })).toEqual(signIn);
    expect(await ask({ status: 403, code: 'session_not_found' })).toEqual(signIn);
    expect(await ask({ name: 'AuthRetryableFetchError', status: 0 })).toEqual({ kind: 'failed' });
    expect(await ask({ name: 'AuthRetryableFetchError', status: 503 })).toEqual({ kind: 'failed' });
    expect(await ask({ status: 429 })).toEqual({ kind: 'failed' });
    expect(await ask({ name: 'AuthApiError', status: 401 })).toEqual({ kind: 'failed' });
    expect(await ask({ name: 'AuthApiError', status: 401, code: 'bad_jwt' })).toEqual(signIn);
    expect(await ask({ name: 'AuthRefreshDiscardedError', status: 409 })).toEqual({ kind: 'failed' });
  });
});

describe('a team code that could not be looked up', () => {
  it('CH-15010 is not a wrong code', async () => {
    vi.mocked(validateAccessCode).mockResolvedValueOnce({ scope: 'unchecked', teamName: null });
    expect(await checkCode('K7PQX4MN')).toEqual({ kind: 'net' });
    vi.mocked(validateAccessCode).mockResolvedValueOnce({ scope: 'invalid', teamName: null });
    expect(await checkCode('K7PQX4MN')).toEqual({ kind: 'bad' });
  });
});

describe('a player’s handicap', () => {
  const SEED: Partial<Draft> = { intent: 'code', code: 'K7PQX4MN', kind: 'roster', teamName: 'Varsity Golf', first: 'Sam', last: 'Lee', grad: 2027, email: 'player@example.test', accountMade: true, hcp: null };
  const saved = () => (JSON.parse(Object.values({ ...window.sessionStorage }).find((v) => v.includes('"hcp"'))!) as { d: Draft }).d.hcp;
  const open = () => {
    render(<Onboard start="game" seed={SEED} fixedHour={9} />);
    fireEvent.click(screen.getByRole('button', { name: 'I have one' }));
  };

  it('is nothing until the player sets a number', async () => {
    open();
    const slider = screen.getByRole('slider', { name: 'Handicap index' });
    expect(slider).toHaveAttribute('aria-valuetext', 'Not set yet');
    expect(document.querySelector('.ch-ox-hcp__val')).toHaveAttribute('data-none');
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    await waitFor(() => expect(screen.queryByRole('slider')).toBeNull());
    expect(saved()).toBeNull();
  });

  it('is the number the slider or a step sets, and 8 can be chosen by pressing it', () => {
    open();
    const slider = screen.getByRole('slider', { name: 'Handicap index' });
    fireEvent.click(slider);
    expect(saved()).toBe(8);
    expect(slider).toHaveAttribute('aria-valuetext', '8.0');
    fireEvent.change(slider, { target: { value: '12.4' } });
    expect(saved()).toBe(12.4);
    fireEvent.click(screen.getByRole('button', { name: 'I don’t have one yet' }));
    expect(saved()).toBeNull();
    expect(screen.queryByRole('slider')).toBeNull();
  });
});

describe('a form or a check that is over says so', () => {
  it('CH-15930 a reset form this device has signed in past says nothing was changed, and offers a new link', async () => {
    const w = writes({ savePassword: vi.fn(async () => ({ ok: false as const, failure: { kind: 'replaced' as const } })) });
    render(<ResetPassword writes={w} />);
    await heading('Choose a new password');
    fireEvent.change(screen.getByLabelText('New password'), { target: { value: GOOD } });
    fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: GOOD } });
    fireEvent.click(screen.getByRole('button', { name: /Save password/ }));
    await heading('This form is no longer open');
    expect(screen.getByText(/Your password wasn’t changed/)).toBeTruthy();
    expect(screen.queryByText('This link has expired')).toBeNull();
    expect(screen.getByRole('button', { name: /Send a new link/ })).toBeTruthy();
    expect(w.revokeOthers).not.toHaveBeenCalled();
  });

  it('CH-15010 a team code check with no answer stops waiting and reads as couldn’t check', async () => {
    vi.useFakeTimers();
    vi.mocked(validateAccessCode).mockReturnValueOnce(new Promise(() => {}));
    const said = vi.fn();
    void checkCode('K7PQX4MN').then(said);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(said).toHaveBeenCalledWith({ kind: 'net' });
  });
});
