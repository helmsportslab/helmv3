'use client';

import { GraduationCap, MessageSquare, Plus } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type { ChHomeEvent } from '../../data/home';
import type { ChPlayerHome } from '../../data/player-home';
import type { ChPlayerLive } from '../../data/live-rounds';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { PageRefreshNotice } from '../../ui/RefreshNotice';
import { Icon } from '../../ui/Icon';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { useChPhone } from '../../lib/use-phone';
import { useChClock, useChClockText } from '../../lib/use-clock';
import { useNow } from '../../lib/use-now';
import { rebuiltHref } from '../../shell/nav';
import { LinkPending } from '../../shell/LinkPending';
import { TYPE_LABEL } from '../calendar/model';
import { TYPE_ICON } from '../calendar/views';
import { CoachAsks, MineBadge } from './CoachAsks';
import { Countdown } from './Countdown';
import { countdownTo } from './event-links';
import { eventHref, whenLabel } from './HomePhone';
import { LatestRound } from './LatestRound';
import { noRoundsYet, playerFailedParts } from './model';
import { OwnLiveCard } from './OwnLiveCard';
import { TeammatesLiveCard } from './TeammatesLiveCard';
import { PlayerGame } from './PlayerGame';
import { NoRoundsYet, PlayerHomePhone } from './PlayerHomePhone';
import { Week } from './Week';
import { messageCoachHref, postRoundHref } from './player-links';
import { HOME_STALE_AFTER_MS, useHomeDayRollover } from './use-day-rollover';
import { ChangeMarksProvider } from '../../lib/use-change-marks';
import { MarkBadge, markSub, useRowMark } from '../calendar/change-note';
import { NoTeam } from '../../ui/NoTeam';
import '../../styles/home.css';

/**
 * Player Home (design/handoff/Player - Home.html): the day, a sentence from
 * the player's own rounds, Message coach and Start a round, and what the coach
 * is waiting on (CoachAsks); the week with Up
 * next and its countdown beside the latest round; then the player's scoring
 * and the four parts of the game. The phone is PlayerHomePhone (v2 board).
 */
export function PlayerHome(props: { data: ChPlayerHome; /** Preview and tests: a frozen clock (ISO). */ now?: string; /** The player's live round and their team's (P-6); omitted, the own card is not drawn. */ live?: ChPlayerLive; playerId?: string }) {
  return (
    <ChangeMarksProvider marks={props.data.marks ?? []}>
      <PlayerHomeBody {...props} />
    </ChangeMarksProvider>
  );
}

function PlayerHomeBody({ data, now, live, playerId }: { data: ChPlayerHome; now?: string; live?: ChPlayerLive; playerId?: string }) {
  const phone = useChPhone();
  // A page left open past the team's midnight reads itself again, so "today" is today (desktop and phone); so does one back
  // in view after ten minutes or more out of it (HOME-4).
  useHomeDayRollover(data.clock, now !== undefined, { staleAfterMs: HOME_STALE_AFTER_MS });
  const own =
    live && playerId ? (
      <SectionBoundary surface="home.live" label="Round in progress">
        <div className="ch-lv-deskwrap">
          <OwnLiveCard initial={live.snapshot} playerId={playerId} legs={live.legs} frozen={now !== undefined} now={now !== undefined ? Date.parse(now) : undefined} />
          <TeammatesLiveCard initial={live.snapshot} playerId={playerId} frozen={now !== undefined} now={now !== undefined ? Date.parse(now) : undefined} />
        </div>
      </SectionBoundary>
    ) : null;
  if (isPlayerFirstRun(data)) return <PlayerFirstRun data={data} own={own} />;
  if (phone) return <PlayerHomePhone data={data} now={now} live={live} playerId={playerId} />;
  const post = postRoundHref();
  // Two or more failed reads are told once under the head, with one Try again; each part keeps its title (CH-1209).
  const failed = playerFailedParts(data);
  const covered = failed.length > 1;
  if (noRoundsYet(data)) {
    // Events but no round yet: the week (Up next inside it) stays, and the welcome stands in for three empty blocks.
    return (
      <main className="ch-h-main ch-h-main--desk ch-h-main--dash" data-canopy="">
        <DeskHead data={data} post={post} />
        <CoachAsks asks={data.asks} error={!!data.asksError} covered={covered} today={data.clock?.day ?? null} />
        <PageRefreshNotice parts={failed} />
        {own}
        {/* Two columns on a desk (owner, 19 Nov 2026; premium plan §3.2), the coach's grid (lay-01): the week and today on
            the left, Up next and the welcome on the right. The phone is PlayerHomePhone, unchanged. */}
        <div className="ch-h-dash">
          <div className="ch-h-dash__col">
            <div className="ch-h-dash__card">
              <SectionBoundary surface="home.week" label="This week" code="CH-2205">
                <Week week={data.week} covered={covered} />
              </SectionBoundary>
            </div>
          </div>
          <div className="ch-h-dash__col">
            {data.next && <DeskNext e={data.next} frozen={now} />}
            <NoRoundsYet />
          </div>
        </div>
      </main>
    );
  }
  return (
    <main className="ch-h-main ch-h-main--desk ch-h-main--dash" data-canopy="">
      <DeskHead data={data} post={post} />
      <CoachAsks asks={data.asks} error={!!data.asksError} covered={covered} today={data.clock?.day ?? null} />
      <PageRefreshNotice parts={failed} />
      {own}
      {/* Two columns on a desk (owner, 19 Nov 2026; premium plan §3.2), the coach's grid (lay-01): the week and today on
          the left, Up next and the latest round on the right, then Scoring and the game across both, each a card. */}
      <div className="ch-h-dash">
        <div className="ch-h-dash__col">
          <div className="ch-h-dash__card">
            <SectionBoundary surface="home.week" label="This week" code="CH-2205">
              <Week week={data.week} covered={covered} />
            </SectionBoundary>
          </div>
        </div>
        <div className="ch-h-dash__col">
          {data.next && <DeskNext e={data.next} frozen={now} />}
          <div className="ch-h-dash__card">
            <SectionBoundary surface="home.latestRound" label="Your latest round" code="CH-2206">
              <LatestRound data={data.latest} mine covered={covered} nines={!!data.hasRounds} />
            </SectionBoundary>
          </div>
        </div>
        <div className="ch-h-dash__card ch-h-dash__wide">
          <SectionBoundary surface="home.game" label="Your scoring" code="CH-2217">
            <PlayerGame data={data} part="scoring" covered={covered} />
          </SectionBoundary>
        </div>
        <div className="ch-h-dash__card ch-h-dash__wide">
          <SectionBoundary surface="home.game" label="Your game" code="CH-2217">
            <PlayerGame data={data} part="legs" covered={covered} />
          </SectionBoundary>
        </div>
      </div>
    </main>
  );
}

/** The framed head: the day, the greeting, Message coach and Start a round. */
function DeskHead({ data, post }: { data: ChPlayerHome; post: string | null }) {
  return (
    <header className="ch-h-head" data-canopy-head="tight">
      <span className="ch-h-head__date">{data.todayLabel}</span>
      <h1 className="ch-display">{data.greeting}</h1>
      <div className="ch-h-head__actions">
        <Button data-ctl="CTL-P002-058" leftIcon={MessageSquare} href={messageCoachHref(data.coachUserId)}>
          Message coach
        </Button>
        {post && (
          <Button data-ctl="CTL-P002-059" variant="primary" leftIcon={Plus} href={post}>
            New round
          </Button>
        )}
      </div>
    </header>
  );
}

/** Up next inside the week (Player - Home.html `pv-next`): type, when, where, and the countdown. */
export function DeskNext({ e, frozen }: { e: ChHomeEvent; frozen?: string }) {
  const t = useChClockText();
  const clock = useChClock();
  // P-14: a changed event wears a badge in the kicker and its old value struck under the range, until Got it.
  const mark = useRowMark()(e);
  const was = mark && !mark.change.partial ? markSub(e.location, mark.change, clock, false) : null;
  const ticking = useNow();
  const now = frozen ? new Date(frozen) : ticking;
  const when = whenLabel(e, now);
  return (
    <Link data-ctl="CTL-P002-060" href={eventHref(e)} className="ch-ph-next">
      <span className="ch-ph-next__k">
        <span>
          <Icon icon={TYPE_ICON[e.type]} size={13} />
          Up next · {TYPE_LABEL[e.type]}
          {mark && <MarkBadge change={mark.change} />}
        </span>
        <span className={'ch-num' + (when.soon ? ' is-soon' : '')}>{t(when.text)}</span>
      </span>
      <span className="ch-ph-next__t">{e.title}</span>
      <span className="ch-ph-next__m ch-num">{[t(e.rangeLabel), e.location].filter(Boolean).join(' · ')}</span>
      {was && <span className="ch-ph-next__m ch-num">{was}</span>}
      <MineBadge mine={e.mine} />
      {countdownTo(e) && <Countdown to={countdownTo(e)!} frozen={frozen} lead={e.trip ? 'Leaves in' : undefined} />}
      <LinkPending />
    </Link>
  );
}

/**
 * A player with nothing yet: no rounds, nothing on the calendar, and every read answered. With events and no round,
 * the loaded page keeps the week and shows the welcome in place of the rounds (NoRoundsYet).
 */
export function isPlayerFirstRun(data: ChPlayerHome): boolean {
  // A day on the road (F-0001) or an event after this week (F-0006) is on the schedule too. What comes after the week
  // (trips, later events), what the coach is waiting on and the schedule's recent changes must have answered too: the
  // first run draws none of their notices (CH-2223, CH-2225, CH-2224).
  return (
    noRoundsYet(data) &&
    !data.week.error &&
    !data.afterError &&
    !data.asksError &&
    !data.changesError &&
    // Nor is a player new while the coach waits on them: the welcome draws no asks, so two posts to acknowledge went
    // unseen on Home while Messages counted them (iPhone pass, 12 Dec 2026).
    !hasAsks(data.asks) &&
    !data.next &&
    !data.after &&
    data.week.days.every((d) => d.eventCount === 0 && !d.trip)
  );
}

function hasAsks(asks: ChPlayerHome['asks']): boolean {
  return !!asks && (asks.rsvps > 0 || asks.acks > 0 || asks.tasksDue > 0 || (asks.items?.length ?? 0) > 0);
}

/** The v2 first-run page empty state (gh-states.jsx, EMPTY.home.player; D-71). */
function PlayerFirstRun({ data, own }: { data: ChPlayerHome; own?: ReactNode }) {
  const start = postRoundHref();
  const classes = rebuiltHref('/golf/dashboard/classes', 'player');
  return (
    // `--first`: the framed head on desktop, as the loaded page has (states audit, 2026-10-08), and the Ledger's page
    // intro on the phone (home.css "Player Home on the phone").
    <main className="ch-h-main ch-h-main--first is-player" data-canopy="">
      <header className="ch-h-head" data-canopy-head="tight">
        <span className="ch-h-head__date">{data.todayLabel}</span>
        <h1 className="ch-display">{data.greeting}</h1>
      </header>
      {own}
      <EmptyState
        size="page"
        code="CH-2312"
        shape="rows"
        title="Welcome to the team"
        body="Your stats start with the first round you post. Your coach’s team updates and your schedule show up here too."
        action={
          start ? (
            <Button data-ctl="CTL-P002-061" variant="primary" leftIcon={Plus} href={start}>
              New round
            </Button>
          ) : undefined
        }
        secondaryAction={
          classes ? (
            <Button data-ctl="CTL-P002-062" leftIcon={GraduationCap} href={classes}>
              Add classes
            </Button>
          ) : undefined
        }
      />
    </main>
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
