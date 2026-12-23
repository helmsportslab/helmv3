import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Top bar part D (docs/clubhouse/top-bar SPEC 4, IMPLEMENTATION-BRIEF part D): the desktop glass Bell. A 420px glass
 * panel over the blurred, inert app holds today's queue one at a time, with the keys left (clear), right (keep until
 * tomorrow), Space (more) and Enter (open); Esc, the scrim and the glass Bell close it, and focus goes back to the Bell.
 */

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const routerSpy = vi.hoisted(() => ({ push: vi.fn(), back: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), replace: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => routerSpy, usePathname: () => '/golf/dashboard' }));
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ notificationsUnread: 3, calendarNotifications: 0, messages: 0, announcements: 0, tasks: 0, travel: 0, refetch: vi.fn() }) }));
vi.mock('@/app/golf/actions/unified-notifications', () => ({ getUnifiedNotifications: vi.fn(), markNotificationRead: vi.fn(async () => ({ success: true })), markNotificationRowsRead: vi.fn(async () => ({ success: true })), markAllNotificationsRead: vi.fn() }));
vi.mock('@/app/golf/actions/team-switcher', () => ({ setActiveTeam: vi.fn() }));
vi.mock('../../lib/use-phone', async (orig) => ({ ...(await orig<object>()), useChPhone: () => false }));
vi.mock('@/contexts/golf-user-context', () => ({ useGolfUserOptional: () => null, useGolfUser: () => null }));

import type { UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { markNotificationRead, markNotificationRowsRead } from '@/app/golf/actions/unified-notifications';
import { Bell, BellSourceProvider, markBellItemRead, type ChBellApi } from '../Bell';
import { kindCounts } from '../bell-briefing';
import { KEPT_STORAGE_KEY } from '../bell-briefing';
import { ToastProvider } from '../../ui/Toast';

const now = Date.now();
const item = (id: string, category: UnifiedNotificationItem['category'], title: string, mins: number, preview?: UnifiedNotificationItem['preview']): UnifiedNotificationItem => ({
  id,
  source: 'notifications',
  category,
  title,
  body: null,
  action_url: `/golf/dashboard/messages?n=${id}`,
  created_at: new Date(now - mins * 60000).toISOString(),
  read_at: null,
  preview,
});
const FEED = [
  item('n1', 'messages', 'Ava in Varsity', 9, { sender_id: 'u-ava', sender_name: 'Ava Lindqvist', thread_name: 'Varsity team', excerpt: 'Does the bus leave from Finley?' }),
  item('n2', 'pipeline', 'Sam Ortiz asked to join', 80, { sender_id: 'u-sam', sender_name: 'Sam Ortiz', grad_year: 2028, handicap: 4.2, scoring_avg: 74.1, school: 'Green Hope HS' }),
  item('n3', 'coachhelm', 'Jonah’s approach play has slipped', 140),
];

function mount(feed: UnifiedNotificationItem[] = FEED) {
  const api: ChBellApi = {
    unread: feed.filter((i) => !i.read_at).length,
    load: vi.fn(() => Promise.resolve({ success: true, data: { items: feed } })),
    markRead: vi.fn(() => Promise.resolve({ success: true })),
    markAll: vi.fn(() => Promise.resolve({ success: true })),
    refetchCount: vi.fn(),
  };
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <div className="ch-root" data-ui="clubhouse" data-motion="off">
          <div className="ch-app">
            <BellSourceProvider api={api}>
              <Bell />
            </BellSourceProvider>
          </div>
        </div>
      </ToastProvider>
    </LazyMotion>,
  );
  return api;
}

const bellButton = () => document.querySelector<HTMLButtonElement>('.ch-app .ch-bell')!;
const panel = () => document.querySelector<HTMLElement>('.ch-gl-bell');
const app = () => document.querySelector<HTMLElement>('.ch-app')!;

async function openGlass(feed?: UnifiedNotificationItem[]) {
  const u = userEvent.setup();
  const api = mount(feed);
  await u.click(bellButton());
  await waitFor(() => expect(panel()).toBeTruthy());
  return { u, api, p: panel()! };
}

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => vi.clearAllMocks());

// Item 67: a chat's row stands for all its unread messages.
describe('a chat’s row in the Bell', () => {
  const chat = { ...item('n9', 'messages', 'Varsity team, 3 new', 2), source: 'golf_calendar_notifications' as const, count: 3, ids: ['n9', 'n8', 'n7'] };

  it('opening it marks every unread message in it', async () => {
    await markBellItemRead(chat);
    expect(markNotificationRowsRead).toHaveBeenCalledWith(['n9', 'n8', 'n7']);
    expect(markNotificationRead).not.toHaveBeenCalled();
    await markBellItemRead(FEED[0]!);
    expect(markNotificationRead).toHaveBeenCalledWith('n1', 'notifications');
  });

  it('counts its messages in the briefing, not the row', () => {
    expect(kindCounts([chat, FEED[0]!]).map((k) => k.words)).toEqual(['4 messages']);
  });
});

describe('the glass Bell', () => {
  it('opens a 420px modal panel over the blurred, inert app, with a sharp glass Bell and its badge above the blur', async () => {
    const { p } = await openGlass();
    expect(p.getAttribute('role')).toBe('dialog');
    expect(p.getAttribute('aria-modal')).toBe('true');
    expect(p.style.width).toBe('420px');
    expect(app().classList.contains('ch-gl-blurred')).toBe(true);
    expect(app().inert).toBe(true);
    expect(document.querySelector('.ch-bellp')).toBeNull();
    // The panel and its Bell sit outside the blurred app.
    expect(app().contains(p)).toBe(false);
    const key = screen.getByRole('button', { name: 'Close notifications' });
    expect(app().contains(key)).toBe(false);
    expect(key.querySelector('.ch-bell__count')?.textContent).toBe('3');
  });

  it('opens on the oldest unread card, One at a time chosen, with the key legend in place of the swipe hint', async () => {
    const { p } = await openGlass();
    await within(p).findByRole('heading', { name: 'Jonah’s approach play has slipped' });
    expect(within(p).getByText('1 of 3')).toBeTruthy();
    expect(within(p).getByRole('radio', { name: 'One at a time' }).getAttribute('aria-checked')).toBe('true');
    expect(within(p).queryByText(/Swipe left to clear/)).toBeNull();
    expect(within(p).getByText(/Left arrow clears, Right arrow keeps it until tomorrow, Space shows more, Enter opens it/)).toBeTruthy();
    // Up next shows the rest of the queue.
    expect(within(p).getByRole('group', { name: 'Up next' })).toBeTruthy();
  });

  it('All swaps to the list in place, and One at a time comes back', async () => {
    const { u, p } = await openGlass();
    await within(p).findByText('1 of 3');
    await u.click(within(p).getByRole('radio', { name: 'All' }));
    await within(p).findByRole('heading', { name: 'New' });
    expect(within(p).getByRole('button', { name: 'Mark all read' })).toBeTruthy();
    await u.click(within(p).getByRole('radio', { name: 'One at a time' }));
    await within(p).findByText('1 of 3');
  });
});

/**
 * The card's keys work only while focus is in the panel (BellFocus), and focus goes in a frame after the card shows, so
 * a key pressed before that lands outside and does nothing. Wait for the headline to hold focus before pressing.
 */
async function atFirstCard(p: HTMLElement) {
  await within(p).findByText('1 of 3');
  await waitFor(() => expect(document.activeElement?.classList.contains('ch-bf-card__hl')).toBe(true));
}
/**
 * ← and → fly the card out on real timers (CH_DUR_MS press + release, 390ms) before the run moves on, and a loaded CI
 * runner can stretch that past the default 1000ms wait. Wait for the counter well past it.
 */
const PAST_THE_EXIT = { timeout: 3000 };

describe('the keyboard map', () => {
  it('← clears the card: it is marked read and the run moves on', async () => {
    const { u, api, p } = await openGlass();
    await atFirstCard(p);
    await u.keyboard('{ArrowLeft}');
    await within(p).findByText('2 of 3', {}, PAST_THE_EXIT);
    await waitFor(() => expect(api.markRead).toHaveBeenCalledWith(expect.objectContaining({ id: 'n3' })), { timeout: 3000 });
  });

  it('→ keeps it until tomorrow on this device, without marking it read', async () => {
    const { u, api, p } = await openGlass();
    await atFirstCard(p);
    await u.keyboard('{ArrowRight}');
    await within(p).findByText('2 of 3', {}, PAST_THE_EXIT);
    expect(Object.keys(JSON.parse(localStorage.getItem(KEPT_STORAGE_KEY) ?? '{}'))).toEqual(['notifications:n3']);
    expect(api.markRead).not.toHaveBeenCalled();
  });

  it('Space opens More, and its Esc closes More only', async () => {
    const { u, p } = await openGlass();
    await atFirstCard(p);
    await u.keyboard(' ');
    await waitFor(() => expect(document.querySelector('.ch-bf-x')).toBeTruthy());
    await u.keyboard('{Escape}');
    await waitFor(() => expect(document.querySelector('.ch-bf-x')).toBeNull());
    expect(panel()).toBeTruthy();
  });

  it('Enter opens the item and closes the panel', async () => {
    const { u, p } = await openGlass();
    await atFirstCard(p);
    await u.keyboard('{Enter}');
    await waitFor(() => expect(routerSpy.push).toHaveBeenCalledWith('/golf/dashboard/messages?n=n3'));
    await waitFor(() => expect(panel()).toBeNull());
  });

  it('Enter and Space on a button press that button, not the card’s keys', async () => {
    const { u, p } = await openGlass();
    await within(p).findByText('1 of 3');
    within(p).getByRole('radio', { name: 'All' }).focus();
    await u.keyboard('{Enter}');
    await within(p).findByRole('heading', { name: 'New' });
    expect(routerSpy.push).not.toHaveBeenCalled();
  });

  it('Esc closes, unblurs, lifts inert, and focus goes back to the Bell', async () => {
    const { u } = await openGlass();
    await u.keyboard('{Escape}');
    await waitFor(() => expect(panel()).toBeNull());
    expect(app().classList.contains('ch-gl-blurred')).toBe(false);
    expect(app().inert).toBe(false);
    await waitFor(() => expect(document.activeElement).toBe(bellButton()));
  });

  it('Tab stays in the panel (focus trap), forwards and back', async () => {
    const { u, p } = await openGlass();
    await within(p).findByText('1 of 3');
    for (let i = 0; i < 8; i++) {
      await u.tab();
      expect(p.contains(document.activeElement)).toBe(true);
    }
    for (let i = 0; i < 4; i++) {
      await u.tab({ shift: true });
      expect(p.contains(document.activeElement)).toBe(true);
    }
  });

  it('a click on the scrim closes it, and so does the glass Bell', async () => {
    const { u } = await openGlass();
    fireEvent.click(document.querySelector('.ch-gl-scrim')!);
    await waitFor(() => expect(panel()).toBeNull());
    await u.click(bellButton());
    await waitFor(() => expect(panel()).toBeTruthy());
    await u.click(screen.getByRole('button', { name: 'Close notifications' }));
    await waitFor(() => expect(panel()).toBeNull());
  });

  it('one overlay at a time: Cmd K closes the Bell (the search opens on the same chord)', async () => {
    const { u } = await openGlass();
    await u.keyboard('{Meta>}k{/Meta}');
    await waitFor(() => expect(panel()).toBeNull());
  });
});

describe('real data only: missing data hides', () => {
  it('no CoachHelm card unless the queue holds a real CoachHelm notification', async () => {
    const { p } = await openGlass(FEED.filter((i) => i.category !== 'coachhelm'));
    await within(p).findByText('1 of 2');
    expect(within(p).queryByText(/CoachHelm/)).toBeNull();
  });

  it('nothing waiting: the panel opens on All with the caught-up state, and One at a time is unlit', async () => {
    const { p } = await openGlass([]);
    await within(p).findByText('Nothing new');
    expect((within(p).getByRole('radio', { name: 'One at a time' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(p).queryByRole('button', { name: 'Mark all read' })).toBeNull();
  });
});

const CSS = readFileSync(join(process.cwd(), 'src/clubhouse/styles/glass.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const bellCss = CSS.slice(CSS.indexOf('.ch-gl-bellroot'));

describe('the CSS', () => {
  it('with More open, Tab cycles inside More only: never to the hidden card or the view switch behind it', async () => {
    const { u, p } = await openGlass();
    await atFirstCard(p);
    await u.keyboard(' ');
    await waitFor(() => expect(document.querySelector('.ch-bf-x__panel')).toBeTruthy());
    const more = document.querySelector<HTMLElement>('.ch-bf-x__panel')!;
    for (let i = 0; i < 8; i++) {
      await u.tab();
      expect(more.contains(document.activeElement), String(document.activeElement?.textContent)).toBe(true);
    }
    for (let i = 0; i < 4; i++) {
      await u.tab({ shift: true });
      expect(more.contains(document.activeElement)).toBe(true);
    }
  });

  it('a long Up next scrolls inside the panel, so its last rows and Keep until tomorrow stay reachable', () => {
    const rule = /\.ch-gl-bell \.ch-bs \.ch-bf__mid \{([^}]*)\}/.exec(bellCss)?.[1] ?? '';
    expect(rule).toMatch(/overflow-y:\s*auto/);
    expect(rule).toMatch(/min-height:\s*0/);
    expect(rule).not.toMatch(/flex:\s*none/);
  });

  it('every Bell rule is scoped to a glass class', () => {
    const selectors = [...bellCss.matchAll(/(^|\})\s*([^{}@]+)\{/g)].map((m) => m[2]!.trim()).filter((s) => s && !s.startsWith('from') && !s.startsWith('to'));
    expect(selectors.length).toBeGreaterThan(10);
    for (const s of selectors) for (const part of s.split(',')) expect(part, part).toMatch(/\.ch-gl-/);
  });

  it('Reduce Motion: a fade with no slide or scale (and the app is not scaled, shared with the search)', () => {
    expect(bellCss).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.ch-gl-panel\.ch-gl-bell\s*\{\s*--ch-rm-animation: var\(--ch-gl-fade\);\s*--ch-pop-from: none;/);
    expect(bellCss).toMatch(/\.ch-gl-bellroot\[data-motion='off'\] \.ch-gl-panel\.ch-gl-bell\s*\{\s*--ch-pop-from: none;\s*animation: ch-pop var\(--ch-gl-fade\);/);
    expect(CSS).toMatch(/\.ch-app\.ch-gl-blurred,\s*\.ch-app\.ch-gl-unblurring\s*\{\s*transform: none;/);
  });

  it('Reduce Transparency: the panel and the scrim read the glass tokens that turn solid (#faf8f1 / #202823, 50%)', () => {
    expect(bellCss).toMatch(/\.ch-gl-panel\.ch-gl-bell\s*\{[^}]*background: var\(--ch-gl-fill\);/);
    expect(bellCss).toMatch(/\.ch-gl-scrim\s*\{[^}]*background: var\(--ch-gl-scrim\);/);
    const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
    expect(tokens).toMatch(/--ch-gl-fill: #faf8f1;/);
    expect(tokens).toMatch(/--ch-gl-fill: #202823;/);
    expect(tokens).toMatch(/--ch-gl-scrim: rgb\(14 28 20 \/ 0\.5\);/);
  });

  it('hit areas: the glass Bell is the Bell’s own box and the card’s actions are 44px tall', async () => {
    expect(bellCss).toMatch(/\.ch-gl-bell \.ch-bs \.ch-bf-btn\s*\{\s*min-height: 44px;/);
    const { p } = await openGlass();
    await within(p).findByText('1 of 3');
    const key = screen.getByRole('button', { name: 'Close notifications' });
    // Bell.tsx sizes it from the Bell's measured box (the Bell is a 44px icon key in the bar).
    expect(key.style.width).toMatch(/px$/);
    expect(key.style.height).toMatch(/px$/);
  });
});

describe('contrast (SPEC 6)', () => {
  const hex = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
  const lum = (c: number[]) => {
    const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const ratio = (a: string, b: string) => {
    const [x, y] = [lum(hex(a)), lum(hex(b))].sort((m, n) => n - m);
    return (x! + 0.05) / (y! + 0.05);
  };
  const tokens = readFileSync(join(process.cwd(), 'src/clubhouse/styles/tokens.css'), 'utf8');
  const first = (name: string) => tokens.match(new RegExp(`${name}: (#[0-9a-f]{6});`))![1]!;

  it('the key legend (meta ink) and the head (ink) clear AA on the resolved glass', () => {
    expect(ratio(first('--ch-gl-ink-3'), '#d5dad1')).toBeGreaterThanOrEqual(4.5);
    expect(ratio(first('--ch-gl-ink'), '#d5dad1')).toBeGreaterThanOrEqual(4.5);
  });

  it('the view switch’s chosen key: bell ink on the card-white thumb', () => {
    expect(ratio(first('--ch-bell-ink'), first('--ch-bell-card'))).toBeGreaterThanOrEqual(4.5);
  });
});
