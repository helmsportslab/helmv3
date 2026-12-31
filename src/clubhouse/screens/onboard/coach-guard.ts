'use client';

import { getGolfCoachEntry } from '@/app/golf/actions/coach-entry';
import { createClient } from '@/lib/supabase/client';
import { isAuthRefusal } from '../../lib/auth-refusal';
import { chReport } from '../../lib/track';

/**
 * CH-15952: who may see the new-program questions, decided the way today's /golf/coach decides it (its page is a client page, so
 * this runs in the browser too, with the same calls in the same order), because finishing them creates an organization
 * and a team and makes the person its head coach:
 *
 *  - the session is read with a few tries (a fresh sign-up's cookie may not have landed), and no session is sign in;
 *  - a check that got no answer (slow, offline, a server fault) says nothing about who is here: `failed`, with Try again;
 *  - so does any later read that failed or never came back: the questions open only once every read has answered;
 *  - a coach who already belongs to a program (an assistant, pending or approved) goes where `getGolfCoachEntry` says,
 *    because finishing this form would detach them from the program that invited them (the duplicate-program bug);
 *  - a player is sent to the dashboard: finishing it would give a player account a coach row.
 */
export type CoachEntry = { kind: 'ready'; seed: { first: string; last: string; email: string } } | { kind: 'go'; to: string } | { kind: 'failed' };

export interface CoachGuardDeps {
  /** The session's user, null when nobody is signed in (yet); `failed` or `'timeout'` when the auth server did not say. */
  getUser: () => Promise<{ user: { id: string; email?: string | null; user_metadata?: Record<string, unknown> | null } | null; failed: boolean } | 'timeout'>;
  entry: () => Promise<{ path: string } | null>;
  /** `'unread'` when the read failed. */
  hasCoachRow: (userId: string) => Promise<boolean | 'unread'>;
  hasPlayerRow: (userId: string) => Promise<boolean | 'unread'>;
  wait: (ms: number) => Promise<void>;
}

const TRIES = 5;
/** Past the auth client's own 10 second limit, so a slow answer is waited for and a wait that never ends is not. */
const ANSWER_MS = 12_000;

/** The read's answer, or null when there was none in time. */
async function answered<T>(read: Promise<T>): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), ANSWER_MS);
  });
  return Promise.race([read, late]).finally(() => clearTimeout(timer));
}

export async function resolveCoachEntry(deps: CoachGuardDeps): Promise<CoachEntry> {
  let user: NonNullable<Awaited<ReturnType<CoachGuardDeps['getUser']>>> extends infer R ? (R extends { user: infer U } ? U : never) : never = null;
  for (let attempt = 0; attempt < TRIES; attempt++) {
    const r = await deps.getUser();
    if (r === 'timeout' || r.failed) return { kind: 'failed' };
    if (r.user) {
      user = r.user;
      break;
    }
    if (attempt < TRIES - 1) await deps.wait(500);
  }
  if (!user) return { kind: 'go', to: '/golf/login' };

  // No entry for someone who is signed in: the server could not read who they are.
  const entry = await answered(deps.entry());
  if (!entry) return { kind: 'failed' };
  if (entry.path !== '/golf/coach') return { kind: 'go', to: entry.path };

  const coach = await answered(deps.hasCoachRow(user.id));
  if (coach === null || coach === 'unread') return { kind: 'failed' };
  if (!coach) {
    const player = await answered(deps.hasPlayerRow(user.id));
    if (player === null || player === 'unread') return { kind: 'failed' };
    if (player) return { kind: 'go', to: '/golf/dashboard' };
  }

  const meta = user.user_metadata ?? {};
  const first = typeof meta.first_name === 'string' ? meta.first_name : '';
  const last = typeof meta.last_name === 'string' ? meta.last_name : '';
  return { kind: 'ready', seed: { first: first && last ? first : '', last: first && last ? last : '', email: user.email ?? '' } };
}

export function browserCoachGuard(): CoachGuardDeps {
  const supabase = createClient();
  return {
    async getUser() {
      const r = await answered(supabase.auth.getUser());
      if (!r) return 'timeout';
      return { user: r.data.user, failed: !!r.error && !isAuthRefusal(r.error) };
    },
    entry: () => getGolfCoachEntry(),
    async hasCoachRow(userId) {
      const { data, error } = await supabase.from('golf_coaches').select('id, onboarding_completed').eq('user_id', userId).maybeSingle();
      if (error) chReport(error, { surface: 'onboard.coach', action: 'guard.coachRow', severity: 'medium' });
      return error ? 'unread' : !!data;
    },
    async hasPlayerRow(userId) {
      const { data, error } = await supabase.from('golf_players').select('id').eq('user_id', userId).maybeSingle();
      if (error) chReport(error, { surface: 'onboard.coach', action: 'guard.playerRow', severity: 'medium' });
      return error ? 'unread' : !!data;
    },
    wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  };
}
