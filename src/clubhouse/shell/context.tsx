'use client';

import { createContext, useContext, type ReactNode } from 'react';

const InClubhouse = createContext(false);
const Role = createContext<'coach' | 'player' | null>(null);
const UserId = createContext<string | null>(null);

/** Which of CoachHelm's views are on: the flag registry is server-only, so the shell reads them once and hands them down. Outside the shell, none. */
export interface ChHelmViews {
  /** The player's Ask is a view of the page. */
  playerAsk?: boolean;
  /** Team first: the coach's first view is Team, not Board. */
  team?: boolean;
}
const HelmViews = createContext<ChHelmViews>({});
const Fixture = createContext(false);
const InactiveTeam = createContext<{ name: string | null } | null>(null);

/** Marks a subtree as rendered inside the Clubhouse shell, for the signed-in role. */
export function ClubhouseMarker({
  children,
  role = null,
  userId = null,
  helmViews,
  fixture = false,
  inactiveTeam = null,
}: {
  children: ReactNode;
  role?: 'coach' | 'player' | null;
  /** The signed-in person's auth user id: what this device's drafts are kept under (lib/use-local-draft.ts). */
  userId?: string | null;
  helmViews?: ChHelmViews;
  /** Drawn from fixtures with no backend (ChShellData.fixture). */
  fixture?: boolean;
  /** The team a player with no active place is still on, marked inactive (ChShellData.inactiveTeam). */
  inactiveTeam?: { name: string | null } | null;
}) {
  return (
    <InClubhouse.Provider value>
      <Role.Provider value={role}>
        <UserId.Provider value={userId}>
          <HelmViews.Provider value={helmViews ?? NO_VIEWS}>
            <Fixture.Provider value={fixture}>
              <InactiveTeam.Provider value={inactiveTeam}>{children}</InactiveTeam.Provider>
            </Fixture.Provider>
          </HelmViews.Provider>
        </UserId.Provider>
      </Role.Provider>
    </InClubhouse.Provider>
  );
}

const NO_VIEWS: ChHelmViews = {};

/** Which of CoachHelm's views the strips offer. */
export function useHelmViews(): ChHelmViews {
  return useContext(HelmViews);
}

/**
 * True inside the Clubhouse shell. Shared route files (template, loading,
 * error boundaries) use it to step aside so Fairway UI never renders inside
 * the Clubhouse frame.
 */
export function useInClubhouse(): boolean {
  return useContext(InClubhouse);
}

/** The shell's role, for route files (loading) that draw a role's own shape before its page loads. */
export function useClubhouseRole(): 'coach' | 'player' | null {
  return useContext(Role);
}

/**
 * The signed-in person's user id, for what this device keeps for them alone (a typed draft). Null outside the shell (a
 * preview, a bare screen in a test): with no one to key it to, nothing is kept.
 */
export function useClubhouseUserId(): string | null {
  return useContext(UserId);
}

/**
 * True when the shell is drawn from fixtures with no backend (/clubhouse-preview, ChShellData.fixture). Shell parts that
 * read Supabase from the browser on their own (the Bell's class-hold row) stay off, rather than calling a database that
 * is not there.
 */
export function useClubhouseFixture(): boolean {
  return useContext(Fixture);
}

/** The team a player with no active place is still on, marked inactive; null for everyone else. */
export function useInactiveTeam(): { name: string | null } | null {
  return useContext(InactiveTeam);
}
