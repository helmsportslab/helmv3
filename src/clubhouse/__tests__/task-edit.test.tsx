// @vitest-environment jsdom
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PREVIEW_HUB_COACH } from '../preview/fixtures-hub';
import { ToastProvider } from '../ui/Toast';
import { TeamHub } from '../screens/hub/TeamHub';
import './dialog-polyfill';
import type { ChHubWrites } from '../screens/hub/writes';

/** HUB-C44: a coach changes a task after it is given, and nobody loses the work they did. */

vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/golf/dashboard/team-hub',
  useSearchParams: () => new URLSearchParams(),
}));

afterEach(cleanup);

async function openEdit(editTask = vi.fn<NonNullable<ChHubWrites['editTask']>>(() => Promise.resolve({ success: true }))) {
  const user = userEvent.setup();
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse">
          <TeamHub data={PREVIEW_HUB_COACH} writes={{ editTask, deleteTask: vi.fn() } as unknown as ChHubWrites} initialTab="tasks" viewerName="Maya Reyes" />
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  await user.click(screen.getByRole('button', { name: /Sign travel waiver/ }));
  await user.click(screen.getByRole('button', { name: 'Edit task' }));
  return { user, editTask, sheet: within(await screen.findByRole('dialog', { name: 'Edit task' })) };
}

describe('Edit task', () => {
  it('opens with what the task says, and names who already did it instead of offering them', async () => {
    const { sheet } = await openEdit();
    expect(sheet.getByLabelText('Task')).toHaveValue('Sign travel waiver');
    expect(sheet.getByText(/Already done, so they stay on it:/).textContent).toMatch(/Ava Lindqvist/);
    expect(sheet.queryByRole('button', { name: /Ava Lindqvist/ })).toBeNull();
    expect(sheet.getByRole('button', { name: /Eli Brandt/ })).toBeTruthy();
  });

  it('sends the new words and only the players added and taken off', async () => {
    const { user, editTask, sheet } = await openEdit();
    await user.clear(sheet.getByLabelText('Task'));
    await user.type(sheet.getByLabelText('Task'), 'Sign both waivers');
    await user.click(sheet.getByRole('button', { name: /Priya Natarajan/ }));
    await user.click(sheet.getByRole('button', { name: /Eli Brandt/ }));
    await user.click(sheet.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(editTask).toHaveBeenCalledWith('t1', { title: 'Sign both waivers', detail: '', dueDate: '2026-10-17', add: ['priya'], remove: ['eli'] }));
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Edit task' })).toBeNull());
  });

  it('CH-10016 keeps what was typed when the save fails, and saves nothing without a name', async () => {
    const { user, editTask, sheet } = await openEdit(vi.fn(() => Promise.resolve({ success: false, error: 'No connection' })));
    const name = sheet.getByLabelText('Task');
    await user.clear(name);
    await user.click(sheet.getByRole('button', { name: 'Save task' }));
    expect(document.querySelector('[data-ch-code="CH-10107"]')).toBeTruthy();
    expect(editTask).not.toHaveBeenCalled();
    await user.type(name, 'Sign both waivers');
    await user.click(sheet.getByRole('button', { name: 'Save task' }));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-10016"]')).toBeTruthy());
    expect(name).toHaveValue('Sign both waivers');
  });
});
