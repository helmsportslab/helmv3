'use client';

import { FAILURE_COPY } from '../../../ui/Notices';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { boardRoundsWords, courseReads, stationOrder, readsDrawn, STATIONS, type ChReadWorth, type ChStation, type ChTeamBoardData, type ChTeamPlayer } from '../../../data/coachhelm-team-shape';
import { haptic } from '../../../lib/haptics';
import { formatSigned } from '../../../lib/format';
import { useChangedValue } from '../../../lib/changed-value';
import { useChPhone } from '../../../lib/use-phone';
import { PhoneTop } from '../../../shell/phone-chrome';
import { Button } from '../../../ui/Button';
import { useRouter } from 'next/navigation';
import { useRefresh } from '../../../lib/use-refresh';
import { CoachHelmHead } from '../CoachHelmHead';
import { RecordWait, TodayWait, WorkWait } from './TeamBoardSkeleton';
import { useChSessionState } from '../../../lib/session-state';
import { plural } from '../../../lib/plural';
import { sgBaseline, sgPartsRoundOff, SG_ROUNDING_NOTE } from '../../../lib/sg';
import { Notice, ReadWorthContext } from './parts';
import { rebuiltHref } from '../../../shell/nav';
import { CoachHelmOffNotice } from '../CoachHelmOffNotice';
import { COACHHELM_HREF } from '../chat/SubTabs';
import { useCoachHelmSwitchOff } from '../SwitchStrip';
import { Modal } from '../../../ui/Modal';
import { useFocusActions } from '../parts';
import { LIVE_COACHHELM_WRITES, type ChCoachHelmWrites } from '../writes';
import { RecheckReads } from '../Recheck';
import { storiesOf, storyRoundOf, type ChStoryRound, type ChTeamStory } from '../../../data/coachhelm-team-shape';
import type { ChCoachBrief } from '../../../data/coachhelm-coach-brief-shape';
import type { ChDiveTheme } from '../../../data/coachhelm-dive-shape';
import { playerFileHref } from '../../../data/coachhelm-views-shape';
import { RecordCard, RosterCard, WorkingCard } from './Cards';
import { LeakLine, PlayerGlance, ThemesContext, useLanded } from './Detail';
import { CourseCard } from './CourseCard';
import { Huddle } from './Huddle';
import { Part } from './Part';
import { StoriesCard, StoryDeskPanel, weekdayOf } from './Stories';
import { Inspector } from './Inspector';
import { CourseSheet, GonePanel, PlayerPanel, ReadPanel } from './panels';
import { SpotCard } from './SpotCard';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { StationControl } from './StationControl';
import { TeamHole } from './TeamHole';
import { sgIsEstimate, sgMixShort, sgMixWords } from '../../../data/stats-sg-mix';

export type TeamStation = ChStation | 'course';
export type TeamBoardOpen = { kind: 'read' | 'player' | 'course'; id: string } | { kind: 'story'; id: string; story: ChTeamStory; week: string };

export interface TeamBoardProps {
  data: ChTeamBoardData;
  /** The server's flips (`team-board/flag.ts`): client code never reads a flag (W-TEAM-19). */
  courseTab?: boolean;
  writes?: ChCoachHelmWrites;
  initialPlayer?: string;
  initialInsight?: string;
  initialStation?: TeamStation;
  /** The preview's `&open=` and `&all=1`: what is open on the first paint. */
  initialOpen?: TeamBoardOpen;
  initialAll?: boolean;
  /** The hole's Try again when the reads didn't load. */
  onRetry?: () => void;
}

/** The figure says which way it points in words as well as colour (QA-7): "+0.5 a round better than Tour". */
function betterOrWorse(strokes: number | null, baseline: string): string {
  if (strokes == null || Math.abs(strokes) < 0.05) return baseline;
  return baseline.replace(/^to /, strokes > 0 ? 'better than ' : 'worse than ');
}

function Hero({
  data,
  station,
  setStation,
  phone,
  course,
  courseTab,
  onPlayer,
}: {
  data: ChTeamBoardData;
  station: TeamStation;
  setStation: (s: TeamStation) => void;
  phone: boolean;
  course: number;
  courseTab: boolean;
  onPlayer: (id: string) => void;
}) {
  const list = data.players.list;
  // A choice made here, as against the station the page opened on or brought back from the last visit: the hole's pulse answers it.
  const [picks, setPicks] = useState(0);
  const pick = (s: TeamStation) => {
    // The station chips and the hole's spots both pick here: a new station ticks, the one already shown stays silent.
    if (s !== station) haptic('select');
    setPicks((n) => n + 1);
    setStation(s);
  };
  // HoleMotion's flight (decision 4, motion audit 2026-12-03): only a real new event plays it, the stations' figures moving while
  // the board is open (new rounds in on a refresh), never the arrival or a revisit, which show the hole at rest.
  const { seq: holeEvent } = useChangedValue(STATIONS.map((s) => `${data.stations[s].team ?? '-'}/${data.stations[s].n}`).join('|'));
  // The hole's figures are Team stats' own team figure (`teamStrokesGained`) over each player's last ten counted rounds (`lastTenRounds`:
  // the window Home, the roster and Stats' default read), so the hero is Team stats' "Team SG per round" on Last 10, to the decimal. The
  // line under the figure says that window; it is not "this season", and the head's round count is not the rounds behind the figure.
  const lowest = stationOrder(data.stations)[0];
  const gap = lowest && data.stations[lowest];
  const takeaway = lowest && gap && gap.team != null && gap.team < 0 && gap.n > 0 ? <LeakLine station={lowest} team={gap.team} players={list} onPlayer={onPlayer} /> : null;
  const windowLine = 'Each player’s last 10';
  // Where those rounds' strokes gained came from (stats-sg-mix.ts): all estimate, the figure is marked; mixed, a third line says how
  // many were shot-tracked. Nothing is added when every round was.
  const has = data.teamTotal.strokes != null;
  const est = has && sgIsEstimate(data.teamTotal.sgMix);
  const mixLine = has ? (est ? 'Estimated from the scorecard' : sgMixShort(data.teamTotal.sgMix)) : null;
  const mixSaid = has ? sgMixWords(data.teamTotal.sgMix) : null;
  // The four parts print at one decimal and the total on its own, so they can sit 0.1 off it (−5.7 against −5.8): said, never forced to add up (L-060).
  const legTeam = STATIONS.map((st) => data.stations[st].team);
  const partsRoundOff = legTeam.every((v) => v != null) && sgPartsRoundOff(legTeam, data.teamTotal.strokes);
  // The sign carries the direction for the eye; the words carry it for a screen reader (QA-7).
  const figure = (
    <div className="hn" role="group" aria-label={`${formatSigned(data.teamTotal.strokes)} a round ${betterOrWorse(data.teamTotal.strokes, data.team.baselineLabel)}, ${windowLine.toLowerCase()}${mixSaid ? `. ${mixSaid}` : ''}`}>
      <b className="ch-num" aria-hidden="true">
        {formatSigned(data.teamTotal.strokes)}
        {est && <small>est.</small>}
      </b>
      <span aria-hidden="true">
        a round {data.team.baselineLabel}
        <br />
        {windowLine}
        {mixLine && (
          <>
            <br />
            <span data-ch-sg-mix="">{mixLine}</span>
          </>
        )}
      </span>
    </div>
  );
  // A footnote under the hero row, full width: beside the figure it wrapped in a narrow column (R-2).
  const roundNote = partsRoundOff ? (
    <p className="hn-note" data-ch-sg-round="">
      {SG_ROUNDING_NOTE}
    </p>
  ) : null;
  const chips = <StationControl value={station} onChange={pick} stations={data.stations} courseReads={course} courseTab={courseTab} />;
  return (
    <section className="feat hero ch-htb-feat ch-br-frame ch-br-green" data-ch-team-card="hole" aria-label="Where the team gives back strokes">
      {phone ? (
        <>
          <div className="hk">Where the team gives back strokes</div>
          {figure}
          {roundNote}
        </>
      ) : (
        <>
          <div className="hk">Where the team gives back strokes</div>
          <div className="top">
            {figure}
            {chips}
          </div>
        </>
      )}
      {!phone && roundNote}
      {takeaway}
      <div className={'hole' + (station === 'course' ? ' offh' : '')}>
        <TeamHole stations={data.stations} players={list} station={station} onStation={pick} orientation={phone ? 'v' : 'h'} event={holeEvent} picks={picks} />
      </div>
      {phone && chips}
      <div className="hfoot">
        {/* The hole's one line also says why a college team's figures sit below zero (Q1, owner 12 Nov 2026). */}
        <span>
          {sgBaseline(data.team.sgTour ?? null).why} Players stand where they lose most. Hollow: fewer than 5 rounds.
        </span>
        {/* One verb for a mouse, a trackpad and an iPad that gets the desk layout (F-0024: "Tap" read wrong on a desk). */}
        {!phone && <span>Choose a spot</span>}
      </div>
    </section>
  );
}

function EmptyHero({ data, phone }: { data: ChTeamBoardData; phone: boolean }) {
  return (
    <section className="feat hero ch-htb-feat ch-br-frame ch-br-green" data-ch-team-card="hole">
      <div className="hk">Where the team gives back strokes</div>
      <div className="hn">
        <b>No rounds yet</b>
      </div>
      <p className="emptyh">The hole fills in after the team’s first round this season. Each spot then shows what it costs the team against Tour.</p>
      <div className="hole" style={{ opacity: 0.55 }}>
        <TeamHole stations={data.stations} players={[]} station="approach" onStation={() => {}} orientation={phone ? 'v' : 'h'} bare />
      </div>
    </section>
  );
}

function EmptySteps() {
  return (
    <section className="card">
      <div className="ch">
        <h2>What fills in, and when</h2>
      </div>
      <div className="steps">
        <div>
          <p>
            <b>After the first round</b>
            <span>The hole and each player’s four-area figures, against Tour.</span>
          </p>
        </div>
        <div>
          <p>
            <b>As rounds add up</b>
            <span>Players are drawn hollow until they have 5 rounds on file. CoachHelm reads a spot once there are enough shots to stand behind it.</span>
          </p>
        </div>
        <div>
          <p>
            <b>When three players share a step</b>
            <span>A shared pattern shows on that spot</span>
          </p>
        </div>
      </div>
    </section>
  );
}

/** The coach's Team view: the green bar untouched, the switch, the title, then one green feature card (the hole). */
export function TeamBoard({ data, courseTab = true, writes = LIVE_COACHHELM_WRITES, initialOpen, initialAll = false, initialPlayer, initialInsight, initialStation, onRetry }: TeamBoardProps) {
  const router = useRouter();
  // Every failed part offers Try again; the route has no function to pass, so the board refreshes itself (FID-TEAM-1).
  const { refresh } = useRefresh();
  const retry = onRetry ?? refresh;
  const phone = useChPhone();
  // The switch is the route's, above this page (SwitchFrame, N13C-67); CoachHelm off hides it, as this page did.
  useCoachHelmSwitchOff(!!data.off);
  const leak = useMemo(() => stationOrder(data.stations)[0] ?? 'approach', [data.stations]);
  // Kept across a trip to a player or a read and back (MOB-TEAM-17).
  const [station, setStation] = useChSessionState<TeamStation>('team.station', initialStation ?? leak);
  const top = useRef<HTMLElement | null>(null);
  const [open, setOpen] = useState<TeamBoardOpen | null>(initialOpen?.kind === 'story' && phone ? null : (initialOpen ?? null));
  const [rounds, setRounds] = useState<Record<string, ChStoryRound> | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.resolve(data.storyRounds).then((r) => {
      if (live && r?.status === 'ok') setRounds(r.value);
    });
    return () => {
      live = false;
    };
  }, [data.storyRounds]);
  // Each drawn read's worth lands with the themes part; until it does, rows hold its place (ReadWorthContext).
  const worthNow = data.worth && !(data.worth instanceof Promise) ? data.worth : null;
  const [worth, setWorth] = useState<{ byRead: Record<string, ChReadWorth> | null; pending: boolean }>({ byRead: worthNow?.status === 'ok' ? worthNow.value : null, pending: data.worth != null && !worthNow });
  useEffect(() => {
    let live = true;
    void Promise.resolve(data.worth).then((w) => {
      if (live) setWorth({ byRead: w?.status === 'ok' ? w.value : null, pending: false });
    });
    return () => {
      live = false;
    };
  }, [data.worth]);
  const [weekBrief, setWeekBrief] = useState<ChCoachBrief | null>(null);
  // A new object each time, so asking for the same story again opens it again.
  const [storyAsk, setStoryAsk] = useState<{ id: string } | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.resolve(data.brief).then((b) => {
      if (live && b?.status === 'ok') setWeekBrief(b.value);
    });
    return () => {
      live = false;
    };
  }, [data.brief]);
  const themes = useLanded(data.themes);
  const close = useCallback(() => setOpen(null), []);
  const fa = useFocusActions(writes);
  // `?player=` and `?open=read&insight=`: once, after first paint, and off the address by replace (AC-TEAM-23, W-TEAM-14). An id not on the board opens
  // the gone card (a read) or the plain board (a player), with no extra query.
  const linked = useRef(false);
  useEffect(() => {
    if (linked.current) return;
    linked.current = true;
    if (initialInsight) setOpen({ kind: 'read', id: initialInsight });
    else if (initialPlayer && data.players.list.some((p) => p.id === initialPlayer)) setOpen({ kind: 'player', id: initialPlayer });
    if (initialInsight || initialPlayer) window.history.replaceState(null, '', COACHHELM_HREF.board);
  }, [data.players.list, initialInsight, initialPlayer]);
  const openRead = (id: string) => setOpen({ kind: 'read', id });
  // On a phone the peek was one line and one link, a sheet between the tap and the page (CH-C43): the tap opens the page itself.
  const openPlayer = (id: string) => (phone ? router.push(playerFileHref(id)) : setOpen({ kind: 'player', id }));
  const openCourse = (id: string) => setOpen({ kind: 'course', id });
  const storyAction = (s: ChTeamStory) => {
    if (s.kind === 'working') {
      setOpen(null);
      document.querySelector('[data-ch-team-card="work"]')?.scrollIntoView({ block: 'start' });
    } else if (s.kind === 'theme') openPlayer(s.playerId);
    else {
      // In place, as a coin on the hole does, not a whole page load (FID-TEAM-7).
      const id = s.id.replace(/^read:/, '');
      if (data.players.list.some((p) => p.reads.needs.some((r) => r.id === id) || p.reads.working.some((r) => r.id === id))) openRead(id);
      else router.push(s.href);
    }
  };
  const list: ChTeamPlayer[] = data.players.list;
  const noRounds = data.teamTotal.rounds === 0;
  const context = data.off ? 'CoachHelm reads the rounds your players post.' : data.roster.count === 0 ? 'No players yet' : noRounds ? `${plural(data.roster.count, 'player')} · no rounds yet this season` : `${plural(data.roster.count, 'player')} · ${boardRoundsWords(data.teamTotal)} · ${plural(readsDrawn(list), 'open read')}`;
  const head = <CoachHelmHead title={data.team.name || 'CoachHelm'} context={context} scope={data.team.name ? `${data.team.name} · ${plural(data.roster.count, 'player')} · ${boardRoundsWords(data.teamTotal)}` : undefined} />;
  const course = courseReads(list).length;
  // GAP-S-10: each card is its own read and its own drawing, so a crash in one says so in its place (CH-13204); the board stays.
  const today = (
    <SectionBoundary surface="coachhelm.team.week" label="This week" code="CH-13204">
    <Part value={data.brief} fallback={<TodayWait />}>
      {(b) => {
        const card = (moving: Record<string, Record<string, ChDiveTheme>> | null) => (
          <StoriesCard
            brief={b.status === 'ok' ? b.value : null}
            themes={moving}
            failed={b.status === 'failed'}
            onRetry={retry}
            players={list}
            phone={phone}
            rounds={rounds}
            autoOpen={initialOpen?.kind === 'story'}
            request={storyAsk}
            onDesk={(s) => setOpen({ kind: 'story', id: s.id, story: s, week: b.status === 'ok' ? b.value.week : 'This week' })}
            onAction={storyAction}
          />
        );
        // Themes come later than the brief; the tiles draw without them until they land.
        return data.themes ? (
          <Part value={data.themes} fallback={card(null)}>
            {(t) => card(t.status === 'ok' ? t.value : null)}
          </Part>
        ) : (
          card(null)
        );
      }}
    </Part>
    </SectionBoundary>
  );
  const proposed = list.flatMap((player) => player.reads.needs.filter((read) => fa.assigned[read.id] || read.assigned === 'proposed').map((read) => ({ player, read })));
  const working = (
    <SectionBoundary surface="coachhelm.team.working" label="Working on" code="CH-13204">
      <Part value={data.brief} fallback={<WorkWait />}>
        {(b) => <WorkingCard working={b.status === 'ok' ? b.value.working : []} proposed={proposed} failed={b.status === 'failed'} onRetry={retry} goals={b.status === 'ok' ? b.value.goals : []} goalsNone={b.status === 'ok' ? b.value.goalsNone : null} onPlayer={openPlayer} onRead={openRead} />}
      </Part>
    </SectionBoundary>
  );
  const huddle = (
    <SectionBoundary surface="coachhelm.team.huddle" label="The huddle" code="CH-13204">
      <Huddle data={data} onPlayer={openPlayer} />
    </SectionBoundary>
  );
  const roster = (
    <SectionBoundary surface="coachhelm.team.roster" label="Your players" code="CH-13204">
      <RosterCard players={list} phone={phone} onPlayer={openPlayer} />
    </SectionBoundary>
  );
  // In the record card's footer (AC-RECORD-04); with no record, see orphanRecheck and the failed notice (#2859).
  const recheck = !data.off && data.roster.count > 0 ? <RecheckReads players={data.roster.count} /> : null;
  const record = (
    <SectionBoundary surface="coachhelm.team.record" label="How often CoachHelm is right" code="CH-13204">
      <Part value={data.record} fallback={<RecordWait />}>
        {(r) => <RecordCard part={r} desk={!phone} recheck={recheck} />}
      </Part>
    </SectionBoundary>
  );
  const spot = (
    <SectionBoundary key={station === 'course' ? 'course' : 'spot'} surface={station === 'course' ? 'coachhelm.team.course' : 'coachhelm.team.spot'} label={station === 'course' ? 'Course and scoring' : 'The reads at this spot'} code="CH-13204">
      {station === 'course' ? (
        <CourseCard data={data} initialAll={initialAll} onRead={openRead} onCourse={openCourse} onRetry={retry} />
      ) : (
        <SpotCard data={data} station={station} onRead={openRead} onPlayer={openPlayer} onRetry={retry} />
      )}
    </SectionBoundary>
  );
  const failedHole = (
    <section className="card ch-htb-failed" role="alert" data-ch-team-card="hole">
      <Notice title="The team’s reads didn’t load" body={FAILURE_COPY.page} onRetry={retry} />
      {/* #2859: with no record card to sit in, Re-check is the notice's quiet second step, never a card of its own. */}
      {recheck && <div className="recfoot">{recheck}</div>}
    </section>
  );

  let body: ReactNode;
  // An off board loads nothing (`emptyTeamBoard`), so its zero players mean nothing: CoachHelm being off is the whole page, as on today's board.
  if (data.off) {
    body = <CoachHelmOffNotice off={data.off} />;
  } else if (data.roster.count === 0 && !data.roster.error) {
    body = (
      <section className="card ch-htb-noplayers" data-ch-team-card="noplayers">
        <div className="ch">
          <h2>Add your players to see the team</h2>
        </div>
        <div className="cb">
          <Button data-ctl="CTL-P013-261" variant="secondary" href={rebuiltHref('/golf/dashboard/roster', 'coach') ?? undefined}>
            Go to Roster
          </Button>
        </div>
      </section>
    );
  } else if (data.players.error || data.roster.error) {
    body = failedHole;
  } else if (noRounds) {
    body = phone ? (
      <>
        <EmptyHero data={data} phone />
        <EmptySteps />
        {roster}
      </>
    ) : (
      <div className="dgrid">
        <div className="dcol">
          <EmptyHero data={data} phone={false} />
        </div>
        <div className="dcol">
          <EmptySteps />
        </div>
        {roster}
        {record}
      </div>
    );
  } else if (phone) {
    body = (
      <>
        {today}
        <Hero data={data} station={station} setStation={setStation} phone course={course} courseTab={courseTab} onPlayer={openPlayer} />
        {spot}
        {huddle}
        {roster}
        {working}
        {record}
      </>
    );
  } else {
    body = (
      <div className="dgrid">
        <div className="dcol">
          <Hero data={data} station={station} setStation={setStation} phone={false} course={course} courseTab={courseTab} onPlayer={openPlayer} />
          {spot}
          {roster}
        </div>
        <div className="dcol">
          {today}
          {working}
          {huddle}
          {record}
        </div>
      </div>
    );
  }

  const list2 = data.players.list;
  const openPanel = (() => {
    if (!open) return null;
    if (open.kind === 'read') {
      const owner = list2.find((p) => [...p.reads.needs, ...p.reads.working].some((r) => r.id === open.id));
      const read = owner && [...owner.reads.needs, ...owner.reads.working].find((r) => r.id === open.id);
      if (!owner || !read) return <GonePanel onClose={close} />;
      return <ReadPanel read={read} player={owner} fa={fa} missing={data.missing} roster={list2} onClose={close} />;
    }
    if (open.kind === 'player') {
      const p = list2.find((x) => x.id === open.id);
      return p ? (
        <>
          <PlayerPanel player={p} onClose={close} />
          <PlayerGlance player={p} stations={data.stations} brief={weekBrief} onRead={openRead} />
        </>
      ) : null;
    }
    // A phone tells its story in the viewer, the tile's own (StoriesCard).
    if (open.kind === 'story' && phone) return null;
    if (open.kind === 'story') return <StoryDeskPanel story={open.story} week={open.week} round={storyRoundOf(rounds, open.story)} player={list2.find((p) => p.id === open.story.playerId) ?? null} onClose={close} onAction={storyAction} />;
    const row = data.course.history?.courses.find((c) => c.id === open.id);
    if (!row) return null;
    // Only when a This week story came from a round here (AC-CSHEET-05).
    const named = new Map(list2.map((p) => [p.id, p.name]));
    const from = storiesOf(weekBrief, null, named).find((s) => s.kind === 'read' && storyRoundOf(rounds, s)?.course === row.name);
    const when = from && storyRoundOf(rounds, from);
    return (
      <CourseSheet
        row={row}
        data={data}
        onPlayer={openPlayer}
        onRead={openRead}
        onClose={close}
        story={
          from && when
            ? {
                when: weekdayOf(when.date),
                open: () => {
                  if (phone) {
                    setOpen(null);
                    setStoryAsk({ id: from.id });
                  } else setOpen({ kind: 'story', id: from.id, story: from, week: weekBrief?.week ?? 'This week' });
                },
              }
            : null
        }
      />
    );
  })();

  const panelTitle =
    open?.kind === 'player'
      ? (list.find((p) => p.id === open.id)?.name ?? 'Player')
      : open?.kind === 'read'
        ? (list.flatMap((p) => [...p.reads.needs, ...p.reads.working]).find((r) => r.id === open.id)?.title ?? 'Read')
        : open?.kind === 'course'
          ? (data.course.history?.courses.find((c) => c.id === open.id)?.name ?? 'Course')
          : 'Story';

  // The record part off with the board loaded: Re-check in a card of its own under the board, in the page's column (R-3).
  // A failed players read never gets this card: its notice holds Re-check (#2859).
  const failed = data.players.error || data.roster.error;
  const orphanRecheck = !data.record && !failed && recheck ? <section className="card recfoot ch-htb-orphan-rck">{recheck}</section> : null;
  return (
    <ReadWorthContext.Provider value={worth}>
    <ThemesContext.Provider value={{ byPlayer: themes.value, pending: themes.pending }}>
    <main ref={top} className={'ch-htb ' + (phone ? 'is-phone' : 'is-desk')} data-ch-screen="coachhelm-team">
      {phone && <PhoneTop start title="CoachHelm" />}
      {phone ? (
        <div className="sheet">
          {head}
          {body}
          {orphanRecheck}
        </div>
      ) : (
        <div className="ch-htb-desk">
          {head}
          {body}
          {orphanRecheck}
        </div>
      )}
      {phone ? (
        <Modal open={!!openPanel} onClose={close} title={panelTitle} className="ch-htb-sheet" bare>
          <div className="ins">{openPanel}</div>
        </Modal>
      ) : (
        <Inspector open={!!openPanel} onClose={close} label={panelTitle} at={open ? `${open.kind}:${open.id}` : undefined}>
          {openPanel}
        </Inspector>
      )}
    </main>
    </ThemesContext.Provider>
    </ReadWorthContext.Provider>
  );
}
