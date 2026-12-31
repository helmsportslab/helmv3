'use client';

import { groupLabel } from '@/lib/golf/group-label';
import { CH_SECTION_ICON } from '../../shell/nav';
import { useState, type ReactNode } from 'react';
import type { ChPlayerPracticeHome } from '../../data/practice-home-shape';
import { clockBare } from '../../data/practice-home-time';
import { listInWords } from '../../lib/hub-tab-logic';
import { useNow } from '../../lib/use-now';
import { useChPhone } from '../../lib/use-phone';
import { PhoneTop } from '../../shell/phone-chrome';
import { Avatar } from '../../ui/Avatar';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { LargeTitle } from '../../ui/LargeTitle';
import { EmptyState } from '../../ui/States';
import { stopsAt, type PlayerStop } from '../coachhelm/plan/player/PlayerPractice';
import { PlanChangeWatch } from '../coachhelm/plan/player/PlanChangeWatch';
import { Swap } from '../../ui/Swap';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { SeeDrill } from './DrillSheet';
import { StopScore, type PlayerScoring } from './ScoreEntry';
import { wholeFacts } from './facts';
import { PlanRows, WeekStrip, onCalendarWords } from './PracticeHome';

/** How many of the player's stops the home card shows before "Open plan": the one on now, the next, and one more. */
const HOME_STOPS = 3;

/**
 * Practice, the player's tab (S-PRC.ply-home): their own next practice drawn as their plan page draws it (one card, one drawing: `.ch-cpv .art`),
 * then the week's practices, the ones to come and past plans. A practice with no plan yet is named with its time and place (PRAC-C3). Never a draft, a Why or another group's stops: it reads live versions only.
 */
/**
 * PRAC-6 (owner pick A, 3 Dec 2026): during practice the card leads with the stop on now, the way Run reads for a coach: Now, until
 * when and the minutes left, the drill as published (else the place) large, a quiet bar of what is left of it. Worked out on this
 * phone from the stop's own times, every 30 seconds and the moment the page is back in view.
 */
export function NowStop({ stop, now, zone, nextTime, score = null }: { /** The drill's own score entry (PRAC-C15). */ score?: ReactNode; stop: PlayerStop; now: number; zone?: string; nextTime?: string }) {
  if (stop.startsAt == null || stop.endsAt == null) return null;
  const minLeft = Math.max(1, Math.ceil((stop.endsAt - now) / 60_000));
  const until = zone ? clockBare(new Date(stop.endsAt), zone) : nextTime;
  const left = Math.max(0, Math.min(1, (stop.endsAt - now) / Math.max(60_000, stop.endsAt - stop.startsAt)));
  return (
    <div className="ch-prc-plynow" data-ch="player-now">
      <p className="ch-prc-plynow__k ch-num">
        <span className="now">Now</span>
        {until ? `until ${until} · ${minLeft} min` : `${minLeft} min left`}
      </p>
      {/* The next stop takes Now's place by itself: its name and where change hands together, as Run's do for the coach (MO-8). */}
      <Swap swapKey={stop.startsAt} className="ch-prc-run__swap">
        <b className="ch-prc-plynow__big">{stop.drill?.name ?? stop.place}</b>
        {(stop.drill ? stop.place : stop.line) && <p className="ch-prc-plynow__l">{stop.drill ? stop.place : wholeFacts(stop.line)}</p>}
      </Swap>
      {stop.drill && <SeeDrill drill={stop.drill} />}
      {score}
      <span className="ch-prc-run__bar" aria-hidden="true">
        <i style={{ transform: `scaleX(${Math.round(left * 1000) / 1000})`, transformOrigin: 'left' }} />
      </span>
    </div>
  );
}

export function PlayerPracticeHome({ data, below = null, ownWork = null, scoring = null }: { /** The next practice's scored drills: the stop on now takes its score. */ scoring?: PlayerScoring | null; data: ChPlayerPracticeHome; /** What sits under the week: what didn't load, and scores still waiting to send. */ below?: ReactNode; /** PRAC-6: the next practice's own work, checked off on the card (F3). */ ownWork?: ReactNode }) {
  const phone = useChPhone();
  const waiting = data.waiting ?? null;
  const none = !data.next && !waiting && !data.upcoming.length && !data.past.length;
  const next = data.next;
  // Now and Next by this phone's clock, every 30 seconds and on a return to the page, as Run keeps time (PRAC-6; tab scout
  // 2026-12-03: they stayed as the page loaded). Until the first tick (and on the server), or for stops without clock times, the
  // loader's own flags stand, so hydration never disagrees.
  const ticking = useNow(30_000, { onVisible: true });
  const all = next ? (ticking && next.stops.some((s) => s.startsAt != null) ? stopsAt(next.stops, ticking.getTime()) : next.stops) : [];
  // Start at the stop that is on now (or next), so the card is about this minute, not 2:00.
  const at = Math.max(0, all.findIndex((s) => s.now || s.next));
  const stops = all.slice(at, at + HOME_STOPS);
  const scored = scoring?.drills.find((d) => d.blockId === stops[0]?.blockId && d.drillId === stops[0]?.drillId);
  const [pastShown, setPastShown] = useState(20);
  // On a desk the week runs across the top and the next practice leads the left, its plans listed beside it.
  return (
    <main className={'ch-page ch-prc ch-prc--ply' + (phone ? ' is-phone' : '') + (next || waiting ? ' has-next' : '')} data-ch="practice" aria-labelledby="ch-prc-title">
      {phone && <PhoneTop start heading={false} title="Practice" />}
      {next?.planId && next.version != null && <PlanChangeWatch planId={next.planId} version={next.version} stops={next.stops} />}
      <header className="ch-prc-h">
        <div>
          <LargeTitle id="ch-prc-title">Practice</LargeTitle>
          {(waiting || next) && <p className="ch-prc-h__line">{waiting ? waiting.day : next!.context}</p>}
        </div>
      </header>
      {/* One column on a desk: the next practice, then what sits under it. Apart, they shared a grid cell and printed over one another. */}
      <div className="ch-prc-ply__lead">
      {/* Each section fails on its own (GAP-S-10): the rest of Practice keeps working. */}
      {(next || waiting) && (
        <SectionBoundary surface="practice.today" label="Your next practice" code="CH-13204">
        <div className="ch-cpv ch-cpv-ply ch-prc-today">
          {waiting && (
            <section className="art" aria-label="Next practice">
              <header className="art-h">
                <span className="tile">
                  <Icon icon={CH_SECTION_ICON.practice} size={18} />
                </span>
                <div className="hd">
                  <span className="t">{waiting.title}</span>
                  <span className="m ch-num">{wholeFacts([waiting.date, waiting.time, waiting.place].filter(Boolean).join(' · '))}</span>
                </div>
              </header>
              <div className="focus">No plan yet. You’ll get an alert when your coach posts it.</div>
            </section>
          )}
          {next && (
          <>
          <section className="art" aria-label={waiting ? 'Next plan' : 'Next practice'}>
            <header className="art-h">
              <span className="tile">
                <Icon icon={CH_SECTION_ICON.practice} size={18} />
              </span>
              <div className="hd">
                <span className="t">{next.title}</span>
                {/* With a nearer practice above it, this one says its own day: the page's line is the nearer one's. */}
                <span className="m ch-num">{wholeFacts(waiting ? `${next.context} · ${next.when}` : next.when)}</span>
                {next.onCalendar && <span className="m ch-num">{onCalendarWords(next.onCalendar)}</span>}
              </div>
            </header>
            {next.focus && <div className="focus">{next.focus}</div>}
            {next.group && (
              <div className="grpl">
                <span className="avs" aria-hidden="true">
                  {[...(next.group.me ? [next.group.me] : []), ...next.group.mates].slice(0, 3).map((m) => (
                    <Avatar key={m} name={m} size="xs" />
                  ))}
                </span>
                <span>
                  <b>{groupLabel(next.group.name)}</b>
                  {next.group.mates.length > 0 && ` · with ${listInWords(next.group.mates)}`}
                </span>
              </div>
            )}
          </section>
          {/* PRAC-6: during practice the stop on now leads, then the rest from the next one. */}
          {ticking && stops[0]?.now && stops[0].endsAt != null && (
            <section className="art" aria-label="Now">
              <NowStop stop={stops[0]} now={ticking.getTime()} zone={next.zone} nextTime={stops[1]?.time} score={scoring && scored && <StopScore key={`${scored.blockId}:${scored.drillId}`} scoring={scoring} drill={scored} named={!stops[0].drill} />} />
            </section>
          )}
          {/* F3's own check (OwnWorkCheck draws its own card), here so the player ticks it off without opening the plan. */}
          {ownWork}
          {stops.length > 0 && (
            <section className="art" aria-label="Your stops">
              {(ticking && stops[0]?.now && stops[0].endsAt != null ? stops.slice(1) : stops).map((s, i) => (
                <div className="stop" key={`${s.startsAt ?? s.time}:${i}`} aria-current={s.now ? 'step' : undefined}>
                  <span className="tm ch-num">{s.time}</span>
                  <div>
                    <div className="pl">{s.place}</div>
                    {s.line && <div className="dr">{wholeFacts(s.line)}</div>}
                  </div>
                  {s.now ? <span className="now">Now</span> : s.next ? <span className="nx">Next</span> : <span />}
                </div>
              ))}
            </section>
          )}
          <Button data-ctl="CTL-P017-039" variant="primary" href={next.planHref} className="ch-prc-today__go">
            {next.stops.length > stops.length ? `Open plan · ${next.stops.length} stops` : 'Open plan'}
          </Button>
          </>
          )}
        </div>
        </SectionBoundary>
      )}
      {below}
      </div>
      {none ? (
        // L-081: the empty box was a dead end with no date and no way on; the calendar is where the team's practices are.
        <EmptyState
          compact
          kind="first-run"
          title="No practices coming up"
          body="When your coach adds one, its time and place show here, then its plan."
          code="CH-13397"
          action={
            <Button data-ctl="CTL-P017-040" variant="ghost" href="/golf/dashboard/calendar">
              See calendar
            </Button>
          }
        />
      ) : (
        <section className="ch-prc-sec" aria-labelledby="ch-prc-wk">
          {/* Read, not drawn (law 1): the tiles carry the week, as on the coach's page. */}
          <h2 id="ch-prc-wk" className="ch-sr-only">This week</h2>
          <SectionBoundary surface="practice.week" label="This week" code="CH-13204">
            <WeekStrip week={data.week} player />
          </SectionBoundary>
        </section>
      )}
      <div className="ch-prc-ply__lists">
      {data.upcoming.length > 0 && (
        <section className="ch-prc-sec" aria-labelledby="ch-prc-up">
          <h2 id="ch-prc-up">Coming up</h2>
          <SectionBoundary surface="practice.upcoming" label="Coming up" code="CH-13204">
            <PlanRows rows={data.upcoming} label="Coming up" player />
          </SectionBoundary>
        </section>
      )}
      {data.past.length > 0 && (
        <section className="ch-prc-sec" aria-labelledby="ch-prc-past">
          <h2 id="ch-prc-past">Past plans</h2>
          <SectionBoundary surface="practice.past" label="Past plans" code="CH-13204">
            <PlanRows rows={data.past.slice(0, pastShown)} label="Past plans" player />
          </SectionBoundary>
          {data.past.length > pastShown && (
            <Button data-ctl="CTL-P017-152" onClick={() => setPastShown((n) => n + 20)}>
              Show more
            </Button>
          )}
        </section>
      )}
      </div>
    </main>
  );
}
