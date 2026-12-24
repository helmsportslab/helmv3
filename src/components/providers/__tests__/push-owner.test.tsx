// @vitest-environment jsdom
/** The app tells the phone's pushes who is signed in, however the person signed in or out. */
import { render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({
  path: '/golf/dashboard',
  session: null as { user: { id: string } } | null,
  error: null as Error | null,
  emit: null as ((event: string, session: unknown) => void) | null,
  setPushOwner: vi.fn(async () => undefined),
}));

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => m.path }));
vi.mock('@capacitor/core', () => ({ Capacitor: { getPlatform: () => 'ios', isPluginAvailable: () => false } }));
vi.mock('@capacitor/keyboard', () => ({ Keyboard: {} }));
vi.mock('@/lib/utils/capacitor', () => ({
  initCapacitor: vi.fn(),
  isNativeApp: () => true,
  hideSplashScreen: vi.fn(),
  syncStatusBarToTheme: vi.fn(async () => undefined),
}));
vi.mock('@/lib/utils/push-registration', () => ({
  initPushListeners: vi.fn(),
  setPushOwner: m.setPushOwner,
  PUSH_NAVIGATE_EVENT: 'helm:push-navigate',
}));
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: {
      getSession: async () => ({ data: { session: m.session }, error: m.error }),
      onAuthStateChange: (fn: never) => {
        m.emit = fn;
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    },
  }),
}));

import { CapacitorProvider } from '../CapacitorProvider';

describe('CapacitorProvider and the phone’s pushes', () => {
  beforeEach(() => {
    m.path = '/golf/dashboard';
    m.session = { user: { id: 'ana' } };
    m.error = null;
    m.setPushOwner.mockClear();
  });

  it('names the signed-in person at launch', async () => {
    render(<CapacitorProvider />);
    await waitFor(() => expect(m.setPushOwner).toHaveBeenLastCalledWith('ana'));
  });

  it('hears a sign-out from anywhere', async () => {
    render(<CapacitorProvider />);
    m.session = null;
    m.emit?.('SIGNED_OUT', null);
    await waitFor(() => expect(m.setPushOwner).toHaveBeenLastCalledWith(null));
  });

  it('notices a session the server started or ended when the page changes', async () => {
    const view = render(<CapacitorProvider />);
    m.session = null;
    m.path = '/golf/login';
    view.rerender(<CapacitorProvider />);
    await waitFor(() => expect(m.setPushOwner).toHaveBeenLastCalledWith(null));
    m.session = { user: { id: 'ben' } };
    m.path = '/golf/welcome';
    view.rerender(<CapacitorProvider />);
    await waitFor(() => expect(m.setPushOwner).toHaveBeenLastCalledWith('ben'));
  });

  it('leaves pushes alone when the session can’t be read, as with no signal', async () => {
    m.session = null;
    m.error = new Error('offline');
    render(<CapacitorProvider />);
    m.emit?.('INITIAL_SESSION', null);
    await new Promise((done) => setTimeout(done, 20));
    expect(m.setPushOwner).not.toHaveBeenCalled();
  });
});
