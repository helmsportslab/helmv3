"use client";

import { usePathname, useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import {
  GolfUserProvider,
  type GolfUserData,
} from "@/contexts/golf-user-context";
import { NotificationBadgeProvider } from "@/contexts/notification-badge-context";
import { SessionActivityProvider } from "@/components/providers/SessionActivityProvider";
import { NativeSwipeBackBridge } from "@/components/native/NativeSwipeBackBridge";
import { ThemeApplier } from "@/components/theme/ThemeApplier";
import type { ChShellData } from "../data/shell";
import { ChMotionFeatures, ClubhouseFrame } from "./ClubhouseFrame";
import { useWarmInbox } from "./use-warm-inbox";
import { useWarmStyles } from "./use-warm-styles";
import { useLastKnownShell } from "./shell-memory";
import { OfflineSync } from "./OfflineSync";
import { DeepLinks } from "./DeepLinks";
import { ReopenWhereLeft } from "./ReopenWhereLeft";
import { StatusTapToTop } from "./status-tap";
import { ChPhoneHintProvider } from "../lib/use-phone";
import { ChClockProvider } from "../lib/use-clock";
import type { ChClock } from "../lib/clock-cookie";

/**
 * The live Clubhouse shell: the non-UI providers pages rely on (golf user,
 * badges, session activity, and the iOS swipe-back guard that stops an edge
 * swipe while a sheet or dialog is open) around the Clubhouse frame. None of
 * Fairway's UI. ThemeApplier keeps the GolfHelm theme (light, dark or the
 * system's) live on <html>, which the Clubhouse dark tokens key off.
 */
export function ClubhouseShell({
  userData,
  shell,
  phone = false,
  folded = false,
  clock = "12",
  children,
}: {
  userData: GolfUserData;
  shell: ChShellData;
  /** The device's last layout from the server's cookie, so a cold phone load draws the phone structure first (F-36). */
  phone?: boolean;
  /** The sidebar folded to its icon rail, from the server's cookie, so a reload draws the rail first (RailToggle). */
  folded?: boolean;
  /** The clock this device reads times in, from the server's cookie, so a 24-hour device's first frame is in 24 hours (Settings › Time format). */
  clock?: ChClock;
  children: ReactNode;
}) {
  // Nothing here reads the address (ShellFrame does), so a navigation doesn't render this again (the animation
  // features' provider below must not render again: ChMotionFeatures in ClubhouseFrame.tsx).
  return (
    <ChPhoneHintProvider phone={phone}>
      <ChClockProvider clock={clock}>
        <SessionActivityProvider>
          <NativeSwipeBackBridge />
          {/* NA-4: in the app, a status-bar tap takes the open sheet or pushed screen to its top. */}
          <StatusTapToTop />
          <ThemeApplier />
          <OfflineSync />
          <DeepLinks />
          {/* home-47: a cold start of the app goes on to the round in progress, or the page left under 30 minutes ago. */}
          <ReopenWhereLeft userData={userData} round={shell.roundInProgress} />
          <GolfUserProvider userData={userData}>
            <NotificationBadgeProvider>
              <ChMotionFeatures>
                <ShellFrame userData={userData} shell={shell} folded={folded}>
                  {children}
                </ShellFrame>
              </ChMotionFeatures>
            </NotificationBadgeProvider>
          </GolfUserProvider>
        </SessionActivityProvider>
      </ChClockProvider>
    </ChPhoneHintProvider>
  );
}

/** The frame at the current address: renders on every navigation. */
function ShellFrame({
  userData,
  shell,
  folded,
  children,
}: {
  userData: GolfUserData;
  shell: ChShellData;
  folded: boolean;
  children: ReactNode;
}) {
  const pathname = usePathname() ?? "/golf/dashboard";
  // The query decides a few phone bars (a Settings section, a coach's player on Stats; CH-1402). The dashboard is
  // rendered per request, so this reads the request's query on the server too.
  const search = useSearchParams()?.toString() ?? "";
  // The inbox list, cached in the background, so Messages paints it on the first visit (use-warm-inbox.ts).
  useWarmInbox(userData.userId, userData.teamId);
  // The sections' stylesheets, put in place when idle, so a first switch draws its page styled in its first frame (F-26).
  useWarmStyles();
  // A shell read that failed keeps its last answer: Resume and the head coach's title (GAP-S-14, shell-memory.ts).
  const known = useLastKnownShell(shell, `${userData.userId}\u0000${userData.teamId ?? ""}`);
  return (
    <ClubhouseFrame
      userData={userData}
      shell={known}
      pathname={pathname}
      search={search}
      folded={folded}
    >
      {children}
    </ClubhouseFrame>
  );
}
