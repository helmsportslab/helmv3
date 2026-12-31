import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useRouter } from 'next/navigation';
import { AppRouterContext } from 'next/dist/shared/lib/app-router-context.shared-runtime';
import { useState, type ContextType } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../../__tests__/dialog-polyfill';

vi.unmock('next/navigation');

import { chNavOnceReset } from '../../lib/nav-once';
import { useUnsavedGuard } from '../../screens/settings/parts';
import { useLeaveGuard } from '../../ui/use-leave-guard';
import { ToastProvider } from '../../ui/Toast';
import { OfflineNav } from '../offline-nav';

/**
 * A page opened from search, the bell or quick chat is a push in code, not a link, so a form's own click listener never
 * heard it and the typing was dropped with no question (screens join, 30 Dec 2026).
 */
const router = { push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn(), forward: vi.fn() };

function TourForm() {
  const [text, setText] = useState('');
  const { question, leave } = useLeaveGuard(text !== '', '/golf/dashboard/tournaments');
  return (
    <>
      <input aria-label="Name" value={text} onChange={(e) => setText(e.target.value)} />
      <button onClick={() => leave('/golf/dashboard/tournaments/saved')}>Saved</button>
      {question}
    </>
  );
}
function SettingsForm() {
  const [text, setText] = useState('');
  return (
    <>
      <input aria-label="Name" value={text} onChange={(e) => setText(e.target.value)} />
      {useUnsavedGuard(text !== '')}
    </>
  );
}
/** What search does with the row picked (shell/command/GlassSearch.tsx). */
function Search() {
  const r = useRouter();
  return (
    <>
      <button onClick={() => r.push('/golf/dashboard/roster', { scroll: false })}>Roster</button>
      <button onClick={() => r.push('/golf/dashboard/tournaments/here?tab=field')}>Tab</button>
    </>
  );
}

const mount = (Form: () => React.JSX.Element) =>
  render(
    <AppRouterContext.Provider value={router as unknown as ContextType<typeof AppRouterContext>}>
      <div data-ui="clubhouse">
        <ToastProvider>
          <OfflineNav>
            <Form />
            <Search />
          </OfflineNav>
        </ToastProvider>
      </div>
    </AppRouterContext.Provider>,
  );
const type = (value: string) => fireEvent.change(screen.getByLabelText('Name'), { target: { value } });
const tap = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  for (const f of Object.values(router)) f.mockReset();
  window.history.replaceState(null, '', '/golf/dashboard/tournaments/here');
});
afterEach(async () => {
  cleanup();
  chNavOnceReset();
  await act(async () => void (await new Promise((r) => setTimeout(r, 150))));
});

describe.each([
  ['a tournament form', TourForm, 'CH-8509', 'Discard'],
  ['Settings', SettingsForm, 'CH-8506', 'Discard and leave'],
] as const)('a page opened in code over %s', (_name, Form, code, discard) => {
  const question = () => document.querySelector<HTMLElement>(`dialog[open][data-ch-code="${code}"]`);

  it('opens at once with nothing unsaved', () => {
    mount(Form);
    tap('Roster');
    expect(router.push.mock.calls).toEqual([['/golf/dashboard/roster', { scroll: false }]]);
    expect(question()).toBeNull();
  });

  it('asks first with something unsaved: Keep editing keeps it, Discard opens the page once', async () => {
    mount(Form);
    type('Test Invitational');
    tap('Roster');
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(within(question()!).getByRole('button', { name: 'Keep editing' }));
    await waitFor(() => expect(question()).toBeNull());
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Test Invitational');
    expect(router.push).not.toHaveBeenCalled();
    tap('Roster');
    fireEvent.click(within(question()!).getByRole('button', { name: discard }));
    expect(router.push.mock.calls).toEqual([['/golf/dashboard/roster', { scroll: false }]]);
  });

  it('never asks about a change of address on the same page', () => {
    mount(Form);
    type('x');
    tap('Tab');
    expect(router.push).toHaveBeenCalledTimes(1);
    expect(question()).toBeNull();
  });
});

it('a landed save leaves without the question', () => {
  mount(TourForm);
  type('x');
  tap('Saved');
  expect(router.push.mock.calls).toEqual([['/golf/dashboard/tournaments/saved']]);
});

it('Discard with no network keeps the page, and the next way off asks again', () => {
  const net = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true);
  const question = () => document.querySelector<HTMLElement>('dialog[open][data-ch-code="CH-8509"]');
  mount(TourForm);
  type('Test Invitational');
  tap('Roster');
  const roster = question()!;
  net.mockReturnValue(false);
  fireEvent.click(within(roster).getByRole('button', { name: 'Discard' }));
  expect(router.push).not.toHaveBeenCalled();
  net.mockReturnValue(true);
  tap('Roster');
  expect(router.push).not.toHaveBeenCalled();
  expect(question()).not.toBeNull();
  net.mockRestore();
});
