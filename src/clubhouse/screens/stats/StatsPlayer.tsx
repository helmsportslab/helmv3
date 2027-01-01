'use client';
import { StatTerm } from '../../ui/StatTerm';

import { CalendarPlus, ChevronLeft, ChevronRight, Info, MessageSquare, Plus, Sparkles, Target } from 'lucide-react';
import Link from 'next/link';
import { memo, useDeferredValue, useEffect, useRef, useState, useTransition, type CSSProperties, type FormEvent, type ReactNode } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useBackTo } from '../../lib/back-to';
import { createFocusArea } from '@/app/golf/actions/development';
import type { ChPlayerProfile } from '../../data/stats-player';
import type { ChReadsSource } from './GameDetail';
import { basisWords, clearFilters, HOLES_ADJ, hasRange, per18, type ChHoles, isFiltered, isWindowChange, statsHref, rangeOf, type ChFilter } from '../../data/stats-filter';
import { Avatar } from '../../ui/Avatar';
import { Button, IconButton } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { InlineNotice, FAILURE_COPY } from '../../ui/Notices';
import { Icon } from '../../ui/Icon';
import { Modal } from '../../ui/Modal';
import { Segmented } from '../../ui/Segmented';
import { Swap } from '../../ui/Swap';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { ScrollRegion } from '../../ui/ScrollRegion';
import { useDelayedToast, useToast } from '../../ui/Toast';
import { CH_SLOW_SAVE_AFTER, isOffline, useAction } from '../../lib/use-action';
import { useBusy } from '../../lib/use-busy';
import { haptic } from '../../lib/haptics';
import { chTrail } from '../../lib/track';
import { useSlidePlate } from '../../lib/slide-plate';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useChPhone } from '../../lib/use-phone';
import { tabListKeys } from '../../lib/tabs';
import { useIdleFetchAhead } from '../../shell/use-prefetch-tabs';
import { windowsAhead } from './window-ahead';
import { changeInk, formatAvg, formatFixed, formatHcp, formatSigned, formatToPar, NO_DATA } from '../../lib/format';
import { TERMS } from '../../lib/glossary';
import { sgBaseline } from '../../lib/sg';
import { rebuiltHref } from '../../shell/nav';
import { usePageCrumbs } from '../../shell/crumbs';
import { statsBackLink } from './links';
import { GAME_SECTION_IDS, gameSectionFromHash, LEGS_LIST, LEG_SECTION } from './legs';
import { SgChangeChip } from './charts';
import { ROUND_TYPE } from './detail';
import { GameDetail } from './GameDetail';
import { RoundsExtra } from './RoundsExtra';
import type { ChFocusLoop } from '../../data/focus-loop-shape';
import { FocusLoop } from './FocusLoop';
import { ProposalAnswer } from './ProposalAnswer';
import { GoalSetButton, GoalStatus, GoalSuggestions } from './Goals';
import { StatsPlayerPhoneShs } from './StatsPlayerPhoneShs';
import { changeWords, UpdatingNote, WindowSwitch, withPick } from './WindowSwitch';
import { useChSessionState } from '../../lib/session-state';
import { CACHE_ERROR, countWords, FORM_STEADY, shotsWords } from './notes';
import { PlayerStage } from './PlayerStage';
import { PrintHead, usePrinting } from './PrintHead';
import { OverviewZones } from './OverviewZones';
import { coachPlayerHref } from '../../data/coachhelm-views-shape';
import { Zone, ZoneBig as Big, Zones } from '../../ui/Zone';
import { FilterEmpty, NineHint, StatsFilter } from './StatsFilter';
import { devMetric, devProgress, devTitle, devValue, goalLine, progressOf } from './dev-format';
import { pluralWord } from '../../lib/plural';
import { PlayerInsight } from './StatsInsight';
import { NoData } from '../../ui/NoData';
import { usePushOnce } from '../../lib/nav-once';
import { areaDetail, desktopTabOfHash, tabOfDetail } from './detail-route';
import { Abbr } from '../../ui/Abbr';
import { Input, Textarea } from '../../ui/Input';

type Tab = 'overview' | 'game' | 'rounds' | 'dev';
const TABS: readonly Tab[] = ['overview', 'game', 'rounds', 'dev'];

/** Form over the plotted rounds (oldest first): the newer half against the older half, in strokes. */
export function formNote(first: string, scores: number[]): string {
  if (scores.length < 3) return `Early read. ${first}’s form shows after three rounds.`;
  const half = Math.floor(scores.length / 2);
  const m = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const c = m(scores.slice(scores.length - half)) - m(scores.slice(0, half));
  if (c <= -FORM_STEADY) return `${first} is scoring ${formatFixed(Math.abs(c), 1)} lower in the newer half of these rounds.`;
  if (c >= FORM_STEADY) return `${first} is scoring ${formatFixed(c, 1)} higher in the newer half of these rounds.`;
  return `${first} is holding steady across these rounds.`;
}

/**
 * `initialTab` is the URL's `tab` (Roster's "All N" opens `tab=rounds`, D-53); anything else opens Overview. `initialArea` is production's
 * `?area=`: on the phone it opens that area's detail, on desktop the tab (and, for a game part, the section) it lives under. `reads` is what CoachHelm
 * sees per Game detail section (data/stats-reads.ts); without it Game detail draws no count line.
 */
export function StatsPlayer({
  data,
  coachId,
  initialTab,
  initialArea,
  reads,
  layout = 'bento',
}: {
  data: ChPlayerProfile;
  coachId: string | null;
  initialTab?: string;
  initialArea?: string;
  reads?: ChReadsSource;
  /**
   * The desktop page. `bento` (the default, what a browser shows): the rebuilt cards with the chosen area's drill beside them.
   * `tabs`: the tabbed tables, which paper still prints (printing always takes it). The phone has one page and ignores this.
   */
  layout?: 'bento' | 'tabs';
}) {
  const router = useRouter();
  const pushOnce = usePushOnce(router);
  const toast = useToast();
  const delayedToast = useDelayedToast();
  const reduced = useChReducedMotion();
  const printing = usePrinting();
  const phone = useChPhone() && !printing;
  // The tab comes back when the coach returns to the page (PAGE_PERFORMANCE.md rule 1); an address that names one (Roster's "All N" opens
  // `?tab=rounds`, D-53) wins until a tab is chosen.
  const [keptTab, setKeptTab] = useChSessionState<Tab>('profile-tab', 'overview');
  const areaTarget = areaDetail(initialArea, 'player');
  const named = useRef<Tab | undefined>(TABS.find((t) => t === initialTab) ?? (areaTarget ? tabOfDetail(areaTarget) : undefined));
  // A phone's shared `#sd-rounds` or `#sd-goals` link means something on desktop too: its tab (08 criterion 77). Any other `#sd-*` opens Overview.
  useEffect(() => {
    if (phone) return;
    const t = desktopTabOfHash(window.location.hash);
    if (t) setTab(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- read once, as the page opens
  const tab = named.current ?? keptTab;
  // The underline and the selected tab move on the press; the panel (the heavy part) renders just behind them.
  const shownTab = useDeferredValue(tab);
  const setTab = (t: Tab) => {
    named.current = undefined;
    setKeptTab(t);
  };
  // A leg's Game detail (Q12): opened from the Overview's pinned leg, or from an address that ends `#gm-<section>` (the team grid's cell).
  // The section is only in the page once the Game detail tab is, so the scroll waits for it.
  const wantSection = useRef<string | null>(null);
  const openLeg = (label: string) => {
    const id = (LEG_SECTION as Record<string, string | undefined>)[label];
    if (!id) return;
    wantSection.current = `gm-${id}`;
    setTab('game');
  };
  // On the phone the hash picks the section Game detail draws (GameDetail reads it itself), so this scroll is the desktop's.
  useEffect(() => {
    if (!wantSection.current && !phone && gameSectionFromHash(window.location.hash)) wantSection.current = window.location.hash.slice(1);
    // `?area=putting` on desktop: the Game detail tab, scrolled to that part (Scoring lives on Overview, Strokes gained has no section).
    else if (!wantSection.current && !phone && areaTarget && tabOfDetail(areaTarget) === 'game' && (GAME_SECTION_IDS as readonly string[]).includes(areaTarget)) wantSection.current = `gm-${areaTarget}`;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps -- read once, as the page opens
  useEffect(() => {
    const id = wantSection.current;
    if (phone) {
      wantSection.current = null;
      return;
    }
    if (!id || shownTab !== 'game') return;
    const el = document.getElementById(id);
    if (!el) return;
    wantSection.current = null;
    el.scrollIntoView({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  });
  const [focusOpen, setFocusOpen] = useState(false);
  const [pending, start] = useTransition();
  // A window or filter change dims the figures only once it has taken the busy delay, and keeps them dimmed at least the busy
  // hold, so a change that lands at once never flickers (MOTION-AND-VISUAL 3.9, A11; lib/use-busy.ts).
  const busy = useBusy(pending) === 'skeleton' ? 'skeleton' : undefined;
  const coach = data.viewer === 'coach';
  // As in the handoff: a coach looking at a player reads "Stats › Jonah Okafor".
  usePageCrumbs(coach ? ['Stats', data.name] : null);
  const w = data.win;
  // Strokes gained needs three rounds WITH shots, so the banner keys on those, not on the round count alone.
  // A filter that leaves no round says so in place of the tab's figures (CH-5320), not as an early read of nothing.
  const filtered = isFiltered(data.filter);
  const emptyFilter = filtered && w.rounds === 0 && !data.roundsError;
  // Rounds that did not load are not "0 rounds": every figure, count and early-read note drawn from them waits for the retry (PAGE_PERFORMANCE rule 4).
  const failed = data.roundsError;
  const early = !failed && w.effRounds < 3 && !emptyFilter;
  const noShots = !failed && !early && !emptyFilter && w.effSgRounds < 3;
  const showFilter = !data.roundsError && (data.filterOptions.total > 0 || filtered);
  const first = data.firstName;
  const baseline = sgBaseline(data.tour);
  const base = '/golf/dashboard/stats';
  // Opened from Roster, the way back is Roster (§8 #7); otherwise Team stats. The address carries it (`from=roster`) from window to window
  // and player to player, except under a date filter, whose first day is the same parameter.
  const back = statsBackLink(useSearchParams()?.get('from') ?? null);
  const plainHref = (player: string | null, f: ChFilter) => statsHref(base, f, { player: player && coach ? player : null });
  const href = (player: string | null, f: ChFilter) => {
    const to = plainHref(player, f);
    return back && player && coach && !f.from ? `${to}${to.includes('?') ? '&' : '?'}from=roster` : to;
  };
  const backToList = useBackTo(back?.href ?? plainHref(null, data.filter));
  // A quick double tap on a segment pushes once (F-0026).
  const go = (player: string | null, f: ChFilter) => start(() => pushOnce(href(player, f), { scroll: false }));
  // Changing the window or the filter while offline requests nothing (CH-5901); one that is slow says so once (CH-5902).
  const here = href(data.id, data.filter);
  const [loading, setLoading] = useState<ChFilter | null>(null);
  useEffect(() => setLoading(null), [here]);
  // A choice back to what is already on screen (a quick Season, Qualifiers, Season) has nothing left to wait for: its slow notice ends with the tap.
  useEffect(() => {
    if (loading && href(data.id, loading) === here) setLoading(null);
  }, [loading, here]); // eslint-disable-line react-hooks/exhaustive-deps -- href is built from data.id and the base alone
  useEffect(() => {
    if (!loading) return;
    const words = changeWords(data.filter, loading);
    return delayedToast({ title: words.slow, body: `This is taking longer than usual. ${words.still}`, code: 'CH-5902' }, CH_SLOW_SAVE_AFTER);
  }, [loading, data.filter, delayedToast]);
  const changeFilter = (next: ChFilter) => {
    if (isOffline()) {
      const words = changeWords(data.filter, next);
      haptic('warning');
      toast({ tone: 'error', title: words.offline, body: `Reconnect, then try again. ${words.still}`, code: 'CH-5901' });
      return;
    }
    chTrail(isWindowChange(data.filter, next) ? `stats window ${next.window}` : 'stats filter');
    setLoading(next);
    go(data.id, next);
  };
  // Row 15: once the window has settled, the windows either side are fetched whole when idle, so a switch to one is instant.
  useIdleFetchAhead(loading || pending ? [] : windowsAhead(data.filter).map((f) => href(data.id, f)));
  const filterCodes = { empty: 'CH-5320', pickEmpty: 'CH-5321', pickCap: 'CH-5322', range: 'CH-5102', holes: 'CH-5323' };
  // A coach's Message opens the direct thread with this player (Messages' ?player= link), not the bare inbox.
  const messageHref = coach ? rebuiltHref(`/golf/dashboard/messages?player=${data.id}`) : null;
  // The board's Schedule 1:1: Calendar's editor with only this player invited (D-52).
  const planHref = coach ? rebuiltHref(`/golf/dashboard/calendar?new=1&with=${data.id}`) : null;
  // The player's CoachHelm reads, at the address Roster's links use (REC-C37): a coach reads a player's stats and insights together.
  const insightsHref = coach ? rebuiltHref(coachPlayerHref('deep-dive', data.id), 'coach') : null;

  const heroFigs: Array<[string, string, string, string?, ReactNode?]> = [
    [TERMS.scoringAvg.short, failed ? NO_DATA : formatFixed(w.avg), failed ? 'Didn’t load' : coach && data.teamAvg != null ? `Team ${formatAvg(data.teamAvg)}` : `${w.rounds} rounds`],
    [TERMS.handicap.long, formatHcp(data.handicap), 'Index'],
    // The change's line is always there (a window with no change leaves it empty, `hold`), so the figures, the tabs and the page below do not move between windows.
    [TERMS.strokesGained.long, failed || w.sgPerRound == null ? NO_DATA : formatSigned(w.sgPerRound), `Per round ${baseline.vs}`, failed ? undefined : changeInk(w.sgPerRound) || undefined, !failed && w.sgPerRound != null && (data.sgChange.delta != null || data.sgChange.context) ? <SgChangeChip change={data.sgChange} code="CH-5310" /> : <span aria-hidden="true" />],
    ['Rounds', failed ? NO_DATA : String(data.season.rounds), 'This season'],
  ];
  const pickTab = (t: Tab) => {
    if (t !== tab) {
      haptic('select');
      chTrail(`stats tab ${t}`);
    }
    setTab(t);
  };
  const tabs: Array<[Tab, string, number?]> = [
    ['overview', 'Overview'],
    ['game', 'Game detail'],
    ['rounds', 'Rounds', failed ? undefined : data.rounds.length],
    ['dev', 'Development'],
  ];
  const tabKeys = tabListKeys(
    tabs.map(([t]) => t),
    tab,
    pickTab,
    (t) => `tab-${t}`,
  );
  // The underline slides from the tab it left on the compositor (lib/slide-plate.ts), not Motion's layoutId.
  const tabsRef = useRef<HTMLDivElement>(null);
  useSlidePlate(tabsRef, '[aria-selected="true"] > .ch-tab-t__bar', phone ? null : tab, { reduced, tween: 'base' });

  const sheet = coach && coachId && <FocusAreaSheet key={data.id} open={focusOpen} onClose={() => setFocusOpen(false)} playerId={data.id} coachId={coachId} first={first} />;

  // CH-5903: the figures on screen are dimmed until the new ones land; this says which ones they are.
  const updating = <UpdatingNote from={data.filter} to={loading} code="CH-5903" />;
  if (phone)
    return (
      <main className="ch-st is-phone" aria-busy={pending} data-ch-busy={busy} data-ch-code={pending ? 'CH-5402' : undefined}>
        <StatsPlayerPhoneShs
          data={data}
          initialTab={initialTab}
          initialArea={initialArea}
          reads={reads}
          playerHref={plainHref(data.id, data.filter)}
          messageHref={messageHref}
          windowShown={rangeOf(loading ?? data.filter)}
          spanShown={(loading ?? data.filter).span ?? 'season'}
          onFilter={changeFilter}
          back={{ label: back?.label ?? 'Team', onBack: backToList }}
          onAddFocus={coach && coachId ? () => setFocusOpen(true) : null}
          onRetry={() => router.refresh()}
          updating={updating}
        />
        {sheet}
      </main>
    );

  // The desktop page (stats-home, "Desktop"): the phone's own cards as a bento on a flat canvas, the chosen area's drill beside them.
  // One head, no figure in it: every number lives in its card, once. `is-desk`: the server renders desktop; at phone width it stays
  // hidden until the phone view takes over at hydration.
  if (!printing && layout === 'bento')
    return (
      <>
        <main className="ch-st is-desk ch-st--shs" aria-busy={pending} data-ch-busy={busy} data-ch-code={pending ? 'CH-5402' : undefined} data-canopy="">
          <header className="ch-shs-dhead" data-canopy-head="tight">
            {coach && (
              <div className="ch-st-back">
                <Button data-ctl="CTL-P005-024" size="sm" variant="ghost" leftIcon={ChevronLeft} href={back?.href ?? href(null, data.filter)}>
                  {back?.label ?? 'Team stats'}
                </Button>
                {data.nav && (
                  <div className="ch-st-back__nav">
                    <IconButton data-ctl="CTL-P005-025" icon={ChevronLeft} size="sm" label="Previous player" href={href(data.nav.prev, data.filter)} scroll={false} />
                    <span className="ch-num">
                      {data.nav.index} of {data.nav.total}
                    </span>
                    <IconButton data-ctl="CTL-P005-026" icon={ChevronRight} size="sm" label="Next player" href={href(data.nav.next, data.filter)} scroll={false} />
                  </div>
                )}
              </div>
            )}
            <div className="ch-shs-dhead__row">
              <Avatar name={data.name} id={data.id} size="lg" />
              <div className="ch-shs-dhead__id">
                <h1 className="ch-display">{coach ? data.name : 'My stats'}</h1>
                {/* A no-break space ahead of each dot: a wrapped line never starts with a dot. */}
                <p>{[coach ? null : data.name, data.classYear, data.gradYear ? `Class of ${data.gradYear}` : null, data.hometown].filter(Boolean).join('\u00a0· ')}</p>
              </div>
              {coach && (
                <div className="ch-shs-dhead__act">
                  {messageHref && (
                    <Button data-ctl="CTL-P005-027" leftIcon={MessageSquare} href={messageHref}>
                      Message
                    </Button>
                  )}
                  {planHref && (
                    <Button data-ctl="CTL-P005-028" leftIcon={CalendarPlus} href={planHref}>
                      Schedule 1:1
                    </Button>
                  )}
                  {insightsHref && (
                    <Button data-ctl="CTL-P005-029" leftIcon={Sparkles} href={insightsHref}>
                      CoachHelm
                    </Button>
                  )}
                </div>
              )}
            </div>
          </header>
          <StatsPlayerPhoneShs
            desk
            data={data}
            initialTab={initialTab}
            initialArea={initialArea}
            reads={reads}
            playerHref={plainHref(data.id, data.filter)}
            messageHref={messageHref}
            windowShown={rangeOf(loading ?? data.filter)}
            spanShown={(loading ?? data.filter).span ?? 'season'}
            onFilter={changeFilter}
            onAddFocus={coach && coachId ? () => setFocusOpen(true) : null}
            onRetry={() => router.refresh()}
            updating={updating}
          />
        </main>
        {sheet}
      </>
    );

  // The tabbed page from here: what paper prints (PrintHead, the Rounds table, Game detail), which a bento is not.
  return (
    <>
      <main className="ch-st is-desk" aria-busy={pending} data-ch-busy={busy} data-ch-code={pending ? 'CH-5402' : undefined} data-canopy="">
        <PrintHead subject={`${data.name} · Player stats`} />
        {coach && (
          <div className="ch-st-back">
            <Button data-ctl="CTL-P005-030" size="sm" variant="ghost" leftIcon={ChevronLeft} href={back?.href ?? href(null, data.filter)}>
              {back?.label ?? 'Team stats'}
            </Button>
            {data.nav && (
              <div className="ch-st-back__nav">
                <IconButton data-ctl="CTL-P005-031" icon={ChevronLeft} size="sm" label="Previous player" href={href(data.nav.prev, data.filter)} scroll={false} />
                <span className="ch-num">
                  {data.nav.index} of {data.nav.total}
                </span>
                <IconButton data-ctl="CTL-P005-032" icon={ChevronRight} size="sm" label="Next player" href={href(data.nav.next, data.filter)} scroll={false} />
              </div>
            )}
          </div>
        )}

        <section className="ch-pf-hero" aria-label={data.name} data-canopy-head="tight">
          <span className="ch-pf-hero__av">
            <Avatar name={data.name} id={data.id} size={84} />
          </span>
          <div className="ch-pf-hero__id">
            <div className="ch-pf-hero__tags">
              <span className={`ch-pf-tag is-${data.status}`}>
                <i aria-hidden="true" />
                {data.status === 'active' ? 'Active' : 'Inactive'}
              </span>
            </div>
            <h1 className="ch-display">{coach ? data.name : 'Your stats'}</h1>
            {/* A no-break space ahead of each dot: a wrapped line never starts with "· Charlotte, NC". */}
            <p>{[coach ? null : data.name, data.classYear, data.gradYear ? `Class of ${data.gradYear}` : null, data.hometown].filter(Boolean).join('\u00a0· ')}</p>
            {coach && (messageHref || planHref || insightsHref || coachId) && (
              <div className="ch-pf-hero__act">
                {messageHref && (
                  <Button data-ctl="CTL-P005-033" leftIcon={MessageSquare} href={messageHref}>
                    Message
                  </Button>
                )}
                {planHref && (
                  <Button data-ctl="CTL-P005-034" leftIcon={CalendarPlus} href={planHref}>
                    Schedule 1:1
                  </Button>
                )}
                {insightsHref && (
                  <Button data-ctl="CTL-P005-035" leftIcon={Sparkles} href={insightsHref}>
                    CoachHelm
                  </Button>
                )}
                {coachId && (
                  <Button data-ctl="CTL-P005-036" variant="primary" leftIcon={Target} onClick={() => setFocusOpen(true)}>
                    Add focus area
                  </Button>
                )}
              </div>
            )}
          </div>
          <dl className="ch-pf-hero__figs">
            {heroFigs.map(([l, v, s, cls, chip]) => (
              <div key={l}>
                <dt>
                  <StatTerm label={l} />
                </dt>
                <dd className={`ch-num${cls ? ` ${cls}` : ''}`}>{v}</dd>
                <dd className="ch-pf-hero__sub">{s}</dd>
                {chip && <dd className="ch-pf-hero__chg">{chip}</dd>}
              </div>
            ))}
          </dl>
        </section>

        <div className="ch-pf-tabs">
          <div ref={tabsRef} className="ch-tabs" role="tablist" aria-label="Profile sections">
            {tabs.map(([t, l, n]) => (
              <button data-ctl="CTL-P005-037"
                key={t}
                type="button"
                role="tab"
                id={`tab-${t}`}
                aria-selected={tab === t}
                aria-controls={t === shownTab ? `panel-${t}` : undefined}
                tabIndex={tab === t ? 0 : -1}
                className="ch-tab-t"
                onClick={() => pickTab(t)}
                onKeyDown={tabKeys}
              >
                {l}
                {n != null && <span className="ch-tab-t__n ch-num">{n}</span>}
                {tab === t && <span className="ch-tab-t__bar" aria-hidden="true" />}
              </button>
            ))}
          </div>
          {/* The switch moves on the tap: the window being loaded, not the one whose figures are still showing (F-55). */}
          <WindowSwitch value={rangeOf(loading ?? data.filter)} span={(loading ?? data.filter).span ?? 'season'} onScope={(v) => changeFilter(withPick(data.filter, v))} custom={hasRange(data.filter)} />
        </div>

        {showFilter && <StatsFilter filter={data.filter} options={data.filterOptions} count={w.rounds} onChange={changeFilter} codes={filterCodes} />}

        {!filtered && w.rounds === 0 && !data.roundsError && <NineHint code="CH-5324" filter={data.filter} options={data.filterOptions} who={coach ? `${data.firstName} has` : 'You have'} />}
        {early && (
          <div className="ch-pf-early" role="note" data-ch-code="CH-5305">
            <Icon icon={Info} size={15} />
            Early read. {first} has {countWords(w.rounds, w.effRounds)} in this window, so averages and trends will move a lot. Strokes gained shows once there are three.
          </div>
        )}
        {noShots && (
          <div className="ch-pf-early" role="note" data-ch-code="CH-5308">
            <Icon icon={Info} size={15} />
            Strokes gained needs three rounds posted with shots. {first} has {shotsWords(w.sgRounds, w.rounds, w.effSgRounds)} in this window, so strokes gained shows a dash until there are three.
          </div>
        )}
        {data.roundsError && (
          <InlineNotice code="CH-5201" title="Rounds didn’t load." body={FAILURE_COPY.page} onRetry={() => router.refresh()} />
        )}

        {/* Row 70: what changed, in words, before the tabs' figures; the same on every tab. */}
        {!emptyFilter && !failed && (
          <SectionBoundary surface="stats.player.insight" label="What changed" code="CH-5204">
            <PlayerInsight data={data} />
          </SectionBoundary>
        )}

        {/* The tab's panel swaps (CH-5603) behind the underline that already moved (CH-5601). */}
        <Swap swapKey={shownTab}>
          <div role="tabpanel" id={`panel-${shownTab}`} aria-labelledby={`tab-${shownTab}`} className="ch-st-panel">
            {emptyFilter && shownTab !== 'dev' && <FilterEmpty code={filterCodes.empty} onClear={() => changeFilter(clearFilters(data.filter))} />}

            {shownTab === 'overview' && !emptyFilter && !failed && (
              <SectionBoundary surface="stats.player.overview" label="The overview" code="CH-5204">
                {data.cacheError && <InlineNotice code="CH-5213" title={CACHE_ERROR.title} body={CACHE_ERROR.body} onRetry={() => router.refresh()} />}
                <Overview data={data} coach={coach} onOpenLeg={openLeg} />
              </SectionBoundary>
            )}

            {shownTab === 'game' && !emptyFilter && !failed && (
              <SectionBoundary surface="stats.player.game" label="Game detail" code="CH-5205">
                {data.statsError ? (
                  <InlineNotice
                    code="CH-5202"
                    title="Shot-level detail didn’t load."
                    body="Scores and rounds above are correct. Try again."
                    onRetry={() => router.refresh()}
                  />
                ) : data.stats && data.stats.roundsPlayed > 0 ? (
                  <GameDetail s={data.stats} x={data.extra} bench={data.bench} tour={data.tour} first={coach ? first : 'You'} rounds={w.rounds} window={data.window} basis={basisWords(data.filter)} holes={data.filter.holes} puttBands={data.puttBands} reads={reads} onRetry={() => router.refresh()} />
                ) : (
                  <div className="ch-st-card">
                    <EmptyState code="CH-5301" title="No shot-by-shot rounds in this window." body="Game detail fills in from rounds posted hole by hole with shots. Totals-only rounds still count toward scoring." />
                  </div>
                )}
              </SectionBoundary>
            )}

            {shownTab === 'rounds' && !emptyFilter && !failed && (
              <SectionBoundary surface="stats.player.rounds" label="The rounds table" code="CH-5206">
                <Zones>
                  {data.rounds.length > 0 && <RoundsExtra zones x={data.extra} filter={data.filter} share={{ viewer: data.viewer, name: data.name, coach: data.attestingCoach }} />}
                  <Zone
                    wide
                    title="Round by round"
                    def={
                      <>
                        Every counted {HOLES_ADJ[data.filter.holes]} round, newest first, with strokes gained {sgBaseline(data.tour).vs} split by the shots it counts.
                      </>
                    }
                  >
                    <RoundsTable rounds={data.rounds} role={coach ? 'coach' : 'player'} tour={data.tour} holes={data.filter.holes} />
                  </Zone>
                </Zones>
              </SectionBoundary>
            )}

            {shownTab === 'dev' && (
              <SectionBoundary surface="stats.player.development" label="Development" code="CH-5207">
                <Development data={data} coach={coach} first={first} onAdd={coach && coachId ? () => setFocusOpen(true) : null} />
              </SectionBoundary>
            )}
          </div>
        </Swap>

        {sheet}
      </main>
      {updating}
    </>
  );
}

/*
 * Each tab's content is its own component, so its SectionBoundary contains
 * everything the tab computes: a crash stays inside the tab.
 */

/** Memoised: the seven zones are the page's heaviest read, and the tab's own state (the focus sheet, a transition) must not recompute them. */
const Overview = memo(function Overview({ data, coach, onOpenLeg }: { data: ChPlayerProfile; coach: boolean; onOpenLeg: (label: string) => void; }) {
  const first = data.firstName;
  const trendRounds = [...data.rounds].reverse().slice(-10).map((r) => ({ label: r.date, course: r.course, score: per18(r.score, r.holes), toPar: r.toPar == null ? null : per18(r.toPar, r.holes), holes: r.holes }));
  // Seven zones, one per stat area; the last holds the scoring-form ribbon. Every figure is read from the profile (see OverviewZones).
  return (
    <OverviewZones
      data={data}
      coach={coach}
      onOpenLeg={onOpenLeg}
      ribbon={
        <PlayerStage
          rounds={trendRounds.map((r) => ({ label: r.label, course: r.course, score: r.score, toPar: r.toPar, holes: r.holes }))}
          first={first}
          coach={coach}
          teamAvg={data.teamAvg}
          teamError={data.teamError}
          meta={`Last ${trendRounds.length} ${HOLES_ADJ[data.filter.holes]} ${pluralWord(trendRounds.length, 'round')}${trendRounds.some((r) => r.holes === 9) ? ' · 9-hole scores doubled' : ''}`}
          note={trendRounds.length ? formNote(first, trendRounds.map((r) => r.score)) : undefined}
        />
      }
    />
  );
});

function RoundsTable({ rounds, role, tour, holes }: { rounds: ChPlayerProfile['rounds']; role: 'coach' | 'player'; tour: ChPlayerProfile['tour']; holes: ChHoles }) {
  const baseline = sgBaseline(tour);
  return (
    <div role="group" className="ch-zt" aria-label={`Rounds: counted ${HOLES_ADJ[holes]} rounds, newest first, strokes gained ${baseline.vs}`}>
      {rounds.length === 0 ? (
        <EmptyState code="CH-5302" kind="filtered" compact title="No rounds in this window." body="Try This season to see every round posted since August." />
      ) : (
        <ScrollRegion label="Rounds, scrolls sideways" className="ch-tbl">
          <div role="table" aria-label="Rounds">
            <div className="ch-tr ch-tr--h" role="row">
              <span role="columnheader">Course</span>
              <span role="columnheader">Date</span>
              <span role="columnheader" className="r">Score</span>
              <span role="columnheader" className="r">To par</span>
              <span role="columnheader" className="r ch-tr__x"><Abbr k="GIR" /></span>
              <span role="columnheader" className="r ch-tr__x">Putts</span>
              <span role="columnheader" className="r">SG total</span>
              {LEGS_LIST.map((l) => (
                <span key={l} role="columnheader" className="r">
                  SG {l.toLowerCase()}
                </span>
              ))}
            </div>
            {rounds.map((r) => (
              <div key={r.id} className="ch-tr" role="row">
                <span role="cell" className="ch-tr__course">
                  {/* CH-5808: a round opens its review where the review is rebuilt for this viewer. */}
                  {(() => {
                    const href = rebuiltHref(`/golf/dashboard/rounds/${r.id}`, role);
                    return href ? (
                      <Link data-ctl="CTL-P005-038" href={href} className="ch-tr__link ch-tr__name" title={r.course} aria-label={`${r.course}, ${r.date}: open the round`}>
                        {r.course}
                      </Link>
                    ) : (
                      <span className="ch-tr__name" title={r.course}>
                        {r.course}
                      </span>
                    );
                  })()}
                  {r.holes === 9 && <em className="ch-gx-type">9 holes</em>}
                  {r.type && <em className={`ch-gx-type is-${r.type}`}>{ROUND_TYPE[r.type]}</em>}
                </span>
                <span role="cell" className="ch-n2">{r.date}</span>
                <span role="cell" className="r ch-num ch-n">{r.score}</span>
                <span role="cell" className={'r ch-num ch-topar' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')}>{formatToPar(r.toPar)}</span>
                <span role="cell" className="r ch-num ch-n2 ch-tr__x">{r.gir ?? <NoData />}</span>
                <span role="cell" className="r ch-num ch-n2 ch-tr__x">{r.putts ?? <NoData />}</span>
                <span role="cell" className={'r ch-num ch-n2 ' + changeInk(r.sg)}>{formatSigned(r.sg)}</span>
                {r.sgLegs.map((v, i) => (
                  <span key={i} role="cell" className={'r ch-num ch-n2 ' + changeInk(v)}>
                    {formatSigned(v)}
                  </span>
                ))}
              </div>
            ))}
          </div>
        </ScrollRegion>
      )}
    </div>
  );
}

/** One focus area or goal as a track from where it started to its target, the player's current value marked on it. */
function DevTrack({ title, state, line, baseline, current, target, metric, done = false, extra, loop }: { title: string; state?: string | null; line: string; baseline: number | null; current: number | null; target: number | null; metric: string | null; done?: boolean; extra?: ReactNode; loop?: ChFocusLoop }) {
  const progress = progressOf(baseline, current, target);
  return (
    <li className={'ch-dv' + (done ? ' is-done' : '')}>
      <div className="ch-dv__top">
        <div>
          <b>{title}</b>
          <span>{state ?? line}</span>
          {extra}
        </div>
        <em className="ch-num">{done ? 'Achieved' : progress == null ? <NoData /> : `${progress}% of the way`}</em>
      </div>
      {progress != null && (
        <div className="ch-dv__rail" role="img" aria-label={`${title}: ${devValue(baseline, metric)} to start, ${devValue(current, metric)} now, ${devValue(target, metric)} target, ${progress} percent of the way`}>
          <i className="ch-dv__done" style={{ '--ch-dv-p': progress / 100 } as CSSProperties} />
          <i className="ch-dv__dot" style={{ '--ch-dv-p': progress / 100 } as CSSProperties} />
          <b className="ch-dv__now ch-num" style={{ left: `${Math.min(88, Math.max(12, progress))}%` }}>{devValue(current, metric)} now</b>
          <span className="ch-dv__end is-start">
            <b className="ch-num">{devValue(baseline, metric)}</b>Started
          </span>
          <span className="ch-dv__end is-target">
            <b className="ch-num">{devValue(target, metric)}</b>Target
          </span>
          <i className="ch-dv__flag" />
        </div>
      )}
      <FocusLoop loop={loop} />
    </li>
  );
}

function Development({ data, coach, first, onAdd }: { data: ChPlayerProfile; coach: boolean; first: string; onAdd: (() => void) | null }) {
  const router = useRouter();
  const active = data.focusAreas.filter((f) => f.status === 'active').length;
  const waiting = data.focusAreas.filter((f) => f.status === 'proposed').length;
  return (
    <>
      {data.devError && <InlineNotice code="CH-5203" title="Some development items didn’t load." body="Try again." onRetry={() => router.refresh()} />}
      <Zones>
        <Zone
          title="Focus areas"
          def={<>What {coach ? `${first} and the coach are` : 'you and your coach are'} working on. Each is measured by the same stat the other tabs show, so progress here is that number moving there.</>}
          read={
            <>
              <Big value={String(active)} />
              <div className="ch-znlines">
                <span>
                  <b>active</b>
                  {waiting > 0 && ` · ${waiting} waiting on ${coach ? first : 'you'}`}
                </span>
                {onAdd && (
                  <Button data-ctl="CTL-P005-039" size="sm" leftIcon={Plus} onClick={onAdd}>
                    Add focus area
                  </Button>
                )}
              </div>
            </>
          }
        >
          {data.focusAreas.length === 0 ? (
            <EmptyState code="CH-5303" compact title="No focus areas yet." body={coach ? 'Add one from a weak leg in Game detail.' : 'Your coach adds focus areas; they show here.'} />
          ) : (
            <ul className="ch-dvl" aria-label="Focus areas">
              {data.focusAreas.map((f) => (
                <DevTrack
                  key={f.id}
                  title={devTitle(f.title)}
                  state={f.status === 'proposed' ? 'Proposed, waiting to be accepted' : f.status === 'completed' ? 'Finished' : null}
                  line={devProgress(f)}
                  baseline={f.baseline}
                  current={f.current}
                  target={f.target}
                  metric={devMetric(f.title, f.metric)}
                  extra={!coach && f.status === 'proposed' ? <ProposalAnswer id={f.id} title={f.title} /> : undefined}
                  loop={f.loop}
                />
              ))}
            </ul>
          )}
        </Zone>
        <Zone
          title="Goals"
          def={<>Results {coach ? first : 'you'} {coach ? 'is' : 'are'} chasing this season, set by the player and the coach.</>}
          read={
            <>
              <Big value={String(data.goals.length)} />
              <div className="ch-znlines">
                <span>
                  <b>this season</b>
                </span>
                {!coach && <GoalSetButton data-ctl="CTL-P005-040" />}
              </div>
            </>
          }
        >
          {!coach && <GoalSuggestions items={data.goalSuggestions} error={data.goalSuggestionsError} />}
          {data.goals.length === 0 ? (
            <EmptyState code="CH-5304" compact title="No goals set." body={coach ? `${first} has no goals yet.` : 'Goals you and your coach set show here.'} />
          ) : (
            <ul className="ch-dvl" aria-label="Goals">
              {data.goals.map((g) => {
                const done = g.state === 'achieved' || g.state === 'completed';
                return (
                  <DevTrack
                    key={g.id}
                    title={devTitle(g.title)}
                    line={goalLine(g)}
                    state={null}
                    baseline={g.baseline}
                    current={g.current}
                    target={g.target}
                    metric={devMetric(g.title, g.metric)}
                    done={done}
                    extra={<GoalStatus id={g.id} title={devTitle(g.title)} state={g.state} coach={coach} />}
                  />
                );
              })}
            </ul>
          )}
        </Zone>
      </Zones>
    </>
  );
}

const AREAS = [
  { value: 'driving', label: 'Driving' },
  { value: 'approach', label: 'Approach' },
  { value: 'short_game', label: 'Short game' },
  { value: 'putting', label: 'Putting' },
  { value: 'mental_game', label: 'Mental' },
] as const;
type Area = (typeof AREAS)[number]['value'];

function FocusAreaSheet({ open, onClose, playerId, coachId, first }: { open: boolean; onClose: () => void; playerId: string; coachId: string; first: string }) {
  const router = useRouter();
  const [area, setArea] = useState<Area>('approach');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  // Opened again, the draft is still there and says nothing about a field nobody has left yet.
  useEffect(() => {
    if (open) setTouched(false);
  }, [open]);
  const invalid = title.trim().length < 3;
  const save = useAction(
    'stats.addFocusArea',
    () =>
      createFocusArea({
        player_id: playerId,
        coach_id: coachId,
        area_type: area,
        title: title.trim(),
        description: note.trim() || null,
        target_metric: null,
        current_value: null,
        target_value: null,
        status: 'proposed',
      }),
    {
      done: `Focus area proposed to ${first}. It starts when ${first} accepts.`,
      failed: `Couldn’t add the focus area for ${first}`,
      hint: 'Your text is still here. Try again.',
      code: 'CH-5001',
    },
  );
  const submit = async (e?: FormEvent) => {
    e?.preventDefault();
    setTouched(true);
    if (invalid) {
      document.getElementById('fa-title')?.focus();
      return;
    }
    const res = await save.run();
    if (res.success) {
      setTitle('');
      setNote('');
      setTouched(false);
      onClose();
      router.refresh();
    }
  };
  // CH-5602: the shared Modal's entrance: on desktop the sheet rises 6px and fades in from 98% (base), on the phone it
  // rises from the bottom edge (base) and drags down to close (CH-1611). Instant with reduced motion or Animations off.
  return (
    <Modal
      head="large"
      busy={save.pending}
      open={open}
      onClose={onClose}
      icon={Target}
      title={`Add a focus area for ${first}`}
      description={`${first} sees it as proposed and accepts it to start the improvement window.`}
      footer={
        <>
          <Button data-ctl="CTL-P005-041" variant="ghost" onClick={onClose} disabled={save.pending}>
            Cancel
          </Button>
          <Button data-ctl="CTL-P005-042" variant="primary" busy={save.pending} feel={null} onClick={() => void submit()}>
            {save.pending ? <span data-ch-code="CH-5401">Adding…</span> : 'Propose focus area'}
          </Button>
        </>
      }
    >
      <form className="ch-rs-inv" onSubmit={submit} noValidate>
        <div className="ch-field">
          <span className="ch-field__label">Area</span>
          <Segmented<Area> size="sm" label="Area" value={area} onChange={setArea} options={AREAS} />
        </div>
        <div className="ch-field">
          <label className="ch-field__label" htmlFor="fa-title">
            What to work on
          </label>
          {/* Return proposes it (52001), so the key reads Done rather than moving to the note. */}
          <Input
            kind="text"
            enterKeyHint="done"
            id="fa-title"
            className="ch-input"
            value={title}
            maxLength={120}
            placeholder="Approach from 125 to 150 yards"
            aria-invalid={touched && invalid}
            aria-describedby="fa-title-help"
            onChange={(e) => setTitle(e.target.value)}
            onBlur={() => setTouched(true)}
          />
          <span id="fa-title-help" className={'ch-field__help' + (touched && invalid ? ' is-error' : '')} data-ch-code={touched && invalid ? 'CH-5101' : undefined}>
            {touched && invalid ? 'Give it a short name, at least three characters.' : 'A short name the player will recognise.'}
          </span>
        </div>
        <label className="ch-field" htmlFor="fa-note">
          <span className="ch-field__label">Note for {first} (optional)</span>
          <Textarea kind="notes" id="fa-note" className="ch-textarea" rows={3} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
      </form>
    </Modal>
  );
}
