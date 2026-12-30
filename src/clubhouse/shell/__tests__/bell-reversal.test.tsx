import { LazyMotion, domAnimation } from 'motion/react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * The bell's drop caught mid-flight (motion audit 2026-12-03, B3 and F6). A close that comes while the drop is still
 * rising turns from where the drop stands, not from fully open (it popped 7 to 8 px down as it turned); a drop at rest
 * never animates on a page load or a re-render; and nothing keeps a standing layer for it on every phone page.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 0, calendarNotifications: 0, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(), markAllNotificationsRead: vi.fn() }));
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn() }));
vi.mock('../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => true }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => null, useGolfUser: () => null }));

import { Bell, BellSourceProvider, bellDropExit, type ChBellApi } from '../Bell';
import { chLiveY } from '../../lib/sheet-drag';
import { ToastProvider } from '../../ui/Toast';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('where a reversal starts', () => {
  it('reads the drop where the eye sees it: its computed transform mid-flight plus a finger’s translate', () => {
    const el = document.createElement('div');
    document.body.appendChild(el);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix(1, 0, 0, 1, 0, -14)', translate: '0px -6px' } as CSSStyleDeclaration);
    expect(chLiveY(el)).toBe(-20);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'matrix3d(1,0,0,0,0,1,0,0,0,0,1,0,0,-31.5,0,1)', translate: 'none' } as CSSStyleDeclaration);
    expect(chLiveY(el)).toBe(-31.5);
    vi.spyOn(window, 'getComputedStyle').mockReturnValue({ transform: 'none', translate: 'none' } as CSSStyleDeclaration);
    expect(chLiveY(el)).toBe(0);
    expect(chLiveY(null)).toBe(0);
  });

  it('a close caught 150 ms into the rise starts where the drop stands, never from fully open', () => {
    const exit = bellDropExit(-14, 0);
    expect(exit.transform[0]).toBe('translateY(-14px)');
    expect(exit.transform[1]).toBe('translateY(-140px)');
    // A tapped close leaves over the release beat on ease-out (things leaving).
    expect(exit.transition).toEqual({ duration: 0.3, ease: [0.29, 0.51, 0.03, 1] });
  });

  it('already out of sight and not thrown, it goes nowhere at once: no animation at rest', () => {
    expect(bellDropExit(-140, 0).transition.duration).toBe(0);
    expect(bellDropExit(-139.8, 0).transition.duration).toBe(0);
  });

  it('a throw carries its speed into the exit; where linear() is not accelerated it is the iOS cubic, never a sampled curve', () => {
    const thrown = bellDropExit(-20, 1200);
    expect(thrown.transform[0]).toBe('translateY(-20px)');
    expect(thrown.transition.duration).toBeGreaterThan(0);
    expect(thrown.transition.duration).toBeLessThanOrEqual(0.52);
    // jsdom has no user agent to date: the sampled spring's ease function is handed over, which Motion maps to linear().
    expect(typeof thrown.transition.ease === 'function' || Array.isArray(thrown.transition.ease)).toBe(true);
  });
});

describe('the drop at rest', () => {
  function mount() {
    const api: ChBellApi = {
      unread: 0,
      load: vi.fn(() => Promise.resolve({ success: true, data: { items: [] } })),
      markRead: vi.fn(() => Promise.resolve({ success: true })),
      markAll: vi.fn(() => Promise.resolve({ success: true })),
      refetchCount: vi.fn(),
    };
    return render(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <div className="ch-root" data-ui="clubhouse">
            <BellSourceProvider api={api}>
              <Bell />
            </BellSourceProvider>
          </div>
        </ToastProvider>
      </LazyMotion>,
    );
  }

  it('veil and drop both rest out of the render tree on load, and come back as the finger lands on the bell', () => {
    mount();
    const veil = document.querySelector('.ch-bst-veil')!;
    const drop = document.querySelector('.ch-bst')!;
    expect(veil.hasAttribute('data-rest')).toBe(true);
    expect(drop.hasAttribute('data-rest')).toBe(true);
    fireEvent.pointerDown(screen.getByRole('button', { name: /Notifications/ }));
    expect(document.querySelector('.ch-bst-veil')?.hasAttribute('data-rest')).toBe(false);
    expect(document.querySelector('.ch-bst')?.hasAttribute('data-rest')).toBe(false);
  });

  it('a closed drop sits out of sight with no transition running on mount or on a re-render', async () => {
    const view = mount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 50));
    });
    const drop = document.querySelector<HTMLElement>('.ch-bst')!;
    expect(drop.style.transform).toContain('-140px');
    expect(drop.style.opacity).toBe('0');
    view.unmount();
  });
});

describe('no standing layers (F6)', () => {
  const css = postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles/shell.css'), 'utf8'));
  const decls = (selector: string, prop: string) => {
    const out: string[] = [];
    css.walkRules((rule) => {
      if (rule.selectors.some((s) => s.trim() === selector)) rule.walkDecls(prop, (d) => void out.push(d.value));
    });
    return out;
  };

  it('neither the veil nor the drop is promoted while it rests; both leave the render tree', () => {
    expect(decls('.ch-bst-veil', 'will-change')).toEqual([]);
    expect(decls('.ch-bst', 'will-change')).toEqual([]);
    expect(decls('.ch-bst-veil[data-rest]', 'display')).toEqual(['none']);
    expect(decls('.ch-bst[data-rest]', 'display')).toEqual(['none']);
    expect(decls('.ch-bst-veil:not([data-rest])', 'will-change')).toEqual(['transform']);
  });

  it('the Bell’s list holds its own overscroll, in the phone sheet and the desktop glass panel alike', () => {
    const bell = postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles/bell-focus.css'), 'utf8'));
    const got: string[] = [];
    bell.walkRules('.ch-bs__view--scroll', (r) => r.walkDecls('overscroll-behavior', (d) => void got.push(d.value)));
    expect(got).toEqual(['contain']);
  });
});
