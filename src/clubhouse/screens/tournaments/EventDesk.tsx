'use client';

import { ArrowRight, BadgeCheck, Flag, GitCompare, Lightbulb, Link2, ListChecks, ListOrdered, LockOpen, Pencil, Radio, Table2, Upload, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useMemo, useRef, useState } from 'react';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import type { MenuItem } from '../../ui/Menu';
import { FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { Segmented } from '../../ui/Segmented';
import { EmptyState } from '../../ui/States';
import { TrustChip } from '../../ui/TrustChip';
import { useHScroll, useKeepInView } from '../../ui/use-hscroll';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { useRefresh } from '../../lib/use-refresh';
import { deskRows, roundSets, type DeskRow, type HoleCardRow } from './desk-model';
import { CourseCard, DaysCard, FieldCard, HolesCard, LineupCard, RoundsCard, RunIn, daysToGo } from './DeskWidgets';
import { EvidenceDrawer, type DeskEvidence } from './EvidenceDrawer';
import { closeLabel, countLabel, countsEachRound, formatToPar, holesLabel, playLabel, roundToStart, startLabel, teamFigure, tourDayTime, tourRange, tourRangeYear } from './format';
import { HoleEntry } from './HoleEntry';
import { HoleGrid } from './HoleGrid';
import { ImportResults } from './ImportResults';
import { FieldSheet, useOfficial } from './round-actions';
import { Review } from './Review';
import { OfficialResults, ToPar, TourCard, TourChip, TourCrumb, TourFailed, tourGate, TourHead, TourLoading, TourMain, TourPhoneTop, TourState, useTourPhone } from './parts';
import { TourBars } from './TourBars';
import { useTourPaths, type ChTourPaths } from './paths';
import { printScope } from './compare/scope';
import { LiveStamp, useLiveRefresh } from './live-refresh';
import { useSheet } from './use-sheet';
import { TripSection } from './trip-row';
import { WhoCounted } from './WhoCounted';
import { DeskTrackMenu } from './track-actions';
import { resultsCount, resultsCsv } from './export';
import { ExportButton } from '../../ui/ExportButton';
import { isoDay } from '../../lib/dates';
import type { ChTourDeskData, ChTourDeskSearch, ChTourDeskTab, ChTourEvent, ChTourFinding, ChTourPlayerRound, EventDeskProps } from './types';
import '../../styles/tournaments-desk.css';

const TITLE_ID = 'ch-tour-desk-title';
const TAB_LABEL: Record<ChTourDeskTab, string> = { overview: 'Overview', live: 'Live', counted: 'Who counted', holes: 'Holes', compare: 'Compare', review: 'Review' };

/**
 * The event desk (board `EventDesk`; phone `MEvent`): one event's head with its result, then Overview (who counted and
 * where the event turned), Who counted for one round or everyone, Holes, Compare and Review. The tab, the round and the
 * views are the URL's (`search`), kept in step as they change. Emphasis follows the week (`event.mood`): the one primary
 * action is the next thing to do (build the lineup, follow live, compare, open the review).
 */
export function EventDesk({ data, search, load, phone: forced }: EventDeskProps) {
  const phone = useTourPhone(forced);
  const e = data.event;
  return tourGate(load, {
    loading: () => <DeskLoading phone={phone} />,
    failed: () => <TourFailed view="desk" phone={phone} id={TITLE_ID} eyebrow={e.short} title={e.name} className="ch-tour-desk" />,
    ready: () => <DeskReady data={data} search={search} phone={phone} />,
  });
}

function DeskLoading({ phone }: { phone: boolean }) {
  return (
    <TourLoading view="desk" phone={phone} title="Event" className="ch-tour-desk">
      <TourBars view="desk" phone={phone} />
    </TourLoading>
  );
}

/** The comparison with both sides set: this event against another, every round of each. */
function againstHref(base: string, a: string, b: string): string {
  const side = (id: string) => printScope({ subject: { kind: 'team' }, context: { kind: 'event', id, rounds: null }, period: { kind: 'season' }, refine: [] });
  return `${base}${base.includes('?') ? '&' : '?'}${new URLSearchParams({ a: side(a), b: side(b) })}`;
}

/** The URL for a desk state: the tab through the paths, the rest as the desk's own query. */
function deskHref(paths: ChTourPaths, id: string, s: { tab: ChTourDeskTab; round: 'all' | number; view: 'team' | 'players'; holes: ChTourDeskSearch['holes'] }): string {
  const base = paths.desk(id, s.tab);
  const q = new URLSearchParams();
  if (s.round !== 'all') q.set('round', String(s.round));
  if (s.view !== 'team') q.set('view', s.view);
  if (s.holes !== 'to-par') q.set('holes', s.holes);
  const rest = q.toString();
  return rest ? `${base}${base.includes('?') ? '&' : '?'}${rest}` : base;
}

function DeskReady({ data, search, phone }: { data: ChTourDeskData; search: ChTourDeskSearch; phone: boolean }) {
  const paths = useTourPaths();
  const router = useRouter();
  const { refresh, refreshing } = useRefresh();
  const e = data.event;
  const live = e.status === 'live';
  const hasScores = e.playerRounds.length > 0;

  // The URL's state, kept here so a press answers at once; it follows the URL when the URL changes under it.
  const key = `${search.tab}|${search.round}|${search.view}|${search.holes}`;
  const [seen, setSeen] = useState(key);
  const [state, setState] = useState<{ tab: ChTourDeskTab; round: 'all' | number; view: 'team' | 'players'; holes: ChTourDeskSearch['holes'] }>({ tab: search.tab, round: search.round, view: search.view, holes: search.holes });
  if (seen !== key) {
    setSeen(key);
    setState({ tab: search.tab, round: search.round, view: search.view, holes: search.holes });
  }
  const tabs: ChTourDeskTab[] = ['overview', ...(live ? (['live'] as const) : []), 'counted', 'holes', 'compare', 'review'];
  // Live opens the live page itself, so it is never the section on show: an old link to it lands on Overview.
  const tab = tabs.includes(state.tab) && state.tab !== 'live' ? state.tab : 'overview';
  // A tab's cards fade in when a tab is picked, never as the page lands: its loading cards stood in the same place.
  const [panel, setPanel] = useState({ tab, swapped: false });
  if (panel.tab !== tab) setPanel({ tab, swapped: true });
  const move = (next: Partial<typeof state>) => {
    const s = { ...state, ...next };
    setState(s);
    router.replace(deskHref(paths, e.id, s), { scroll: false });
  };
  // The sections' Segmented ticks its own press; the head's keys that open a section tick here.
  const pickTab = (t: ChTourDeskTab) => (t === 'live' ? router.push(paths.live(e.id)) : move({ tab: t }));
  const openTab = (t: ChTourDeskTab) => {
    if (t !== tab) haptic('select');
    pickTab(t);
  };

  const rows = useMemo(() => deskRows(e, data.players), [e, data.players]);
  const courses = e.courseIds.flatMap((id) => data.courses[id] ?? []);
  const tees = courses.length === 1 ? courses[0]?.tees : null;
  const [evidence, setEvidence] = useState<DeskEvidence | null>(null);
  // F-01: results come in from a file (Import results) or by hand for a whole round (Enter holes, desktop). Not once the
  // results are official, nor for a calendar entry not set up as a tournament.
  const [importing, setImporting] = useState(false);
  const [entering, setEntering] = useState(false);
  const field = useSheet<true>();
  // While a round is played the scores move under the page, so it re-reads itself as the live page does. It holds still while
  // a sheet is being filled in from what is on screen.
  const playing = e.show !== 'needs_closing' && e.rounds.some((r) => r.status === 'live' || r.status === 'suspended');
  const following = playing && !importing && !entering && !field.open;
  const behind = useLiveRefresh(following, data.now);
  // Cancelled as soon as the coach says so; the save waits on its Undo (DeskTrackMenu).
  const [cancelling, setCancelling] = useState(false);
  const cancelled = !!e.cancelled || cancelling;
  const canImport = !data.track?.official && e.trust !== 'official' && !e.legacy && !cancelled && e.rounds.length > 0;
  const canField = canImport && !data.errors.field;
  // What stands beside Who counted: our place (or the way to add the field), and the rounds once there are two to compare.
  const placed = !!e.finish || (canField && e.status === 'complete');
  const rounded = e.team.rounds.filter((r) => r.kind === 'complete').length > 1;
  const holes = <HolesCard event={e} ledger={data.holes} to={deskHref(paths, e.id, { ...state, tab: 'holes' })} wide={!placed && !rounded} />;
  const openScore = (row: DeskRow | null, pr: ChTourPlayerRound) => setEvidence(scoreEvidence(data, row, pr));
  const openHole = (r: HoleCardRow) => {
    const pr = e.playerRounds.find((p) => p.playerId === r.playerId && p.roundNumber === r.card.roundNumber);
    if (pr) openScore(rows.find((x) => x.entry.playerId === r.playerId) ?? null, pr);
  };
  const holesRound = state.round === 'all' ? (e.rounds[0]?.number ?? 1) : state.round;
  const holesCourse = data.courses[e.rounds.find((r) => r.number === holesRound)?.courseId ?? e.courseIds[0] ?? ''];
  const open = (t: ChTourDeskTab, round: number | null) => {
    haptic('select');
    move({ tab: t, ...(round != null ? { round } : {}) });
  };

  // F-02: the results as a spreadsheet, from Who counted's own section (the teams, then our players and their rounds).
  const exportKey = hasScores && !data.errors.rounds && (
    <ExportButton data-ctl="CTL-P016-009"
      file={() => resultsCsv(data, isoDay(new Date()))}
      done={(f) => `Results exported · ${resultsCount(f)}`}
      failed={`Couldn’t export ${e.short}’s results`}
      code="CH-16082"
      surface="tournaments.desk.export"
      icon={phone ? 'Export results' : undefined}
      variant="ghost"
      size="sm"
    />
  );
  const result = teamFigure(e);
  const covered = e.coverage.scorecards;
  const withShots = e.coverage.withShots;

  const primary = (() => {
    // Nothing to build, start or follow in a cancelled event: restoring it is in its menu.
    if (cancelled) return null;
    // Past its day and not final, the one action closes the round it left open (coach audit, 13 Nov 2026), never Follow live.
    if (e.show === 'needs_closing' && e.close) return { label: closeLabel(e.close), icon: Flag, href: paths.live(e.id, e.close.round) };
    // On the day, with the lineup out, the next thing is the round itself. The lineup stays a key beside it.
    const start = roundToStart(e);
    if (start) return { label: startLabel(start), icon: Radio, href: paths.live(e.id, start.round) };
    switch (e.mood) {
      case 'prep':
        return { label: e.lineup.status === 'none' ? 'Build lineup' : e.lineup.status === 'locked' ? 'Manage lineup' : 'Edit lineup', icon: Users, href: paths.lineup(e.id) };
      case 'live':
        return { label: 'Follow live', icon: Radio, href: paths.live(e.id) };
      default:
        return { label: 'Compare', icon: GitCompare, onClick: () => openTab('compare') };
    }
  })();
  // The lineup is a key of its own whenever the primary is something else: in the head on a desk, in the menu on a phone.
  const manageLineup = e.status !== 'complete' && !!primary && primary.href !== paths.lineup(e.id);
  // The host's own results page: in the head's keys on a desk, a quiet row under the title on a phone.
  const official = e.resultsUrl ? <OfficialResults data-ctl="CTL-P016-011" href={e.resultsUrl} /> : undefined;
  const settle = useOfficial(e);
  const settling = !e.legacy && !cancelled ? settle : null;
  // The head keeps what a coach reaches for at this point in the event; the rest is one press away in its menu, so a phone
  // reaches the scores first. Marking official stays a key on a desk while it is still to do.
  const more: MenuItem[] = [
    ...(phone && manageLineup ? [{ label: 'Manage lineup', icon: Users, href: paths.lineup(e.id) }] : []),
    ...(phone && !e.legacy ? [{ label: 'Edit event', icon: Pencil, href: paths.editEvent(e.id) }] : []),
    ...(!phone && canImport
      ? [
          { label: 'Import results', icon: Upload, onSelect: () => setImporting(true) },
          // T9: the other teams' totals and places by hand, when there is no results file.
          { label: e.field ? 'Edit the field' : 'Add the field', icon: ListOrdered, onSelect: () => field.show(true) },
        ]
      : []),
    ...(settling && (phone || settling.official) ? [settling.official ? { label: 'Reopen results', icon: LockOpen, onSelect: settling.run, disabled: settling.busy } : { label: 'Mark official', icon: BadgeCheck, onSelect: settling.run, disabled: settling.busy }] : []),
  ];
  const menu = <DeskTrackMenu tournamentId={e.id} name={e.name} track={data.track} extra={more} onHeld={setCancelling} />;
  const actions = (
    <div className="ch-tour-desk-side">
      {result && (
        <p className="ch-tour-desk-res" aria-label={`${e.short}: ${[result.total, formatToPar(result.toPar), result.through, result.place].filter(Boolean).join(', ')}`}>
          <b className="ch-num">{result.total}</b>
          <ToPar value={result.toPar} />
          {(result.through || result.place) && <em>{[result.through, result.place].filter(Boolean).join(' · ')}</em>}
        </p>
      )}
      <div className="ch-tour-head__a">
        {/* Link rounds from every event (coach audit, 13 Nov 2026), with this event's waiting rounds, 0 too. */}
        {data.links !== undefined && (
          <Button variant="ghost" data-ctl="CTL-P016-010" leftIcon={Link2} href={paths.links()}>
            {data.links == null ? 'Link rounds' : `Link rounds (${data.links})`}
          </Button>
        )}
        {!phone && official}
        {settling && !settling.official && !phone && (
          <Button variant="secondary" data-ctl="CTL-P016-156" busy={settling.busy} onClick={settling.run}>
            Mark official
          </Button>
        )}
        {manageLineup && !phone && (
          <Button data-ctl="CTL-P016-013" leftIcon={Users} href={paths.lineup(e.id)}>
            Manage lineup
          </Button>
        )}
        {/* The page the coach is on is where they notice a wrong date or course, so the form opens from here (TRN-C13). */}
        {!e.legacy && !phone && (
          <Button variant="ghost" data-ctl="CTL-P016-162" leftIcon={Pencil} href={paths.editEvent(e.id)}>
            Edit event
          </Button>
        )}
        {/* P-5 4.11.5: Cancel or Restore tournament, and Stop tracking. */}
        {!phone && menu}
        {!primary ? null : 'href' in primary ? (
          <Button data-ctl="CTL-P016-014" variant="primary" leftIcon={primary.icon} href={primary.href}>
            {primary.label}
          </Button>
        ) : (
          <Button data-ctl="CTL-P016-015" variant="primary" leftIcon={primary.icon} onClick={primary.onClick}>
            {primary.label}
          </Button>
        )}
        {phone && menu}
      </div>
      {settling?.sheet}
    </div>
  );

  // #2928: the head reads like a results page. The event's facts are one meta line ("54 holes · stroke play · 6 count 5")
  // with the one state chip at its end: the published state (Official, Suspended) once there is one, otherwise where the
  // event is, in the words every screen uses (Upcoming, Today, Live, Needs closing, Finished). Shot-data coverage lives on the Holes tab.
  const facts = [holesLabel(e), playLabel(e.format), countsEachRound(e.format) ? countLabel(e.format) : null].filter(Boolean).join(' · ');
  const settled = e.show !== 'needs_closing' && e.status !== 'live' && (e.trust === 'official' || e.trust === 'suspended');
  const meta = (
    <span className="ch-tour-desk-meta">
      <span className="ch-tour-desk-meta__l">{facts}</span>
      {settled ? <TrustChip state={e.trust} /> : <TourState show={e.show} cancelled={cancelled} />}
    </span>
  );
  const coverage =
    covered > 0 ? (
      <span className={'ch-tour-desk-cov' + (withShots < covered ? ' is-warn' : '')} data-ch-tour-cov="">
        {withShots} of {covered} scorecards with shot data
      </span>
    ) : null;

  return (
    <TourMain view="desk" phone={phone} labelledBy={TITLE_ID} className="ch-tour-desk">
      <TourPhoneTop phone={phone} title={e.short} back={{ label: 'Tournaments', href: paths.home() }} />
      <TourHead
        tightAlways
        id={TITLE_ID}
        phone={phone}
        // The phone bar carries Back (TourPhoneTop); a second crumb under it said the same thing twice.
        crumb={phone ? undefined : <TourCrumb data-ctl="CTL-P016-016" href={paths.home()} />}
        eyebrow={`${phone ? tourRange(e.startDate, e.endDate) : tourRangeYear(e.startDate, e.endDate)}${courses.map((c) => ` · ${c.name}`).join('')}${tees && !phone ? ` · ${tees}` : ''}`}
        title={e.name}
        line={meta}
        meta={
          live || (phone && official) ? (
            <div className="ch-tour-desk-under">
              {playing && <LiveStamp readAt={data.now} timezone={data.timezone} playing={following} behind={behind} />}
              {phone && official}
            </div>
          ) : undefined
        }
        actions={actions}
      />

      {data.errors.field && (
        <InlineNotice code="CH-16221" title="The field didn’t load" body="Where the team finished needs the field, so it is left out for now. Scores are unaffected. Try again." onRetry={refresh} retrying={refreshing} />
      )}

      <DeskTabs tabs={tabs} tab={tab} onPick={pickTab} reviewCount={data.review?.layers.length ?? 0} />

      <div role="tabpanel" id={`ch-tour-desk-panel-${tab}`} aria-labelledby={`ch-tour-desk-tab-${tab}`} className="ch-tour-desk-panel" data-swapped={panel.swapped || undefined}>
        {tab === 'overview' && (
          <>
            {hasScores || data.errors.rounds ? (
              <>
                <div className={'ch-tour-cols' + (placed || rounded ? ' is-two is-table' : '')}>
                  <div className="ch-tour-col">
                    <TourCard id="ch-tour-desk-who" icon={ListChecks} rank="lead" title="Who counted" note={hasScores ? `Lowest ${e.format.counting} whole-round scores each round make the team total` : undefined} actions={exportKey || undefined}>
                      {data.errors.rounds ? <RoundsFailed onRetry={refresh} retrying={refreshing} /> : <WhoCounted event={e} rows={rows} round="all" view="team" phone={phone} onOpen={openScore} />}
                    </TourCard>
                    {!phone && holes}
                  </div>
                  {(placed || rounded) && (
                    <div className="ch-tour-col">
                      <FieldCard event={e} onAdd={canField ? () => field.show(true) : undefined} />
                      <RoundsCard event={e} phone={phone} to={(n) => deskHref(paths, e.id, { ...state, tab: 'counted', round: n })} />
                    </div>
                  )}
                </div>
                {phone && holes}
                {data.findings.length > 0 && (
                  <TourCard id="ch-tour-desk-find" icon={Lightbulb} title="Where the event turned" note="Each finding opens its rounds">
                    <div className="ch-tour-desk-find">
                      {data.findings.map((f) => (
                        <FindingCard key={f.id} finding={f} onOpen={open} onEvidence={(ref) => setEvidence({ ref, card: null })} />
                      ))}
                    </div>
                  </TourCard>
                )}
                {data.travel ? <TripSection trip={data.travel} /> : data.errors.travel && <InlineNotice code="CH-16223" title="The trip didn’t load" body={FAILURE_COPY.shown} onRetry={refresh} retrying={refreshing} />}
              </>
            ) : (
              <>
              <RunIn event={cancelled ? { ...e, cancelled: true } : e} now={data.now} timezone={data.timezone} />
              <div className="ch-tour-cols is-two">
                <div className="ch-tour-col">
                  {!e.legacy && <LineupCard event={cancelled ? { ...e, cancelled: true } : e} players={data.players} timezone={data.timezone} />}
                  {data.travel ? <TripSection trip={data.travel} /> : data.errors.travel && <InlineNotice code="CH-16223" title="The trip didn’t load" body={FAILURE_COPY.shown} onRetry={refresh} retrying={refreshing} />}
                </div>
                <div className="ch-tour-col">
                  <DaysCard event={e} courses={data.courses} timezone={data.timezone} />
                  {courses.slice(0, 2).map((c) => (
                    <CourseCard key={c.id} course={c} />
                  ))}
                  {daysToGo(e, data.now, data.timezone) == null && (
                    <TourCard id="ch-tour-desk-who" icon={ListChecks} title="Who counted">
                      <NoScores event={e} timezone={data.timezone} onImport={canImport ? () => setImporting(true) : undefined} />
                    </TourCard>
                  )}
                </div>
              </div>
              </>
            )}
          </>
        )}
        {tab === 'counted' && (
          <TourCard id="ch-tour-desk-counted" icon={ListChecks} title="Who counted" note={hasScores ? `Lowest ${e.format.counting} whole-round scores each round make the team total` : undefined} actions={exportKey || undefined}>
            {data.errors.rounds ? (
              <RoundsFailed onRetry={refresh} retrying={refreshing} />
            ) : hasScores ? (
              <>
                <CountedTools event={e} round={state.round} view={state.view} phone={phone} onRound={(r) => move({ round: r })} onView={(v) => move({ view: v })} />
                <WhoCounted event={e} rows={rows} round={state.round} view={state.view} phone={phone} onOpen={openScore} />
              </>
            ) : (
              <NoScores event={e} timezone={data.timezone} onImport={canImport ? () => setImporting(true) : undefined} />
            )}
          </TourCard>
        )}
        {tab === 'holes' && (
          <TourCard
            id="ch-tour-desk-holes"
            icon={Flag}
            title="Hole analysis"
            note={
              holesCourse || coverage ? (
                <>
                  {holesCourse ? [holesCourse.name, holesCourse.tees, 'tap a hole for the scorecard'].filter(Boolean).join(' · ') : null}
                  {holesCourse && coverage ? ' · ' : null}
                  {coverage}
                </>
              ) : undefined
            }
            actions={
              canImport && !phone ? (
                <Button data-ctl="CTL-P016-018" size="sm" leftIcon={Table2} onClick={() => setEntering(true)}>
                  Enter holes
                </Button>
              ) : undefined
            }
          >
            <HoleGrid
              event={e}
              players={data.players}
              ledger={data.holes}
              failed={!!data.errors.holes}
              round={holesRound}
              onRound={(n) => move({ round: n })}
              mode={state.holes}
              onMode={(m) => move({ holes: m })}
              phone={phone}
              onOpen={openHole}
              onRetry={refresh}
              retrying={refreshing}
            />
          </TourCard>
        )}
        {tab === 'compare' && (
          <TourCard id="ch-tour-desk-compare" icon={GitCompare} title="Compare" note="Players and rounds side by side, with coverage shown">
            <p className="ch-tour-desk-line">
              Set {e.name} beside the season’s tournaments{data.previous ? `, or beside ${data.previous.name}, the team’s last event on this course` : ''}.
            </p>
            <div className="ch-tour-desk-links">
              <Button data-ctl="CTL-P016-019" variant="secondary" leftIcon={GitCompare} href={paths.compare(e.id)}>
                Compare {e.short}
              </Button>
              {data.previous && !data.previous.beforePool && (
                <Button data-ctl="CTL-P016-177" variant="secondary" leftIcon={GitCompare} href={againstHref(paths.compare(e.id), e.id, data.previous.eventId)}>
                  Compare with {data.previous.name}
                </Button>
              )}
              {data.previous && (
                <Button data-ctl="CTL-P016-020" leftIcon={ArrowRight} href={paths.desk(data.previous.eventId)}>
                  {data.previous.name}
                </Button>
              )}
            </div>
          </TourCard>
        )}
        {tab === 'review' && (
          <Review
            embedded
            phone={phone}
            data={{ now: data.now, event: e, players: data.players, review: data.review, findings: data.findings, errors: data.errors.review ? { review: true } : {} }}
          />
        )}
      </div>

      <EvidenceDrawer evidence={evidence} onClose={() => setEvidence(null)} />
      {canImport && <ImportResults open={importing} onClose={() => setImporting(false)} data={data} />}
      {field.value && <FieldSheet key={`field-${field.key}`} open={field.open} onClose={field.hide} event={e} />}
      {canImport && !phone && <HoleEntry open={entering} onClose={() => setEntering(false)} data={data} round={holesRound} />}
    </TourMain>
  );
}

/**
 * The sections: the one toggle in its tab-list form (DESIGN_LANGUAGE §9; #2918), each section a tab that controls its panel,
 * one Tab stop, the arrows (and Home, End) moving the choice. Six sections on a live event run past a phone's width, so on a
 * phone the well sits in a scroller that fades at the edge it hides and keeps the chosen tab whole (ui/use-hscroll.ts).
 */
function DeskTabs({ tabs, tab, onPick, reviewCount }: { tabs: readonly ChTourDeskTab[]; tab: ChTourDeskTab; onPick: (t: ChTourDeskTab) => void; reviewCount: number }) {
  const row = useRef<HTMLDivElement>(null);
  const edges = useHScroll<HTMLDivElement>(row);
  const reduced = useChReducedMotion();
  useKeepInView(row, '[aria-selected="true"]', tab, reduced);
  return (
    <div ref={edges} className="ch-hscroll ch-tour-desk-tabs ch-br-seg">
      <Segmented<ChTourDeskTab>
        label="Event sections"
        value={tab}
        onChange={onPick}
        panel={(t) => `ch-tour-desk-panel-${t}`}
        options={tabs.map((t) => ({
          value: t,
          id: `ch-tour-desk-tab-${t}`,
          label: (
            <>
              {TAB_LABEL[t]}
              {t === 'review' && reviewCount > 0 && (
                <span className="ch-tour-desk-tabs__n ch-num" aria-hidden="true">
                  {reviewCount}
                </span>
              )}
            </>
          ),
        }))}
      />
    </div>
  );
}

/** Who counted for one round or all, as the team or as a flat list of players. */
function CountedTools({ event, round, view, phone, onRound, onView }: { event: ChTourEvent; round: 'all' | number; view: 'team' | 'players'; phone: boolean; onRound: (r: 'all' | number) => void; onView: (v: 'team' | 'players') => void }) {
  const edges = useHScroll<HTMLDivElement>();
  return (
    <div className="ch-tour-desk-tools ch-br-seg">
      <div ref={edges} className="ch-hscroll ch-tour-desk-rounds">
        <Segmented<string>
          size="sm"
          label="Round"
          value={String(round)}
          onChange={(r) => onRound(r === 'all' ? 'all' : Number(r))}
          options={(['all', ...event.rounds.map((r) => r.number)] as const).map((r) => ({ value: String(r), label: r === 'all' ? 'All rounds' : phone ? `R${r}` : `Round ${r}` }))}
        />
      </div>
      <Segmented<'team' | 'players'> size="sm" label="Show" value={view} onChange={onView} options={[{ value: 'team', label: 'Team' }, { value: 'players', label: 'Players' }]} />
    </div>
  );
}

function RoundsFailed({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  return <InlineNotice code="CH-16222" title="The rounds didn’t load" body="Scores are saved; they just can’t be shown right now. Try again." onRetry={onRetry} retrying={retrying} />;
}

/** Nothing scored yet: the empty line, where the event stands, and (F-01) the way to bring the results in. */
function NoScores({ event: e, timezone, onImport }: { event: ChTourEvent; timezone: string; onImport?: () => void }) {
  const l = e.lineup;
  const state =
    l.status === 'none'
      ? 'No lineup yet.'
      : l.status === 'draft'
        ? `Draft lineup · ${e.format.kind === 'individual' ? plural(l.set, 'player') : `${l.set} of ${l.of} set`}${l.locksAt ? ` · locks ${tourDayTime(l.locksAt, timezone)}` : ''}.`
        : l.status === 'locked'
          ? 'The lineup is locked.'
          : `Lineup ${l.status}${l.seen ? ` · seen by ${l.seen.by} of ${l.seen.of}` : ''}.`;
  return (
    <EmptyState
      compact
      kind="first-run"
      code="CH-16320"
      title="No scores yet"
      body={`Scores show here as rounds are entered${onImport ? ', or import the results file' : ''}. ${state}${e.note ? ` ${e.note}.` : ''}`}
      action={
        onImport ? (
          <Button data-ctl="CTL-P016-024" leftIcon={Upload} onClick={onImport}>
            Import results
          </Button>
        ) : undefined
      }
    />
  );
}

/** A finding (board `tr-find__c`): a chip, the finding, what it rests on, and where to see it. */
function FindingCard({ finding: f, onOpen, onEvidence }: { finding: ChTourFinding; onOpen: (t: ChTourDeskTab, round: number | null) => void; onEvidence: (ref: NonNullable<ChTourFinding['evidence']>) => void }) {
  return (
    <article className="ch-tour-desk-fc">
      <TourChip tone={f.tone === 'gain' ? 'ok' : f.tone === 'loss' ? 'warn' : undefined}>{f.chip}</TourChip>
      <h3>{f.title}</h3>
      <p>{f.body}</p>
      <div className="ch-tour-desk-fc__a">
        <button data-ctl="CTL-P016-025" type="button" className="ch-tour-desk-link" onClick={() => onOpen(f.link.tab, f.round)}>
          {f.link.label}
          <Icon icon={ArrowRight} size={14} />
        </button>
        {f.evidence && (
          <button data-ctl="CTL-P016-026" type="button" className="ch-tour-desk-link" onClick={() => f.evidence && onEvidence(f.evidence)}>
            Show the rounds
          </button>
        )}
      </div>
    </article>
  );
}

/**
 * What a score is made of: the formula in words, the lineup scores the round had and which made the team's count, and
 * the card when the round has holes. Read off the round's own sets (nothing here recounts a round).
 */
function scoreEvidence(data: ChTourDeskData, row: DeskRow | null, pr: ChTourPlayerRound): DeskEvidence {
  const e = data.event;
  const name = row?.player?.name ?? data.players.find((p) => p.id === pr.playerId)?.name ?? 'Player';
  const round = e.rounds.find((r) => r.number === pr.roundNumber);
  const date = round?.date ?? e.startDate;
  const individual = pr.role === 'individual';
  const sets = roundSets(e, pr.roundNumber);
  const lineup = e.playerRounds.filter((p) => p.roundNumber === pr.roundNumber && p.role !== 'individual').sort((a, b) => (a.total ?? 999) - (b.total ?? 999));
  const nameOf = (id: string) => data.players.find((p) => p.id === id)?.name ?? 'Player';
  const course = data.courses[round?.courseId ?? e.courseIds[0] ?? ''];
  const card = data.holes?.cards.find((c) => c.playerId === pr.playerId && c.roundNumber === pr.roundNumber);
  return {
    ref: {
      title: `${name} · round ${pr.roundNumber}`,
      figure: pr.total == null ? null : `${pr.total} (${formatToPar(pr.toPar)})`,
      formula: round?.cancelled ? `Round ${pr.roundNumber} was cancelled, so its scores don’t count.` : individual ? 'An individual entry is shown with the field and is never part of the team score.' : `The team’s round is the lowest ${e.format.counting} of ${e.format.players} whole-round scores.`,
      denominator: individual ? 'Not in the team score' : `${lineup.length} lineup scores in round ${pr.roundNumber}`,
      rounds: individual
        ? [{ key: `${pr.playerId}-${pr.roundNumber}`, label: name, date, value: pr.total == null ? null : String(pr.total), included: false, reason: 'individual' as const }]
        : lineup.map((p) => ({
            key: `${p.playerId}-${p.roundNumber}`,
            label: nameOf(p.playerId),
            date,
            value: p.total == null ? null : String(p.total),
            included: p.count === 'counted',
            reason: p.status === 'wd' ? ('wd' as const) : p.status === 'dq' ? ('dq' as const) : null,
            ...(sets.tied.includes(p.playerId) ? { reasonWords: 'Tied for the last counting score' } : {}),
          })),
    },
    card:
      card && pr.holesKnown
        ? { player: name, roundNumber: pr.roundNumber, courseLine: [course?.name, course?.tees].filter(Boolean).join(' · '), holes: card.holes, startHole: card.startHole, shotData: pr.shotData }
        : null,
  };
}
