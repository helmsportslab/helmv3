import type { QuickActionItem } from '@/lib/native/helm-bridge';

/**
 * What Clubhouse hands the iPhone app's shell (native premium pass, 2026-12-16; src/lib/native/helm-shell.ts).
 *
 * Quick actions: press and hold the app icon. Four per role, the screens each one opens most from outside the app: a
 * player starts a round or checks what's next; a coach checks who's on the course. The symbols are SF Symbols (native
 * draws them), the routes are Clubhouse's own (shell/nav.ts). Sign-out clears them (lib/sign-out.ts).
 */
export const CH_QUICK_ACTIONS: Readonly<Record<'player' | 'coach', ReadonlyArray<QuickActionItem>>> = {
  player: [
    { title: 'Start a Round', symbol: 'figure.golf', route: '/golf/dashboard/rounds/new' },
    { title: 'Calendar', symbol: 'calendar', route: '/golf/dashboard/calendar' },
    { title: 'Messages', symbol: 'bubble.left.and.bubble.right', route: '/golf/dashboard/messages' },
    { title: 'My Stats', symbol: 'chart.xyaxis.line', route: '/golf/dashboard/stats' },
  ],
  coach: [
    { title: 'Live', subtitle: 'Who’s on the course', symbol: 'dot.radiowaves.left.and.right', route: '/golf/dashboard/live' },
    { title: 'Calendar', symbol: 'calendar', route: '/golf/dashboard/calendar' },
    { title: 'Messages', symbol: 'bubble.left.and.bubble.right', route: '/golf/dashboard/messages' },
    { title: 'Roster', symbol: 'person.3', route: '/golf/dashboard/roster' },
  ],
};

/** The quick actions for a role; none for a role Clubhouse doesn't know. */
export function quickActionsFor(role: string): ReadonlyArray<QuickActionItem> {
  return role === 'coach' || role === 'player' ? CH_QUICK_ACTIONS[role] : [];
}

/**
 * The app icon's badge: unread messages only ("badges mean unread work, nothing else", .claude/rules/native-feel.md).
 * A count whose read failed holds its last value (notification-badge-context), so the badge never flickers to zero.
 */
export function appBadgeCount(badges: { messages: number }): number {
  return Number.isFinite(badges.messages) && badges.messages > 0 ? Math.floor(badges.messages) : 0;
}
