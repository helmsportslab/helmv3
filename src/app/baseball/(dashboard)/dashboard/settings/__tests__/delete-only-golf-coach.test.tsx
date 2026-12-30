import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

/** Someone who is also a golf team's only coach can finish deleting their account from BaseballHelm's Settings. */

const toast = vi.hoisted(() => vi.fn());
vi.mock('@/hooks/use-auth', () => ({ useAuth: () => ({ user: { id: 'u1', role: 'coach' }, loading: false }) }));
vi.mock('@/components/ui/sonner', () => ({ useToast: () => ({ showToast: toast }) }));
vi.mock('@/app/baseball/actions/auth', () => ({ changePasswordAction: vi.fn() }));

import SettingsPage from '../page';

const fetchMock = vi.fn();
const answer = (status: number, body: unknown) => ({ ok: status < 400, status, json: async () => body });
beforeEach(() => vi.stubGlobal('fetch', fetchMock));
afterEach(() => {
  vi.unstubAllGlobals();
  fetchMock.mockReset();
  toast.mockReset();
});

const ONLY_COACH = /You’re the only coach of Test Golf \(3 players\)\./;
const pressDelete = () => {
  render(<SettingsPage />);
  fireEvent.click(screen.getByRole('button', { name: 'Delete Account' }));
  fireEvent.change(screen.getByPlaceholderText('Type DELETE to confirm'), { target: { value: 'DELETE' } });
  fireEvent.click(screen.getByRole('button', { name: 'Permanently Delete Account' }));
};

it('names the team, keeps the question open, and deletes on Delete anyway', async () => {
  fetchMock.mockResolvedValueOnce(answer(409, { error: 'x', soleCoachOf: [{ name: 'Test Golf', players: 3 }] }));
  pressDelete();

  // The notice around it is already an alert, so the line is read out as it appears.
  expect((await screen.findByText(ONLY_COACH)).closest('[role="alert"]')).toBeTruthy();
  expect(toast).not.toHaveBeenCalled();

  fetchMock.mockResolvedValueOnce(answer(500, { error: 'Please try again.' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete anyway' }));
  await waitFor(() => expect(toast).toHaveBeenCalledWith('Please try again.', 'error'));
  expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(['/api/account/delete', '/api/account/delete?anyway=1']);
});

it('asks again from the start after Cancel', async () => {
  fetchMock.mockResolvedValue(answer(409, { error: 'x', soleCoachOf: [{ name: 'Test Golf', players: 3 }] }));
  pressDelete();
  await screen.findByText(ONLY_COACH);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete Account' }));
  expect(screen.queryByText(ONLY_COACH)).toBeNull();
  expect(screen.getByRole('button', { name: 'Permanently Delete Account' })).toBeTruthy();
});
