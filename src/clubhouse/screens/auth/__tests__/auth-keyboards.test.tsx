import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PreviewStaffInviteResult } from '@/app/golf/actions/teams';

// Layer 3 of the input-keyboards test method (2026-12-03): the front door's forms, rendered. Every typed field names its
// keyboard, the notable ones carry the right one, and Return does what its key says: "next" moves on, "go" signs in,
// joins or saves, once.

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/app/golf/actions/auth', () => ({ loginAction: vi.fn(), requestPasswordResetAction: vi.fn(), signupWithStaffInviteAction: vi.fn() }));
vi.mock('@/app/golf/actions/teams', () => ({ processGolfTeamInvitation: vi.fn(), redeemStaffInvite: vi.fn() }));
vi.mock('@/app/golf/actions/demo-access', () => ({ enterDemo: vi.fn() }));
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn() }));
vi.mock('@/lib/error-logging', () => ({ logError: vi.fn() }));
vi.mock('@/clubhouse/lib/sign-out', () => ({ chSignOut: vi.fn(), chEndSession: vi.fn() }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => false }));
vi.mock('@/clubhouse/screens/auth/SceneMount', () => ({ SceneMount: () => null }));

import { expectDeclaredKeyboards, expectKeyboard, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import { DemoEntry } from '../DemoEntry';
import type { GateWrites } from '../gate-writes';
import { JoinCode } from '../JoinCode';
import type { ResetWrites } from '../reset-writes';
import { ResetPassword } from '../ResetPassword';
import { SignInForm } from '../SignInForm';
import { StaffInvite } from '../StaffInvite';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: false, media: query, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false, onchange: null }));
  // Sign in scrolls its button into view 320ms after a field takes focus; jsdom has no scrolling.
  Element.prototype.scrollIntoView = vi.fn();
  window.history.replaceState(null, '', '/golf/login');
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
/** A write that has not answered yet, so a second Return lands while the first is in flight. */
const pending = <T,>() => {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
};
const form = (name: string) => screen.getByRole('form', { name });

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('sign in', () => {
  it('declares every keyboard: email for a username, password as the current one', () => {
    render(<SignInForm onOpening={() => {}} signIn={vi.fn() as never} />);
    expectDeclaredKeyboards(form('Sign in to GolfHelm'));
    expectKeyboard(screen.getByLabelText('Email'), { type: 'email', inputMode: 'email', autoComplete: 'username', autoCapitalize: 'none' });
    expectKeyboard(screen.getByLabelText('Password'), { type: 'password', autoComplete: 'current-password', enterKeyHint: 'go' });
  });

  it('Return in Email moves to Password; Return in Password signs in once, and a second Return while it is in flight does not', async () => {
    const answer = pending<{ success: false; error: string }>();
    const signIn = vi.fn(() => answer.promise);
    render(<SignInForm onOpening={() => {}} signIn={signIn as never} />);
    const u = user();
    await u.click(screen.getByLabelText('Email'));
    expect(screen.getByLabelText('Email').getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard('coach@school.edu{Enter}');
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    expect(signIn).not.toHaveBeenCalled();
    await u.keyboard('hunter22!{Enter}');
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(signIn).toHaveBeenCalledWith('coach@school.edu', 'hunter22!', undefined);
    await u.keyboard('{Enter}');
    expect(signIn).toHaveBeenCalledTimes(1);
    await act(async () => answer.resolve({ success: false, error: 'Invalid login credentials' }));
  });

  it('Return sends what a password manager put in the boxes without an input event', async () => {
    const signIn = vi.fn(async () => ({ success: false, error: 'Invalid login credentials' }));
    render(<SignInForm onOpening={() => {}} signIn={signIn as never} />);
    const u = user();
    await u.click(screen.getByLabelText('Password'));
    const fill = (label: string, value: string) => Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(screen.getByLabelText(label), value);
    fill('Email', 'coach@school.edu');
    fill('Password', 'hunter22!');
    await u.keyboard('{Enter}');
    expect(signIn).toHaveBeenCalledWith('coach@school.edu', 'hunter22!', undefined);
  });
});

describe('join a team', () => {
  it('the team code is a code keyboard in capitals with the one-time-code suggestion, and Return goes once', async () => {
    render(<JoinCode />);
    expectDeclaredKeyboards(form('Join a team'));
    const code = screen.getByRole('textbox', { name: 'Team code' });
    expectKeyboard(code, { type: 'text', inputMode: 'text', autoComplete: 'one-time-code', autoCapitalize: 'characters', enterKeyHint: 'go' });
    const u = user();
    await u.click(code);
    await u.keyboard('k7pqx4mn{Enter}');
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(router.push).toHaveBeenCalledWith('/golf/join/K7PQX4MN');
    await u.keyboard('{Enter}');
    expect(router.push).toHaveBeenCalledTimes(1);
  });
});

const VALID: PreviewStaffInviteResult = { valid: true, role: 'coach', teamName: 'Varsity Golf', organizationName: 'Pine Needles University' };
const GOOD = 'Birdie#2026';

describe('a staff invitation, signed out', () => {
  it('name, then email, then a new password whose Return creates the account once', async () => {
    const signup = pending<{ success: boolean }>();
    const writes: GateWrites = {
      join: vi.fn(),
      redeemStaff: vi.fn(async () => ({ success: true, teams: [], multiTeam: false })),
      signUpStaff: vi.fn(() => signup.promise),
      signedIn: vi.fn(async () => null),
      switchAccount: vi.fn(async () => undefined),
    };
    render(<StaffInvite token="tok-9" preview={VALID} writes={writes} />);
    await screen.findByRole('button', { name: 'Create account and join' });
    expectDeclaredKeyboards(form('Create your account and join'));
    expectKeyboard(screen.getByLabelText('Full name'), { inputMode: 'text', autoComplete: 'name', autoCapitalize: 'words' });
    expectKeyboard(screen.getByLabelText('Email'), { type: 'email', autoComplete: 'email' });
    expectKeyboard(screen.getByLabelText('Password'), { type: 'password', autoComplete: 'new-password', enterKeyHint: 'go' });

    const u = user();
    await u.click(screen.getByLabelText('Full name'));
    await u.keyboard('Jordan Ellis{Enter}');
    expect(document.activeElement).toBe(screen.getByLabelText('Email'));
    await u.keyboard('jordan@university.edu{Enter}');
    expect(document.activeElement).toBe(screen.getByLabelText('Password'));
    expect(writes.signUpStaff).not.toHaveBeenCalled();
    await u.keyboard(`${GOOD}{Enter}`);
    expect(writes.signUpStaff).toHaveBeenCalledTimes(1);
    expect(writes.signUpStaff).toHaveBeenCalledWith('tok-9', 'jordan@university.edu', GOOD, 'Jordan Ellis');
    await u.keyboard('{Enter}');
    expect(writes.signUpStaff).toHaveBeenCalledTimes(1);
    await act(async () => signup.resolve({ success: false }));
  });
});

describe('the demo entry', () => {
  it('name, then work email, then the program, whose Return enters once', async () => {
    window.history.replaceState(null, '', '/golf/demo');
    const entered = pending<{ success: false; error: string }>();
    const enter = vi.fn(() => entered.promise);
    render(<DemoEntry writes={{ enter: enter as never, signedIn: vi.fn(async () => null), guest: vi.fn(async () => null) }} />);
    await screen.findByRole('button', { name: /enter the live demo/i });
    expectDeclaredKeyboards(form('Demo access form'));
    expectKeyboard(screen.getByLabelText('Your name'), { autoComplete: 'name', autoCapitalize: 'words' });
    expectKeyboard(screen.getByLabelText('Work email'), { type: 'email', autoComplete: 'email' });
    expectKeyboard(screen.getByLabelText('School / Program'), { inputMode: 'text', autoComplete: 'organization', autoCapitalize: 'words', enterKeyHint: 'go' });

    const u = user();
    await u.click(screen.getByLabelText('Your name'));
    await u.keyboard('Alex Rivera{Enter}');
    expect(document.activeElement).toBe(screen.getByLabelText('Work email'));
    await u.keyboard('alex@university.edu{Enter}');
    expect(document.activeElement).toBe(screen.getByLabelText('School / Program'));
    expect(enter).not.toHaveBeenCalled();
    await u.keyboard('State University Golf{Enter}');
    expect(enter).toHaveBeenCalledTimes(1);
    await u.keyboard('{Enter}');
    expect(enter).toHaveBeenCalledTimes(1);
    await act(async () => entered.resolve({ success: false, error: 'preview' }));
  });
});

describe('choose a new password', () => {
  it('both boxes are new passwords filed under the account; Return in the first moves on, in Confirm it saves once', async () => {
    const saved = pending<{ ok: true }>();
    const writes: ResetWrites = {
      verifyLink: vi.fn(),
      savePassword: vi.fn(() => saved.promise),
      revokeOthers: vi.fn(async () => undefined),
      requestReset: vi.fn(),
    } as unknown as ResetWrites;
    render(<ResetPassword writes={writes} initial={{ stage: 'form', email: 'maya@university.edu' }} />);
    expectDeclaredKeyboards(form('Choose a new password'));
    const username = document.querySelector<HTMLInputElement>('input[name="username"]')!;
    expectKeyboard(username, { type: 'email', autoComplete: 'username' });
    expectKeyboard(screen.getByLabelText('New password'), { type: 'password', autoComplete: 'new-password' });
    expectKeyboard(screen.getByLabelText('Confirm new password'), { type: 'password', autoComplete: 'new-password', enterKeyHint: 'go' });

    const u = user();
    await u.click(screen.getByLabelText('New password'));
    expect(screen.getByLabelText('New password').getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard(`${GOOD}{Enter}`);
    expect(document.activeElement).toBe(screen.getByLabelText('Confirm new password'));
    expect(writes.savePassword).not.toHaveBeenCalled();
    await u.keyboard(`${GOOD}{Enter}`);
    expect(writes.savePassword).toHaveBeenCalledTimes(1);
    await u.keyboard('{Enter}');
    expect(writes.savePassword).toHaveBeenCalledTimes(1);
    await act(async () => saved.resolve({ ok: true }));
  });
});
