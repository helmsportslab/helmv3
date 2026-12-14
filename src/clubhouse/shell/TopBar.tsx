'use client';

import Link from 'next/link';
import { useRef } from 'react';
import { ChevronRight, Settings } from 'lucide-react';
import { Icon } from '../ui/Icon';
import { crumbHref, phoneRootName, routeLabel, type ChNavItem, type ChPhonePushedTop } from './nav';
import { Bell } from './Bell';
import { useCrumbTrail } from './crumbs';
import { PushedTopStandIn, usePhoneChromeState, DeskSlot } from './phone-chrome';
import { useClubhouseRole } from './context';
import { HelmKey } from './quick-chat/QuickChatProvider';
import { usePhoneLargeTitle } from './large-title';
import { useSectionSwitch } from './section-switch';
import { SearchPill } from './command/SearchPill';
import { HelmMark } from '../ui/HelmMark';
import { MenuButton } from './MenuButton';
import { useSectionMenuPull } from './section-menu-state';
import { RailToggle } from './RailToggle';

/** The board's page gears: on CoachHelm and Team Hub a coach's gear opens that page's Settings section (?section=). */
const PAGE_SETTINGS: ReadonlyArray<{ path: string; section: string; label: string }> = [
  { path: '/golf/dashboard/coachhelm', section: 'coachhelm', label: 'CoachHelm settings' },
  { path: '/golf/dashboard/team-hub', section: 'team', label: 'Team Hub settings' },
];

/**
 * Sticky glass bar over the canvas: breadcrumbs, the search pill (desktop
 * only: it opens the command palette, B11), the notifications bell (the
 * current app's feed) and settings.
 *
 * Below 820px it is the owner's phone top bar (foundation.md): the tab root
 * shows the page's title and the bell; a page that renders `PhoneTop` gets
 * the pushed variant instead (back link, centred title, one action), which
 * lands in the slot here. On the phone the title is the section switcher
 * (section-strip.md): tap it, pull the bar down, or swipe the bar sideways on
 * a section's own page.
 * On a pushed address (`pushed`, from `phonePushedTop`) the shell draws that
 * variant itself until the page's own arrives (CH-1402), so the loading
 * skeleton and the server's first paint never show the tab root's title and bell.
 */
export function TopBar({
  item,
  pathname,
  teamName = null,
  pushed = null,
  rail = null,
  groups = false,
  glassBell = false,
}: {
  item: ChNavItem | undefined;
  pathname: string;
  teamName?: string | null;
  pushed?: ChPhonePushedTop | null;
  /**
   * The top bar package's desktop lead (docs/clubhouse/top-bar SPEC 1, flag `clubhouse_topbar_team_switcher`): the
   * sidebar toggle leads the bar, then a hairline, the crumbs (the first naming the team) and a centred search field.
   * Null draws today's bar.
   */
  rail?: { folded: boolean; onFold: (folded: boolean) => void } | null;
  /**
   * The top bar package's iPhone Two groups (SPEC 2, flag `clubhouse_topbar_phone_groups`): the menu and the brass Glyph
   * in one capsule on the left, CoachHelm and the bell in one on the right. False draws today's bar.
   */
  groups?: boolean;
  /** The desktop glass Bell (part D, flag `clubhouse_glass_bell`). The phone's bell is unchanged. */
  glassBell?: boolean;
}) {
  const pageTrail = useCrumbTrail();
  const { pageTop, rootTitle, immersive, setSlot } = usePhoneChromeState();
  // The phone's large titles: the bar's title waits until the page's own large title scrolls under it.
  const bar = useRef<HTMLElement>(null);
  usePhoneLargeTitle(bar);
  const standIn = pageTop ? null : pushed;
  const role = useClubhouseRole();
  const sections = useSectionSwitch();
  // The menu button is the phone's section switcher (docs/clubhouse/section-menu): the title is plain text, and a pull
  // down on the bar opens the menu.
  useSectionMenuPull(bar, !standIn && !immersive);
  const pageSettings = role === 'coach' ? PAGE_SETTINGS.find((p) => pathname === p.path || pathname.startsWith(`${p.path}/`)) : undefined;
  const crumbs =
    pageTrail ??
    (pathname.startsWith('/golf/dashboard/settings')
      ? ['Settings']
      : !item
        ? [routeLabel(pathname) ?? 'Home']
        : item.id === 'home'
          ? ['Home']
          : ([item.section, item.label].filter(Boolean) as string[]));
  return (
    <header
      ref={bar}
      className="ch-topbar"
      data-phone={rootTitle ? 'start' : pageTop || standIn ? 'page' : 'root'}
      data-switching={sections?.switching ? '' : undefined}
      // Only Home's bar changes shape on arrival (its team mark); elsewhere the title is already where it lands.
      data-arrived={sections?.arrived && pathname.replace(/\/$/, '') === '/golf/dashboard' ? '' : undefined}
      inert={immersive || undefined}
    >
      {rail && (
        <span className="ch-topbar__lead">
          <RailToggle folded={rail.folded} onFold={rail.onFold} bar />
          <span className="ch-topbar__sep" aria-hidden="true" />
        </span>
      )}
      <nav className="ch-topbar__crumbs" aria-label="Breadcrumb">
        {crumbs.map((c, i) => {
          // S4: a crumb that names one of the role's pages links to it (nav.ts crumbHref); the open page is the current one.
          const href = i === crumbs.length - 1 ? null : crumbHref(c, role ?? 'coach', pathname);
          // With the Team switcher the Team section's crumb reads the team's name ("Varsity"), as the sidebar does.
          const shown = rail && i === 0 && c === 'Team' && crumbs.length > 1 && teamName ? teamName : c;
          return (
            <span key={c} className="ch-topbar__crumb">
              {i > 0 && <Icon icon={ChevronRight} size={13} />}
              {i === crumbs.length - 1 ? (
                <b aria-current="page">{shown}</b>
              ) : href ? (
                <Link data-ctl="CTL-P001-040" href={href} className="ch-topbar__crumblink">
                  {shown}
                </Link>
              ) : (
                shown
              )}
            </span>
          );
        })}
      </nav>
      {rail && (
        // The search field, centred on the canvas: a field, not the phone's pill (SPEC 1). Out of the actions so it can centre.
        <div className="ch-topbar__find">
          <SearchPill wide />
        </div>
      )}
      <DeskSlot />
      {/* The phone's tab-root title. Only one of it and the breadcrumbs is displayed at a width. A root with a name of
          its own (Practice's Drills, Groups, Templates) is named so here too, as its page's bar will name it. */}
      <MenuButton data-ctl="CTL-P001-063" glyph={groups} />
      {/* Every section's bar (the prototype's): the GolfHelm disc, then the section's name. With the Two groups the brass
          Glyph inside the menu's capsule takes its place. */}
      {!groups && (
        <span className="ch-topbar__team" aria-hidden="true" title={teamName ?? 'GolfHelm'}>
          <span className="ch-topbar__mark"><HelmMark size={26} /></span>
        </span>
      )}
      <b className="ch-topbar__ptitle">{phoneRootName(pathname) ?? crumbs[crumbs.length - 1]}</b>
      <div className="ch-topbar__pslot" ref={setSlot} />
      {standIn && (
        <div className="ch-topbar__pstand" data-ch-code="CH-1402">
          <PushedTopStandIn top={standIn} />
        </div>
      )}
      <div className="ch-topbar__actions">
        {!rail && <SearchPill />}
        {groups ? (
          // CoachHelm and the bell share one capsule on the phone; on a desktop the group is not drawn (display: contents).
          <span className="ch-topbar__group ch-topbar__group--trail">
            <HelmKey />
            <Bell glass={glassBell} />
          </span>
        ) : (
          <>
            <HelmKey />
            <Bell glass={glassBell} />
          </>
        )}
        <Link data-ctl="CTL-P001-041"
          href={pageSettings ? `/golf/dashboard/settings?section=${pageSettings.section}` : '/golf/dashboard/settings'}
          className={'ch-btn ch-btn--ghost ch-iconbtn ch-topbar__settings' + (pathname.startsWith('/golf/dashboard/settings') ? ' is-on' : '')}
          aria-label={pageSettings?.label ?? 'Settings'}
          aria-current={pathname.startsWith('/golf/dashboard/settings') ? 'page' : undefined}
          title={pageSettings?.label ?? 'Settings'}
        >
          <Icon icon={Settings} size={16} />
        </Link>
      </div>
    </header>
  );
}
