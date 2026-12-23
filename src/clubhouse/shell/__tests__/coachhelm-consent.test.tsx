import * as React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useCoachHelmConsent } from '@/hooks/coachhelm/coachhelm-consent';

/**
 * CoachHelm's consent sheet (App Store 5.1.2(i)): before anything goes to Anthropic, the person is told who receives what
 * and asked. Allow is kept and never asked again; Not now sends nothing and leaves the app working; Settings › Account ›
 * Privacy withdraws it.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn(), chSignal: vi.fn() }));
// The live save writes the account's metadata through Supabase; every test here hands the provider its own `save`.
const account = vi.hoisted(() => ({ updateUser: vi.fn(async () => ({ error: null as { message: string } | null })), refreshSession: vi.fn(async () => ({})) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: vi.fn(() => ({ auth: account })) }));

import { haptic } from '../../lib/haptics';
import { CoachHelmConsentProvider, saveChoice } from '../CoachHelmConsent';
import { PrivacyCard } from '../../screens/settings/Account';
import { PrivacyGroup } from '../../screens/settings/phone/AccountPhone';
import { ToastProvider } from '../../ui/Toast';
import '../../__tests__/dialog-polyfill';

const sheet = () => document.querySelector('dialog.ch-consent[open]');

/** A stand-in for a chat: Send asks the gate, and shows what it answered. */
function Asker() {
  const gate = useCoachHelmConsent();
  const [answers, setAnswers] = React.useState<boolean[]>([]);
  return (
    <>
      <button type="button" onClick={() => void gate!.ensure().then((ok) => setAnswers((a) => [...a, ok]))}>
        Send
      </button>
      <output data-testid="answers">{answers.join(',')}</output>
      <output data-testid="status">{String(gate!.status)}</output>
    </>
  );
}

const tree = (opts: { initial?: 'granted' | 'declined' | null; role?: 'coach' | 'player'; save: (s: 'granted' | 'declined') => Promise<boolean> }) => (
  <div className="ch-root" data-ui="clubhouse">
    <ToastProvider scope="t">
      <CoachHelmConsentProvider initial={opts.initial ?? null} viewer={opts.role ?? 'coach'} save={opts.save}>
        <Asker />
        <PrivacyCard />
      </CoachHelmConsentProvider>
    </ToastProvider>
  </div>
);
const answers = () => screen.getByTestId('answers').textContent;
const press = async (name: string | RegExp) => {
  await act(async () => {
    fireEvent.click(screen.getAllByRole('button', { name })[0]!);
  });
};

/** A key on the open sheet (Settings › Privacy has an Allow of its own). */
const pressInSheet = async (label: 'Allow' | 'Not now') => {
  const key = [...sheet()!.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)!;
  await act(async () => {
    fireEvent.click(key);
  });
};

let save: ReturnType<typeof vi.fn<(s: 'granted' | 'declined') => Promise<boolean>>>;
beforeEach(() => {
  save = vi.fn(async () => true);
});
afterEach(() => {
  document.body.innerHTML = '';
});

describe('the consent sheet', () => {
  it('never opens on its own: only a send opens it', async () => {
    render(tree({ save }));
    expect(sheet()).toBeNull();
    await press('Send');
    expect(sheet()).not.toBeNull();
  });

  it('names Anthropic, says what a coach’s CoachHelm sends, and links the privacy policy', async () => {
    render(tree({ save }));
    await press('Send');
    const text = sheet()!.textContent ?? '';
    expect(text).toContain('Allow CoachHelm to use Anthropic?');
    expect(text).toMatch(/Claude, an AI model made by Anthropic/);
    expect(text).toMatch(/Your questions and the conversation so far/);
    expect(text).toMatch(/Anything your team keeps in GolfHelm that a question needs, except emails, phone numbers and grades/);
    // Who carries it there is named too: requests can pass through Vercel on their way (lib/ai/model-provider.ts).
    expect(text).toMatch(/through Vercel/);
    expect(text).toMatch(/A player who says no is left out/);
    expect(text).toMatch(/Team messages, announcements, the names of your documents and recruiting notes/);
    // No claim the code cannot back (e.g. about model training) is made.
    expect(text).not.toMatch(/train/i);
    const link = sheet()!.querySelector('a.ch-consent__link') as HTMLAnchorElement;
    expect(link.getAttribute('href')).toBe('/privacy#ai');
  });

  it('the head holds only the title; the intro scrolls in the body (largest text size, WebKit check rev 4)', async () => {
    render(tree({ save }));
    await press('Send');
    const head = sheet()!.querySelector('.ch-modal__head')!;
    expect(head.textContent).toContain('Allow CoachHelm to use Anthropic?');
    expect(head.textContent).not.toMatch(/made by Anthropic/);
    expect(head.querySelector('.ch-modal__titles p')).toBeNull();
    expect(sheet()!.querySelector('.ch-modal__body .ch-consent__intro')!.textContent).toMatch(/Claude, an AI model made by Anthropic/);
  });

  it('a player is told only their own data is sent', async () => {
    render(tree({ save, role: 'player' }));
    await press('Send');
    const text = sheet()!.textContent ?? '';
    expect(text).toMatch(/Your own rounds, shots, stats, goals, schedule, event replies and CoachHelm notes/);
    expect(text).not.toMatch(/roster/);
    // The same grant lets their round recaps be written by the model (compose() asks the player whose round it is).
    expect(text).toMatch(/to write its recap/);
    expect(text).toMatch(/your rounds get a standard recap/);
    // Not now covers the player's own sends only; it never claims to stop their coach's CoachHelm (security review, HIGH).
    expect(text).toMatch(/Your own questions, uploads and round recaps are sent only if you allow it/);
    expect(text).toMatch(/Not now also keeps your rounds, stats and direct messages out of your coach’s CoachHelm\. It can still read the rest of the team’s data, like events, practice and qualifiers/);
    expect(text).not.toMatch(/Nothing is sent until you allow it/);
    expect(text).not.toMatch(/Not now keeps CoachHelm from sending anything/);
  });

  it('a coach is told an upload (a practice plan, a schedule photo) is read by it too', async () => {
    render(tree({ save }));
    await press('Send');
    const text = sheet()!.textContent ?? '';
    expect(text).toMatch(/A practice plan or schedule photo you upload for it to read/);
    expect(text).toMatch(/or upload a file for it to read/);
  });

  it('Allow saves the grant, lets the send go, and is never asked again', async () => {
    render(tree({ save }));
    await press('Send');
    await pressInSheet('Allow');
    expect(save).toHaveBeenCalledWith('granted');
    expect(sheet()).toBeNull();
    expect(answers()).toBe('true');
    await press('Send');
    expect(sheet()).toBeNull();
    expect(answers()).toBe('true,true');
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('Not now sends nothing, keeps the answer, and asks again only on the next send', async () => {
    render(tree({ save }));
    await press('Send');
    await pressInSheet('Not now');
    expect(answers()).toBe('false');
    expect(sheet()).toBeNull();
    expect(save).toHaveBeenCalledWith('declined');
    expect(screen.getByTestId('status').textContent).toBe('declined');
    await press('Send');
    expect(sheet()).not.toBeNull();
  });

  it('an Allow that did not save is not a grant: the sheet stays, says so, and the send keeps waiting', async () => {
    save.mockResolvedValueOnce(false);
    render(tree({ save }));
    await press('Send');
    await pressInSheet('Allow');
    expect(sheet()).not.toBeNull();
    expect(sheet()!.textContent).toMatch(/Your choice wasn’t saved/);
    // A write the person made that failed is an error, not a warning (UI Constitution Article XX).
    expect(vi.mocked(haptic)).toHaveBeenLastCalledWith('error');
    expect(answers()).toBe('');
    await pressInSheet('Allow');
    expect(answers()).toBe('true');
    expect(vi.mocked(haptic)).toHaveBeenLastCalledWith('success');
  });

  it('a stored grant asks nothing', async () => {
    render(tree({ save, initial: 'granted' }));
    await press('Send');
    expect(sheet()).toBeNull();
    expect(answers()).toBe('true');
  });
});

describe('Settings › Account › Privacy', () => {
  it('withdraws a grant, after which the next send asks again', async () => {
    render(tree({ save, initial: 'granted' }));
    expect(screen.getByText('CoachHelm and Anthropic')).toBeTruthy();
    await press('Withdraw');
    // It asks first, as the phone does (settings-61).
    expect(save).not.toHaveBeenCalled();
    const ask = screen.getByRole('dialog', { name: 'Withdraw permission?' });
    expect(ask).toHaveAttribute('data-ch-code', 'CH-8515');
    await act(async () => fireEvent.click(within(ask).getByRole('button', { name: 'Withdraw' })));
    expect(save).toHaveBeenCalledWith('declined');
    expect(screen.getByTestId('status').textContent).toBe('declined');
    await press('Send');
    expect(sheet()).not.toBeNull();
  });

  it('Allow opens the same sheet', async () => {
    render(tree({ save, initial: 'declined' }));
    await press(/^Allow$/);
    expect(sheet()).not.toBeNull();
    await pressInSheet('Allow');
    expect(save).toHaveBeenCalledWith('granted');
    expect(screen.getByTestId('status').textContent).toBe('granted');
  });

  it('a coach who has not allowed it is told CoachHelm sends nothing', () => {
    render(tree({ save, initial: 'declined' }));
    expect(document.body.textContent).toMatch(/Not allowed\. CoachHelm sends nothing to Anthropic, and asks before your next question\./);
  });

  it('a player is never told nothing is sent: their coach’s CoachHelm still reads team data (WebKit check, rev 4)', () => {
    render(tree({ save, initial: 'declined', role: 'player' }));
    expect(document.body.textContent).toMatch(/Not allowed\. Your own questions, uploads and recaps aren’t sent to Anthropic\. Your coach’s CoachHelm leaves out your rounds, stats and direct messages, and can still read other team data\./);
    expect(document.body.textContent).not.toMatch(/sends nothing to Anthropic/);
  });

  it('is not drawn outside the shell’s gate', () => {
    render(
      <ToastProvider scope="t">
        <PrivacyCard />
      </ToastProvider>,
    );
    expect(screen.queryByText('CoachHelm and Anthropic')).toBeNull();
  });
});

describe('Settings › Account › Privacy on the phone', () => {
  const phoneTree = (initial: 'granted' | 'declined' | null) => (
    <div className="ch-root" data-ui="clubhouse">
      <ToastProvider scope="t">
        <CoachHelmConsentProvider initial={initial} viewer="player" save={save}>
          <Asker />
          <PrivacyGroup />
        </CoachHelmConsentProvider>
      </ToastProvider>
    </div>
  );

  it('says whether it is allowed, and withdraws only after a confirm', async () => {
    render(phoneTree('granted'));
    const row = screen.getByRole('button', { name: /CoachHelm and Anthropic/ });
    expect(row.textContent).toMatch(/Allowed/);
    await act(async () => {
      fireEvent.click(row);
    });
    expect(save).not.toHaveBeenCalled();
    // A player's confirm never claims CoachHelm stops sending anything: their coach's CoachHelm still reads team data.
    const confirmText = document.querySelector('dialog[open]')!.textContent ?? '';
    expect(confirmText).toMatch(/Your own questions, uploads and recaps will stop going to Anthropic\. Your coach’s CoachHelm leaves out your rounds, stats and direct messages, and can still read other team data\./);
    expect(confirmText).not.toMatch(/stop sending anything/);
    const confirm = [...document.querySelectorAll('dialog[open] button')].find((b) => b.textContent?.trim() === 'Withdraw')!;
    await act(async () => {
      fireEvent.click(confirm);
    });
    expect(save).toHaveBeenCalledWith('declined');
    expect(screen.getByTestId('status').textContent).toBe('declined');
    expect(screen.getByRole('button', { name: /CoachHelm and Anthropic/ }).textContent).toMatch(/Not allowed/);
    expect(document.body.textContent).toMatch(/Your coach’s CoachHelm leaves out your rounds, stats and direct messages, and can still read other team data\./);
  });

  it('when not allowed, the row opens the consent sheet', async () => {
    render(phoneTree('declined'));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: /CoachHelm and Anthropic/ }));
    });
    expect(sheet()).not.toBeNull();
  });
});

describe('saving the choice (every-page-33)', () => {
  beforeEach(() => {
    account.updateUser.mockClear();
    account.refreshSession.mockClear();
  });

  it('renews the signed pass, so the next page knows the choice and does not ask again', async () => {
    expect(await saveChoice('granted')).toBe(true);
    expect(account.refreshSession).toHaveBeenCalledTimes(1);
  });

  it('a renewal that fails does not undo a saved choice', async () => {
    account.refreshSession.mockRejectedValueOnce(new Error('offline'));
    expect(await saveChoice('declined')).toBe(true);
  });

  it('a choice that did not save renews nothing', async () => {
    account.updateUser.mockResolvedValueOnce({ error: { message: 'down' } });
    expect(await saveChoice('granted')).toBe(false);
    expect(account.refreshSession).not.toHaveBeenCalled();
  });
});
