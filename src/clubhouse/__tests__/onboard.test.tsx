import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

/** Sign up and onboarding (P015, phase 2): each path of Q-96, each failure the design draws, and the rules the server keeps. */

const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, redirect: vi.fn() }));
const native = vi.hoisted(() => ({ is: false }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => native.is }));
// The real server calls are never reached here: every test hands the screens its own through the context.
vi.mock('@/app/golf/actions/access-code', () => ({ validateAccessCode: vi.fn() }));
vi.mock('@/app/golf/actions/auth', () => ({ signupAction: vi.fn() }));
vi.mock('@/app/golf/actions/onboarding', () => ({ completePlayerOnboarding: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ createTeamJoinRequest: vi.fn() }));
vi.mock('@/app/actions/demo-request', () => ({ submitDemoRequest: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }));
vi.mock('../screens/auth/SceneMount', () => ({ SceneMount: ({ camera }: { camera?: unknown }) => <div data-testid="scene" data-camera={String(camera)} /> }));
// AuthFrame loads the animation features after first paint; here they resolve at once, so a test can wait for them deterministically.
vi.mock('@/lib/motion/load-features', async () => {
  const { domAnimation, domMax } = await import('motion/react');
  return { loadFeatures: () => Promise.resolve(domAnimation), loadMaxFeatures: () => Promise.resolve(domMax) };
});

import { Onboard } from '../screens/onboard/Onboard';
import { DRAFT_KEY, type Draft } from '../screens/onboard/flow';
import type { OnboardStep } from '../screens/onboard/logic';
import { OnboardWritesContext, type OnboardWrites } from '../screens/onboard/writes-context';

/** Lets AuthFrame's LazyMotion take the animation features it was handed (until then a question is simply replaced). */
const featuresLoaded = () =>
  act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });

const setMedia = (phone = false, reduce = false) =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('reduce') ? reduce : query.includes('max-width') ? phone : false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
    onchange: null,
  }));

function makeWrites(over: Partial<OnboardWrites> = {}): OnboardWrites {
  return {
    checkCode: vi.fn(async (code: string) =>
      code === 'K7PQX4MN' ? { kind: 'ok' as const, code: 'roster' as const, teamName: 'Varsity Golf' } : code === 'S4VN8QRT' ? { kind: 'ok' as const, code: 'staff' as const, teamName: null } : { kind: 'bad' as const },
    ),
    createAccount: vi.fn(async (i) => (i.kind === 'staff' ? { ok: true as const, redirectTo: '/golf/dashboard', staffJoined: true } : { ok: true as const, redirectTo: '/golf/player?joinCode=K7PQX4MN', staffJoined: false })),
    finishPlayer: vi.fn(async () => ({ ok: true as const, joinedTeam: true })),
    finishCoach: vi.fn(async () => ({ ok: true as const, joinCode: 'M4RT2KQ9' })),
    uploadPhoto: vi.fn(async () => ({ ok: true as const, url: 'https://example.test/a.png' })),
    sendRequest: vi.fn(async () => ({ ok: true as const })),
    askToJoin: vi.fn(async () => ({ ok: true as const })),
    firstUp: vi.fn(async () => null),
    ...over,
  };
}

function mount(writes: OnboardWrites, start: OnboardStep = 'intro', seed: Partial<Draft> = {}, wrap?: (n: ReactNode) => ReactNode) {
  const node = (
    <OnboardWritesContext.Provider value={writes}>
      <Onboard start={start} seed={seed} fixedHour={9} />
    </OnboardWritesContext.Provider>
  );
  return render(wrap ? wrap(node) : node);
}

const PLAYER: Partial<Draft> = { intent: 'code', code: 'K7PQX4MN', kind: 'roster', teamName: 'Varsity Golf', first: 'Theo', last: 'Marchetti', grad: 2027 };

beforeEach(() => {
  setMedia();
  vi.useRealTimers();
  window.sessionStorage.clear();
  // Each test starts on a clean entry: the one an earlier test's flow stood on still says which question it showed.
  window.history.replaceState(null, '');
  native.is = false;
  Object.values(router).forEach((f) => f.mockClear());
  hapticSpy.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const typeCode = (v: string) => fireEvent.change(screen.getByLabelText('Team code'), { target: { value: v } });

describe('the code (Q-96: a roster code is a player, a staff code an assistant)', () => {
  it('CH-15110 a code that matches nothing says so, and nothing moves on', async () => {
    const w = makeWrites();
    mount(w, 'code', { intent: 'code' });
    typeCode('abc1-23 45');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(await screen.findByText('That code didn’t match a team')).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-15110"]')).toBeTruthy();
    expect(w.checkCode).toHaveBeenCalledWith('ABC12345');
    expect(hapticSpy).toHaveBeenCalledWith('error');
  });

  it('checks an 8-character code on its own after a pause, once', async () => {
    const w = makeWrites();
    mount(w, 'code', { intent: 'code' });
    typeCode('K7PQX4MN');
    expect(await screen.findByText('Welcome to Varsity Golf.', {}, { timeout: 2500 })).toBeTruthy();
    expect(w.checkCode).toHaveBeenCalledTimes(1);
    // Nothing about the team's people is shown before membership: the name and the kind of code, nothing else.
    expect(document.querySelector('.ch-au-pass')?.textContent).toBe('Varsity GolfJoining asPlayer');
  });

  it('does not check a 9-character code at 8 while it is still being typed', async () => {
    const w = makeWrites();
    mount(w, 'code', { intent: 'code' });
    typeCode('ABCDEFGH');
    typeCode('ABCDEFGHJ');
    await act(() => new Promise((r) => setTimeout(r, 1000)));
    expect(w.checkCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    await waitFor(() => expect(w.checkCode).toHaveBeenCalledWith('ABCDEFGHJ'));
  });

  it('CH-15010 a code that cannot be checked offers Try again, which checks the same code', async () => {
    const checkCode = vi.fn().mockResolvedValueOnce({ kind: 'net' }).mockResolvedValueOnce({ kind: 'ok', code: 'roster', teamName: 'Varsity Golf' });
    mount(makeWrites({ checkCode }), 'code', { intent: 'code' });
    typeCode('K7PQX4MN');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(await screen.findByText('We couldn’t check your code')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('Welcome to Varsity Golf.')).toBeTruthy();
    expect(checkCode).toHaveBeenLastCalledWith('K7PQX4MN');
  });

  it('B14 with no first name the questions drop the name, never "there"', () => {
    const { unmount } = mount(makeWrites(), 'grad', { ...PLAYER, first: '' });
    expect(screen.getByText('When do you graduate?')).toBeTruthy();
    unmount();
    mount(makeWrites(), 'account', { ...PLAYER, first: '  ' });
    expect(screen.getByText('Create your account.')).toBeTruthy();
    expect(screen.queryByText(/there/)).toBeNull();
  });

  it('a staff code asks no role and no class year: code, name, account, staff access', async () => {
    const w = makeWrites();
    mount(w, 'code', { intent: 'code' });
    typeCode('S4VN8QRT');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Join the staff/ }));
    fireEvent.change(screen.getByPlaceholderText('First'), { target: { value: 'Dana' } });
    fireEvent.change(screen.getByPlaceholderText('Last'), { target: { value: 'Whitfield' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(await screen.findByText('Create your account, Dana.')).toBeTruthy();
    expect(screen.queryByText(/When do you graduate/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'd@school.edu' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Fairway#26' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }));
    expect(await screen.findByText('You’re on staff, Coach Whitfield.')).toBeTruthy();
    expect([...screen.getByRole('list', { name: 'Next steps' }).querySelectorAll('li b')].map((b) => b.textContent)).toEqual(['Meet the roster', 'See what’s coming up']);
    // On the team now, so its next event is asked for, once.
    expect(w.firstUp).toHaveBeenCalledTimes(1);
    expect(w.createAccount).toHaveBeenCalledWith({ kind: 'staff', email: 'd@school.edu', password: 'Fairway#26', first: 'Dana', last: 'Whitfield' });
    expect(router.push).not.toHaveBeenCalled();
  });

  it('a staff code that did not grant access follows the server, and never says staff access was granted', async () => {
    const w = makeWrites({ createAccount: vi.fn(async () => ({ ok: true as const, redirectTo: '/golf/staff/join/expired', staffJoined: false })) });
    mount(w, 'account', { intent: 'code', code: 'S4VN8QRT', kind: 'staff', first: 'Dana', last: 'W' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'd@school.edu' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Fairway#26' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/golf/staff/join/expired'));
    expect(screen.queryByText(/on staff/)).toBeNull();
  });
});

describe('the account', () => {
  const fill = (email: string, pw: string) => {
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: pw } });
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }));
  };

  it('holds the server’s password rules on the screen, so nothing is sent that the server would refuse', async () => {
    const w = makeWrites();
    mount(w, 'account', PLAYER);
    fill('theo@school.edu', 'fairway#26');
    expect(await screen.findByText('Add upper and lower case letters.')).toBeTruthy();
    expect(screen.getByLabelText('Password').getAttribute('aria-invalid')).toBe('true');
    expect(w.createAccount).not.toHaveBeenCalled();
  });

  it('CH-15011 an email that already has an account offers sign in', async () => {
    mount(makeWrites({ createAccount: vi.fn(async () => ({ ok: false as const, error: 'An account with this email already exists. Please sign in instead.' })) }), 'account', PLAYER);
    fill('theo@school.edu', 'Fairway#26');
    expect(await screen.findByText('This email already has a GolfHelm account.')).toBeTruthy();
    // The team code typed here rides to sign in, so signing in lands the player on the team they were joining.
    expect(screen.getByRole('link', { name: 'Go to sign in' }).getAttribute('href')).toBe('/golf/login?returnTo=%2Fgolf%2Fjoin%2FK7PQX4MN');
  });

  it('CH-15012 the server’s own sentence about a breached password is shown as it arrives', async () => {
    const said = 'Please choose a stronger password — this one is too common or has appeared in a data breach.';
    mount(makeWrites({ createAccount: vi.fn(async () => ({ ok: false as const, error: said })) }), 'account', PLAYER);
    fill('theo@school.edu', 'Fairway#26');
    expect(await screen.findByText(said)).toBeTruthy();
  });

  it('a player’s account made: the answers are saved (never the password) and the server’s redirect is followed', async () => {
    mount(makeWrites(), 'account', PLAYER);
    fill('theo@school.edu', 'Fairway#26');
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/golf/player?joinCode=K7PQX4MN'));
    // The next page takes sign-up's place in the history: Back from it never returns to sign-up's questions.
    expect(router.push).not.toHaveBeenCalled();
    expect(router.refresh).toHaveBeenCalled();
    const saved = window.sessionStorage.getItem(DRAFT_KEY) ?? '';
    expect(JSON.parse(saved).d).toMatchObject({ first: 'Theo', grad: 2027, accountMade: true, email: 'theo@school.edu' });
    expect(saved).not.toContain('Fairway#26');
  });

  it('asks a guardian’s consent in the legal line when the class year puts the player under 18', () => {
    mount(makeWrites(), 'account', { ...PLAYER, grad: new Date().getFullYear() + 1 });
    expect(screen.getByText(/parent or guardian acknowledges/)).toBeTruthy();
  });
});

describe('after the account (/golf/player)', () => {
  const AFTER: Partial<Draft> = { ...PLAYER, accountMade: true };

  it('Back never returns across the account', () => {
    mount(makeWrites(), 'game', AFTER);
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it('keeps the state to two letters and asks for it when a city is given', async () => {
    mount(makeWrites(), 'game', AFTER);
    fireEvent.change(screen.getByLabelText('City'), { target: { value: 'Austin' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(await screen.findByText('Add the state.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('State'), { target: { value: 't3x' } });
    expect((screen.getByLabelText('State') as HTMLInputElement).value).toBe('TX');
  });

  it('finishes with the same fields today’s onboarding sends, and the join code from the URL', async () => {
    window.history.replaceState(null, '', '/golf/player?joinCode=k7pqx4mn');
    const w = makeWrites();
    mount(w, 'photo', { ...AFTER, code: '', hcp: -1.8, city: 'Austin', state: 'TX' });
    fireEvent.click(screen.getByRole('button', { name: /Finish setup/ }));
    expect(await screen.findByText('You’re on the roster, Theo.')).toBeTruthy();
    expect(w.finishPlayer).toHaveBeenCalledWith({ first: 'Theo', last: 'Marchetti', grad: 2027, hcp: -1.8, city: 'Austin', state: 'TX', avatarUrl: null }, 'K7PQX4MN');
    window.history.replaceState(null, '', '/');
  });

  describe('the next steps', () => {
    const UA = {
      computer: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/143.0 Safari/537.36',
      iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Version/26.1 Mobile/15E148 Safari/604.1',
      app: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 HelmSportsLabsApp',
    };
    const finished = async (ua: string) => {
      vi.spyOn(window.navigator, 'userAgent', 'get').mockReturnValue(ua);
      mount(makeWrites(), 'photo', AFTER);
      fireEvent.click(screen.getByRole('button', { name: /Finish setup/ }));
      const list = await screen.findByRole('list', { name: 'Next steps' });
      return [...list.querySelectorAll('li b')].map((b) => b.textContent);
    };
    afterEach(() => vi.restoreAllMocks());

    it('in the app: New round first, and Turn on notifications opens Settings on Notifications; the app is not offered', async () => {
      expect(await finished(UA.app)).toEqual(['New round', 'Add your class schedule', 'Turn on notifications']);
      expect(screen.queryByText(/Post your first round/)).toBeNull();
      fireEvent.click(screen.getByRole('button', { name: /Turn on notifications/ }));
      await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/golf/dashboard/settings?section=notifications'), { timeout: 5000 });
      expect(router.push).not.toHaveBeenCalled();
    });

    it('on a computer: the app comes first, with a code to scan, and notifications are not offered', async () => {
      expect(await finished(UA.computer)).toEqual(['Get GolfHelm on your iPhone', 'New round', 'Add your class schedule']);
      expect(screen.getByRole('img', { name: 'Code that opens the app in the App Store' })).toBeTruthy();
    });

    it('in an iPhone browser: the app comes first and opens the App Store', async () => {
      expect(await finished(UA.iphone)).toEqual(['Get GolfHelm on your iPhone', 'New round', 'Add your class schedule']);
      expect(screen.getByRole('link', { name: /Get GolfHelm on your iPhone/ }).getAttribute('href')).toBe('https://apps.apple.com/app/id6761740758');
    });
  });

  it('on the new team, its next event is shown and opens; before there is a team nothing is asked', async () => {
    const firstUp = vi.fn(async () => ({ status: 'event' as const, id: 'e1', href: '/golf/dashboard/calendar?event=e1', title: 'Range work', kind: 'Practice', date: '2026-10-17', when: 'Saturday', time: null, place: null, reply: null }));
    mount(makeWrites({ firstUp }), 'photo', AFTER);
    expect(firstUp).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Finish setup/ }));
    fireEvent.click(await screen.findByRole('link', { name: /Range work/ }));
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/golf/dashboard/calendar?event=e1'), { timeout: 5000 });
  });

  it('a join that failed saves the profile and offers the code again, with no member card issued', async () => {
    mount(makeWrites({ finishPlayer: vi.fn(async () => ({ ok: true as const, joinedTeam: false })) }), 'photo', AFTER);
    fireEvent.click(screen.getByRole('button', { name: /Finish setup/ }));
    expect(await screen.findByText('Your profile is saved, Theo.')).toBeTruthy();
    expect(screen.getByText(/Ask your coach to resend it, or enter the team code again\./)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Enter a team code/ }).getAttribute('href')).toBe('/golf/join');
    expect(document.querySelector('.ch-ox-mc__stamp')).toBeNull();
  });

  it('CH-15013 a photo that did not upload says so, and Finish setup stays open', async () => {
    const w = makeWrites({ uploadPhoto: vi.fn(async () => ({ ok: false as const, error: 'That photo didn’t upload. Try again, or skip it for now.' })) });
    mount(w, 'photo', AFTER);
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] } });
    expect(await screen.findByText('That photo didn’t upload. Try again, or skip it for now.')).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-15013"]')).toBeTruthy();
    expect((screen.getByRole('button', { name: /Finish setup/ }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('sends an iPhone photo on, to be made to fit', async () => {
    const w = makeWrites();
    mount(w, 'photo', AFTER);
    const photo = new File(['x'], 'me.heic', { type: 'image/heic' });
    fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [photo] } });
    await waitFor(() => expect(w.uploadPhoto).toHaveBeenCalledWith(photo));
  });

  it('Skip for now finishes without the photo while it is still uploading, and Back waits for it', async () => {
    let land: (r: { ok: true; url: string }) => void = () => {};
    const w = makeWrites({ uploadPhoto: vi.fn(() => new Promise<{ ok: true; url: string }>((r) => (land = r))) });
    mount(w, 'photo', AFTER);
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] } });
    expect(await screen.findByText('Uploading your photo')).toBeTruthy();
    // The spinner takes the prompt's place: it never sits on top of the words asking for a photo.
    expect(screen.getByText('Uploading…')).toBeTruthy();
    expect(screen.queryByText(/to choose/)).toBeNull();
    expect((screen.getByRole('button', { name: 'Back' }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(w.finishPlayer).toHaveBeenCalledTimes(1));
    expect(vi.mocked(w.finishPlayer).mock.calls[0]?.[0]).toMatchObject({ avatarUrl: null });
    // The upload they left behind lands late: the finished card does not show a photo the profile does not have.
    await act(async () => land({ ok: true, url: 'https://example.test/late.jpg' }));
    expect(document.querySelector('img[src*="late.jpg"]')).toBeNull();
  });

  it('a photo picked while the profile is saving is not taken', async () => {
    const w = makeWrites({ finishPlayer: vi.fn(() => new Promise<never>(() => {})) });
    mount(w, 'photo', AFTER);
    fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
    await waitFor(() => expect(w.finishPlayer).toHaveBeenCalledTimes(1));
    fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] } });
    expect(w.uploadPhoto).not.toHaveBeenCalled();
    expect((document.querySelector('.ch-ox-drop') as HTMLButtonElement).disabled).toBe(true);
  });

  it('a player replacing a photo can keep the one they have instead of waiting', async () => {
    let land: (r: { ok: true; url: string }) => void = () => {};
    const w = makeWrites({ uploadPhoto: vi.fn(() => new Promise<{ ok: true; url: string }>((r) => (land = r))) });
    mount(w, 'photo', { ...AFTER, photoUrl: 'https://example.test/first.jpg' });
    fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] } });
    fireEvent.click(await screen.findByRole('button', { name: 'Keep this photo' }));
    expect((screen.getByRole('button', { name: /Finish setup/ }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => land({ ok: true, url: 'https://example.test/late.jpg' }));
    expect(document.querySelector('img[src*="late.jpg"]')).toBeNull();
    expect(document.querySelector('img[src*="first.jpg"]')).toBeTruthy();
    expect(w.finishPlayer).not.toHaveBeenCalled();
  });

  it('a coach can cancel a photo that is taking too long and go on', async () => {
    let land: (r: { ok: true; url: string }) => void = () => {};
    const w = makeWrites({ uploadPhoto: vi.fn(() => new Promise<{ ok: true; url: string }>((r) => (land = r))) });
    mount(w, 'cprofile', AFTER);
    fireEvent.change(document.querySelector('input[type=file]') as HTMLInputElement, { target: { files: [new File(['x'], 'me.png', { type: 'image/png' })] } });
    expect((await screen.findByRole('button', { name: /Create program/ }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Cancel upload' }));
    expect((screen.getByRole('button', { name: /Create program/ }) as HTMLButtonElement).disabled).toBe(false);
    await act(async () => land({ ok: true, url: 'https://example.test/late.jpg' }));
    expect(document.querySelector('img[src*="late.jpg"]')).toBeNull();
  });

  it('the same photo can be picked again after it did not upload', async () => {
    const w = makeWrites({ uploadPhoto: vi.fn(async () => ({ ok: false as const, error: 'That photo didn’t upload. Try again, or skip it for now.' })) });
    mount(w, 'photo', AFTER);
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    await userEvent.upload(input, new File(['x'], 'me.png', { type: 'image/png' }));
    await screen.findByText('That photo didn’t upload. Try again, or skip it for now.');
    expect(w.uploadPhoto).toHaveBeenCalledTimes(1);
    // Left filled, the browser sees no change when the same file is chosen.
    expect(input.files).toHaveLength(0);
  });

  it('refuses a file that is not a photo, before uploading', async () => {
    const w = makeWrites();
    mount(w, 'photo', AFTER);
    const input = document.querySelector('input[type=file]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(['x'], 'me.pdf', { type: 'application/pdf' })] } });
    expect(await screen.findByText('Choose a JPG, PNG or WebP image.')).toBeTruthy();
    expect(w.uploadPhoto).not.toHaveBeenCalled();
  });
});

describe('request access', () => {
  it('asks who, then the details, and keeps them when sending fails (CH-15014)', async () => {
    const sendRequest = vi.fn().mockResolvedValueOnce({ ok: false, error: 'Unable to reach the server. Your details are still here. Check your connection and try again.' }).mockResolvedValueOnce({ ok: true });
    mount(makeWrites({ sendRequest }), 'intro');
    fireEvent.click(screen.getByRole('button', { name: /I need access/ }));
    fireEvent.click(await screen.findByRole('radio', { name: /Athletic director/ }));
    expect(await screen.findByText('Tell us about your department.', {}, { timeout: 2000 })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Send request/ }));
    expect(await screen.findByText('Enter your first name.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('First name'), { target: { value: 'Jordan' } });
    fireEvent.change(screen.getByLabelText('Last name'), { target: { value: 'Ellis' } });
    fireEvent.change(screen.getByLabelText('School or athletic department'), { target: { value: 'Oakmont' } });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'j@oakmont.edu' } });
    fireEvent.click(screen.getByRole('button', { name: /Send request/ }));
    expect(await screen.findByText(/Your details are still here/)).toBeTruthy();
    expect((screen.getByLabelText('First name') as HTMLInputElement).value).toBe('Jordan');
    fireEvent.click(screen.getByRole('button', { name: /Send request/ }));
    expect(await screen.findByText('Thanks, Jordan. We’ve got it.')).toBeTruthy();
    expect(sendRequest).toHaveBeenLastCalledWith(expect.objectContaining({ who: 'ad', first: 'Jordan', school: 'Oakmont', email: 'j@oakmont.edu' }));
  });
});

describe('arriving', () => {
  it('an invite link’s code opens on the invitation and is carried to the code', async () => {
    window.history.replaceState(null, '', '/golf/signup?returnTo=%2Fgolf%2Fjoin%2Fk7pqx4mn');
    mount(makeWrites(), 'intro');
    expect(await screen.findByText('You’ve been invited to a team.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Accept invite/ }));
    expect(((await screen.findByLabelText('Team code')) as HTMLInputElement).value).toBe('K7PQX4MN');
    window.history.replaceState(null, '', '/');
  });

  it('the iOS app sends sign-up to sign in, as today', () => {
    native.is = true;
    mount(makeWrites(), 'intro');
    expect(router.replace).toHaveBeenCalledWith('/golf/login');
  });

  it('the sign-in link keeps the invite, in the top bar and in the phone’s line under the invitation (wave 10)', async () => {
    window.history.replaceState(null, '', '/golf/signup?returnTo=%2Fgolf%2Fjoin%2FK7PQX4MN');
    mount(makeWrites(), 'intro');
    const pill = document.querySelector('.ch-ox-signin') as HTMLElement;
    expect(within(pill).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/golf/login?returnTo=%2Fgolf%2Fjoin%2FK7PQX4MN');
    expect(await screen.findByText('You’ve been invited to a team.')).toBeTruthy();
    const line = document.querySelector('.ch-ox-signin-m') as HTMLElement;
    expect(line.textContent).toBe('Already a member? Sign in');
    expect(within(line).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/golf/login?returnTo=%2Fgolf%2Fjoin%2FK7PQX4MN');
    window.history.replaceState(null, '', '/');
  });

  it('wave 10 the intro without an invite has the phone’s sign-in line under the two choices', () => {
    mount(makeWrites(), 'intro');
    const line = document.querySelector('.ch-ox-signin-m') as HTMLElement;
    // After the two choices.
    expect(screen.getByRole('group', { name: 'How are you joining' }).compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(within(line).getByRole('link', { name: 'Sign in' }).getAttribute('href')).toBe('/golf/login');
  });
});

describe('motion and feedback (CH-15620 to CH-15624)', () => {
  const MATCHED: Partial<Draft> = { intent: 'code', code: 'K7PQX4MN', kind: 'roster', teamName: 'Varsity Golf' };
  const bodies = () => [...document.querySelectorAll('.ch-ox-turn__body')];

  it('CH-15620 the question leaving is out of the accessibility tree and the tab order while it fades, then gone', async () => {
    mount(makeWrites(), 'code', MATCHED);
    await featuresLoaded();
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(bodies()).toHaveLength(2);
    const leaving = bodies().find((b) => b.getAttribute('aria-hidden') === 'true');
    expect(leaving?.hasAttribute('inert')).toBe(true);
    expect(leaving?.textContent).toContain('Welcome to Varsity Golf.');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('First, what should we call you?');
    await waitFor(() => expect(bodies()).toHaveLength(1));
    expect(bodies()[0]!.hasAttribute('aria-hidden')).toBe(false);
  });

  it('CH-15620 reduced motion replaces the question at once', async () => {
    setMedia(false, true);
    mount(makeWrites(), 'code', MATCHED);
    await featuresLoaded();
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    // Well inside the 180ms the leaving question takes otherwise.
    await act(() => new Promise((r) => setTimeout(r, 50)));
    expect(bodies()).toHaveLength(1);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('First, what should we call you?');
  });

  it('CH-15620 a choice moves on once: a second tap does not skip the next question', async () => {
    const w = makeWrites();
    mount(w, 'grad', { ...PLAYER, grad: null });
    const tile = screen.getAllByRole('radio')[1]!;
    fireEvent.click(tile);
    fireEvent.click(tile);
    // The tick shows at once, before the question moves on.
    expect(tile.getAttribute('aria-checked')).toBe('true');
    expect(await screen.findByText('Create your account, Theo.')).toBeTruthy();
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Create your account, Theo.');
    expect(w.createAccount).not.toHaveBeenCalled();
  });

  it('CH-15620 a request choice tapped twice asks for the details, and sends nothing', async () => {
    const w = makeWrites();
    mount(w, 'rwho', { intent: 'request' });
    const ad = screen.getByRole('radio', { name: /Athletic director/ });
    fireEvent.click(ad);
    fireEvent.click(ad);
    expect(await screen.findByText('Tell us about your department.')).toBeTruthy();
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Tell us about your department.');
    expect(w.sendRequest).not.toHaveBeenCalled();
  });

  it('CH-15620 Back waits while the account is being made, so the staff access it grants is where you land', async () => {
    let answer: (v: Awaited<ReturnType<OnboardWrites['createAccount']>>) => void = () => {};
    const createAccount = vi.fn(() => new Promise<Awaited<ReturnType<OnboardWrites['createAccount']>>>((r) => (answer = r)));
    mount(makeWrites({ createAccount }), 'account', { intent: 'code', code: 'S4VN8QRT', kind: 'staff', first: 'Dana', last: 'Whitfield' });
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'd@school.edu' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Fairway#26' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }));
    const back = screen.getByRole('button', { name: 'Back' }) as HTMLButtonElement;
    expect(back.disabled).toBe(true);
    fireEvent.click(back);
    await act(async () => answer({ ok: true, redirectTo: '/golf/dashboard', staffJoined: true }));
    expect(await screen.findByText('You’re on staff, Coach Whitfield.')).toBeTruthy();
  });

  it('CH-15620 the browser’s Back waits too: a staff account being made lands on staff access, and is never offered again (Codex review, #2679)', async () => {
    let answer: (v: Awaited<ReturnType<OnboardWrites['createAccount']>>) => void = () => {};
    const createAccount = vi.fn(() => new Promise<Awaited<ReturnType<OnboardWrites['createAccount']>>>((r) => (answer = r)));
    mount(makeWrites({ createAccount }), 'code', { intent: 'code' });
    typeCode('S4VN8QRT');
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    fireEvent.click(await screen.findByRole('button', { name: /Join the staff/ }));
    fireEvent.change(screen.getByPlaceholderText('First'), { target: { value: 'Dana' } });
    fireEvent.change(screen.getByPlaceholderText('Last'), { target: { value: 'Whitfield' } });
    fireEvent.click(screen.getByRole('button', { name: /Continue/ }));
    expect(await screen.findByText('Create your account, Dana.')).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'd@school.edu' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Fairway#26' } });
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }));
    // The browser's Back, or the phone's back swipe, while the account is being made: the question stays.
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });
    // (Questions that have left stay in the page while they fade, out of the accessibility tree: the heading is the one on screen.)
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Create your account, Dana.');
    await act(async () => answer({ ok: true, redirectTo: '/golf/dashboard', staffJoined: true }));
    expect(await screen.findByText('You’re on staff, Coach Whitfield.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Create account/ })).toBeNull();
    expect(createAccount).toHaveBeenCalledTimes(1);
  });

  it('CH-15620 Back before a choice lands keeps you where Back took you', async () => {
    mount(makeWrites(), 'grad', { ...PLAYER, grad: null });
    fireEvent.click(screen.getAllByRole('radio')[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('First, what should we call you?');
    await act(() => new Promise((r) => setTimeout(r, 400)));
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('First, what should we call you?');
  });

  it('CH-15621 the card fills in as you type: the name inks in once, then each letter re-wets it in place', () => {
    mount(makeWrites(), 'name', { ...PLAYER, first: '', last: '' });
    const first = screen.getByPlaceholderText('First');
    const coin = () => document.querySelector('.ch-ox-mc__coin')!;
    expect(coin().hasAttribute('data-settle')).toBe(false);
    fireEvent.change(first, { target: { value: 'T' } });
    const ink = document.querySelector('.ch-ox-mc__name .ch-ox-flash')!;
    expect(ink.textContent).toBe('T');
    expect(ink.hasAttribute('data-wet')).toBe(false);
    // The silhouette gives way to the monogram, and settles in.
    expect(coin().hasAttribute('data-settle')).toBe(true);
    expect(coin().querySelector('.ch-avatar')).toBeTruthy();
    fireEvent.change(first, { target: { value: 'Th' } });
    expect(document.querySelector('.ch-ox-mc__name .ch-ox-flash')).toBe(ink);
    expect(ink.getAttribute('data-wet')).toBe('1');
    fireEvent.change(first, { target: { value: 'The' } });
    expect(ink.getAttribute('data-wet')).toBe('0');
    expect(screen.getByRole('img', { name: 'GolfHelm member card for The' })).toBeTruthy();
  });

  it('CH-15621 the handicap on the card follows the steppers without fading out, and never counts', () => {
    mount(makeWrites(), 'game', { ...PLAYER, accountMade: true, hcp: null });
    const hcp = () => [...document.querySelectorAll('.ch-ox-mc__f > div')].find((d) => d.firstElementChild?.textContent === 'Handicap')!.querySelector('.ch-ox-flash');
    expect(hcp()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'I have one' }));
    // Nothing is on the card until the player sets a number.
    expect(hcp()).toBeNull();
    fireEvent.change(screen.getByRole('slider', { name: 'Handicap index' }), { target: { value: '8' } });
    fireEvent.click(screen.getByRole('slider', { name: 'Handicap index' }));
    const el = hcp()!;
    expect(el.textContent).toBe('8.0');
    expect(el.hasAttribute('data-wet')).toBe(false);
    fireEvent.click(screen.getByRole('button', { name: 'Higher' }));
    expect(hcp()).toBe(el);
    expect(el.textContent).toBe('8.1');
    expect(el.getAttribute('data-wet')).toBe('1');
  });

  it('the handicap steppers tick the selection haptic once a step, and stay silent at the end of the scale (MOTION-AND-VISUAL 3.10)', () => {
    mount(makeWrites(), 'game', { ...PLAYER, accountMade: true, hcp: 8 });
    hapticSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Higher' }));
    fireEvent.click(screen.getByRole('button', { name: 'Lower' }));
    expect(hapticSpy.mock.calls).toEqual([['select'], ['select']]);
    cleanup();
    mount(makeWrites(), 'game', { ...PLAYER, accountMade: true, hcp: 36 });
    hapticSpy.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Higher' }));
    expect(hapticSpy).not.toHaveBeenCalled();
  });

  it('CH-15622 progress: the current section is marked, the sliding thumb is decorative, and the phone count fills', () => {
    mount(makeWrites(), 'grad', PLAYER);
    const nav = screen.getByRole('navigation', { name: 'Progress' });
    expect(nav.querySelector('[aria-current="step"]')?.textContent).toBe('You');
    expect(nav.querySelector('.ch-ox-rail__thumb')?.getAttribute('aria-hidden')).toBe('true');
    const count = document.querySelector<HTMLElement>('.ch-ox-rail__m')!;
    expect(count.textContent).toBe('2 of 5');
    expect(count.style.getPropertyValue('--ch-ox-p')).toBe('0.4');
  });

  it('CH-15623 the card is issued on done and only there: a request is received, not issued', () => {
    mount(makeWrites(), 'done', { ...PLAYER, accountMade: true, joinedTeam: true });
    expect(document.querySelector('.ch-ox-mcw[data-issued]')).toBeTruthy();
    expect(document.querySelector('.ch-ox-mc__stamp')).toBeTruthy();
    expect(screen.getByText('Issued today')).toBeTruthy();
    cleanup();
    mount(makeWrites(), 'sent', { intent: 'request', req: { who: 'ad', first: 'Jordan', last: 'Ellis', school: 'Oakmont', coach: '', email: 'j@oakmont.edu', note: '' } });
    expect(document.querySelector('.ch-ox-mcw[data-issued]')).toBeNull();
    expect(screen.getByText('Received today')).toBeTruthy();
    cleanup();
    mount(makeWrites(), 'intro');
    expect(document.querySelector('.ch-ox-mcw[data-issued]')).toBeNull();
  });

  it('CH-15624 a refused answer puts the cursor in the field it names', async () => {
    mount(makeWrites(), 'account', PLAYER);
    fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'theo@' } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'Fairway#26' } });
    screen.getByLabelText('Password').focus();
    fireEvent.click(screen.getByRole('button', { name: /Create account/ }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Email')));
    expect(screen.getByLabelText('Email').getAttribute('aria-invalid')).toBe('true');
  });
});
