"use client";

import { useState } from "react";
import Link from "next/link";
import { LinkPending } from "./LinkPending";
import { navLinkPrefetch } from "./link-prefetch";
import type { GolfUserData } from "@/contexts/golf-user-context";
import { useNotificationBadges } from "@/contexts/notification-badge-context";
import { Avatar } from "../ui/Avatar";
import { Icon } from "../ui/Icon";
import type { ChShellData } from "../data/shell";
import { activeNavItemFrom, CH_NAV_SECTIONS, navFor } from "./nav";
import { NavPlate } from "./NavPlate";
import { ResumeRoundCard } from "./Dock";
import { badgeCount } from "./badge-count";
import { Check, Lightbulb, LifeBuoy, LogOut, MessageSquareWarning, Settings, Sparkles, Users } from "lucide-react";
import { Menu, type MenuItem } from "../ui/Menu";
import { useToast } from "../ui/Toast";
import { haptic } from "../lib/haptics";
import { chSignOut } from "../lib/sign-out";
import { SIGN_OUT_FAILED } from "../lib/sign-out-copy";
import { chReport } from "../lib/track";
import { openReportProblem } from "./report-open";
import { openSendSuggestion } from "./suggestion-open";
import { AccountCard, partOf } from "./AccountCard";
import { useSectionMenu } from "./section-menu-state";
import { TeamSwitch } from "./TeamSwitch";
import { unreadCount, useOtherTeamsUnread, useTeamSwitch, type ChTeamSwitch } from "./team-switch";
import { BrandLine, useBrandWrite } from './BrandWord';
import { RailTip, useRailTip } from './RailTip';
import { HelmGlyph } from '../ui/HelmGlyph';

export { badgeCount };

export function Sidebar({
  userData,
  shell,
  pathname,
  search = '',
  teamSwitch = null,
  folded = false,
}: {
  userData: GolfUserData;
  shell: ChShellData;
  pathname: string;
  /** The address's query: a page opened from a section (`from=roster`) keeps that section lit (`activeNavItemFrom`). */
  search?: string;
  /** The coach's teams when they can switch among them; the team line is a plain label without it. */
  teamSwitch?: ChTeamSwitch | null;
  /** Folded to the icon rail (RailToggle): the labels give way to a name tip on hover and focus. */
  folded?: boolean;
}) {
  const badges = useNotificationBadges();
  const nav = navFor(userData.role);
  const current = activeNavItemFrom(pathname, search, userData.role)?.id;
  const sections = CH_NAV_SECTIONS;

  const brandWrite = useBrandWrite();
  // The top bar package (SPEC 1): the team heads the sidebar. Without a team to name, the brand stays.
  const teamHead = !!(teamSwitch || userData.teamName);
  const tip = useRailTip(folded);
  return (
    <aside className="ch-sidebar" id="ch-sidebar" aria-label="Sidebar">
      {teamHead ? (
        // The Team switcher (docs/clubhouse/top-bar SPEC 1; owner 2026-12-13, "Keep it in the sidebar"): the brass Glyph
        // and the team head the sidebar, so the switch lives here once and the Team group below is a plain heading.
        <div className="ch-brand ch-brand--team" {...tip.handlers}>
          {teamSwitch ? (
            <TeamSwitch model={teamSwitch} teamName={userData.teamName ?? null} school={shell.teamSchool ?? null} />
          ) : (
            // One team: the logo and the team still sit together, without the chevron, and it is not a button.
            <div className="ch-teamswitch ch-teamswitch--one" data-label={userData.teamName}>
              <HelmGlyph size={30} />
              <span className="ch-teamswitch__name">
                {/* CH-1305: the team as a plain label (one team, or a coach who cannot switch). */}
                <b>
                  <span data-ch-code="CH-1305">{userData.teamName}</span>
                </b>
                {shell.teamSchool && <small>{shell.teamSchool}</small>}
              </span>
            </div>
          )}
        </div>
      ) : (
        /* The brand alone (owner, 2026-10-16: "put the team name somewhere else"): the team heads its own group below. */
        <div className="ch-brand">
          <BrandLine write={brandWrite} />
        </div>
      )}

      <nav className="ch-nav" aria-label="Main" {...tip.handlers}>
        <NavPlate />
        {sections.map((section) => {
          const items = nav.filter((i) => i.section === section);
          if (!items.length) return null;
          return (
            <div key={section ?? "main"} className="ch-nav__group">
              {section && (
              // On the rail a group's heading gives way to a short rule, and takes no focus or taps (inert).
              <div className="ch-nav__head" inert={folded || undefined}>
              {/* The team heads the sidebar (TeamSwitch above), so the Team group is a plain heading. */}
              <div className="ch-nav__section">{section}</div>
              </div>
              )}
              {items.map((i) => {
                const count = badgeCount(i, badges, shell);
                return (
                  <Link data-ctl="CTL-P001-035"
                    key={i.id}
                    href={i.href}
                    // The page on screen is never prefetched (MAC-12, link-prefetch.ts).
                    prefetch={navLinkPrefetch(i.href, pathname, search)}
                    // RouteFrame restores the scroll (the section menu's links say why Next's is off, SectionMenu.tsx).
                    scroll={false}
                    className="ch-navitem"
                    data-label={i.label}
                    aria-current={current === i.id ? "page" : undefined}
                  >
                    <Icon icon={i.icon} size={16} />
                    <span className="ch-navitem__label">{i.label}</span>
                    {count != null && (
                      <span className="ch-navitem__count ch-num">{count}</span>
                    )}
                    <LinkPending />
                  </Link>
                );
              })}
            </div>
          );
        })}
      </nav>
      <RailTip tip={tip.shown} />

      {/* On the rail the card folds away (inert while it is hidden) and the avatar stays. */}
      <div className="ch-sidebar__foot">
        {/* A player's round in progress. The week's events live on Home (Up next and Today), so the rail repeats none of them. */}
        {shell.roundInProgress && (
          <div className="ch-sidebar__card" inert={folded || undefined}>
            <ResumeRoundCard round={shell.roundInProgress} />
          </div>
        )}
        {teamSwitch ? (
          <IdentityMenuWithTeams userData={userData} headCoach={!!shell.viewerIsHeadCoach} teamSwitch={teamSwitch} />
        ) : (
          <IdentityMenu userData={userData} headCoach={!!shell.viewerIsHeadCoach} />
        )}
      </div>
    </aside>
  );
}

/** Help in the account menu is Settings' Help and legal card, as on the phone's account sheet. */
const HELP_HREF = "/golf/dashboard/settings#set-help";
/** The coach's What's new: the team's CoachHelm activity of the past week (routes/whats-new.tsx). */
const WHATS_NEW_HREF = "/golf/dashboard/whats-new";

/** A head coach on more than one team: the account menu lists the teams too, the current one ticked (useTeamSwitch). */
function IdentityMenuWithTeams({ userData, headCoach, teamSwitch }: { userData: GolfUserData; headCoach: boolean; teamSwitch: ChTeamSwitch }) {
  const sw = useTeamSwitch(teamSwitch);
  const [open, setOpen] = useState(false);
  const unread = useOtherTeamsUnread(open);
  const teams: MenuItem[] = teamSwitch.choices.map((c) => {
    const checked = c.id === sw.shownId;
    const waiting = checked ? undefined : unread[c.id];
    return { label: c.label, icon: checked ? Check : Users, checked, count: waiting ? unreadCount(waiting) : undefined, onSelect: () => sw.pick(c.id) };
  });
  return <IdentityMenu userData={userData} headCoach={headCoach} teams={teams} onOpenChange={setOpen} />;
}

/**
 * Who is signed in, at the sidebar's foot (B11): a menu key with Settings, the coach's teams when they can switch, Help,
 * Report a problem, Send a suggestion and Sign out, the desktop's version of the phone's account sheet. Closed, it looks as the static block did; on the folded
 * rail the avatar is the key. Sign out is the one way everywhere (lib/sign-out.ts), its failure the same toast.
 */
function IdentityMenu({ userData, headCoach, teams = [], onOpenChange }: { userData: GolfUserData; headCoach: boolean; teams?: MenuItem[]; onOpenChange?: (open: boolean) => void }) {
  const toast = useToast();
  const signOut = async () => {
    try {
      await chSignOut();
    } catch (err) {
      chReport(err, { surface: "shell.identity", action: "signOut" });
      haptic("error");
      toast({ tone: "error", title: SIGN_OUT_FAILED.title, body: SIGN_OUT_FAILED.body, action: { label: SIGN_OUT_FAILED.retry, run: () => void signOut() } });
    }
  };
  const role = userData.role === "coach" ? "coach" : "player";
  const user = { name: userData.name, teamName: userData.teamName, headCoach };
  const meta = partOf(role, user);
  const { warm } = useSectionMenu();
  const items: MenuItem[] = [
    { label: "Settings", icon: Settings, href: "/golf/dashboard/settings" },
    ...(teams.length ? [{ kind: "separator" } as const, ...teams, { kind: "separator" } as const] : []),
    // A coach's What's new (GAP-R-06): beside Help, where a secondary page is reached, not only from Cmd+K.
    ...(userData.role === "coach" ? [{ label: "What’s new", icon: Sparkles, href: WHATS_NEW_HREF }] : []),
    { label: "Help", icon: LifeBuoy, href: HELP_HREF },
    // Report a problem (CH-1912): beside Help, the sheet the shell hosts (ReportProblem.tsx); no page of its own.
    { label: "Report a problem", icon: MessageSquareWarning, onSelect: openReportProblem },
    // Send a suggestion (CH-1913): beside Report a problem, emailed to the owners (SendSuggestion.tsx).
    { label: "Send a suggestion", icon: Lightbulb, onSelect: openSendSuggestion },
    { label: "Sign out", icon: LogOut, onSelect: () => void signOut() },
  ];
  return (
    <Menu
      label="Account"
      align="start"
      items={items}
      width={288}
      head={<AccountCard role={role} user={user} />}
      onOpenChange={(open) => {
        if (open) warm();
        onOpenChange?.(open);
      }}
      trigger={(t) => (
        <button data-ctl="CTL-P001-036"
          ref={t.ref}
          type="button"
          className="ch-identity"
          aria-expanded={t["aria-expanded"]}
          aria-haspopup={t["aria-haspopup"]}
          aria-controls={t["aria-expanded"] ? t["aria-controls"] : undefined}
          onClick={t.onClick}
          onPointerEnter={warm}
          onFocus={warm}
        >
          <Avatar name={userData.name} size={30} />
          {/* F-0011 (WCAG 2.5.3): named by the words it shows, not an aria-label the initials and role line disagreed with. The
              name is its own hidden copy because the folded rail hides the drawn block (shell.css), which would leave it nameless. */}
          <span className="ch-sr-only">{`${userData.name}, ${meta}`}</span>
          <span className="ch-identity__txt" aria-hidden="true">
            <span className="ch-identity__name">{userData.name}</span>{" "}
            <span className="ch-identity__meta">{meta}</span>
          </span>
        </button>
      )}
    />
  );
}
