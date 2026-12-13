import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The app's signed-out first run (P015, owner 2026-12-13): the welcome in the App Store build only, once per device and
 * never over a link that came for something; the remembered address; the sign-in fields' autofill attributes; light
 * status-bar glyphs while sign in is up; and a refusal without a round trip when the device is offline.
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

import { INTRO_BOOT_ATTR, INTRO_SEEN_KEY, LAST_EMAIL_KEY, searchSkipsIntro, wantsIntro } from '../first-run';
import { SignIn } from '../SignIn';
import { clearSkyBoot, SKY_BOOT } from '../SkyScript';

const at = (path: string) => window.history.replaceState({}, '', path);
const welcome = () => screen.queryByRole('heading', { name: 'Welcome to GolfHelm' });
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

describe('the first-run welcome', () => {
  it('shows in the native shell on a first run, with its three rows and Continue, and nothing to sign up or demo', () => {
    native.is = true;
    render(<SignIn signIn={login} />);
    expect(welcome()).not.toBeNull();
    expect(screen.getByText('Rounds and stats')).toBeInTheDocument();
    expect(screen.getByText('Your team')).toBeInTheDocument();
    expect(screen.getByText('Team Hub')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Continue' })).toBeInTheDocument();
    expect(screen.queryByText(/create an account/i)).toBeNull();
    expect(screen.queryByText(/demo/i)).toBeNull();
    expect(screen.queryByRole('link', { name: /home/i })).toBeNull();
    expect(screen.queryByLabelText('Email')).toBeNull();
  });

  it('never shows on the web', () => {
    render(<SignIn signIn={login} />);
    expect(welcome()).toBeNull();
    expect(signInHeading()).not.toBeNull();
  });

  it('counts the app by its user agent too (the shell appends HelmSportsLabsApp)', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 (iPhone) HelmSportsLabsApp');
    render(<SignIn signIn={login} />);
    expect(welcome()).not.toBeNull();
    ua.mockRestore();
  });

  it.each(['/golf/login?returnTo=%2Fgolf%2Fjoin%2FABC', '/golf/login?message=password_reset', '/golf/login?view=forgot'])('is skipped when the address asks for something: %s', (path) => {
    native.is = true;
    at(path);
    render(<SignIn signIn={login} />);
    expect(welcome()).toBeNull();
  });

  it('is skipped once golf_intro_seen is set on this device', () => {
    native.is = true;
    localStorage.setItem(INTRO_SEEN_KEY, '1');
    render(<SignIn signIn={login} />);
    expect(welcome()).toBeNull();
    expect(signInHeading()).not.toBeNull();
  });

  it('Continue marks it seen and moves to sign in (Button gives the light tap)', async () => {
    native.is = true;
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await user.click(screen.getByRole('button', { name: 'Continue' }));
    expect(localStorage.getItem(INTRO_SEEN_KEY)).toBe('1');
    await waitFor(() => expect(signInHeading()).not.toBeNull());
    expect(hapticSpy).toHaveBeenCalledWith('press');
  });

  it('a sign-in that lands marks it seen too', async () => {
    // On the web (no welcome drawn), so the form is there to use; the mark is what the app reads next time.
    login.mockResolvedValue({ success: true, redirectTo: '/golf/dashboard' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} navigate={() => {}} />);
    await user.type(email(), 'coach@example.com');
    await user.type(password(), 'hunter22');
    await user.click(submit());
    await waitFor(() => expect(localStorage.getItem(INTRO_SEEN_KEY)).toBe('1'));
  });

  it('the pre-paint stamp follows the same rule, and React clears it once hydrated', () => {
    const ua = vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue('Mozilla/5.0 HelmSportsLabsApp');
    new Function(SKY_BOOT)();
    expect(document.documentElement.hasAttribute(INTRO_BOOT_ATTR)).toBe(true);
    document.documentElement.removeAttribute(INTRO_BOOT_ATTR);
    localStorage.setItem(INTRO_SEEN_KEY, '1');
    new Function(SKY_BOOT)();
    expect(document.documentElement.hasAttribute(INTRO_BOOT_ATTR)).toBe(false);
    localStorage.clear();
    at('/golf/login?returnTo=%2Fgolf%2Fjoin%2FABC');
    new Function(SKY_BOOT)();
    expect(document.documentElement.hasAttribute(INTRO_BOOT_ATTR)).toBe(false);
    ua.mockRestore();
    clearSkyBoot();
    document.documentElement.setAttribute(INTRO_BOOT_ATTR, '');
    at('/golf/login');
    render(<SignIn signIn={login} />);
    expect(document.documentElement.hasAttribute(INTRO_BOOT_ATTR)).toBe(false);
  });

  it('the rules, directly', () => {
    expect(searchSkipsIntro('?returnTo=/x')).toBe(true);
    expect(searchSkipsIntro('?message=password_reset')).toBe(true);
    expect(searchSkipsIntro('')).toBe(false);
    expect(wantsIntro(false, '')).toBe(false);
    expect(wantsIntro(true, '')).toBe(true);
    localStorage.setItem(INTRO_SEEN_KEY, '1');
    expect(wantsIntro(true, '')).toBe(false);
  });
});

describe('the remembered address', () => {
  it('fills Email in the app, without taking focus', async () => {
    native.is = true;
    localStorage.setItem(INTRO_SEEN_KEY, '1');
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
    localStorage.setItem(INTRO_SEEN_KEY, '1');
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
    localStorage.setItem(INTRO_SEEN_KEY, '1');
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
    expect(alert).toHaveTextContent('Unable to reach the server');
    expect(login).not.toHaveBeenCalled();
    expect(submit()).toBeEnabled();
    expect(hapticSpy).toHaveBeenCalledWith('error');
    vi.restoreAllMocks();
  });
});
