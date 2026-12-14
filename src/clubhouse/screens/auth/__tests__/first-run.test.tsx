import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The app's signed-out first run (P015, owner 2026-12-13): sign in opens straight after the native ivory launch screen
 * (no welcome); the remembered address; the sign-in fields' autofill attributes; light status-bar glyphs while sign in
 * is up; and a refusal without a round trip when the device is offline.
 */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
const login = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/auth', () => ({ loginAction: login, requestPasswordResetAction: vi.fn() }));
const native = vi.hoisted(() => ({ is: false }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => native.is }));
vi.mock('../SceneMount', () => ({ SceneMount: () => null }));

import { LAST_EMAIL_KEY } from '../first-run';
import { SignIn } from '../SignIn';

const at = (path: string) => window.history.replaceState({}, '', path);
const signInHeading = () => screen.queryByRole('heading', { name: 'Sign in' });
const email = () => screen.getByLabelText('Email') as HTMLInputElement;
const password = () => screen.getByLabelText('Password') as HTMLInputElement;
const submit = () => screen.getByRole('button', { name: /^sign in$/i });

beforeEach(() => {
  native.is = false;
  localStorage.clear();
  sessionStorage.clear();
  at('/golf/login');
  delete document.documentElement.dataset.statusBar;
  Element.prototype.scrollIntoView = vi.fn();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe('no welcome', () => {
  it('the app opens straight on sign in, and nothing marks a first run', () => {
    native.is = true;
    render(<SignIn signIn={login} />);
    expect(signInHeading()).not.toBeNull();
    expect(screen.queryByText('Welcome to GolfHelm')).toBeNull();
    expect(document.documentElement.hasAttribute('data-ch-au-intro')).toBe(false);
    expect(localStorage.getItem('golf_intro_seen')).toBeNull();
  });
});

describe('the remembered address', () => {
  it('fills Email in the app, without taking focus', async () => {
    native.is = true;
    localStorage.setItem(LAST_EMAIL_KEY, 'coach@school.edu');
    render(<SignIn signIn={login} />);
    await waitFor(() => expect(email().value).toBe('coach@school.edu'));
    expect(email()).not.toHaveFocus();
    expect(password()).not.toHaveFocus();
  });

  it('is not filled on the web', () => {
    localStorage.setItem(LAST_EMAIL_KEY, 'coach@school.edu');
    render(<SignIn signIn={login} />);
    expect(email().value).toBe('');
  });

  it('a sign-in that lands in the app keeps the trimmed address', async () => {
    native.is = true;
    login.mockResolvedValue({ success: true, redirectTo: '/golf/dashboard' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} navigate={() => {}} />);
    await user.type(email(), '  coach@school.edu ');
    await user.type(password(), 'hunter22');
    await user.click(submit());
    await waitFor(() => expect(localStorage.getItem(LAST_EMAIL_KEY)).toBe('coach@school.edu'));
  });

  it('a refused sign-in keeps nothing', async () => {
    native.is = true;
    login.mockResolvedValue({ success: false, error: 'Invalid login credentials' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await user.type(email(), 'coach@school.edu');
    await user.type(password(), 'nope');
    await user.click(submit());
    await screen.findByRole('alert');
    expect(localStorage.getItem(LAST_EMAIL_KEY)).toBeNull();
  });
});

describe('the sign-in fields', () => {
  it('carry what autofill and the keyboard need', () => {
    render(<SignIn signIn={login} />);
    const e = email();
    expect(e).toHaveAttribute('type', 'email');
    expect(e).toHaveAttribute('autocomplete', 'username');
    expect(e).toHaveAttribute('autocapitalize', 'none');
    expect(e).toHaveAttribute('autocorrect', 'off');
    expect(e).toHaveAttribute('spellcheck', 'false');
    expect(e).toHaveAttribute('inputmode', 'email');
    expect(e).toHaveAttribute('enterkeyhint', 'next');
    expect(e).toHaveAttribute('placeholder', 'Email');
    expect(e).toHaveAttribute('data-helm-id', 'helm.auth.signin.email');
    const p = password();
    expect(p).toHaveAttribute('type', 'password');
    expect(p).toHaveAttribute('autocomplete', 'current-password');
    expect(p).toHaveAttribute('enterkeyhint', 'go');
    expect(p).toHaveAttribute('placeholder', 'Password');
    expect(screen.getByRole('button', { name: 'Show password' })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('link', { name: 'Have a team code?' })).toHaveAttribute('href', '/golf/join');
  });

  it('the eye ticks as it toggles', async () => {
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await user.click(screen.getByRole('button', { name: 'Show password' }));
    expect(hapticSpy).toHaveBeenCalledWith('select');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
  });
});

describe('the status bar', () => {
  it('asks for light glyphs while sign in is up, and puts back what was there', () => {
    document.documentElement.dataset.statusBar = 'dark';
    const { unmount } = render(<SignIn signIn={login} />);
    expect(document.documentElement.dataset.statusBar).toBe('light');
    unmount();
    expect(document.documentElement.dataset.statusBar).toBe('dark');
  });

  it('removes the attribute when there was none', () => {
    const { unmount } = render(<SignIn signIn={login} />);
    expect(document.documentElement.dataset.statusBar).toBe('light');
    unmount();
    expect(document.documentElement.hasAttribute('data-status-bar')).toBe(false);
  });
});

describe('offline at submit', () => {
  it('CH-15004 without a round trip, and Sign in stays pressable', async () => {
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await user.type(email(), 'coach@school.edu');
    await user.type(password(), 'hunter22');
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    fireEvent.click(submit());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveAttribute('data-ch-code', 'CH-15004');
    expect(alert).toHaveTextContent('Couldn’t reach GolfHelm. What you entered is kept. Try again.');
    expect(login).not.toHaveBeenCalled();
    expect(submit()).toBeEnabled();
    expect(hapticSpy).toHaveBeenCalledWith('error');
    vi.restoreAllMocks();
  });
});
