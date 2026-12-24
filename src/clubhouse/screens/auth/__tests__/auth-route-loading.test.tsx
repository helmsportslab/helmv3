// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * golf/loading.tsx is the first loading boundary on the way from the landing page into the sign in: a tap on Log in that
 * beat the landing's prefetch drew the dashboard's skeleton there for most of a second and then cut to the sign in (owner,
 * 2026-11-29: "the initial frame when clicking login on the home page is awful"). On the front door's paths it now draws
 * the sign-in room, as each route's own loading screen does; everywhere else the dashboard's skeleton stays.
 */

let path = '/golf/login';
vi.mock('next/navigation', () => ({
  usePathname: () => path,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));
vi.mock('../SceneMount', () => ({ SceneMount: () => <div data-testid="scene" /> }));

import { AuthRouteLoading } from '../AuthRouteLoading';
import { authRoomFor } from '../auth-rooms';

beforeEach(() => {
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
  vi.unstubAllGlobals();
});

const skeleton = <div data-testid="dashboard-skeleton" />;

describe('the /golf loading boundary on the way into the front door', () => {
  it.each(['/golf/login', '/golf/signup', '/golf/forgot-password', '/golf/reset-password', '/golf/confirm-email', '/golf/demo', '/golf/login/'])(
    '%s draws the sign-in room, not the dashboard skeleton',
    (p) => {
      path = p;
      render(<AuthRouteLoading>{skeleton}</AuthRouteLoading>);
      expect(screen.queryByTestId('dashboard-skeleton')).toBeNull();
      expect(document.querySelector('.ch-au-photo')).not.toBeNull();
      expect(document.querySelector('.ch-au-panel')).not.toBeNull();
    },
  );

  it.each(['/golf/dashboard', '/golf/rounds', '/golf', '/golf/welcome', '/golf/login-help'])('%s keeps the dashboard skeleton', (p) => {
    path = p;
    render(<AuthRouteLoading>{skeleton}</AuthRouteLoading>);
    expect(screen.getByTestId('dashboard-skeleton')).not.toBeNull();
    expect(document.querySelector('.ch-au-panel')).toBeNull();
  });

  it('names each room as its route’s own loading screen does', () => {
    expect(authRoomFor('/golf/login')?.title).toBe('Sign in');
    expect(authRoomFor('/golf/signup')?.title).toBe('Join GolfHelm');
    expect(authRoomFor(null)).toBeNull();
  });
});
