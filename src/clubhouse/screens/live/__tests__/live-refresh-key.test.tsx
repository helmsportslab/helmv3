// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/live' }));
vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => false }));
// The live feed runs as it does; only its read-now is a spy, so a test can see whether R asked for one.
const refresh = vi.hoisted(() => vi.fn(async () => {}));
vi.mock('../../../live/use-live-rounds', async (importOriginal) => {
  const real = await importOriginal<typeof import('../../../live/use-live-rounds')>();
  return {
    ...real,
    useLiveRounds: (opts: Parameters<typeof real.useLiveRounds>[0]) => ({ ...real.useLiveRounds(opts), refresh }),
  };
});

import '../../../__tests__/dialog-polyfill';
import { asCommandDesk } from '../../../__tests__/command-desk';
import { PREVIEW_LIVE, PREVIEW_LIVE_NOW } from '../../../preview/fixtures-live';
import { CH_ONE_KEY_STORAGE_KEY, resetOneKey, setOneKey } from '../../../shell/command/one-key';
import { LiveView } from '../LiveView';

let restore: () => void = () => {};
beforeEach(() => {
  refresh.mockClear();
  window.localStorage.removeItem(CH_ONE_KEY_STORAGE_KEY);
  resetOneKey();
  restore = asCommandDesk();
});
afterEach(() => {
  cleanup();
  restore();
});

const view = () => render(<LiveView initial={PREVIEW_LIVE} frozen now={PREVIEW_LIVE_NOW} />);
const press = (target: Element | Window = window) => act(() => void fireEvent.keyDown(target, { key: 'r' }));

describe('#2874 Live’s R (read now) is a page letter', () => {
  it('reads now on the desk, with focus on the page', () => {
    view();
    press();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('is ignored with focus on a button inside an open dialog, and while any modal is open', () => {
    const { container } = view();
    const host = document.createElement('div');
    host.innerHTML = '<div role="dialog" aria-label="Round"><button type="button">Close</button></div>';
    container.appendChild(host);
    press(screen.getByRole('button', { name: 'Close' }));
    host.innerHTML = '<dialog open aria-label="Confirm"><button type="button">OK</button></dialog>';
    press(screen.getByRole('button', { name: 'OK' }));
    press();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does nothing with one-key shortcuts off on this device', () => {
    setOneKey(false);
    view();
    press();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('does nothing where the command layer is off (no sheet lists it there)', () => {
    restore();
    view();
    press();
    expect(refresh).not.toHaveBeenCalled();
  });
});
