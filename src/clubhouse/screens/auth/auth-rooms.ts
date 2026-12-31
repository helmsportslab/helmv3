import type { GateLoading } from './GateLoading';

export type AuthRoom = Parameters<typeof GateLoading>[0];

/**
 * The front door's rooms, as each route's own `loading.tsx` draws them. golf/loading.tsx is the first boundary on the
 * way from the landing page (or anywhere outside /golf) into these routes, because /golf is the first segment that
 * changes; when the tap beats the landing's prefetch of the sign in, Next drew that boundary: the dashboard's shell
 * skeleton, then cut to the sign in a beat later (owner, 2026-11-29: "the initial frame when clicking login on the home
 * page is awful, it has to like resize"; WebKit, live site: 0.8s of the skeleton on a desk).
 */
export const AUTH_ROOMS = {
  '/golf/login': { label: 'Sign in', title: 'Sign in', line: 'Opening…' },
  '/golf/signup': { label: 'Join GolfHelm', title: 'Join GolfHelm', line: 'Opening…', rows: 0 },
  '/golf/forgot-password': { label: 'Reset your password', title: 'Reset password', line: 'Opening…', rows: 1 },
  '/golf/reset-password': {
    label: 'Choose a new password',
    title: 'Choose a new password',
    line: 'Opening…',
    newPassword: true,
    say: { title: 'Back on the course in a minute.', line: 'A new password, and you’re in' },
  },
  '/golf/confirm-email': {
    label: 'Your new email',
    title: 'Your new email',
    line: 'Opening…',
    rows: 0,
    say: { title: 'Same account, new address.', line: 'Your rounds and your team stay put' },
  },
  '/golf/demo': {
    label: 'Try the live demo',
    title: 'Try the live demo',
    line: 'Opening…',
    rows: 3,
    say: { title: 'Step inside a live team.', line: 'A full roster, real strokes-gained stats and CoachHelm' },
  },
} as const satisfies Record<string, AuthRoom>;

/** The room for a front-door path, or null for every other route under /golf. */
export function authRoomFor(path: string | null): AuthRoom | null {
  if (!path) return null;
  const key = path.length > 1 ? path.replace(/\/+$/, '') : path;
  return (AUTH_ROOMS as Record<string, AuthRoom>)[key] ?? null;
}
