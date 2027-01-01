'use client';

import { useRouter } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import { useEffect, useMemo } from 'react';
import {
  PREVIEW_ARRIVAL_COACH,
  PREVIEW_ARRIVAL_EMPTY,
  PREVIEW_ARRIVAL_FAILED,
  PREVIEW_ARRIVAL_PLAYER,
  PREVIEW_AUTH_NOW,
  PREVIEW_FAILURES,
  PREVIEW_WELCOME_CAUGHT_UP,
  PREVIEW_WELCOME_COACH,
  PREVIEW_WELCOME_FAILED,
  PREVIEW_WELCOME_FIRST,
  PREVIEW_WELCOME_NO_NAME,
  PREVIEW_WELCOME_PLAYER,
} from '@/clubhouse/preview/fixtures-auth';
import { SignIn } from '@/clubhouse/screens/auth/SignIn';
import { Welcome } from '@/clubhouse/screens/auth/Welcome';
import { WelcomeStage } from '@/clubhouse/screens/auth/WelcomeStage';
import { FixedClock } from '@/clubhouse/screens/auth/use-hour';

const WELCOMES = {
  coach: PREVIEW_WELCOME_COACH,
  player: PREVIEW_WELCOME_PLAYER,
  caughtup: PREVIEW_WELCOME_CAUGHT_UP,
  first: PREVIEW_WELCOME_FIRST,
  failed: PREVIEW_WELCOME_FAILED,
  noname: PREVIEW_WELCOME_NO_NAME,
} as const;

const ARRIVALS = { player: PREVIEW_ARRIVAL_PLAYER, first: PREVIEW_ARRIVAL_EMPTY, failed: PREVIEW_ARRIVAL_FAILED, noname: null } as const;

/** The design's two sign-in people. */
const EMAIL = { coach: 'maya.reyes@university.edu', player: 'theo.marchetti@university.edu' } as const;

/** The reset request answers as the server does (the same words whether or not the address has an account), after a beat. */
const previewReset = (ms: number) => () =>
  new Promise<{ success: boolean; message: string }>((resolve) => setTimeout(() => resolve({ success: true, message: 'If an account exists with this email, a password reset link will be sent.' }), ms));

/**
 * The auth screens over sample data, with the clock held still (`hour=` picks
 * the time of day). No auth and no database: the sign-in form is handed a fake
 * action, Continue on the welcome goes nowhere, and a failure can be drawn
 * straight away (`fail=`).
 */
export function PreviewAuth({ screen, state, fail, hour, go, pending }: { screen: 'signin' | 'welcome'; state?: string; fail?: string; hour?: number; /** Continue really navigates, into the preview dashboard, so the hand-off can be watched end to end. */ go?: boolean; /** Sign in never answers, so the submitting state can be looked at. */ pending?: boolean }) {
  const router = useRouter();
  const clock = useMemo(() => {
    const d = new Date(PREVIEW_AUTH_NOW);
    if (hour !== undefined) d.setHours(Math.floor(hour), Math.round((hour % 1) * 60), 0, 0);
    return d;
  }, [hour]);
  const welcome = WELCOMES[(state as keyof typeof WELCOMES) ?? 'coach'] ?? WELCOMES.coach;
  const home = state === 'player' ? '/clubhouse-preview/home-player' : '/clubhouse-preview/home';
  // The real welcome fetches the dashboard in full while the greeting plays (Welcome's prefetch), so Continue lands on
  // a drawn page. Given `navigate`, Welcome skips that, and the preview walk showed ~3s of blank parchment after the fold
  // that production does not (WebKit film, 2026-11-12). The walk fetches its own destination the same way.
  useEffect(() => {
    if (go && screen === 'welcome') router.prefetch(home, { kind: PrefetchKind.FULL });
  }, [go, screen, home, router]);
  return (
    <FixedClock.Provider value={clock}>
      {screen === 'welcome' ? (
        <WelcomeStage>
          <Welcome data={welcome} arrival={state && state in ARRIVALS ? ARRIVALS[state as keyof typeof ARRIVALS] : PREVIEW_ARRIVAL_COACH} navigate={go ? () => router.replace(home) : () => {}} />
        </WelcomeStage>
      ) : (
        <SignIn
          signIn={pending ? () => new Promise<never>(() => {}) : go ? async () => ({ success: true, redirectTo: '/golf/dashboard' }) : async () => ({ success: false, error: 'Invalid login credentials' })}
          requestReset={pending ? () => new Promise<never>(() => {}) : previewReset(700)}
          navigate={go ? () => router.push(`/clubhouse-preview/auth?screen=welcome&state=${state === 'player' ? 'player' : 'coach'}&go=1${hour !== undefined ? `&hour=${hour}` : ''}`) : undefined}
          // An empty-field refusal is drawn with the field it is about left empty.
          initial={{ email: fail === 'empty' ? '' : EMAIL[state === 'player' ? 'player' : 'coach'], failure: fail ? PREVIEW_FAILURES[fail] : undefined }}
        />
      )}
    </FixedClock.Provider>
  );
}
