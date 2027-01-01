'use client';

import { FinalFigures } from '../lib/hero-count';

import { usePathname } from 'next/navigation';
import { CH_PHONE_QUERY } from '@/clubhouse/lib/phone-query';
import { LazyMotion } from 'motion/react';
import { createContext, memo, useContext, useEffect, useRef, useState, type ReactNode, Suspense } from 'react';
import { useChPhone } from '../lib/use-phone';
import { writePhoneEdges, type PhoneEdges } from '../lib/phone-edges';
import { useChDynamicType } from '../lib/dynamic-type';
import type { GolfUserData } from '@/contexts/golf-user-context';
import { clubhouseFontVariables } from '../lib/fonts';
import { chTagSession } from '../lib/track';
import { chLoadMotionFeatures } from '../lib/motion-features';
import { chKeepFocusThroughDisable } from '../lib/focus-keeper';
import { isOffline } from '../lib/use-action';
import { liftHandoffCurtain } from '../lib/handoff';
import { useAppearancePreferences } from '@/hooks/golf/use-appearance-preferences';
import { usePresence } from '@/hooks/use-presence';
import { ToastProvider } from '../ui/Toast';
import { NewVersionPrompt } from './NewVersionPrompt';
import type { ChShellData } from '../data/shell';
import { useRouter } from 'next/navigation';
import { useNavOnce } from '../lib/nav-once';
import { DemoEnterTracker } from '@/components/demo/DemoEnterTracker';
import { endDemoTour } from '@/components/demo/DemoPricingNudge';
import { DemoTour } from './DemoTour';
import { activeNavItem, isAliased, isKnownDashboardPath, isPlayerRoundFlow, isRebuilt, isRebuiltDynamicChild, phoneFullScreen, phonePushedTop, routeLabel, shotEntry, withoutCoachParams } from './nav';
import { Sidebar } from './Sidebar';
import { TopBar } from './TopBar';
import { OfflineNav } from './offline-nav';
import { AccountSheet } from './AccountSheet';
import { ReportProblemHost } from './ReportProblem';
import { SendSuggestionHost } from './SendSuggestion';
import { UnsentWork } from './UnsentWork';
import { CommandLayer } from './command/CommandLayer';
import { SectionMenu } from './SectionMenu';
import { SectionMenuProvider } from './section-menu-state';
import { SectionSwitchProvider, useSectionSwitch } from './section-switch';
import { RouteFrame } from './RouteFrame';
import { chNavPath } from '../lib/nav-motion';
import { PullToRefresh } from './PullToRefresh';
import { teamSwitchFor } from './team-switch';
import { AliasWait, NotRebuilt, PlayersOnlyRounds } from './NotRebuilt';
import { useRelinkEpoch } from './relink';
import { ClubhouseMarker } from './context';
import { ShellErrorViewProvider } from '../lib/route-error';
import { RouteErrorView } from '../ui/Notices';
import { LightProvider } from './light';
import { DockProvider, PhoneDock } from './Dock';
import { PushAsk } from './PushAsk';
import { CoachHelmConsentProvider } from './CoachHelmConsent';
import { useQuietRefresh } from './use-quiet-refresh';
import { useChSignals } from './use-signals';
import { QuickChatProvider } from './quick-chat/QuickChatProvider';
import { CrumbProvider } from './crumbs';
import { PhoneChromeProvider, PhoneUnderlay, usePhoneChromeState } from './phone-chrome';
import '../styles/tokens.css';
import '../styles/base.css';
import '../styles/motion.css';
import '../styles/ui.css';
import '../styles/shell.css';
import '../styles/controls.css';
import '../styles/command.css';
import '../styles/section-menu.css';
import '../styles/bell-focus.css';
import '../styles/top-bar.css';
import '../styles/glass.css';
import '../styles/brass.css';
import '../styles/shot-entry.css';
import { usePrintLight } from './use-print-light';
import { useCanvasSmoothScroll, useSmoothWheelEverywhere } from '../lib/smooth-scroll';

/** Set under ChMotionFeatures, so a frame rendered inside it doesn't render a second one. */
const ChMotionScope = createContext(false);
/** What ChMotionFeatures wraps, handed past its memoized LazyMotion. */
const ChMotionChildren = createContext<ReactNode>(null);

function ChMotionSlot() {
  return <>{useContext(ChMotionChildren)}</>;
}

/** Takes no props, so nothing above renders it again: LazyMotion renders once (and once more as the features load). */
const ChMotionProvider = memo(function ChMotionProvider() {
  return (
    <LazyMotion features={chLoadMotionFeatures} strict>
      <ChMotionScope.Provider value>
        <ChMotionSlot />
      </ChMotionScope.Provider>
    </LazyMotion>
  );
});

/**
 * The animation features (domMax, for drag and layout: the calendar's drag, the toasts' layout) for every `m` component,
 * loaded in their own chunk after first paint (D-25) and retried when that load fails (A-01).
 *
 * LazyMotion gives its context a new object each time it renders, and every `m` component under it renders again with
 * it, memo or not. Rendered inside the frame (which renders on every section switch) or by a shell a server action's
 * refresh renders again (marking a notification read), that re-rendered every `m` component, the notification drop's
 * swipeable cards among them, each having Motion measure the page as it arrived: 15 to 25ms more a switch for a player
 * with unread notifications (WebKit, production build, 2026-10-15). So LazyMotion sits in a component that takes no
 * props, and what it wraps reaches it by context.
 */
export function ChMotionFeatures({ children }: { children: ReactNode }) {
  return (
    <ChMotionChildren.Provider value={children}>
      <ChMotionProvider />
    </ChMotionChildren.Provider>
  );
}

/**
 * The Clubhouse frame, UI only: a green frame with an inset ivory canvas
 * and the sidebar on wide screens, and a full-bleed canvas on phones, where the
 * section's name in the top bar opens the section strip (section-strip.md).
 * ClubhouseShell wraps it with the app's data providers; the dev preview
 * renders it with fixtures.
 */
/** The query value that picks a screen on its route (Stats' and CoachHelm's `?player=`), for RouteFrame's scroll memory. */
function screenParam(search: string): string {
  return search ? (new URLSearchParams(search).get('player') ?? '') : '';
}

/**
 * The query that changes what one screen shows through the router (a course on Team stats, a tournament's tab, a CoachHelm
 * view): Back to it returns to where it was left. Rounds, Team Hub and a player's stats place their own.
 */
function screenAddress(pathname: string, search: string): string | undefined {
  const page = pathname.replace('/golf/dashboard/', '');
  if (page === 'coachhelm' || page.startsWith('tournaments/')) return search;
  return page === 'stats' && !screenParam(search) ? search : undefined;
}

export function ClubhouseFrame({
  userData,
  shell,
  pathname,
  search = '',
  forceRebuilt = false,
  lightAt = null,
  folded: foldedHint = false,
  children,
}: {
  userData: GolfUserData;
  shell: ChShellData;
  pathname: string;
  /** The address's query (`section=team`), for the phone bars it decides: a Settings section, a coach's player on Stats. */
  search?: string;
  /** Preview only: render children even on a route that isn't in CH_REBUILT_ROUTES. */
  forceRebuilt?: boolean;
  /** Preview only: hold the global light at this instant (?at=). */
  lightAt?: number | null;
  /** The sidebar folded to its icon rail on the last visit (the server's cookie; RailToggle). */
  folded?: boolean;
  children: ReactNode;
}) {
  const role = userData.role;
  const [folded, setFolded] = useState(foldedHint);
  const teamSwitch = teamSwitchFor(userData);
  const item = activeNavItem(pathname, role);
  const rebuilt = forceRebuilt || isRebuilt(pathname, role);
  // An old address on its way somewhere for this role (F-0055: a role its layout doesn't send on sees its page at once).
  const aliased = isAliased(pathname, role);
  // A mistyped dashboard address renders its segment, the not-found page (CH-1306), not "not rebuilt" (F-0025).
  const known = isKnownDashboardPath(pathname);
  // A rebuilt screen's child with a malformed id is still that screen's: its segment draws its own not-found (GAP-R-03).
  const dynamicChild = isRebuiltDynamicChild(pathname, role);
  // A coach on a player's own round flow is told whose page it is, with the way back to Rounds (CH-11390, GAP-R-12).
  const playersOnly = !rebuilt && role === 'coach' && isPlayerRoundFlow(pathname);
  // A player on a page rebuilt for coaches only (Recruiting, What's new): the not-rebuilt page says it is a coach's page.
  // Not on an aliased address: there the label is the player's own nav item (stats/team reads "My stats"), so a late
  // fallback saying only coaches use it would be false.
  const coachOnly = !rebuilt && role === 'player' && !aliased && (isRebuilt(pathname, 'coach') || isAliased(pathname, 'coach'));
  // A pushed page's bar, drawn by the shell until the page's own arrives (CH-1402); a page not rebuilt keeps the plain bar.
  // A full-screen flow hides the tab bar from its first frame, as its page will.
  const pushed = rebuilt ? phonePushedTop(pathname, role, search ? new URLSearchParams(search) : null) : null;
  const fullScreen = rebuilt && phoneFullScreen(pathname, role);
  const { showAnimations } = useAppearancePreferences();
  // Smooth wheel scrolling on the desktop canvas (off on a phone, with reduced motion and with Animations off).
  useCanvasSmoothScroll();
  // …and every other box that scrolls: lists, panes, a modal's body, a sheet.
  useSmoothWheelEverywhere();
  useEffect(() => chTagSession(), []);
  // The presence heartbeat Fairway's shell sent (FairwayDashboardShell, retired Nov 15): it is the only writer of
  // users.last_seen, which the roster's online dot, the welcome's "since your last visit", the Bridge's Active users
  // today, user recency, a coach's last seen and the dormant briefing all read. Without it golf last_seen went from 34
  // people (Nov 1-14) to 2. Deferred and rate-limited inside the hook, so it never competes with the first paint.
  usePresence();
  // The Bridge's signals (plan §4.2, E6-E8): views, the team switch, vitals, numbered taps and rage clicks.
  useChSignals({ enabled: true, role, teamId: userData.teamId ?? null, userId: userData.userId ?? null, pathname, search });
  // Arriving from the welcome or onboarding: the curtain holding the fold's last frame lifts now the frame is here.
  useEffect(() => liftHandoffCurtain(), []);
  // The demo's pricing nudge is the shared demo coach's alone (the dashboard layout sets shell.demo). Any other account
  // ends the tab's demo tour, so a demo visit earlier in this tab doesn't arm it for a real account signed in after.
  const demo = shell.demo === true;
  useEffect(() => {
    if (!demo) endDemoTour();
  }, [demo]);
  useReloadFromBackForwardCache();
  usePrintLight();
  // A stored link to the screen already open, naming another item (the bell's `?conversation=` on Messages): the screen
  // mounts again for it, as it would arriving from elsewhere (relink.ts).
  const relink = useRelinkEpoch(pathname, search);
  // A17: back after a minute away, or back online, the page fetches again (shell/use-quiet-refresh.ts).
  useQuietRefresh(pathname);
  // One navigation per intent: a quick double tap doesn't push the same page twice (F-0026).
  useNavOnce(pathname, search);
  // A player's address drops the coach-only parameters it was opened with (F-0066); what the page shows is unchanged.
  const router = useRouter();
  useEffect(() => {
    // Not with no network: a page move the router can't fetch loses the app (this router is above OfflineNav).
    if (role !== 'player' || isOffline()) return;
    const clean = withoutCoachParams(pathname, search, role);
    if (clean !== search.replace(/^\?/, '')) router.replace(`${pathname}${clean ? `?${clean}` : ''}`, { scroll: false });
  }, [role, pathname, search, router]);

  // The live shell renders the animation features above the frame (ChMotionFeatures, below); a preview renders the frame alone.
  const scoped = useContext(ChMotionScope);
  const frame = (
    <ClubhouseMarker role={role} userId={userData.userId ?? null} helmViews={shell.helmViews} fixture={shell.fixture === true} inactiveTeam={role === 'player' ? shell.inactiveTeam : null}>
      <ShellErrorViewProvider value={RouteErrorView}>
      <LightProvider course={shell.course ?? null} timeZone={shell.timezone ?? null} at={lightAt}>
        <PhoneChromeProvider>
          <SectionSwitchProvider pathname={pathname} role={role} shell={shell}>
          <SectionMenuProvider role={role} shell={shell} pathname={pathname} teamId={userData.teamId ?? null}>
            {/* The toast region renders inside .ch-root so it gets the Clubhouse tokens and fonts. */}
            <FrameRoot role={role} motionOff={!showAnimations} fullScreen={fullScreen} entry={shotEntry(pathname)} homeRoot={rebuilt && pathname.replace(/\/$/, '') === '/golf/dashboard'}>
              <ToastProvider scope={userData.teamId ?? ''}>
                {/* With no network, a tap that would open another page keeps this one and says why (CH-1914). */}
                <OfflineNav>
                <CrumbProvider>
                  {/* CoachHelm's consent gate (App Store 5.1.2(i)): every chat below asks it before anything goes to Anthropic. */}
                  <CoachHelmConsentProvider initial={shell.aiConsent ?? null} viewer={role}>
                  <QuickChatProvider plans pathname={pathname} search={search} enabled={shell.askAvailable ?? false}>
                    <DockProvider>
                      {/* The first Tab on any page: jump past the navigation to the page itself (CH-1607: it slides into view).
                          In a landmark of its own (MAC-20): a link outside every landmark is content a screen reader's
                          landmark list never reaches. */}
                      <nav className="ch-skipnav" aria-label="Skip">
                        <a data-ctl="CTL-P001-021" className="ch-skip" href="#ch-content" data-ch-code="CH-1801">
                          Skip to content
                        </a>
                      </nav>
                      <div className="ch-app" data-ch-rail={folded ? 'folded' : undefined} data-ch-refresh="on">
                        <Sidebar userData={userData} shell={shell} pathname={pathname} search={search} teamSwitch={teamSwitch} folded={folded} />
                        <div className="ch-canvas" id="ch-canvas">
                          <TopBar item={item} pathname={pathname} teamName={userData.teamName ?? null} pushed={pushed} rail={{ folded, onFold: setFolded }} loaded={userData} />
                          {/* A new team is a new page: the route remounts, so nothing the old team's screen held (a search, an open panel, a live feed) carries over. */}
                          <RouteFrame routeKey={`${chNavPath(pathname, search)}\u0000${userData.teamId ?? ''}${relink ? `\u0000${relink}` : ''}`} scrollKey={`${pathname}\u0000${userData.teamId ?? ''}\u0000${screenParam(search)}`} address={screenAddress(pathname, search)} ownTokens={shotEntry(pathname)}>
                            {rebuilt || !known || dynamicChild ? children : (
                              <>
                                {/* An old address on its way somewhere draws where it is going (its skeleton, GAP-S-19), not "not rebuilt" (A30). */}
                                {aliased ? (
                                  <AliasWait label={item?.label ?? routeLabel(pathname) ?? 'This page'} coachOnly={coachOnly} path={pathname} role={role} />
                                ) : playersOnly ? (
                                  <PlayersOnlyRounds />
                                ) : (
                                  <NotRebuilt label={item?.label ?? routeLabel(pathname) ?? 'This page'} coachOnly={coachOnly} />
                                )}
                                {/* An old address Clubhouse moved redirects from inside its segment, and that redirect fires
                                    only once the segment renders: dropped, the page stood on "not rebuilt" (2026-10-14). */}
                                {aliased && <div hidden>{children}</div>}
                              </>
                            )}
                          </RouteFrame>
                          {/* The phone dock's height, so a page's last row clears it (P001-C1). */}
                          <div className="ch-dock-spacer" aria-hidden="true" />
                        </div>
                      </div>
                      {/* The tour first: it reads ?demo=1 before the tracker strips it (DemoTour.tsx). Mounted for
                          the demo coach's session only: ?demo=1 is a link anyone can open. */}
                      <Suspense fallback={null}>
                        {demo && <DemoTour pathname={pathname} teamName={userData.teamName ?? null} />}
                        <DemoEnterTracker />
                      </Suspense>
                      <PhoneDock round={shell.roundInProgress ?? null} pathname={pathname} />
                      {/* The phone section menu (docs/clubhouse/section-menu): the top bar's menu button opens it. */}
                      <SectionMenu name={userData.name} />
                      {/* The search on every screen, and the desktop's keys: Cmd K, G-then-letter jumps, / and ? (shell/command). */}
                      <CommandLayer role={role} pathname={pathname} search={search} userId={userData.userId} teamId={userData.teamId ?? null} />
                      <AccountSheet pathname={pathname} role={role} user={{ name: userData.name, teamName: userData.teamName ?? null, headCoach: shell.viewerIsHeadCoach ?? false }} teamSwitch={teamSwitch} />
                      {/* Sends waiting messages from any page, and asks before a sign-out that would lose something (CH-7036). */}
                      {userData.userId && <UnsentWork userId={userData.userId} />}
                      {/* Report a problem (CH-1912): the one sheet the account menu, the account sheet and the palette open. */}
                      <ReportProblemHost role={role} pathname={pathname} search={search} />
                      {/* Send a suggestion (CH-1913): emailed to the owners with who sent it, opened from the same three places. */}
                      <SendSuggestionHost role={role} pathname={pathname} search={search} />
                      {/* The iPhone app's pull to refresh (CH-1909); nothing in a browser. */}
                      <PullToRefresh pathname={pathname} />
                      {/* A deploy landed while this page was open: "A new version of GolfHelm is ready", with Reload, once. */}
                      <NewVersionPrompt />
                      {/* The iPhone app's push ask, once, at a calm moment (CH-1911); nothing in a browser. */}
                      <PushAsk pathname={pathname} role={role} screenKey={screenParam(search)} />
                    </DockProvider>
                  </QuickChatProvider>
                  </CoachHelmConsentProvider>
                </CrumbProvider>
                </OfflineNav>
              </ToastProvider>
            </FrameRoot>
          </SectionMenuProvider>
          </SectionSwitchProvider>
        </PhoneChromeProvider>
      </LightProvider>
      </ShellErrorViewProvider>
    </ClubhouseMarker>
  );
  return scoped ? frame : <ChMotionFeatures>{frame}</ChMotionFeatures>;
}

/** `.ch-root`, marked while a pushed phone screen covers the page, so toasts sit above its composer instead of the hidden tab bar. */
function FrameRoot({ role, motionOff, fullScreen, entry, homeRoot, children }: { role: string; motionOff: boolean; fullScreen: boolean; entry: boolean; homeRoot: boolean; children: ReactNode }) {
  const { immersive, noTabs, hero: pageHero } = usePhoneChromeState();
  const sections = useSectionSwitch();
  // P001-D4: Home's phone bar is the green hero's from the server's first paint (the device's last layout, F-36), not
  // "Home" until the page's usePhoneHero lands after hydration. From then on the page's own flag decides.
  const phone = useChPhone();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const hero = pageHero || (!hydrated && phone && homeRoot);
  usePhoneEdges(hero);
  useChDynamicType();
  // Animations off on <html> too: ThemeScript sets it before hydration from the stored setting (the first render here has
  // the default, so it never clears it), and it comes off when the setting turns on or the frame goes.
  useEffect(() => {
    if (!motionOff) return;
    const html = document.documentElement;
    html.setAttribute('data-motion', 'off');
    return () => html.removeAttribute('data-motion');
  }, [motionOff]);
  const rootRef = useRef<HTMLDivElement>(null);
  useEffect(() => (rootRef.current ? chKeepFocusThroughDisable(rootRef.current) : undefined), []);
  return (
    <div
      ref={rootRef}
      className={`ch-root ${clubhouseFontVariables}`}
      data-ch-crh="on"
      // Player Home is the 2026-10-28 version (owner, 2026-11-07): its loading skeleton too, so the coach-only skeleton rules skip players.
      data-ch-role={role}
      data-ui="clubhouse"
      data-motion={motionOff ? 'off' : undefined}
      data-phone-immersive={immersive ? '' : undefined}
      data-phone-notabs={noTabs || fullScreen ? '' : undefined}
      data-phone-hero={hero ? '' : undefined}
      data-ch-entry={entry ? '' : undefined}
      data-strip={sections?.open ? 'open' : undefined}
      data-hydrated={hydrated ? '' : undefined}
    >
      <FinalFigures.Provider value={role === 'coach'}>{children}</FinalFigures.Provider>
      {/* The dim over the page while a phone screen is pushed, and what draws the page back with it (CH-1618). */}
      <PhoneUnderlay />
    </div>
  );
}

/**
 * The phone's top and bottom edges carry the app's colour (F-49): the hero bar's green under the
 * status bar on the hero Home, the phone ivory elsewhere. theme-color tints the browser chrome; the
 * html background is what newer Safari samples and what the rubber band shows. Both are put back on
 * unmount.
 */
/** The two edge colours, read once per theme. */
let edgeCache: { theme: string; page: string; green: string } | null = null;

/**
 * The page and green tokens, as the theme has them. The green is the header's own (shell.css): green-800 in both themes,
 * so the edge never meets the bar a shade off. They change only with the theme, so they are read once
 * per theme: read on every hero change, getComputedStyle re-styled the page that had just arrived inside the section
 * switch (25ms of a switch to My stats' 125ms of script at 4x CPU, Chromium, production build, 2026-10-15).
 */
function edgeTokens(root: Element): { page: string; green: string } {
  const theme = `${document.documentElement.getAttribute('data-fw-theme') ?? ''}|${window.matchMedia('(prefers-color-scheme: dark)').matches}`;
  if (edgeCache?.theme !== theme) {
    const css = getComputedStyle(root);
    edgeCache = { theme, page: css.getPropertyValue('--ch-bg-page').trim(), green: css.getPropertyValue('--ch-green-800').trim() };
  }
  return edgeCache;
}

function usePhoneEdges(hero: boolean) {
  // A route can sit on another canvas colour, so the edges read again on each one.
  const pathname = usePathname();
  const edges = useRef<PhoneEdges | null>(null);
  // Put back once, when the frame goes: not between pages, where the same colours were taken off and written again.
  useEffect(
    () => () => {
      edges.current?.restore();
      edges.current = null;
    },
    [],
  );
  useEffect(() => {
    const html = document.documentElement;
    const phone = window.matchMedia(CH_PHONE_QUERY);
    const sync = () => {
      if (!phone.matches) {
        edges.current?.restore();
        edges.current = null;
        return;
      }
      const root = document.querySelector('.ch-root[data-ui="clubhouse"]');
      if (!root) return;
      const { page: fallback, green } = edgeTokens(root);
      // The bounce below the page shows the page's own colour, whichever canvas this route sits on (MOB-SHELL-7, MOB-SHELL-20).
      const canvas = document.querySelector('.ch-canvas');
      const seen = canvas ? getComputedStyle(canvas).backgroundColor : '';
      const page = !seen || seen === 'transparent' || /\/\s*0\)$|,\s*0\)$/.test(seen) ? fallback : seen;
      edges.current = writePhoneEdges(edges.current, page, green);
    };
    // A frame after the page shows, not in the commit that swaps it: the canvas colour is read once that frame has styled
    // the page, rather than forcing its style inside the swap (F-23). The edges are a frame late on a page that changes
    // canvas, under the bars and in the bounce, where a frame does not show.
    let frame = requestAnimationFrame(sync);
    phone.addEventListener('change', sync);
    // A theme change (Settings > Appearance, or the system flipping) changes the tokens read above. useGolfTheme rewrites
    // the theme-color tag in the same task, so this runs a frame later and has the last word on the phone.
    const themed = new MutationObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    });
    themed.observe(html, { attributes: true, attributeFilter: ['data-fw-theme'] });
    return () => {
      phone.removeEventListener('change', sync);
      themed.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [hero, pathname]);
}

/**
 * A page Safari restores from its back-forward cache (Back after leaving the app, or after signing out) comes back with
 * its memory: the session it was drawn for and the phone tabs the router holds, fetched whole ahead (use-prefetch-tabs).
 * It loads again instead, so the server decides what it shows (security review, 2026-10-16).
 */
function useReloadFromBackForwardCache(): void {
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) window.location.reload();
    };
    window.addEventListener('pageshow', onShow);
    return () => window.removeEventListener('pageshow', onShow);
  }, []);
}
