// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** ALL-C12: a crash of the shell is one small error screen; the sign-in room is only for the front door, and is not waited on. */

const room = vi.hoisted(() => ({ fails: false }));
vi.mock('../GateErrorRoom', () => ({
  get GateErrorRoom() {
    if (room.fails) throw new Error('Loading chunk 12 failed.');
    return () => <div data-testid="room" />;
  },
}));

import { GateError } from '../GateError';

const props = { kind: 'unknown' as const, isRetrying: false, retryCount: 0, homePath: '/golf' };

beforeEach(() => {
  room.fails = false;
});
afterEach(cleanup);

describe('GateError', () => {
  it('a crash of the shell is the small screen at once: words, number, Try again, Home', async () => {
    const onRetry = vi.fn();
    render(<GateError {...props} route="/golf" homePath="/golf/dashboard" onRetry={onRetry} digest="4172930" />);
    expect(screen.getByRole('alert').getAttribute('data-ch-code')).toBe('CH-1206');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('This page didn’t load');
    expect(screen.getByRole('link', { name: 'Go to Home' }).getAttribute('href')).toBe('/golf/dashboard');
    expect(screen.getByText('Reference 4172930')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    await act(async () => {});
    expect(screen.queryByTestId('room')).toBeNull();
  });

  it('after an update it says Reload', () => {
    render(<GateError {...props} kind="chunk" route="/golf/dashboard" onRetry={vi.fn()} />);
    expect(screen.getByRole('button', { name: 'Reload' })).toBeTruthy();
  });

  it('the front door gets its own room', async () => {
    render(<GateError {...props} route="/golf/login" onRetry={vi.fn()} />);
    await waitFor(() => expect(screen.getByTestId('room')).toBeTruthy());
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('the front door with the room out of reach still says what happened', async () => {
    room.fails = true;
    render(<GateError {...props} route="/golf/join" onRetry={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('alert').getAttribute('data-ch-code')).toBe('CH-1206'));
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });
});
