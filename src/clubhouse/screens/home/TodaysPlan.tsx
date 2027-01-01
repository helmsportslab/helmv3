'use client';

import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { plural } from '../../lib/plural';
import { Button } from '../../ui/Button';
import { HomeTile, TileBlock } from './HomeTile';
import { weekAhead, type WeekUpcoming } from './board-model';
import { CALENDAR } from './event-links';
import { PLAN_REASSURE, coachTodaysPlan, playerTodaysPlan, wordsFitPhone, type PlanBlock, type PlanEnds, type TodaysPlanView } from './todays-plan-model';

import type { ChHomeDay } from '../../data/home';
import { weekdayMonthDay } from '../../lib/dates';
import { useChClockText } from '../../lib/use-clock';
import { rebuiltHref } from '../../shell/nav';
import type { ChPlayerPracticeHome, ChPracticeHome, ChPracticeLoad } from '../../data/practice-home-shape';

/**
 * RD-002 Today's plan: the day's blocks drawn to scale, for a coach and a player. One card for every state the package lists:
 * published, draft, updated and done (with a chip for the coach), no plan written, plan not posted, no practice today, failed,
 * and unavailable (not drawn). It draws through HomeTile, so loading, failed and empty look like every other card's.
 *
 * The strip is this file's own (a PlanStrip), coloured by time and not by kind of drill: the block that is on or next is
 * --ch-green-500 with a white label, later blocks --ch-green-50, past blocks --ch-bg-subtle. The fill moves to the next block when
 * a block's start passes (the card re-reads the clock each minute), as a 260 ms background transition.
 */
type Who = 'coach' | 'player';

/** The minute the card draws, kept current: the server's clock first (so the first client frame matches the server's), then each minute. */
function useMinuteClock(serverNow: number): number {
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const toNextMinute = 60_000 - (Date.now() % 60_000);
    let every: ReturnType<typeof setInterval> | undefined;
    const first = setTimeout(() => {
      tick();
      every = setInterval(tick, 60_000);
    }, toNextMinute);
    return () => {
      clearTimeout(first);
      if (every) clearInterval(every);
    };
  }, []);
  return now;
}

/** "3:30 PM" as the big time and its small PM; "All day" stays one piece. */
function TimeFigure({ time }: { time: string }) {
  const m = /^(\d{1,2}:\d{2})\s*([AP]M)$/i.exec(time);
  return (
    <span className="ch-h-plan__time ch-num">
      {m ? (
        <>
          {m[1]}
          <span className="ch-h-plan__ampm">{m[2]!.toUpperCase()}</span>
        </>
      ) : (
        time
      )}
    </span>
  );
}

/** The strip's words: what is drawn is what is said. */
const stripLabel = (blocks: readonly PlanBlock[]) => {
  const total = blocks.reduce((n, b) => n + b.min, 0);
  return `${plural(blocks.length, 'block')}, ${total} min: ${blocks.map((b) => `${b.name} ${b.min} min${b.state === 'next' ? ' (up)' : ''}`).join(', ')}`;
};

const useBrowserLayoutEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;
/** A name may take this many lines in its block; past that it is a tall thin column, and the list under the strip reads better. */
const NAME_LINES = 3;

/**
 * Which blocks have room for their name, whole words on at most three lines. The model's phone estimate until the strip is drawn, then
 * its own measure, again whenever the strip's size or the fonts change. A name with no room stays in its block unseen, at the same
 * width, so it can be measured again when the strip grows.
 */
function useWordsFit(blocks: readonly PlanBlock[]) {
  const bar = useRef<HTMLDivElement>(null);
  const names = blocks.map((b) => `${b.name}:${b.min}`).join('|');
  const [measured, setMeasured] = useState<{ names: string; fits: boolean[] } | null>(null);
  useBrowserLayoutEffect(() => {
    const el = bar.current;
    if (!el) return;
    const measure = () => {
      const spans = [...el.children].map((seg) => seg.querySelector<HTMLElement>(':scope > span'));
      // Nothing laid out (a hidden card, a strip too narrow to write on): keep the last answer.
      if (!spans.some((s) => s && s.clientWidth > 0)) return;
      const fits = spans.map((s) => !!s && s.scrollWidth <= s.clientWidth && !(s.offsetHeight > NAME_LINES * parseFloat(getComputedStyle(s).lineHeight) + 1));
      setMeasured((was) => (was?.names === names && was.fits.every((f, i) => f === fits[i]) ? was : { names, fits }));
    };
    measure();
    const watch = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    watch?.observe(el);
    window.addEventListener('resize', measure);
    let live = true;
    void document.fonts?.ready.then(() => live && measure());
    return () => {
      live = false;
      watch?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [names]);
  return { bar, fits: measured?.names === names ? measured.fits : wordsFitPhone(blocks) };
}

function PlanStrip({ blocks, ends, outline = false }: { blocks: readonly PlanBlock[]; ends: PlanEnds | null; outline?: boolean }) {
  const { bar, fits } = useWordsFit(blocks);
  return (
    <div className={'ch-h-plan__strip' + (outline ? ' is-outline' : '')}>
      <div ref={bar} className="ch-h-plan__bar" {...(outline ? { 'aria-hidden': true } : { role: 'img', 'aria-label': stripLabel(blocks) })}>
        {blocks.map((b, i) => (
          <i key={b.key} className="ch-h-plan__seg" data-state={b.state} data-tight={b.fits && !fits[i] ? '' : undefined} style={{ flexGrow: b.min }}>
            {b.fits && (
              <>
                <span>{b.name}</span>
                <small>{b.min} min</small>
              </>
            )}
          </i>
        ))}
      </div>
      {ends && (
        <div className="ch-h-plan__ends ch-num" aria-hidden="true">
          <span>{ends.from}</span>
          {ends.mid && (
            <span className="is-mid" style={{ left: `${Math.round(ends.mid.at * 1000) / 10}%` }}>
              {ends.mid.label}
            </span>
          )}
          {ends.to && <span>{ends.to}</span>}
        </div>
      )}
      {!outline && blocks.length > 0 && (
        <p className={fits.every(Boolean) ? 'ch-h-plan__names is-repeated' : 'ch-h-plan__names'} aria-hidden="true">
          {blocks.map((b) => b.name).join(', ')}
        </p>
      )}
    </div>
  );
}

/** Five outlined blocks, four equal and the fifth 0.4 wide, the loaded strip's height: the empty card's own visual. */
const OUTLINE_BLOCKS: PlanBlock[] = [1, 1, 1, 1, 0.4].map((min, i) => ({ key: `o${i}`, min, name: '', fits: false, state: 'later' }));

/** The card, from its model. Exported so the board's skeleton and the preview can draw a state without the loaders. */
export function TodaysPlanCard({ view, who, withAction = true, quiet = false, next = null }: { view: TodaysPlanView; who: Who; /** The week's next practice, said when there is none today. */ next?: WeekUpcoming | null; /** Two or more cards failed: this one keeps its title and says "Didn’t load" (C-7). */ quiet?: boolean; /** False when an earlier card on the page already carries this action: each action shows once a page. */ withAction?: boolean }) {
  const t = useChClockText();
  if (view.kind === 'hidden') return null;
  if (view.kind === 'failed') return <HomeTile tile="plan" title="Today’s plan" mode="failed" what="Today’s plan" reassure={PLAN_REASSURE} quiet={quiet} visual={<PlanStrip blocks={OUTLINE_BLOCKS} ends={null} outline />} />;
  const newPlan =
    who === 'coach' && withAction ? (
      <Button data-ctl="CTL-P002-090" variant="primary" size="md" href="/golf/dashboard/practice?new=1">
        New plan
      </Button>
    ) : undefined;
  if (view.kind === 'none' && next) {
    const calendar = rebuiltHref(CALENDAR, who);
    return (
      <HomeTile data-ctl="CTL-P002-116" tile="plan" title="Today’s plan" meta="No practice today" href={calendar && `${calendar}?date=${next.date}&event=${next.id}`} linkLabel={`Open the next practice, ${next.title}`}>
        <div className="ch-h-plan__next">
          <p className="ch-h-plan__label">Next practice</p>
          <div className="ch-h-plan__head">
            <TimeFigure time={t(next.time)} />
            <span className="ch-h-plan__what">
              <b>{next.title}</b>
              <span>{next.day === 'Tomorrow' ? `Tomorrow, ${weekdayMonthDay(next.date).split(', ')[1]}` : weekdayMonthDay(next.date)}</span>
            </span>
          </div>
        </div>
        {newPlan ? <div>{newPlan}</div> : <p className="ch-h-plan__names">{who === 'coach' ? 'A plan you publish shows here block by block.' : 'Once your coach posts its plan, the blocks show here.'}</p>}
      </HomeTile>
    );
  }
  if (view.kind === 'none') {
    return (
      <HomeTile
        tile="plan"
        title="Today’s plan"
        mode="empty"
        visual={<PlanStrip blocks={OUTLINE_BLOCKS} ends={null} outline />}
        line="No practice today"
        sentence={who === 'coach' ? 'A plan you publish shows here as the day’s blocks, in order.' : 'When your coach posts a plan, the day shows here block by block.'}
        action={newPlan}
      />
    );
  }
  if (view.kind === 'done') {
    return (
      <HomeTile
        tile="plan"
        title="Today’s plan"
        chip="Done"
        mode="empty"
        visual={
          <>
            <div className="ch-h-plan__head is-outline">
              <TimeFigure time={view.time} />
            </div>
            <PlanStrip blocks={OUTLINE_BLOCKS} ends={null} outline />
          </>
        }
        line="No plan added for today’s practice"
        sentence="A plan you publish shows here as the day’s blocks, in order."
      />
    );
  }
  if (view.kind === 'noplan') {
    return (
      <HomeTile
        tile="plan"
        title="Today’s plan"
        mode="empty"
        visual={
          <>
            <div className="ch-h-plan__head is-outline">
              <TimeFigure time={view.time} />
              <span className="ch-h-plan__what">
                <b>{view.title}</b>
                {view.place && <span>{view.place}</span>}
              </span>
            </div>
            <PlanStrip blocks={OUTLINE_BLOCKS} ends={null} outline />
          </>
        }
        line="No plan written yet"
        sentence="Players see the blocks here once you publish it."
        action={
          withAction ? (
            <Button data-ctl="CTL-P002-102" variant="primary" size="md" href={view.newHref}>
              New plan
            </Button>
          ) : undefined
        }
      />
    );
  }
  if (view.kind === 'unposted') {
    return (
      <HomeTile
        tile="plan"
        title="Today’s plan"
        mode="empty"
        visual={
          <>
            <div className="ch-h-plan__head is-outline">
              <TimeFigure time={view.time} />
              <span className="ch-h-plan__what">
                <b>{view.title}</b>
                {view.place && <span>{view.place}</span>}
              </span>
            </div>
            <PlanStrip blocks={OUTLINE_BLOCKS} ends={null} outline />
          </>
        }
        line={view.over ? 'Practice is over' : 'No plan yet'}
        sentence={view.over ? 'No plan was posted for it.' : 'You’ll get an alert when your coach posts it.'}
      />
    );
  }
  const detail = [view.place, view.minutes ? `${view.minutes} min` : ''].filter(Boolean).join(' · ');
  return (
    <HomeTile data-ctl="CTL-P002-103" tile="plan" title="Today’s plan" chip={view.chip ?? undefined} href={view.href} linkLabel="Open today’s plan">
      <div className="ch-h-plan__head">
        <TimeFigure time={view.time} />
        <span className="ch-h-plan__what">
          <b>{view.title}</b>
          {detail && <span>{detail}</span>}
        </span>
      </div>
      {view.blocks.length > 0 && (
        <>
          {view.label && <p className="ch-h-plan__label">{view.label}</p>}
          <PlanStrip blocks={view.blocks} ends={view.ends} />
        </>
      )}
    </HomeTile>
  );
}

/** Today's plan while the page loads: the card's title and grey blocks where the time, the title and the strip go. */
export function TodaysPlanSkeleton() {
  return (
    <HomeTile tile="plan" title="Today’s plan" mode="loading">
      <div className="ch-h-plan__head">
        <TileBlock w="104px" h={34} />
        <span className="ch-h-plan__what">
          <TileBlock w="70%" h={20} />
          <TileBlock w="50%" h={16} />
        </span>
      </div>
      <TileBlock h={56} />
    </HomeTile>
  );
}

/** The widget on the board: the loader's answer, drawn for the viewer's role. `serverNow` is when the page was read. */
export function TodaysPlan(props: ({ who: 'coach'; practice: ChPracticeLoad<ChPracticeHome> } | { who: 'player'; practice: ChPracticeLoad<ChPlayerPracticeHome> }) & { serverNow: number; withAction?: boolean; quiet?: boolean; /** This week's days: with no practice today, the card says when the next one is. */ days?: readonly ChHomeDay[] }) {
  const now = useMinuteClock(props.serverNow);
  const view = props.who === 'coach' ? coachTodaysPlan(props.practice, now) : playerTodaysPlan(props.practice, now);
  return <TodaysPlanCard view={view} who={props.who} withAction={props.withAction} quiet={props.quiet} next={weekAhead(props.days ?? [], null).find((e) => e.type === 'practice' && !e.today) ?? null} />;
}
