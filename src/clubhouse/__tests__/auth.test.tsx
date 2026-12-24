import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { readFileSync } from 'node:fs';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** Sign in and the welcome (P015): every numbered state in docs/clubhouse/catalog/auth.md, found by its number. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
const report = vi.hoisted(() => vi.fn());
vi.mock('../lib/track', () => ({ chReport: report, chTrail: vi.fn(), chTagSession: vi.fn() }));
const logError = vi.hoisted(() => vi.fn());
vi.mock('@/lib/error-logging', () => ({ logError }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
const redirect = vi.hoisted(() =>
  vi.fn((to: string) => {
    throw new Error(`REDIRECT:${to}`);
  }),
);
vi.mock('next/navigation', () => ({ useRouter: () => router, redirect }));
const login = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/auth', () => ({ loginAction: login }));
const native = vi.hoisted(() => ({ is: false }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => native.is }));
// The scene has its own tests below; here it is a marker that, like the real one, draws only once the viewer's clock is known.
vi.mock('../screens/auth/SceneMount', async () => {
  const { useLocalHour } = await import('../screens/auth/use-hour');
  return {
    SceneMount: ({ camera, play }: { camera?: string; play?: boolean }) => (useLocalHour() === null ? null : <div data-testid="scene" data-camera={camera} data-play={String(!!play)} />),
  };
});
vi.mock('@/clubhouse/gate', () => ({ isClubhouseFor: () => true }));
vi.mock('@/clubhouse/routes/auth', () => ({ ClubhouseSignInRoute: () => <p>The Clubhouse sign in</p>, ClubhouseWelcomeRoute: () => <p>The Clubhouse welcome</p> }));

import LoginPage from '@/app/golf/(auth)/login/page';
import WelcomePage from '@/app/golf/(auth)/welcome/page';
import { useAppearancePreferences } from '@/hooks/golf/use-appearance-preferences';
import { STALE_BUNDLE_RELOAD_KEY } from '@/lib/auth/golf-sign-in-logic';
import { PREVIEW_AUTH_NOW, PREVIEW_WELCOME_CAUGHT_UP, PREVIEW_WELCOME_COACH, PREVIEW_WELCOME_FAILED, PREVIEW_WELCOME_FIRST, PREVIEW_WELCOME_NO_NAME, PREVIEW_WELCOME_PLAYER } from '../preview/fixtures-auth';
import { SignIn } from '../screens/auth/SignIn';
import { Welcome } from '../screens/auth/Welcome';
import { WelcomeStage } from '../screens/auth/WelcomeStage';
import { FixedClock } from '../screens/auth/use-hour';
import { GolfScene } from '../screens/auth/GolfScene';
import { HANDOFF_MS, OPENING_MS, OPENING_PUSH_MS, OPENING_WAIT_MAX_MS, WELCOME_PHONE_AUTO_MS } from '../screens/auth/auth-motion';
import { useGlide } from '../screens/auth/use-glide';

let reduced = false;
const setMedia = (opts: { reduced?: boolean; phone?: boolean } = {}) => {
  reduced = opts.reduced ?? false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce') ? reduced : query.includes('max-width') ? !!opts.phone : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));
};
const at = (path: string) => window.history.replaceState({}, '', path);

beforeEach(() => {
  setMedia();
  native.is = false;
  sessionStorage.clear();
  localStorage.clear();
  at('/golf/login');
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const email = () => screen.getByLabelText('Email') as HTMLInputElement;
const password = () => screen.getByLabelText('Password') as HTMLInputElement;
const submit = () => screen.getByRole('button', { name: /^sign in$/i });
const fill = async (user: ReturnType<typeof userEvent.setup>, e = 'coach@example.com', p = 'hunter22') => {
  await user.type(email(), e);
  await user.type(password(), p);
};

describe('the sign-in screen', () => {
  it('CH-15907 renders the form in the server markup, with no scene and no clock in it', () => {
    const html = renderToString(<SignIn />);
    expect(html).toContain('id="golf-signin-email"');
    expect(html).toContain('Forgot password?');
    expect(html).not.toContain('data-testid="scene"');
    expect(html).not.toMatch(/Good (morning|afternoon|evening)/);
  });

  it('CH-15601 hydrates without a mismatch, then draws the course from the viewer clock', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2025, 9, 14, 21, 30));
    const html = renderToString(<SignIn />);
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);
    const onRecoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, <SignIn />, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector('[data-testid="scene"]')).not.toBeNull();
    // 9:30 pm: the wordmark over the sky flips to ivory (the welcome's type does the same).
    expect(container.querySelector('.ch-au-photo')?.hasAttribute('data-dark')).toBe(true);
    act(() => root?.unmount());
    container.remove();
  });

  it('CH-15101 CH-15703 never hands the server an empty credential pair', () => {
    render(<SignIn signIn={login} />);
    fireEvent.submit(screen.getByRole('form', { name: /sign in to golfhelm/i }));
    expect(login).not.toHaveBeenCalled();
    const alert = screen.getByRole('alert');
    expect(alert).toHaveTextContent('Enter your email and password to sign in.');
    expect(alert).toHaveAttribute('data-ch-code', 'CH-15101');
    // Haptics v2 (on purpose): the form's own refusal is silent; the notice and the focused field say it (Article XX).
    expect(hapticSpy).not.toHaveBeenCalled();
    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(password()).not.toHaveAttribute('aria-invalid');
    expect(email()).toHaveFocus();
  });

  it('P015 D2 Sign in is always there once the page is live, and checks the fields when pressed: nothing is sent until both are filled', async () => {
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await waitFor(() => expect(submit()).toBeEnabled());
    await user.type(email(), 'coach@example.com');
    await user.click(submit());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveAttribute('data-ch-code', 'CH-15101');
    expect(login).not.toHaveBeenCalled();
    // A3: the ring marks only the field the refusal names.
    expect(password()).toHaveAttribute('aria-invalid', 'true');
    expect(password().closest('.ch-au-input')).toHaveAttribute('data-invalid', 'true');
    expect(email().closest('.ch-au-input')).not.toHaveAttribute('data-invalid');
    await user.type(password(), 'hunter22');
    expect(submit()).toBeEnabled();
  });

  it('CH-15001 CH-15802 CH-15701 CH-15704 a credentials rejection is about both fields, focuses Password, and buzzes an error', async () => {
    login.mockResolvedValue({ success: false, error: 'Invalid login credentials' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That email and password don’t match. Check them and try again.');
    expect(alert).toHaveAttribute('data-ch-code', 'CH-15001');
    expect(alert).toHaveClass('ch-au-notice--danger');
    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(password()).toHaveAttribute('aria-invalid', 'true');
    // P015-A3: credentials name neither field, so neither is ringed; the flush notice says it.
    expect(document.querySelector('.ch-au-input[data-invalid]')).toBeNull();
    expect(email()).toHaveAttribute('aria-describedby', alert.id);
    // First run (owner, 2026-12-13): the address is usually right, so the cursor goes back to Password.
    await waitFor(() => expect(password()).toHaveFocus());
    // Haptics v2 (on purpose): no press on the tap; the answer is the moment's one haptic.
    expect(hapticSpy).not.toHaveBeenCalledWith('press');
    expect(hapticSpy.mock.calls).toEqual([['error']]);
    expect(login).toHaveBeenCalledWith('coach@example.com', 'hunter22', undefined);
    expect(router.push).not.toHaveBeenCalled();
  });

  it('CH-15001 the server’s wrong-password text reads as the design’s, both fields marked, the attempts kept (Q-98)', async () => {
    login.mockResolvedValue({ success: false, error: 'Invalid email or password (2 attempts remaining)' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('That email and password don’t match. Check them and try again.');
    expect(alert).toHaveTextContent('2 attempts remaining before the account is locked for a while.');
    expect(alert).toHaveAttribute('data-ch-code', 'CH-15001');
    expect(email()).toHaveAttribute('aria-invalid', 'true');
  });

  it('CH-15007 any other server sentence (a lockout) is shown as it was said, and marks no field', async () => {
    login.mockResolvedValue({ success: false, error: 'Too many login attempts. Please try again in 14 minutes.' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Too many login attempts. Please try again in 14 minutes.');
    expect(alert).toHaveAttribute('data-ch-code', 'CH-15007');
    expect(email()).not.toHaveAttribute('aria-invalid');
  });

  it.each([
    ['CH-15002', 'Email not confirmed', 'Confirm your email before signing in. The link is in your inbox.', 'warning', 'warning'],
    ['CH-15003', 'Too many requests', 'Too many tries. Wait a minute, then try again.', 'warning', 'warning'],
    ['CH-15004', 'fetch failed', 'Couldn’t reach GolfHelm. What you entered is kept. Try again.', 'danger', 'error'],
  ])('%s %s is worded, toned and felt as the design says (CH-15703 CH-15704)', async (code, server, words, tone, felt) => {
    login.mockResolvedValue({ success: false, error: server });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent(words);
    expect(alert).toHaveAttribute('data-ch-code', code);
    expect(alert).toHaveClass(`ch-au-notice--${tone}`);
    expect(hapticSpy).toHaveBeenLastCalledWith(felt);
    expect(email()).not.toHaveAttribute('aria-invalid');
  });

  it('CH-15402 shows it is signing in, and stays that way while it navigates away', async () => {
    let finish: (v: unknown) => void = () => {};
    login.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    const busy = await screen.findByRole('button', { name: /signing in/i });
    expect(busy).toHaveAttribute('aria-busy', 'true');
    expect(busy).toBeDisabled();
    expect(busy).toHaveAttribute('data-ch-code', 'CH-15402');
    await act(async () => finish({ success: false, error: 'Too many requests' }));
  });

  it('CH-15402 blocks repeated form submission until a refusal allows retry', async () => {
    let finish: (v: unknown) => void = () => {};
    login.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    const form = screen.getByRole('form', { name: /sign in to golfhelm/i });
    act(() => { fireEvent.submit(form); fireEvent.submit(form); });
    expect(login).toHaveBeenCalledTimes(1);
    await act(async () => finish({ success: false, error: 'Too many requests' }));
    await waitFor(() => expect(submit()).toBeEnabled());
    fireEvent.submit(form);
    expect(login).toHaveBeenCalledTimes(2);
    await screen.findByRole('alert');
  });

  it('CH-15902 CH-15601 CH-15702 a sign-in that lands opens the course, then goes to the welcome (role routing through next)', async () => {
    login.mockResolvedValue({ success: true, redirectTo: '/golf/dashboard' });
    const user = userEvent.setup();
    const { container } = render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(container.querySelector('.ch-au')?.getAttribute('data-phase')).toBe('opening'));
    expect(hapticSpy).toHaveBeenCalledWith('success');
    // The form is out of reach (and of the screen reader) while the course takes the frame.
    const panel = container.querySelector('.ch-au-panel') as HTMLElement;
    expect(panel.getAttribute('aria-hidden')).toBe('true');
    expect(panel.hasAttribute('inert')).toBe(true);
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/golf/welcome?next=%2Fgolf%2Fdashboard'), { timeout: OPENING_MS + 2000 });
    expect(router.push).toHaveBeenCalledTimes(1);
    // F-29: refreshing /golf/login with the new session redirected to /golf/dashboard before the welcome.
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('fetches the exact welcome address as the sign-in lands, and asks for it only once the panel has left (owner, 2026-11-29: "choppy")', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    login.mockResolvedValue({ success: true, redirectTo: '/golf/dashboard' });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { container } = render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(container.querySelector('.ch-au')?.getAttribute('data-phase')).toBe('opening'));
    // The request runs alongside the opening, in full, for the address the push will use (the mount's bare /golf/welcome never matched it).
    expect(router.prefetch).toHaveBeenCalledWith('/golf/welcome?next=%2Fgolf%2Fdashboard', { kind: 'full' });
    // The old ask, 430ms in, swapped the route under a panel still on the screen.
    await act(async () => void vi.advanceTimersByTime(OPENING_PUSH_MS + 20));
    expect(router.push).not.toHaveBeenCalled();
    // The panel's slide ends: now the welcome.
    const panel = container.querySelector('.ch-au-panel') as HTMLElement;
    const end = new Event('transitionend', { bubbles: true }) as TransitionEvent;
    Object.defineProperty(end, 'propertyName', { value: 'transform' });
    await act(async () => void panel.dispatchEvent(end));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/golf/welcome?next=%2Fgolf%2Fdashboard'));
    expect(router.push).toHaveBeenCalledTimes(1);
  });

  it('asks for the welcome anyway when the panel’s slide never reports its end', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    login.mockResolvedValue({ success: true, redirectTo: '/golf/dashboard' });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const { container } = render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(container.querySelector('.ch-au')?.getAttribute('data-phase')).toBe('opening'));
    expect(OPENING_WAIT_MAX_MS).toBeGreaterThan(OPENING_MS);
    await act(async () => void vi.advanceTimersByTime(OPENING_WAIT_MAX_MS + 20));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/golf/welcome?next=%2Fgolf%2Fdashboard'));
  });

  it('CH-15902 goes straight to onboarding, with the invite code, when the person has no profile yet', async () => {
    sessionStorage.setItem('golf_login_returnTo', '/golf/join/ABC123');
    login.mockResolvedValue({ success: true, redirectTo: '/golf/player' });
    const user = userEvent.setup();
    const { container } = render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/golf/player?joinCode=ABC123'));
    expect(container.querySelector('.ch-au')?.getAttribute('data-phase')).toBe('login');
    expect(sessionStorage.getItem('golf_login_returnTo')).toBeNull();
  });

  it('CH-15902 never follows a returnTo that is not a safe internal path', async () => {
    sessionStorage.setItem('golf_login_returnTo', '//evil.example/x');
    login.mockResolvedValue({ success: true, redirectTo: '/golf/coach' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/golf/coach'));
  });

  it('CH-15901 keeps the returnTo and the demo ref through the round trip, and hands the ref to the server', async () => {
    at('/golf/login?returnTo=/golf/join/ABC123&ref=coach_nick_rini');
    login.mockResolvedValue({ success: true, redirectTo: '/golf/dashboard' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await waitFor(() => expect(sessionStorage.getItem('golf_login_returnTo')).toBe('/golf/join/ABC123'));
    expect(sessionStorage.getItem('golf_login_ref')).toBe('coach_nick_rini');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/golf/signup?returnTo=%2Fgolf%2Fjoin%2FABC123');
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(login).toHaveBeenCalledWith('coach@example.com', 'hunter22', 'coach_nick_rini'));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith('/golf/welcome?next=%2Fgolf%2Fjoin%2FABC123'), { timeout: OPENING_MS + 2000 });
    expect(sessionStorage.getItem('golf_login_ref')).toBeNull();
    expect(sessionStorage.getItem('golf_login_returnTo')).toBeNull();
  });

  it('CH-15906 reloads once on a stale bundle, then says so', async () => {
    const reload = vi.fn();
    vi.stubGlobal('location', { ...window.location, reload, search: '' });
    login.mockRejectedValue(new Error('An unexpected response was received from the server.'));
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(sessionStorage.getItem(STALE_BUNDLE_RELOAD_KEY)).toBe('1');
    expect(screen.queryByRole('alert')).toBeNull();
    // After the reload (a fresh page, the tab's guard still set) a broken deploy cannot loop the screen.
    cleanup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    // Info tone: it is announced politely (status), not as an alert, since nothing is wrong with the account.
    const notice = (await screen.findByText('The app just updated. Sign in once more.')).closest('.ch-au-notice') as HTMLElement;
    expect(notice).toHaveAttribute('role', 'status');
    expect(notice).toHaveAttribute('data-ch-code', 'CH-15005');
    expect(notice).toHaveClass('ch-au-notice--info');
    expect(reload).toHaveBeenCalledTimes(1);
    expect(hapticSpy).toHaveBeenLastCalledWith('error');
  });

  it('CH-15006 reports anything else that throws, and says so plainly', async () => {
    login.mockRejectedValue(new Error('socket hang up'));
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t sign you in. Try again.');
    expect(alert).toHaveAttribute('data-ch-code', 'CH-15006');
    expect(logError).toHaveBeenCalledWith(expect.any(Error), expect.objectContaining({ action: 'loginAction' }), 'high');
    expect(submit()).toBeEnabled();
  });

  it('CH-15904 shows the notice the URL names, for the middleware and the other auth pages', async () => {
    at('/golf/login?message=session_expired');
    render(<SignIn signIn={login} />);
    const notice = await screen.findByText('Your session ended. Sign in again.');
    expect(notice.closest('[role="status"]')).toHaveAttribute('data-ch-code', 'CH-15904');
  });

  it('CH-15904 a link that could not finish says so on sign in (settings-13)', async () => {
    at('/golf/login?error=auth_failed');
    render(<SignIn signIn={login} />);
    const notice = await screen.findByText('That link has expired or was already used. Sign in with your email and password.');
    expect(notice.closest('[data-ch-code]')).toHaveAttribute('data-ch-code', 'CH-15904');
    // Said once, like the other notices: a refresh is a plain sign-in.
    expect(window.location.search).toBe('');
    cleanup();
    at('/golf/login?error=something_else');
    render(<SignIn signIn={login} />);
    expect(document.querySelector('[data-ch-code="CH-15904"]')).toBeNull();
  });

  it('CH-15904 says it once: the key leaves the address, returnTo stays, and a refresh is a plain sign-in', async () => {
    at('/golf/login?message=session_expired&returnTo=%2Fgolf%2Fadmin%2Fcrm');
    render(<SignIn signIn={login} />);
    expect(await screen.findByText('Your session ended. Sign in again.')).toBeInTheDocument();
    expect(window.location.search).toBe('?returnTo=%2Fgolf%2Fadmin%2Fcrm');
    cleanup();
    render(<SignIn signIn={login} />);
    await waitFor(() => expect(submit()).toBeEnabled());
    expect(screen.queryByText('Your session ended. Sign in again.')).toBeNull();
  });

  it('CH-15905 has no way back home and no sign-up inside the App Store build', async () => {
    native.is = true;
    render(<SignIn signIn={login} />);
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Create an account' })).toBeNull());
    expect(screen.queryByRole('link', { name: 'Back to home' })).toBeNull();
    cleanup();
    native.is = false;
    render(<SignIn signIn={login} />);
    expect(await screen.findByRole('link', { name: 'Back to home' })).toHaveAttribute('data-ch-code', 'CH-15905');
    expect(screen.getByRole('link', { name: 'Create an account' })).toHaveAttribute('href', '/golf/signup');
  });

  it('CH-15801 CH-15804 puts a skip link first, and keeps the course out of the reading order', () => {
    const { container } = render(<SignIn signIn={login} />);
    const skip = screen.getByRole('link', { name: 'Skip to sign in' });
    expect(skip).toHaveAttribute('href', '#ch-au-form');
    expect(skip).toHaveAttribute('data-ch-code', 'CH-15801');
    expect(container.querySelector('#ch-au-form')).not.toBeNull();
    expect(container.querySelector('.ch-au-photo')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('.ch-au-photo')).toHaveAttribute('data-ch-code', 'CH-15804');
  });

  it('CH-15805 gives the password eye a name and a pressed state, and a hit area past 44px', async () => {
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    const eye = screen.getByRole('button', { name: 'Show password' });
    expect(eye).toHaveAttribute('aria-pressed', 'false');
    await user.click(eye);
    expect(password()).toHaveAttribute('type', 'text');
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
    const css = readFileSync('src/clubhouse/styles/auth.css', 'utf8');
    expect(css).toMatch(/\.ch-au-eye::after\s*{[^}]*inset:\s*-7px/);
  });

  it('CH-15909 the phone layout breaks at the same width as useChPhone, in the same stylesheet as desktop', () => {
    const css = readFileSync('src/clubhouse/styles/auth.css', 'utf8');
    const hook = readFileSync('src/clubhouse/lib/phone-query.ts', 'utf8');
    expect(hook).toContain("CH_PHONE_QUERY = '(max-width: 820px), (max-height: 500px) and (pointer: coarse)'");
    expect(css).toContain('@media (max-width: 820px)');
    // Desktop and phone are one structure: a label over its own rounded box on both, the phone's on Sign in's radius
    // (owner 2026-10-13; the grouped-row sheet is retired), not a second form.
    expect(css).toMatch(/@media \(max-width: 820px\)[\s\S]*\.ch-au-fields\s*{[^}]*gap: 16px/); // the 4pt scale (row 33)
    expect(css).toMatch(/@media \(max-width: 820px\)[\s\S]*\.ch-au-input\s*{[^}]*border-radius: var\(--ch-radius-md\)/); // the radius steps (row 35)
    expect(css).not.toMatch(/\.ch-au-field \+ \.ch-au-field::before/);
    // Both "Forgot password?" links are in the markup and CSS shows one.
    render(<SignIn signIn={login} />);
    expect(screen.getAllByRole('link', { name: 'Forgot password?' })).toHaveLength(2);
    expect(css).toMatch(/\.ch-au-forgot--field\s*{\s*display: none/);
  });

  it('CH-15910 Enter in Email moves to Password, Enter in Password signs in, and a focused field brings the button into view', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    login.mockResolvedValue({ success: false, error: 'Too many requests' });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<SignIn signIn={login} />);
    await user.type(email(), 'coach@example.com{Enter}');
    expect(login).not.toHaveBeenCalled();
    expect(password()).toHaveFocus();
    await user.type(password(), 'hunter22');
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    await act(async () => void vi.advanceTimersByTime(400));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' });
    await user.keyboard('{Enter}');
    await waitFor(() => expect(login).toHaveBeenCalledWith('coach@example.com', 'hunter22', undefined));
  });

  it('phone keyboard lift: the sheet rises on focus, not on the touch, so a tap on Password lands on Password', async () => {
    setMedia({ phone: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = render(<SignIn signIn={login} />);
    const root = container.querySelector<HTMLElement>('.ch-au')!;
    // iOS focuses the field under the finger as it lifts; moving the sheet on the touch moved Password away first.
    fireEvent.pointerDown(password());
    expect(root.dataset.kb).toBeUndefined();
    act(() => password().focus());
    expect(root.dataset.kb).toBe('up');
    // Email to Password is a blur and a focus in one turn: the sheet stays up.
    act(() => email().focus());
    await act(async () => void vi.advanceTimersByTime(100));
    expect(root.dataset.kb).toBe('up');
    act(() => email().blur());
    await act(async () => void vi.advanceTimersByTime(100));
    expect(root.dataset.kb).toBe('down');
  });

  it('phone keyboard lift: rises at once, with no held first frame and no scroll after it (owner, 2026-10-16)', async () => {
    setMedia({ phone: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { container } = render(<SignIn signIn={login} />);
    const panel = container.querySelector<HTMLElement>('.ch-au-panel')!;
    act(() => email().focus());
    expect(container.querySelector<HTMLElement>('.ch-au')!.dataset.kb).toBe('up');
    expect(panel.hasAttribute('data-ch-hold')).toBe(false);
    await act(async () => void vi.advanceTimersByTime(400));
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it('phone keyboard lift: Sign in pressed keeps the sheet up while the attempt runs, and a refusal leaves it up', async () => {
    setMedia({ phone: true });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let answer!: (r: unknown) => void;
    login.mockReturnValue(new Promise((ok) => (answer = ok)));
    const { container } = render(<SignIn signIn={login} />);
    const root = container.querySelector<HTMLElement>('.ch-au')!;
    act(() => email().focus());
    fireEvent.change(email(), { target: { value: 'coach@example.com' } });
    act(() => password().focus());
    fireEvent.change(password(), { target: { value: 'hunter22' } });
    expect(root.dataset.kb).toBe('up');
    // The tap on Sign in blurs the field (the keyboard goes); the sheet does not drop with it.
    fireEvent.pointerDown(submit());
    act(() => password().blur());
    fireEvent.click(submit());
    await act(async () => void vi.advanceTimersByTime(1000));
    expect(root.dataset.kb).toBe('up');
    // Refused: the cursor goes back to a field, and the sheet never moved.
    await act(async () => answer({ success: false, error: 'Invalid login credentials' }));
    await act(async () => void vi.advanceTimersByTime(400));
    expect(root.dataset.kb).toBe('up');
    expect([email(), password()]).toContain(document.activeElement);
  });

  it('carries the autofill and keyboard attributes password managers and iOS need', () => {
    render(<SignIn signIn={login} />);
    expect(email()).toHaveAttribute('autocomplete', 'username');
    expect(email()).toHaveAttribute('inputmode', 'email');
    expect(email()).toHaveAttribute('enterkeyhint', 'next');
    expect(password()).toHaveAttribute('autocomplete', 'current-password');
    expect(password()).toHaveAttribute('enterkeyhint', 'go');
  });

  it('idle marker: the form signs in through the server action only, never from the browser', () => {
    // loginAction resets the shared idle marker in the response that sets the session cookies; a browser-side
    // sign-in would skip that, and middleware would sign the fresh session straight out again.
    const src = readFileSync('src/clubhouse/screens/auth/SignInForm.tsx', 'utf8');
    expect(src).toMatch(/import \{ loginAction \} from '@\/app\/golf\/actions\/auth'/);
    expect(src).toMatch(/signIn = loginAction/);
    expect(src).not.toMatch(/signInWithPassword|supabase\/client|createClient/);
    const action = readFileSync('src/app/golf/actions/auth.ts', 'utf8');
    expect(action.indexOf('await resetSessionIdleMarker()')).toBeGreaterThan(-1);
  });
});

describe('the sign-in micro-motion', () => {
  const css = () => readFileSync('src/clubhouse/styles/auth.css', 'utf8');
  const fields = () => document.querySelector('.ch-au-fields') as HTMLElement;

  it('CH-15607 the key holds both labels in one cell, reads only the one showing, and is drawn unlit when off, lit in flight', async () => {
    let finish: (v: unknown) => void = () => {};
    login.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    expect(document.querySelector('.ch-au-key__busy')).toHaveAttribute('aria-hidden', 'true');
    expect(document.querySelector('.ch-au-key__idle')).not.toHaveAttribute('aria-hidden');
    await fill(user);
    await user.click(submit());
    const busy = await screen.findByRole('button', { name: /^signing in…$/i });
    expect(busy.querySelector('.ch-au-key')).toHaveAttribute('data-busy');
    expect(busy.querySelector('.ch-au-key__idle')).toHaveAttribute('aria-hidden', 'true');
    expect(busy.querySelector('.ch-au-key__busy')).not.toHaveAttribute('aria-hidden');
    // Off is drawn, not faded: the shared opacity and desaturation are undone, the unlit face is the soft well, and in
    // flight (also disabled) the face stays lifted so the key is the lit green.
    expect(css()).toMatch(/\.ch-au-submit \.ch-btn:disabled \{\s*opacity: 1;\s*filter: none;/);
    expect(css()).toMatch(/\.ch-au-submit \.ch-btn::before \{[^}]*background: var\(--ch-well-soft-bg\)/);
    // Held only until hydrated, it is drawn lit (data-ch-prehydrate): drawn unlit, it lit itself at hydration on every load.
    expect(css()).toMatch(/\.ch-au-submit \.ch-btn:disabled:not\(\[aria-busy='true'\], \[data-ch-prehydrate\]\)::before \{\s*opacity: 1;/);
    await act(async () => finish({ success: false, error: 'Too many requests' }));
  });

  it('CH-15608 the last refusal stays, stepped back, while the next attempt is in flight, and the answer replaces it', async () => {
    let finish: (v: unknown) => void = () => {};
    login.mockResolvedValueOnce({ success: false, error: 'Invalid login credentials' }).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    await fill(user);
    await user.click(submit());
    const first = await screen.findByRole('alert');
    expect(first.closest('.ch-au-err')).not.toHaveAttribute('data-stale');
    await user.click(submit());
    await screen.findByRole('button', { name: /signing in/i });
    // Clearing it here pulled the button up under the pointer; it stays, at half strength.
    expect(screen.getByRole('alert')).toBe(first);
    expect(first.closest('.ch-au-err')).toHaveAttribute('data-stale');
    await act(async () => finish({ success: false, error: 'Invalid login credentials' }));
    await waitFor(() => expect(screen.getByRole('alert')).not.toBe(first));
    expect(screen.getByRole('alert').closest('.ch-au-err')).not.toHaveAttribute('data-stale');
    expect(screen.getByRole('alert')).toHaveAttribute('data-ch-code', 'CH-15001');
  });

  it('CH-15608 what a refusal moves glides from where it was drawn, on transform only, and not at all under reduced motion', () => {
    const panel = document.createElement('div');
    const form = document.createElement('form');
    const row = document.createElement('div');
    const hidden = document.createElement('a');
    const tops = new Map<HTMLElement, number>([[panel, 8], [form, 184], [row, 585], [hidden, 0]]);
    // WebKit makes an element whose transform is running its children's offsetParent: once the form glides, the row's
    // offsetTop is measured from the form. Reading it against the panel then put the row 147px out (a glide upward).
    let formGliding = false;
    const animate = vi.fn(function (this: HTMLElement, _keyframes: Keyframe[], _options: KeyframeAnimationOptions) {
      if (this === form) formGliding = true;
    });
    for (const el of [panel, form, row, hidden]) {
      Object.defineProperty(el, 'offsetTop', { get: () => (el === row && formGliding ? tops.get(row)! - tops.get(form)! : tops.get(el)) });
      Object.defineProperty(el, 'offsetParent', { get: () => (el === panel || el === hidden ? null : el === row && formGliding ? form : panel) });
      Object.assign(el, { animate, getAnimations: () => [] });
    }
    const gliders = [{ ref: { current: form } }, { ref: { current: row }, within: { current: form } }, { ref: { current: hidden }, within: { current: form } }];
    const { result, rerender } = renderHook(({ reduced }) => useGlide(reduced, gliders), { initialProps: { reduced: false } });
    // A refusal lands: the centred form rises 37px and the button row, inside it, drops 75px below where it was.
    result.current.capture();
    tops.set(form, 147).set(row, 623);
    result.current.play();
    expect(animate).toHaveBeenCalledTimes(2);
    expect(animate.mock.calls[0]?.[0]).toEqual([{ transform: 'translateY(37px)' }, { transform: 'translateY(0)' }]);
    expect(animate.mock.calls[1]?.[0]).toEqual([{ transform: 'translateY(-75px)' }, { transform: 'translateY(0)' }]);
    expect(animate.mock.calls[1]?.[1]).toMatchObject({ duration: 260, id: 'ch-au-glide' });
    // Nothing captured, nothing played; and reduced motion takes the new layout at once.
    animate.mockClear();
    formGliding = false;
    result.current.play();
    rerender({ reduced: true });
    result.current.capture();
    tops.set(form, 184).set(row, 585);
    result.current.play();
    expect(animate).not.toHaveBeenCalled();
  });

  it('CH-15609 a refusal about the fields shakes them once, again on a second, and never for one that marks no field', async () => {
    login.mockResolvedValue({ success: false, error: 'Invalid login credentials' });
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    expect(fields()).not.toHaveAttribute('data-shake');
    await fill(user);
    await user.click(submit());
    await screen.findByRole('alert');
    expect(fields()).toHaveAttribute('data-shake', 'a');
    expect(fields()).toHaveAttribute('data-ch-code', 'CH-15609');
    await user.click(submit());
    await waitFor(() => expect(fields()).toHaveAttribute('data-shake', 'b'));
    login.mockResolvedValue({ success: false, error: 'fetch failed' });
    await user.click(submit());
    await waitFor(() => expect(screen.getByRole('alert')).toHaveAttribute('data-ch-code', 'CH-15004'));
    expect(fields()).not.toHaveAttribute('data-shake');
    // Reduced motion and Animations off hold the fields still: the shake's token is a millisecond in both.
    const tokens = readFileSync('src/clubhouse/styles/auth-tokens.css', 'utf8');
    expect(tokens.match(/--ch-au-t-shake: 1ms;/g)).toHaveLength(2);
    expect(css()).toMatch(/\.ch-au-fields\[data-shake='a'\] \{\s*animation: chAuShakeA var\(--ch-au-t-shake\)/);
  });

  it('CH-15610 the eye crossfades between its two glyphs instead of swapping one', async () => {
    const user = userEvent.setup();
    render(<SignIn signIn={login} />);
    const eye = screen.getByRole('button', { name: 'Show password' });
    expect(eye.querySelector('.ch-au-eye__show')).not.toBeNull();
    expect(eye.querySelector('.ch-au-eye__hide')).not.toBeNull();
    await user.click(eye);
    expect(screen.getByRole('button', { name: 'Hide password' })).toHaveAttribute('aria-pressed', 'true');
    expect(css()).toMatch(/\.ch-au-eye\[aria-pressed='true'\] > \.ch-au-eye__show \{\s*opacity: 0;/);
    expect(css()).toMatch(/\.ch-au-eye\[aria-pressed='false'\] > \.ch-au-eye__hide \{\s*opacity: 0;/);
  });

  it('CH-15611 the Home link leans its chevron back only where a pointer can hover, and tints when pressed', () => {
    render(<SignIn signIn={login} />);
    expect(document.querySelector('.ch-au-back svg')).not.toBeNull();
    expect(css()).toMatch(/@media \(hover: hover\) \{[^@]*\.ch-au-back:hover svg \{\s*transform: translateX\(-2px\);/);
    expect(css()).toMatch(/\.ch-au-back\[data-ch-pressed\] \{\s*background:/);
  });
});

describe('the sign in and the welcome are Clubhouse’s (the old entrance pages were retired, 2026-11-14)', () => {
  it('/golf/login and /golf/welcome draw the Clubhouse pages', () => {
    render(LoginPage());
    expect(screen.getByText('The Clubhouse sign in')).toBeInTheDocument();
    cleanup();
    render(WelcomePage());
    expect(screen.getByText('The Clubhouse welcome')).toBeInTheDocument();
  });
});

// The fixture's own day (PREVIEW_AUTH_NOW, Wednesday 14 October 2026), so its "last here" is the Sunday before.
const welcome = (data = PREVIEW_WELCOME_COACH, navigate = vi.fn()) => ({
  navigate,
  ui: (
    <FixedClock.Provider value={new Date(2026, 9, 14, 8, 30)}>
      <WelcomeStage>
        <Welcome data={data} navigate={navigate} />
      </WelcomeStage>
    </FixedClock.Provider>
  ),
});

describe('the welcome', () => {
  it('CH-15602 draws the greeting from the viewer clock, never the server: hydration settles before it lands', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2025, 9, 14, 9, 0));
    const ui = (
      <WelcomeStage>
        <Welcome data={PREVIEW_WELCOME_COACH} navigate={() => {}} />
      </WelcomeStage>
    );
    const html = renderToString(ui);
    expect(html).toContain('<h1');
    expect(html).not.toMatch(/Good (morning|afternoon|evening)/);
    expect(html).not.toContain('Tuesday');
    const container = document.createElement('div');
    container.innerHTML = html;
    document.body.appendChild(container);
    const onRecoverableError = vi.fn();
    let root: ReturnType<typeof hydrateRoot> | undefined;
    await act(async () => {
      root = hydrateRoot(container, ui, { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(container.querySelector('h1')?.textContent).toContain('Good morning,');
    expect(container.querySelector('h1')?.textContent).toContain('Coach Reyes.');
    act(() => root?.unmount());
    container.remove();
  });

  it.each([
    [8.5, 'Good morning,'],
    [12, 'Good afternoon,'],
    [16.9, 'Good afternoon,'],
    [17, 'Good evening,'],
    // One set of buckets across the app (MAC-14, time-of-day.ts): morning starts at 5.
    [4 + 59 / 60, 'Good evening,'],
    [5, 'Good morning,'],
    [11 + 59 / 60, 'Good morning,'],
  ])('CH-15602 at %s it says %s', (hour, line) => {
    const d = new Date(2025, 9, 14, Math.floor(hour), Math.round((hour % 1) * 60));
    render(
      <FixedClock.Provider value={d}>
        <WelcomeStage>
          <Welcome data={PREVIEW_WELCOME_COACH} navigate={vi.fn()} />
        </WelcomeStage>
      </FixedClock.Provider>,
    );
    expect(screen.getByRole('heading', { level: 1 }).textContent).toContain(line);
  });

  it('CH-15803 greets a player by first name and announces the sentence once', () => {
    const { ui } = welcome(PREVIEW_WELCOME_PLAYER);
    render(ui);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good morning,Theo.');
    const live = screen.getByRole('status');
    expect(live).toHaveTextContent('Good morning, Theo.');
    expect(live).toHaveAttribute('aria-live', 'polite');
    expect(live).toHaveAttribute('data-ch-code', 'CH-15803');
  });

  it('CH-15303 stands on the greeting alone when the name could not be read', () => {
    const { ui } = welcome(PREVIEW_WELCOME_NO_NAME);
    render(ui);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Good morning.');
    expect(screen.getByRole('status')).toHaveTextContent('Good morning.');
  });

  it('lists up to three things since the last visit, with when that was', () => {
    const { ui } = welcome(PREVIEW_WELCOME_COACH);
    render(ui);
    expect(screen.getByText('Since you last signed in')).toBeInTheDocument();
    expect(screen.getByText(/^Sunday at 9:12 PM$/)).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText('4 new messages')).toBeInTheDocument();
    expect(screen.getByText('Sofia, Eli and 2 others')).toBeInTheDocument();
  });

  it('CH-15301 says nothing is new, with the time, when nothing is', () => {
    const { ui } = welcome(PREVIEW_WELCOME_CAUGHT_UP);
    render(ui);
    expect(screen.getByText('Nothing new')).toBeInTheDocument();
    expect(screen.getByText('Messages, posted rounds and RSVPs since your last visit show up here.')).toBeInTheDocument();
    expect(screen.getByText('Since you last signed in')).toBeInTheDocument();
    expect(screen.queryByRole('listitem')).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-15301"]')).not.toBeNull();
  });

  it('CH-15302 welcomes a first visit, with no last-visit time', () => {
    const { ui } = welcome(PREVIEW_WELCOME_FIRST);
    render(ui);
    expect(screen.getByText('Your first time in')).toBeInTheDocument();
    expect(screen.queryByText('Since you last signed in')).toBeNull();
    expect(screen.getByText('Your team’s updates will show up here')).toBeInTheDocument();
    expect(screen.getByText('Messages, posted rounds and RSVPs land here each time you sign in.')).toBeInTheDocument();
    expect(screen.queryByText(/since your last visit/)).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-15302"]')).not.toBeNull();
  });

  it('CH-15201 says so when the updates could not be read, and never claims all caught up', () => {
    const { ui } = welcome(PREVIEW_WELCOME_FAILED);
    render(ui);
    expect(screen.getByText('Updates didn’t load')).toBeInTheDocument();
    expect(screen.getByText('They’ll be waiting in your notifications.')).toBeInTheDocument();
    expect(screen.queryByText('Nothing new')).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-15201"]')).not.toBeNull();
    // Continue is there whatever the reads did.
    expect(screen.getByRole('button', { name: /continue/i })).toBeEnabled();
  });

  it('waits for Continue on desktop: it never advances on its own', () => {
    vi.useFakeTimers();
    const { ui, navigate } = welcome();
    render(ui);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(navigate).not.toHaveBeenCalled();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('Q-137 on a phone it carries on by itself once the greeting has landed, with the fold, and only once', () => {
    // The welcome arms on the first frame, so frames are faked too.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'Date'] });
    const real = window.matchMedia;
    window.matchMedia = ((q: string) => ({ ...real(q), matches: /max-width/.test(q) })) as typeof window.matchMedia;
    try {
      at('/golf/welcome?next=%2Fgolf%2Fdashboard%2Froster');
      const { ui, navigate } = welcome();
      const { container } = render(ui);
      act(() => void vi.advanceTimersByTime(16));
      // No Return hint on a phone.
      expect(container.querySelector('.ch-au-wl-hint')).toBeNull();
      act(() => void vi.advanceTimersByTime(WELCOME_PHONE_AUTO_MS - 2));
      expect(container.querySelector('.ch-au')?.getAttribute('data-phase')).not.toBe('leaving');
      act(() => void vi.advanceTimersByTime(20));
      expect(container.querySelector('.ch-au-photo')?.hasAttribute('data-fold')).toBe(true);
      act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate + 60_000));
      expect(navigate).toHaveBeenCalledTimes(1);
      expect(navigate).toHaveBeenCalledWith('/golf/dashboard/roster');
    } finally {
      window.matchMedia = real;
    }
  });

  it('CH-15604 CH-15705 Continue buzzes once, folds the course into the canvas, then goes to the destination, once', () => {
    vi.useFakeTimers();
    at('/golf/welcome?next=%2Fgolf%2Fdashboard%2Froster');
    const { ui, navigate } = welcome();
    const { container } = render(ui);
    const go = screen.getByRole('button', { name: /continue/i });
    fireEvent.click(go);
    fireEvent.click(go);
    fireEvent.keyDown(window, { key: 'Enter' });
    expect(hapticSpy.mock.calls.filter(([k]) => k === 'success')).toHaveLength(1);
    // The fold's look lands a painted frame after the phase (AuthFrame), so the move starts on a calm frame.
    act(() => void vi.advanceTimersByTime(40));
    expect(container.querySelector('.ch-au')?.getAttribute('data-phase')).toBe('leaving');
    expect(container.querySelector('.ch-au-photo')?.hasAttribute('data-fold')).toBe(true);
    expect(screen.getByTestId('scene')).toHaveAttribute('data-camera', 'leave');
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate - 41));
    expect(navigate).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(1));
    expect(navigate).toHaveBeenCalledTimes(1);
    expect(navigate).toHaveBeenCalledWith('/golf/dashboard/roster');
  });

  it('Return does what Continue does, on desktop', () => {
    vi.useFakeTimers();
    const { ui, navigate } = welcome();
    render(ui);
    fireEvent.keyDown(window, { key: 'Enter' });
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate));
    expect(navigate).toHaveBeenCalledWith('/golf/dashboard');
  });

  it('goes to the dashboard when next is not a safe internal path', () => {
    vi.useFakeTimers();
    at('/golf/welcome?next=//evil.example');
    const { ui, navigate } = welcome();
    render(ui);
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.navigate));
    expect(navigate).toHaveBeenCalledWith('/golf/dashboard');
  });

  it('hands the legacy admin to the console when there is no next', () => {
    vi.useFakeTimers();
    const { ui, navigate } = welcome({ ...PREVIEW_WELCOME_COACH, isAdmin: true, clubhouseDashboard: false });
    render(ui);
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.plain));
    expect(navigate).toHaveBeenCalledWith('/admin');
  });

  it('only folds when the destination is a dashboard page that is Clubhouse: otherwise the welcome just leaves', () => {
    vi.useFakeTimers();
    at('/golf/welcome?next=%2Fgolf%2Fjoin%2FABC123');
    const { ui, navigate } = welcome();
    const { container } = render(ui);
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(container.querySelector('.ch-au-photo')?.hasAttribute('data-fold')).toBe(false);
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.plain));
    expect(navigate).toHaveBeenCalledWith('/golf/join/ABC123');
  });

  it('CH-15605 under reduced motion the hand-off is a fade, and quick', () => {
    setMedia({ reduced: true });
    vi.useFakeTimers();
    const { ui, navigate } = welcome();
    const { container } = render(ui);
    fireEvent.click(screen.getByRole('button', { name: /continue/i }));
    expect(container.querySelector('.ch-au-photo')?.hasAttribute('data-fold')).toBe(false);
    expect(container.querySelector('.ch-root')?.getAttribute('data-motion')).toBe('fade');
    act(() => void vi.advanceTimersByTime(HANDOFF_MS.reducedNavigate));
    expect(navigate).toHaveBeenCalledTimes(1);
  });

  it('Animations off in Settings turns every auth move off, where Reduce Motion leaves a fade', () => {
    const prefs = renderHook(() => useAppearancePreferences());
    act(() => prefs.result.current.updatePreferences({ showAnimations: false }));
    const { container } = render(welcome().ui);
    expect(container.querySelector('.ch-root')?.getAttribute('data-motion')).toBe('off');
    act(() => prefs.result.current.updatePreferences({ showAnimations: true }));
  });

  it('prefetches the destination in full, data and all, while the person reads', () => {
    at('/golf/welcome?next=%2Fgolf%2Fdashboard%2Fstats');
    render(<FixedClock.Provider value={PREVIEW_AUTH_NOW}><WelcomeStage><Welcome data={PREVIEW_WELCOME_COACH} /></WelcomeStage></FixedClock.Provider>);
    // The default prefetch of a dynamic page stops at its loading boundary; the hand-off then waited a server render.
    expect(router.prefetch).toHaveBeenCalledWith('/golf/dashboard/stats', { kind: 'full' });
  });

  it('CH-15401 draws the frame and the course while the greeting is still being read, and the course is not redrawn when it lands', () => {
    const { container, rerender } = render(
      <FixedClock.Provider value={new Date(2025, 9, 14, 8, 30)}>
        <WelcomeStage />
      </FixedClock.Provider>,
    );
    expect(container.querySelector('.ch-au-photo')).toHaveAttribute('data-ch-code', 'CH-15401');
    const scene = screen.getByTestId('scene');
    expect(scene).toHaveAttribute('data-camera', 'push');
    expect(screen.queryByRole('heading', { level: 1 })).toBeNull();
    // The greeting streams in as children of the same stage: the very same scene node stays.
    rerender(
      <FixedClock.Provider value={new Date(2025, 9, 14, 8, 30)}>
        <WelcomeStage>
          <Welcome data={PREVIEW_WELCOME_COACH} navigate={vi.fn()} />
        </WelcomeStage>
      </FixedClock.Provider>,
    );
    expect(screen.getByTestId('scene')).toBe(scene);
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
  });

  it('the course fills the frame, and the ball is asked to fly', () => {
    render(welcome().ui);
    expect(screen.getByTestId('scene')).toHaveAttribute('data-camera', 'push');
    expect(screen.getByTestId('scene')).toHaveAttribute('data-play', 'true');
  });
});

describe('the painted course', () => {
  const svgPause = vi.fn();
  const svgUnpause = vi.fn();
  beforeEach(() => {
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).pauseAnimations = svgPause;
    (SVGSVGElement.prototype as unknown as Record<string, unknown>).unpauseAnimations = svgUnpause;
  });
  afterEach(() => {
    delete (SVGSVGElement.prototype as unknown as Record<string, unknown>).pauseAnimations;
    delete (SVGSVGElement.prototype as unknown as Record<string, unknown>).unpauseAnimations;
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
  });

  it('draws each thing that moves on a layer of its own', () => {
    const { container } = render(<GolfScene hour={9} />);
    const layers = Array.from(container.querySelectorAll('svg')).map((s) => s.getAttribute('class'));
    expect(layers.filter((c) => c?.includes('ch-au-layer--'))).toEqual([
      'ch-au-layer ch-au-layer--sky',
      'ch-au-layer ch-au-layer--clouds',
      'ch-au-layer ch-au-layer--birds',
      'ch-au-layer ch-au-layer--land',
      'ch-au-layer ch-au-layer--fx',
    ]);
    // By day there are no stars to twinkle; at night there are.
    cleanup();
    const night = render(<GolfScene hour={23} />);
    expect(night.container.querySelector('.ch-au-layer--stars')).not.toBeNull();
    expect(night.container.querySelectorAll('.ch-au-tw').length).toBeGreaterThan(10);
  });

  it('CH-15606 holds every loop still while the tab is hidden, and lets them go when it is back', () => {
    const { container } = render(<GolfScene hour={9} />);
    const scene = container.querySelector('.ch-au-scene') as HTMLElement;
    expect(scene.hasAttribute('data-paused')).toBe(false);
    svgPause.mockClear();
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(scene.hasAttribute('data-paused')).toBe(true);
    expect(svgPause).toHaveBeenCalled();
    Object.defineProperty(document, 'visibilityState', { value: 'visible', configurable: true });
    act(() => void document.dispatchEvent(new Event('visibilitychange')));
    expect(scene.hasAttribute('data-paused')).toBe(false);
    expect(svgUnpause).toHaveBeenCalled();
  });

  it('CH-15605 under reduced motion it never moves: loops paused and the ball already on the green', () => {
    setMedia({ reduced: true });
    const { container } = render(<GolfScene hour={9} play />);
    const scene = container.querySelector('.ch-au-scene') as HTMLElement;
    expect(scene.getAttribute('data-motion')).toBe('reduced');
    expect(scene.hasAttribute('data-paused')).toBe(true);
    expect(svgPause).toHaveBeenCalled();
    const ball = container.querySelector('.ch-au-layer--fx circle[fill="#FFFFFF"]') as SVGCircleElement;
    expect(ball.getAttribute('cx')).toBe('1052');
    expect(ball.getAttribute('cy')).toBe('648');
    expect(ball.style.opacity).toBe('1');
  });

  it('keeps the ball out of sight until the welcome asks for it', () => {
    const { container } = render(<GolfScene hour={9} />);
    const ball = container.querySelector('.ch-au-layer--fx circle[fill="#FFFFFF"]') as SVGCircleElement;
    expect(ball.style.opacity).toBe('0');
  });

  it('CH-15603 starts the camera at rest and moves it a couple of frames later, so the transition has somewhere to start', async () => {
    const frames: FrameRequestCallback[] = [];
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => frames.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => {});
    const { container } = render(<GolfScene hour={9} camera="push" />);
    const scene = container.querySelector('.ch-au-scene') as HTMLElement;
    expect(scene.getAttribute('data-camera')).toBe('rest');
    await act(async () => void frames.splice(0).forEach((f) => f(0)));
    await act(async () => void frames.splice(0).forEach((f) => f(16)));
    expect(scene.getAttribute('data-camera')).toBe('push');
    expect(scene.style.getPropertyValue('--ch-au-zoom')).toBe('var(--ch-au-push)');
  });
});
