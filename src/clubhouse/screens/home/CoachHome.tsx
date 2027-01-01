'use client';

import { useState } from 'react';
import type { ChCoachHome, ChLatestRound } from '../../data/home';
import type { ChPracticeHome, ChPracticeLoad } from '../../data/practice-home-shape';
import type { LiveSnapshot } from '../../live/model';
import { ChangeMarksProvider } from '../../lib/use-change-marks';
import { useChPhone } from '../../lib/use-phone';
import { NoTeam } from '../../ui/NoTeam';
import { PageRefreshNotice } from '../../ui/RefreshNotice';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { Brief } from './Brief';
import { BoardPage, InvitePlayersButton, NewEventButton, emptyActions, useBoardNow } from './HomeBoard';
import { ClassHomeLine } from './ClassHomeLine';
import { SinceYouLooked } from './DayCard';
import { TeamGameTile } from './GameTile';
import { HomeActions } from './HomeActions';
import { LiveNowCard } from './LiveNowCard';
import { PlayersTile } from './PlayersTile';
import { QueueTile } from './QueueTile';
import { RoundSheet } from './RoundSheet';
import { RoundsTile } from './RoundsTile';
import { TeamScoringTile } from './ScoringTile';
import { TodaysPlan } from './TodaysPlan';
import { UpNextSlot } from './UpNextSlot';
import { upNextUnaccepted } from './UpNextUnaccepted';
import { WeekTile } from './WeekTile';
import { gameDidntLoad } from './game-model';
import { TILE_FAILED, coachQueueRows, coachQueueTile } from './board-model';
import { failMode } from './board-fail';
import { liveNext } from './event-links';
import { HOME_STALE_AFTER_MS, useHomeDayRollover, useHomeNextEnded } from './use-day-rollover';

/**
 * Coach Home on the Tile board: what is next and who it needs first, then the game. Up next (the one green card) and Today's plan,
 * the week as dated days, Waiting on you, Team scoring, the team's four parts against the Tour, the players in scoring order and the
 * newest rounds. The phone stacks them in that order, each card the page's width; a desk lays them on 12 columns (5+7, 12, 4+8, 7+5,
 * 12). Every card draws through HomeTile in one of four modes (ready, loading, failed, empty), so each state is the
 * same shape everywhere. What stays above Up next stays as it was: Live now, the class line, Since you looked and the page's
 * refresh notice. `practice`: the Practice loader's answer for Today's plan; `practiceAt`: when the page read it (ms).
 */
export function CoachHome(props: {
  data: ChCoachHome;
  /** Preview and tests: a frozen clock (ISO) for the countdown. */
  now?: string;
  live?: LiveSnapshot;
  practice?: ChPracticeLoad<ChPracticeHome>;
  practiceAt?: number;
  /** Preview: the offline banner on loaded data. */
  offline?: boolean;
}) {
  return (
    <ChangeMarksProvider marks={props.data.marks ?? []}>
      <CoachHomeBody {...props} />
    </ChangeMarksProvider>
  );
}

function CoachHomeBody({ data, now: frozen, live, practice, practiceAt, offline }: { data: ChCoachHome; now?: string; live?: LiveSnapshot; practice?: ChPracticeLoad<ChPracticeHome>; practiceAt?: number; offline?: boolean }) {
  const phone = useChPhone();
  const now = useBoardNow(frozen, practiceAt);
  const [open, setOpen] = useState<ChLatestRound | null>(null);
  // A page left open past the team's midnight reads itself again, so "today" is today; so does one back in view after ten
  // minutes or more out of it (HOME-4).
  useHomeDayRollover(data.clock, frozen !== undefined, { staleAfterMs: HOME_STALE_AFTER_MS });
  const { phone: ph } = data;
  // HOME-3: once the event in Up next ends, the card moves on to the next timed one today; with none, the page asks once.
  const { e: next, ask } = liveNext(ph.next, ph.today, now);
  useHomeNextEnded(ask ? (next?.id ?? null) : null, frozen !== undefined);
  // Nothing left this week but something after it (F-0006): Up next is that event, never "no events".
  const upE = next ?? ph.after ?? null;
  const today = data.clock?.day ?? data.week.days.find((d) => d.isToday)?.date ?? null;
  const unaccepted = upE ? upNextUnaccepted(upE, today) : null;

  const rounds = data.latestRounds.error ? [] : data.latestRounds.rounds;
  const form = ph.form;
  const queue = coachQueueTile(data.queue);
  const planFailed = practice?.status === 'failed';
  const upFailed = data.week.error || (!upE && !!ph.afterError);
  const scoringFailed = !form && data.latestRounds.error;
  const roundsFailed = data.latestRounds.error;
  // The team's parts come from the same rounds as the form, so their card fails only when they were never worked out.
  const gameFailed = (!data.legs && data.latestRounds.error) || gameDidntLoad(data.legs);
  const playersFailed = data.leaderboard.error;
  // One failed read is that card's own error; two or more are one banner and a quiet line on each card (I-4). This week and Up
  // next read the same schedule, so they count once.
  const parts = [
    planFailed && TILE_FAILED.plan.part,
    scoringFailed && TILE_FAILED.scoring.part,
    roundsFailed && TILE_FAILED.rounds.part,
    // The same rounds fill Players: named on its own only when Recent rounds isn't.
    gameFailed && !roundsFailed && TILE_FAILED.game.part,
    playersFailed && !roundsFailed && TILE_FAILED.players.part,
    data.week.error && TILE_FAILED.week.part,
    !data.week.error && !upE && ph.afterError && 'what’s up next',
    queue.failed && TILE_FAILED.waiting.part,
    // Drawn on the phone only (SinceYouLooked), so the desk has no such part to name.
    phone && data.changesError && 'recent schedule changes',
  ].filter((p): p is string => !!p);
  const reads = [planFailed, scoringFailed, roundsFailed, gameFailed, playersFailed, upFailed, queue.failed].filter(Boolean).length;
  const count = Math.max(reads, parts.length);
  const fail = (failed: boolean) => failMode(failed, count);

  const rosterEmpty = !data.leaderboard.error && data.leaderboard.rosterSize === 0;
  const acts = emptyActions({ who: 'coach', phone, upNextEmpty: !upFailed && !upE, scoringEmpty: !scoringFailed && !form?.line.length, rosterEmpty });
  const win = form?.window ?? 'last10';
  const serverNow = practiceAt ?? (frozen ? Date.parse(frozen) : 0);
  const practiceOn = practice !== undefined && practice.status !== 'unavailable';
  const above = (
    <>
      {phone && data.teamId && data.clock && <ClassHomeLine teamId={data.teamId} today={data.clock.day} teamTimeZone={data.clock.tz} initial={data.classLine ?? null} variant="phone" />}
      {live && (
        <SectionBoundary surface="home.live" label="Live now">
          <div className={phone ? 'ch-h-live' : 'ch-h-live ch-lv-deskwrap'}>
            <LiveNowCard initial={live} phone={phone} frozen={frozen !== undefined} now={frozen !== undefined ? Date.parse(frozen) : undefined} />
          </div>
        </SectionBoundary>
      )}
      {phone && (
        // P-14: what changed since this device last looked: schedule changes, and today's rounds once the rounds loaded.
        <SinceYouLooked rounds={rounds} event={null} changes={data.changes ?? []} roundsError={data.latestRounds.error} changesError={!!data.changesError} covered={count > 1} onOpenRound={setOpen} />
      )}
    </>
  );
  return (
    <>
      <BoardPage
        who="coach"
        phone={phone}
        date={data.todayLabel}
        greeting={data.greeting}
        brief={data.subline ? <Brief text={data.subline} parts={data.brief} data={data} className={phone ? 'ch-h-bhead__brief' : 'ch-h-head__sub'} /> : null}
        pills={phone ? null : <HomeActions teamChatId={data.teamChatId} />}
        headFoot={!phone && data.teamId && data.clock ? <ClassHomeLine teamId={data.teamId} today={data.clock.day} teamTimeZone={data.clock.tz} initial={data.classLine ?? null} variant="desktop" /> : null}
        banners={<PageRefreshNotice parts={parts} />}
        above={above}
        noPlan={!practiceOn}
        forceOffline={offline}
        board={
          <>
            {/* A card that crashes is contained to its own slot and reported under its own surface; the rest of Home stays. */}
            <SectionBoundary surface="home.upNext" label="Up next" code="CH-2213">
              <UpNextSlot who="coach" e={upE} now={now} serverNow={practiceAt} frozen={frozen} unaccepted={unaccepted} fail={data.week.error ? 'quiet' : fail(upFailed)} action={acts.upNext ? <NewEventButton data-ctl="CTL-P002-093" /> : undefined} />
            </SectionBoundary>
            {practiceOn && (
              <SectionBoundary surface="home.today" label="Today’s plan" code="CH-2214">
                <TodaysPlan who="coach" practice={practice} serverNow={serverNow} quiet={count > 1} days={data.week.error ? undefined : data.week.days} />
              </SectionBoundary>
            )}
            <SectionBoundary surface="home.week" label="This week" code="CH-2205">
              <WeekTile days={data.week.days} note={ph.weekNote} fail={fail(data.week.error)} desk={!phone} now={now} skip={upE?.id ?? null} action={acts.week ? <NewEventButton data-ctl="CTL-P002-096" /> : undefined} />
            </SectionBoundary>
            <SectionBoundary surface="home.queue" label="Waiting on you">
              <QueueTile who="coach" model={queue} rows={coachQueueRows(data.queue)} fail={fail(queue.failed)} />
            </SectionBoundary>
            <SectionBoundary surface="home.form" label="Team scoring" code="CH-2212">
              <TeamScoringTile form={form} win={win} fail={fail(scoringFailed)} statsFailed={!!data.legs?.cacheError} phone={phone} action={acts.scoring ? <InvitePlayersButton data-ctl="CTL-P002-094" /> : undefined} />
            </SectionBoundary>
            <SectionBoundary surface="home.game" label="The team’s game">
              <TeamGameTile legs={data.legs} fail={fail(gameFailed)} />
            </SectionBoundary>
            <SectionBoundary surface="home.players" label="Players">
              <PlayersTile rows={data.leaderboard.rows} years={data.yearById} fail={fail(playersFailed)} />
            </SectionBoundary>
            <SectionBoundary surface="home.latestRound" label="Recent rounds" code="CH-2206">
              <RoundsTile
                who="coach"
                wide={!phone}
                rounds={rounds}
                newestDay={data.latestRounds.newestDay}
                fail={fail(roundsFailed)}
                holesError={data.latestRounds.holesError}
                years={data.yearById}
                action={acts.rounds ? <InvitePlayersButton data-ctl="CTL-P002-095" /> : undefined}
              />
            </SectionBoundary>
          </>
        }
      />
      <RoundSheet round={open} holesError={data.latestRounds.holesError} onClose={() => setOpen(null)} />
    </>
  );
}

/** A coach with no active team: nothing to summarise yet, and one clear next step. */
export function CoachHomeNoTeam() {
  return (
    <main className="ch-h-main">
      <NoTeam code="CH-2307" coach body="Once your head coach adds you to the program, or you finish setting up your team, Home shows your week, your team’s rounds and what’s waiting on you." />
    </main>
  );
}
