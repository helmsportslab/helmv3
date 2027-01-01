'use client';

import { MessageSquare, Plus } from 'lucide-react';
import type { ChPlayerHome } from '../../data/player-home';
import type { ChPlayerLive } from '../../data/live-rounds';
import type { ChPlayerPracticeHome, ChPracticeLoad } from '../../data/practice-home-shape';
import { ChangeMarksProvider } from '../../lib/use-change-marks';
import { useChPhone } from '../../lib/use-phone';
import { Button } from '../../ui/Button';
import { NoTeam } from '../../ui/NoTeam';
import { PageRefreshNotice } from '../../ui/RefreshNotice';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { BoardPage, useBoardNow } from './HomeBoard';
import { asksParts } from './asks-parts';
import { SinceYouLooked } from './DayCard';
import { PlayerGameTile } from './GameTile';
import { OwnLiveCard } from './OwnLiveCard';
import { QueueTile } from './QueueTile';
import { RoundsTile } from './RoundsTile';
import { PlayerScoringTile } from './ScoringTile';
import { TeammatesLiveCard } from './TeammatesLiveCard';
import { TodaysPlan } from './TodaysPlan';
import { UpNextSlot } from './UpNextSlot';
import { WeekTile } from './WeekTile';
import { gameDidntLoad } from './game-model';
import { TILE_FAILED, playerAsksTile } from './board-model';
import { failMode } from './board-fail';
import { liveNext } from './event-links';
import { noRoundsYet } from './model';
import { messageCoachHref, postRoundHref } from './player-links';
import { HOME_STALE_AFTER_MS, useHomeDayRollover, useHomeNextEnded } from './use-day-rollover';

/**
 * Player Home on the Tile board: the coach's board read for the player, their own figures only. Up next, Today's plan, This week,
 * From your coach, Scoring, Your game (the four parts against the Tour) and Your rounds. A player's empty cards say who fills them and carry no button; the head keeps Message coach and
 * New round (call C-14). A player with nothing yet is greeted "Welcome to the team" over every empty card (call C-11).
 */
export function PlayerHome(props: {
  data: ChPlayerHome;
  /** Preview and tests: a frozen clock (ISO). */
  now?: string;
  /** The player's live round and their team's (P-6); omitted, the own card is not drawn. */
  live?: ChPlayerLive;
  playerId?: string;
  practice?: ChPracticeLoad<ChPlayerPracticeHome>;
  practiceAt?: number;
  /** Preview: the offline banner on loaded data. */
  offline?: boolean;
}) {
  return (
    <ChangeMarksProvider marks={props.data.marks ?? []}>
      <PlayerHomeBody {...props} />
    </ChangeMarksProvider>
  );
}

function PlayerHomeBody({ data, now: frozen, live, playerId, practice, practiceAt, offline }: { data: ChPlayerHome; now?: string; live?: ChPlayerLive; playerId?: string; practice?: ChPracticeLoad<ChPlayerPracticeHome>; practiceAt?: number; offline?: boolean }) {
  const phone = useChPhone();
  const now = useBoardNow(frozen, practiceAt);
  useHomeDayRollover(data.clock, frozen !== undefined, { staleAfterMs: HOME_STALE_AFTER_MS });
  // HOME-3: once the event in Up next ends, the card moves on to the next timed one today; with none, the page asks once.
  const { e: next, ask } = liveNext(data.next, data.today, now);
  useHomeNextEnded(ask ? (next?.id ?? null) : null, frozen !== undefined);
  const upE = next ?? data.after ?? null;
  const asks = playerAsksTile(data.asks, !!data.asksError, data.clock?.day ?? null);
  const planFailed = practice?.status === 'failed';
  const gameFailed = (!data.legs && data.scoring.error) || gameDidntLoad(data.legs);
  const upFailed = data.week.error || (!upE && !!data.afterError);
  const parts = [
    planFailed && TILE_FAILED.plan.part,
    data.scoring.error && TILE_FAILED.scoring.part,
    data.latest.error && 'your rounds',
    gameFailed && !data.scoring.error && 'your game',
    data.week.error && TILE_FAILED.week.part,
    !data.week.error && !upE && data.afterError && 'what’s up next',
    asks.failed && 'what your coach is waiting on',
    data.openRoundError && 'a round you haven’t posted',
    // Drawn on the phone only (SinceYouLooked), so the desk has no such part to name.
    phone && data.changesError && 'recent schedule changes',
  ].filter((p): p is string => !!p);
  const reads = [planFailed, data.scoring.error, data.latest.error, gameFailed && !data.scoring.error, upFailed, asks.failed].filter(Boolean).length;
  const count = Math.max(reads, parts.length);
  const fail = (failed: boolean) => failMode(failed, count);
  const welcome = !!data.newHere && isPlayerFirstRun(data);
  const practiceOn = practice !== undefined && practice.status !== 'unavailable';
  const serverNow = practiceAt ?? (frozen ? Date.parse(frozen) : 0);
  const post = postRoundHref();
  const stamp = frozen !== undefined ? Date.parse(frozen) : undefined;
  const pills = (
    <div className={phone ? 'ch-ph-acts' : 'ch-h-head__actions'}>
      <Button data-ctl="CTL-P002-063" size={phone ? 'lg' : undefined} leftIcon={MessageSquare} href={messageCoachHref(data.coachUserId)}>
        Message coach
      </Button>
      {post && (
        <Button data-ctl="CTL-P002-064" size={phone ? 'lg' : undefined} variant="primary" leftIcon={Plus} href={post}>
          New round
        </Button>
      )}
    </div>
  );
  const own =
    live && playerId ? (
      <SectionBoundary surface="home.live" label="Round in progress">
        <div className={phone ? 'ch-h-live' : 'ch-h-live ch-lv-deskwrap'}>
          <OwnLiveCard initial={live.snapshot} playerId={playerId} legs={live.legs} openRound={data.openRound} held={data.heldRounds} today={data.clock?.day} frozen={frozen !== undefined} now={stamp} />
          <TeammatesLiveCard initial={live.snapshot} playerId={playerId} frozen={frozen !== undefined} now={stamp} serverNow={practiceAt} />
        </div>
      </SectionBoundary>
    ) : null;
  return (
    <BoardPage
      who="player"
      phone={phone}
      date={data.todayLabel}
      greeting={welcome ? 'Welcome to the team' : data.greeting}
      pills={pills}
      banners={<PageRefreshNotice parts={parts} />}
      above={
        <>
          {own}
          {/* P-14: what the coach changed on the schedule since this device last looked. */}
          {phone && <SinceYouLooked rounds={[]} event={null} changes={data.changes ?? []} changesError={!!data.changesError} covered={count > 1} onOpenRound={() => {}} />}
        </>
      }
      noPlan={!practiceOn}
      forceOffline={offline}
      board={
        <>
          {/* A card that crashes is contained to its own slot and reported under its own surface; the rest of Home stays. */}
          <SectionBoundary surface="home.upNext" label="Up next" code="CH-2213">
            <UpNextSlot who="player" e={upE} now={now} serverNow={practiceAt} frozen={frozen} fail={data.week.error ? 'quiet' : fail(upFailed)} />
          </SectionBoundary>
          {practiceOn && (
            <SectionBoundary surface="home.today" label="Today’s plan" code="CH-2214">
              <TodaysPlan who="player" practice={practice} serverNow={serverNow} quiet={count > 1} days={data.week.error ? undefined : data.week.days} />
            </SectionBoundary>
          )}
          <SectionBoundary surface="home.week" label="This week" code="CH-2205">
            <WeekTile days={data.week.days} note={data.weekNote} fail={fail(data.week.error)} desk={!phone} now={now} skip={upE?.id ?? null} who="player" />
          </SectionBoundary>
          <SectionBoundary surface="home.queue" label="From your coach">
            <QueueTile who="player" model={asks} fail={fail(asks.failed)} asks={data.asks} today={data.clock?.day ?? null} />
          </SectionBoundary>
          <SectionBoundary surface="home.form" label="Scoring" code="CH-2212">
            <PlayerScoringTile data={data} fail={fail(!!data.scoring.error)} phone={phone} />
          </SectionBoundary>
          <SectionBoundary surface="home.game" label="Your game">
            <PlayerGameTile legs={data.legs} fail={fail(gameFailed)} />
          </SectionBoundary>
          <SectionBoundary surface="home.latestRound" label="Your rounds" code="CH-2206">
            <RoundsTile who="player" rounds={data.latest.error ? [] : data.latest.rounds} newestDay={data.latest.newestDay} fail={fail(data.latest.error)} holesError={data.latest.holesError} />
          </SectionBoundary>
        </>
      }
    />
  );
}

/**
 * A player with nothing yet: no rounds, nothing on the calendar, and every read answered. Home keeps its board and every card shows
 * its own empty state; the greeting says "Welcome to the team" in their first week on it (`newHere`), and the usual one after.
 */
export function isPlayerFirstRun(data: ChPlayerHome): boolean {
  // A day on the road (F-0001) or an event after this week (F-0006) is on the schedule too. What comes after the week, what the
  // coach is waiting on and the schedule's recent changes must have answered too. A player the coach is waiting on gets the loaded
  // greeting: their From your coach card has something to say (player audit 13 Dec 2026).
  return (
    noRoundsYet(data) &&
    !data.week.error &&
    !data.afterError &&
    !data.asksError &&
    !asksParts(data.asks).length &&
    !data.changesError &&
    !data.next &&
    !data.after &&
    data.week.days.every((d) => d.eventCount === 0 && !d.trip)
  );
}

/** A player on no active team: nothing to show yet, and how that changes. */
export function PlayerHomeNoTeam() {
  // Joining a team lives in Settings' Golf profile (CH-8302).
  return (
    <main className="ch-h-main">
      <NoTeam code="CH-2313" coach={false} body="Ask your coach for your team’s code or an invite. Once you join, Home shows your week, your rounds and your stats." />
    </main>
  );
}
