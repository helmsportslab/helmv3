/**
 * STAT-C18: a pushed phone screen waits for its content so it arrives drawn, but never past 80 ms: a heavier one sets off
 * with its bar and a gray outline, and its content lands in it. Before, the tap sat with nothing moving until all of the
 * content had rendered.
 */
import { Suspense, use, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard/roster' }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));
const pushed = vi.hoisted(() => vi.fn());
vi.mock('../phone-chrome', async (real) => ({ ...(await real<typeof import('../phone-chrome')>()), usePhonePushed: pushed }));

import { PhoneScreen } from '../PhoneScreen';
import { PhoneChromeProvider } from '../phone-chrome';

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const outline = () => document.querySelector('[data-ch-push-outline]');
const going = () => pushed.mock.lastCall?.[0] === true;

function Slow({ held }: { held: Promise<void> }) {
  use(held);
  return <h1 id="t">Sofia</h1>;
}
let root: Root;
const open = (child: ReactNode) =>
  root.render(
    <PhoneChromeProvider>
      <Suspense fallback={null}>
        <PhoneScreen labelledBy="t">{child}</PhoneScreen>
      </Suspense>
    </PhoneChromeProvider>,
  );

// Outside act(): it holds every update behind a suspended render, and what is tested is the push not waiting for one.
const env = globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean };
const acting = env.IS_REACT_ACT_ENVIRONMENT;
beforeEach(() => {
  env.IS_REACT_ACT_ENVIRONMENT = false;
  pushed.mockClear();
  root = createRoot(document.body.appendChild(document.createElement('div')));
});
afterEach(async () => {
  root.unmount();
  await wait(0);
  document.body.innerHTML = '';
  env.IS_REACT_ACT_ENVIRONMENT = acting;
});

describe('a pushed screen with heavy content (STAT-C18)', () => {
  it('sets off after 80 ms with its outline, and the content takes the outline’s place', async () => {
    let land = () => {};
    const held = new Promise<void>((r) => (land = r));
    open(<Slow held={held} />);
    await wait(20);
    expect(document.querySelector('.ch-pscreen')).not.toBeNull();
    expect(going()).toBe(false);
    await wait(110);
    expect(going()).toBe(true);
    expect(outline()?.querySelector('.ch-pbar')).not.toBeNull();
    land();
    await wait(60);
    expect(document.getElementById('t')?.textContent).toBe('Sofia');
    expect(outline()).toBeNull();
    expect(going()).toBe(true);
  });

  it('a light screen never draws the outline', async () => {
    open(<h1 id="t">Sofia</h1>);
    await wait(110);
    expect(going()).toBe(true);
    expect(outline()).toBeNull();
  });
});
