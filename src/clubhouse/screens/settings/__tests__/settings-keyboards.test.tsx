import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Layer 3 of the input-keyboards test method (2026-12-03): Settings › Account, rendered, on the desk (the cards) and on
// the phone (the sheets). Names are name keyboards with the right autofill, the email an email keyboard, the current
// password the one a password manager fills and the new ones the ones it offers to make. Return does what its key says:
// the email card sends its confirmation once, the three password fields walk in order, and a sheet's last field saves once.

vi.mock('@/clubhouse/lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/clubhouse/lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('@sentry/nextjs', () => ({ getFeedback: () => undefined, addBreadcrumb: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }) }));

import '../../../__tests__/dialog-polyfill';
import { coachData, playerData } from '../../../preview/fixtures-settings';
import { ToastProvider } from '../../../ui/Toast';
import { expectDeclaredKeyboards, expectKeyboard, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import { AccountSection } from '../Account';
import type { ChResult, ChSettingsData, ChSettingsWrites } from '../model';
import { EmailSheet, PasswordSheet, ProfileSheet } from '../phone/AccountPhone';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener: () => undefined, removeEventListener: () => undefined, addListener: () => undefined, removeListener: () => undefined })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
const GOOD = 'Birdie#2026';
const okw = (): Promise<ChResult> => Promise.resolve({ success: true });

function makeWrites(over: Partial<ChSettingsWrites> = {}): ChSettingsWrites {
  return {
    saveProfile: vi.fn(okw),
    uploadAvatar: vi.fn(),
    changeEmail: vi.fn(okw),
    changePassword: vi.fn(okw),
    deleteAccount: vi.fn(okw),
    signOut: vi.fn(() => Promise.resolve()),
    cleanupAfterDelete: vi.fn(() => Promise.resolve()),
    refresh: vi.fn(),
    ...over,
  } as unknown as ChSettingsWrites;
}
const wrap = (children: ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          {children}
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
const field = (label: string) => screen.getByLabelText(label) as HTMLInputElement;

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('Settings › Account on the desk', () => {
  const desk = (data: ChSettingsData, writes = makeWrites()) => {
    wrap(<AccountSection data={data} writes={writes} onDeleted={vi.fn()} onInvite={vi.fn()} />);
    return writes;
  };

  it('a player: first and last name with their autofill, the email, the current and the new passwords', () => {
    desk(playerData(true));
    expectDeclaredKeyboards(document.querySelector('.ch-root')!);
    expectKeyboard(field('First name'), { inputMode: 'text', autoComplete: 'given-name', autoCapitalize: 'words' });
    expectKeyboard(field('Last name'), { inputMode: 'text', autoComplete: 'family-name', autoCapitalize: 'words' });
    expectKeyboard(field('New email'), { type: 'email', inputMode: 'email', autoComplete: 'email', autoCapitalize: 'none' });
    expectKeyboard(field('Current password'), { type: 'password', autoComplete: 'current-password' });
    expectKeyboard(field('New password'), { type: 'password', autoComplete: 'new-password' });
    expectKeyboard(field('Confirm new password'), { type: 'password', autoComplete: 'new-password' });
  });

  it('a coach: the full name and the title', () => {
    desk(coachData());
    expectDeclaredKeyboards(document.querySelector('.ch-root')!);
    expectKeyboard(field('Full name'), { inputMode: 'text', autoComplete: 'name', autoCapitalize: 'words' });
    expectKeyboard(field('Title'), { inputMode: 'text', autoComplete: 'organization-title' });
  });

  it('the new email’s key reads Send, and Return sends the confirmation once', async () => {
    let answer!: (r: ChResult) => void;
    const changeEmail = vi.fn(() => new Promise<ChResult>((r) => (answer = r)));
    desk(playerData(true), makeWrites({ changeEmail }));
    const u = user();
    await u.click(field('New email'));
    expect(field('New email').getAttribute('enterkeyhint')).toBe('send');
    await u.keyboard('jonah@school.edu{Enter}');
    expect(changeEmail).toHaveBeenCalledTimes(1);
    expect(changeEmail).toHaveBeenCalledWith('jonah@school.edu');
    await u.keyboard('{Enter}');
    expect(changeEmail).toHaveBeenCalledTimes(1);
    await act(async () => answer({ success: true }));
  });

  it('Return walks current password, new password, confirm; the last one’s key reads Done', async () => {
    const writes = desk(playerData(true));
    const u = user();
    await u.click(field('Current password'));
    expect(field('Current password').getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard('old-pass{Enter}');
    expect(document.activeElement).toBe(field('New password'));
    expect(field('New password').getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard(`${GOOD}{Enter}`);
    expect(document.activeElement).toBe(field('Confirm new password'));
    expect(field('Confirm new password').getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard(`${GOOD}{Enter}`);
    expect(document.activeElement).not.toBe(field('Confirm new password'));
    // The card saves from its own Update password; Return only puts the keyboard away.
    expect(writes.changePassword).not.toHaveBeenCalled();
  });
});

describe('Settings › Account on the phone', () => {
  it('Profile: first name moves to last name, whose Done saves once', async () => {
    const data = playerData(true);
    const writes = makeWrites();
    wrap(<ProfileSheet open onClose={vi.fn()} data={data} profile={data.profile.value!} writes={writes} onChangeEmail={vi.fn()} />);
    const form = document.querySelector('dialog form')!;
    expectDeclaredKeyboards(form);
    expectKeyboard(field('First name'), { autoComplete: 'given-name', autoCapitalize: 'words' });
    expectKeyboard(field('Last name'), { autoComplete: 'family-name', autoCapitalize: 'words' });
    const u = user();
    await u.click(field('First name'));
    await u.keyboard('{End}y{Enter}');
    expect(document.activeElement).toBe(field('Last name'));
    expect(field('Last name').getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard('{Enter}');
    expect(writes.saveProfile).toHaveBeenCalledTimes(1);
  });

  it('Change email: the one field reads Done and sends once', async () => {
    const writes = makeWrites();
    wrap(<EmailSheet open onClose={vi.fn()} email="jonah.okafor@unc.edu" writes={writes} onSent={vi.fn()} />);
    expectDeclaredKeyboards(document.querySelector('dialog form')!);
    expectKeyboard(field('New email'), { type: 'email', autoComplete: 'email' });
    const u = user();
    await u.click(field('New email'));
    expect(field('New email').getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard('jonah@school.edu{Enter}');
    expect(writes.changeEmail).toHaveBeenCalledTimes(1);
    expect(writes.changeEmail).toHaveBeenCalledWith('jonah@school.edu');
  });

  it('Password: current moves to new, new to confirm, and Confirm’s Done updates once', async () => {
    let answer!: (r: ChResult) => void;
    const changePassword = vi.fn(() => new Promise<ChResult>((r) => (answer = r)));
    const writes = makeWrites({ changePassword });
    wrap(<PasswordSheet open onClose={vi.fn()} hasEmail writes={writes} />);
    expectDeclaredKeyboards(document.querySelector('dialog form')!);
    expectKeyboard(field('Current password'), { type: 'password', autoComplete: 'current-password' });
    expectKeyboard(field('New password'), { type: 'password', autoComplete: 'new-password' });
    expectKeyboard(field('Confirm new password'), { type: 'password', autoComplete: 'new-password' });
    const u = user();
    await u.click(field('Current password'));
    expect(field('Current password').getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard('old-pass{Enter}');
    expect(document.activeElement).toBe(field('New password'));
    expect(changePassword).not.toHaveBeenCalled();
    await u.keyboard(`${GOOD}{Enter}`);
    expect(document.activeElement).toBe(field('Confirm new password'));
    expect(field('Confirm new password').getAttribute('enterkeyhint')).toBe('done');
    await u.keyboard(`${GOOD}{Enter}`);
    expect(changePassword).toHaveBeenCalledTimes(1);
    expect(changePassword).toHaveBeenCalledWith('old-pass', GOOD);
    await u.keyboard('{Enter}');
    expect(changePassword).toHaveBeenCalledTimes(1);
    await act(async () => answer({ success: true }));
  });
});
