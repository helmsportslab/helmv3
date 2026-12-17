'use client';

import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Flag, GraduationCap, MessageSquare, Plus } from 'lucide-react';
import { useMemo, useState, type MouseEvent } from 'react';
import type { ChPlayerHome } from '../../data/player-home';
import type { ChPlayerLive } from '../../data/live-rounds';
import { Button } from '../../ui/Button';
import { FigureRow } from '../../ui/Ledger';
import { EmptyState } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { Nine } from '../../ui/Nine';
import { PageRefreshNotice, RefreshNotice } from '../../ui/RefreshNotice';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { changeTone, formatSigned, formatToPar } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { haptic } from '../../lib/haptics';
import { useNow } from '../../lib/use-now';
import { usePhoneHero } from '../../shell/phone-chrome';
import { rebuiltHref } from '../../shell/nav';
import { CoachAsks } from './CoachAsks';
import { asksToAccept } from './UpNextAccept';
import { Countdown } from './Countdown';
import { countdownTo, liveNext } from './event-links';
import { useHomeNextEnded } from './use-day-rollover';
import { Swap } from '../../ui/Swap';
import { Today, UpNext, WeekStrip } from './HomePhone';
import { NextBeyond } from './NextBeyond';
import { SinceYouLooked } from './DayCard';
import { noRoundsYet, phoneFailedParts, playerFailedParts } from './model';
import { OwnLiveCard } from './OwnLiveCard';
import { TeammatesLiveCard } from './TeammatesLiveCard';
import { PlayerGame } from './PlayerGame';
import { messageCoachHref, MY_STATS, postRoundHref, roundHref } from './player-links';
import { GirViz, PuttsViz, SgViz } from './RoundViz';
import { noCardNote, pageIndex, pageStep, roundSaid } from './latest-round-model';
import { carryTo } from '../../lib/carry';
import { carriedLatestRound } from './latest-carry';
import { EMPTY_COPY } from '../../ui/Notices';

/**
 * The player's phone Home (v2, design/handoff/Player - Home - Mobile.html,
 * m-player-home.jsx), in the Mobile clubhouse pass (owner, 2026-10-08): on the
 * parchment sheet, the day, the greeting, Up next with its countdown as the one
 * green feature card, and Message coach / Start a round, and what the coach is
 * waiting on (CoachAsks); then, flush under
 * engraved rules, the week with today's timeline, the latest round (paged, its
 * scorecard inline), scoring and the parts of the game. Same loader and
 * catalog as desktop.
 */
export function PlayerHomePhone({ data, now: frozen, live, playerId }: { data: ChPlayerHome; now?: string; /** The player's live round and their team's (P-6); omitted, the own card is not drawn. */ live?: ChPlayerLive; playerId?: string }) {
  usePhoneHero(true);
  const ticking = useNow();
  const now = useMemo(() => (frozen ? new Date(frozen) : ticking), [frozen, ticking]);
  // Nothing on this week: no event, and no day on the road (F-0001).
  const nothingAhead = !data.week.error && !data.next && data.week.days.every((d) => d.eventCount === 0 && !d.trip);
  // HOME-3: once the event in Up next ends, the card moves on to the next timed one today; with none, the page asks once.
  const { e: next, ask } = liveNext(data.next, data.today, now);
  useHomeNextEnded(ask ? (next?.id ?? null) : null, frozen !== undefined);
  const until = next ? countdownTo(next) : null;
  const post = postRoundHref();
  // Two or more failed reads are told once under the greeting, with one Try again; each part keeps its title (CH-1209).
  const failed = [...playerFailedParts(data), ...phoneFailedParts(data)];
  const covered = failed.length > 1;

  return (
    <main className="ch-hm ch-hm--player" aria-label="Home">
      {/* Owner, 2026-10-06: the CoachHelm brief no longer sits between the greeting and Up next on the player's phone. */}
      <header className="ch-hm-hero is-player">
        <span className="ch-hm-hero__date">{data.todayLabel}</span>
        <h1>{data.greeting}</h1>
        <PageRefreshNotice parts={failed} />
        <SectionBoundary surface="home.upNext" label="Up next" code="CH-2213">
          {data.week.error ? (
            // On the sheet, not in the green card: inside it the notice took the card's ivory ink and its words vanished.
            <RefreshNotice code="CH-2201" title="This week’s schedule didn’t load" body="Your events are safe. Try again." covered={covered} />
          ) : next ? (
            // Keyed by the event, so a card that moves on (HOME-3) starts fresh (NA-7's reply state included) and crossfades.
            <Swap swapKey={next.id}>
              <UpNext key={next.id} e={next} now={now} kicker="Up next">
                {/* A trip counts down to when it leaves (F-0001); an all-day event has no time to count to. */}
                {until && <Countdown to={until} frozen={frozen} lead={next.trip ? 'Leaves in' : undefined} />}
              </UpNext>
            </Swap>
          ) : data.afterError ? (
            // Nothing left this week, and the trips or the later events didn't load: what's next is unknown (CH-2223).
            <RefreshNotice code="CH-2223" title="Up next didn’t load" body="Your events are safe. Try again." covered={covered} />
          ) : data.after ? (
            // Nothing left this week, but something after it (F-0006): never "No events scheduled".
            <NextBeyond e={data.after} />
          ) : (
            <div className="ch-hm-next is-static" data-ch-code="CH-2309">
              <span className="ch-hm-next__k">
                <span className="ch-hm-next__type">
                  <Icon icon={CalendarDays} size={13} />
                  Up next
                </span>
              </span>
              <EmptyState kind="first-run" icon={CalendarDays} title={EMPTY_COPY.noEvents('coming up')} body="Your coach’s practices and events will show here with a countdown." />
            </div>
          )}
        </SectionBoundary>
        {/* On the parchment the hero's two keys are the shared buttons: Start a round the one primary, Message coach
            the quiet one beside it (both tap lightly, D-70). */}
        <div className="ch-ph-acts">
          <Button data-ctl="CTL-P002-063" size="lg" leftIcon={MessageSquare} href={messageCoachHref(data.coachUserId)}>
            Message coach
          </Button>
          {post && (
            <Button data-ctl="CTL-P002-064" size="lg" variant="primary" leftIcon={Plus} href={post}>
              New round
            </Button>
          )}
        </div>
        {/* HOME-6: the asks themselves, answered here; the event Up next asks about is not listed twice (NA-7). */}
        <CoachAsks asks={data.asks} error={!!data.asksError} covered={covered} upNext={next && asksToAccept(next) ? next.id : null} today={data.clock?.day ?? null} />
      </header>

      <div className="ch-hm-body">
        {live && playerId && (
          <SectionBoundary surface="home.live" label="Round in progress">
            <OwnLiveCard initial={live.snapshot} playerId={playerId} legs={live.legs} frozen={frozen !== undefined} now={frozen !== undefined ? Date.parse(frozen) : undefined} />
            <TeammatesLiveCard initial={live.snapshot} playerId={playerId} frozen={frozen !== undefined} now={frozen !== undefined ? Date.parse(frozen) : undefined} />
          </SectionBoundary>
        )}
        {/* P-14: what the coach changed on the schedule since this device last looked (changes only; a player sees no teammate's rounds here). */}
        <SinceYouLooked rounds={[]} event={null} changes={data.changes ?? []} changesError={!!data.changesError} covered={covered} onOpenRound={() => {}} />
        {!data.week.error && !nothingAhead ? (
          <SectionBoundary surface="home.week" label="This week" code="CH-2205">
            {/* The board's Today is a small label inside This week, not a section of its own. */}
            <WeekStrip days={data.week.days} note={data.weekNote}>
              <SectionBoundary surface="home.today" label="Today" code="CH-2214">
                <Today inline list={data.today} now={now} failed={false} quiet={false} canPlan={false} />
              </SectionBoundary>
            </WeekStrip>
          </SectionBoundary>
        ) : nothingAhead && !data.after ? null : (
          // Nothing ahead at all: Up next already says "No events scheduled", so Today's "Nothing scheduled" would
          // say it twice (Nick, 20 Nov 2026). With something after this week, Today still says today is clear.
          <SectionBoundary surface="home.today" label="Today" code="CH-2214">
            <Today list={data.today} now={now} failed={data.week.error} quiet={nothingAhead} canPlan={false} />
          </SectionBoundary>
        )}
        {noRoundsYet(data) ? (
          <NoRoundsYet />
        ) : (
          <>
            <SectionBoundary surface="home.latestRound" label="Your latest round" code="CH-2206">
              <Latest data={data.latest} covered={covered} nines={!!data.hasRounds} />
            </SectionBoundary>
            <SectionBoundary surface="home.game" label="Your scoring" code="CH-2217">
              <PlayerGame data={data} phone covered={covered} />
            </SectionBoundary>
          </>
        )}
      </div>
    </main>
  );
}

/**
 * CH-2312 inside the loaded page (desktop and phone): the team has events but the player has no round yet, so one
 * welcome stands in for the latest round, scoring and the game. Start a round is the head's; Add classes stays.
 */
export function NoRoundsYet() {
  const classes = rebuiltHref('/golf/dashboard/classes', 'player');
  // The welcome names the head's New round, so its words point at a button on the page and not only at Add classes.
  const post = postRoundHref();
  return (
    <EmptyState
      size="page"
      next="page" // #2922: the line points at the head's New round
      code="CH-2312"
      shape="rows"
      title="Welcome to the team"
      body={
        post
          ? 'Post your first round with New round at the top of the page, and your latest round, scoring line and game fill in here.'
          : 'Your stats start with the first round you post. Your latest round, scoring line and game fill in here.'
      }
      secondaryAction={
        classes ? (
          <Button data-ctl="CTL-P002-065" leftIcon={GraduationCap} href={classes}>
            Add classes
          </Button>
        ) : undefined
      }
    />
  );
}

/** `changeTone`'s class as FigureRow's tone: a strokes gained that rounds to zero stays plain. */
const figureTone = (t: string) => (t === 'is-gain' ? 'gain' : t === 'is-loss' ? 'loss' : undefined);

/** Your latest round (board "Latest"): paged through the last three, the scorecard inline. */
function Latest({ data, covered, nines }: { data: ChPlayerHome['latest']; covered: boolean; /** Rounds posted, none of 18 holes (CH-2317). */ nines: boolean }) {
  const [i, setI] = useState(0);
  // HOME-9: what the one live region says after a page (empty until then, so the first paint says nothing).
  const [said, setSaid] = useState('');
  // MO-15: which way the last page went, so the round slides in from the side tapped.
  const [dir, setDir] = useState<1 | -1>(1);
  // A re-read (pull to refresh, the day's rollover) can bring fewer rounds than the page held: the page stays in range.
  const at = pageIndex(i, data.rounds.length);
  const r = data.rounds[at];
  const go = (d: 1 | -1) => {
    haptic('select');
    setDir(d);
    const to = pageStep(at, d, data.rounds.length);
    setI(to);
    const next = data.rounds[to];
    if (next) setSaid(roundSaid(next, to, data.rounds.length, false));
  };
  const [course, ...rest] = (r?.meta ?? '').split(' · ');
  const recap = r ? roundHref(r.id, 'player') : null;
  // MO-13: Open recap leaves what the card shows for the review's skeleton, so its score has a hero to fly into.
  const carry = (e: MouseEvent<HTMLDivElement>) => {
    if (!r || !recap || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    if (!(e.target instanceof Element) || !e.target.closest('a.ch-ph-card__more')) return;
    const carried = carriedLatestRound(r);
    if (carried) carryTo(recap, carried);
  };
  return (
    <section className="ch-hm-sec ch-hm-sec--stat" aria-labelledby="ch-ph-latest">
      <div className="ch-hm-sec__h ch-ph-sec__h">
        <h2 id="ch-ph-latest">Your latest round</h2>
        {data.rounds.length > 1 && (
          <span className="ch-ph-pg">
            {/* Keys: they shrink when pressed, as every button does (`data-ch-press`, CH-1606), and tint (home.css). */}
            <button data-ctl="CTL-P002-066" type="button" aria-label="Previous round" onClick={() => go(-1)} data-ch-press="">
              <Icon icon={ChevronLeft} size={18} />
            </button>
            <span className="ch-num">
              {at + 1} of {data.rounds.length}
            </span>
            <button data-ctl="CTL-P002-067" type="button" aria-label="Next round" onClick={() => go(1)} data-ch-press="">
              <Icon icon={ChevronRight} size={18} />
            </button>
          </span>
        )}
        {/* HOME-9: the pager's one live region says which round is showing, not only "2 of 3". */}
        <span className="ch-sr-only" aria-live="polite">
          {said}
        </span>
      </div>
      {data.error ? (
        <RefreshNotice code="CH-2202" title="Recent rounds didn’t load" body="Posted rounds are safe. Try again." covered={covered} />
      ) : !r ? (
        <EmptyState
          code={nines ? 'CH-2317' : 'CH-2302'}
          shape="rows"
          shapeCount={2}
          title={nines ? 'No 18-hole rounds posted yet this season.' : 'No rounds posted yet this season.'}
          body="Your newest 18-hole round appears here, hole by hole, as soon as you post it."
        />
      ) : (
        // MO-13: the card is the scope Open recap takes its score from (data-ch-share-scope, lib/share-morph.ts).
        <div className="ch-ph-card" data-ch-share-scope="" onClickCapture={carry}>
          {/* MO-15: a page slides the round across in the direction tapped (P002 21601); motion only, the card as it was. */}
          <Swap swapKey={r.id} kind="slide" dir={dir} glideAfter=".ch-hm-sec">
            <div className="ch-ph-rd">
              <span className="ch-h-flag" aria-hidden="true">
                <Icon icon={Flag} size={16} />
              </span>
              <span className="ch-ph-rd__b">
                {/* The course rides the push into the review's title with the score (continuity pass, 2026-12-16). */}
                <b data-ch-share="round-course" data-ch-share-fit="type">
                  {course}
                </b>
                <span>{rest.join(' · ')}</span>
              </span>
              <span className={'ch-hm-score ch-num' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')}>
                {/* MO-13: the score Open recap carries into the review's hero over the push. */}
                <b data-ch-share="round-score">{r.score}</b>
                <em>{formatToPar(r.toPar)}</em>
              </span>
            </div>
            {r.holes ? (
              <div className="ch-ph-nines ch-scoreboard">
                <Nine label="Out" holes={r.holes.filter((h) => h.n <= 9)} caption="Front nine" />
                <Nine label="In" holes={r.holes.filter((h) => h.n > 9)} caption="Back nine" />
              </div>
            ) : (
              <p className="ch-hm-muted" data-ch-code={data.holesError ? 'CH-2203' : 'CH-2303'}>
                {data.holesError ? 'Hole-by-hole scores didn’t load for this round. The total is right.' : noCardNote(r, recap ? 'Open recap' : null)}
              </p>
            )}
            {/* The round's three figures between hairlines (the Ledger's FigureRow), each drawn under its value. */}
            <FigureRow
              items={[
                { label: 'GIR', value: r.gir ?? <NoData />, note: <GirViz gir={r.gir} /> },
                { label: 'Putts', value: r.putts ?? <NoData />, note: <PuttsViz putts={r.putts} /> },
                { label: 'SG', value: formatSigned(r.sg), tone: figureTone(changeTone(r.sg, false)), note: <SgViz sg={r.sg} /> },
              ]}
            />
            {/* The board's "Open recap": the round's own review; My stats when it isn't rebuilt. */}
            <Button data-ctl="CTL-P002-068" variant="ghost" rightIcon={ArrowRight} href={roundHref(r.id, 'player') ?? MY_STATS} ahead={!!roundHref(r.id, 'player')} className="ch-ph-card__more ch-btn--flush-end">
              {roundHref(r.id, 'player') ? 'Open recap' : 'My stats'}
            </Button>
          </Swap>
        </div>
      )}
    </section>
  );
}
