'use client';

import { CalendarDays, ChevronRight, Flag, MessageSquareText, NotebookPen, Rows3, SquarePen, Trophy, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { saveTournamentReflection } from '@/app/golf/actions/tournaments-player';
import { TOUR_REFLECTION_MAX } from '@/lib/golf/tournaments-tables';
import { haptic } from '../../lib/haptics';
import { plural } from '../../lib/plural';
import { seasonLabelOf } from '../../lib/season-start';
import { useAction } from '../../lib/use-action';
import { useRefresh } from '../../lib/use-refresh';
import { BrassSeat } from '../../ui/Brass';
import { Button } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { FeatureCard, LedgerList, LedgerRow } from '../../ui/Ledger';
import { NoData } from '../../ui/NoData';
import { FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { Select } from '../../ui/Select';
import { SideScroll } from '../../ui/SideScroll';
import { EmptyState } from '../../ui/States';
import { TrustChip } from '../../ui/TrustChip';
import { openEvents } from './event-order';
import { LiveStamp, useLiveRefresh } from './live-refresh';
import { daysUntil, firstTeeLabel, formatToPar, inDays, playerShowChip, teamToday, tourDay, tourDayTime, tourRange } from './format';
import { cardLine, HoleSheet } from './HoleSheet';
import { STATUS_WORDS } from './score-entry';
import { OfficialResults, ToPar, TourCard, TourChip, TourCrumb, TourFailed, tourGate, TourHead, TourLoading, TourMain, TourPhoneTop, TourState, useTourPhone } from './parts';
import { useTourPaths } from './paths';
import { TourBars } from './TourBars';
import { CourseCard, daysToGo, RunIn } from './DeskWidgets';
import { DaysOut, MyCourse, MyScoring } from './SeasonWidgets';
import { LeadFigure, ParChart } from './ParChart';
import { useSheet } from './use-sheet';
import { useLeaveGuard } from '../../ui/use-leave-guard';
import { TripSection } from './trip-row';
import type { ChTourPlayerData, ChTourPlayerEvent, ChTourReveal, PlayerEventProps } from './types';
import '../../styles/tournaments-player.css';
import { Textarea } from '../../ui/Input';

const TITLE_ID = 'ch-tour-pl-title';
/** The count shows from here, so the limit never stops typing (or cuts a paste) unannounced. */
const REFLECTION_COUNT_FROM = 200;

/**
 * The player's Tournaments (plan 4.33, 5.11): the list of the season’s events, and one event with the days, tee times and
 * the player's own score for each round, what their coach shared with them, and their reflection. Players only. A player
 * reads their own rows (D-85): teammates’ scores, the team result and the lineup are the coach’s until the reveal opens to
 * players (held file 4, 20261024100300), so they are not drawn here, and the page says so where they would be. The one
 * write is the player's own reflection (`saveTournamentReflection`), which their coach reads in the event's review.
 */
export function PlayerEvent({ data, load, phone: forced }: PlayerEventProps) {
  const phone = useTourPhone(forced);
  const name = data.event ? data.event.event.name : 'Tournaments';
  return tourGate(load, {
    loading: () => (
      <TourLoading view="player" phone={phone} title={name} className="ch-tour-pl">
        <TourBars view={data.event ? 'player-event' : 'player'} phone={phone} />
      </TourLoading>
    ),
    failed: () => <TourFailed view="player" phone={phone} id={TITLE_ID} eyebrow={data.team.label} title={name} className="ch-tour-pl" />,
    ready: () => (data.event ? <EventPage data={data} ev={data.event} phone={phone} /> : <ListPage data={data} phone={phone} />),
  });
}

type ListRow = ChTourPlayerData['list'][number];

/** A line of short facts ("Oct 5 – 7 · Oakmont CC") that wraps between facts, never inside one and never onto a stray dot. */
function Bits({ items }: { items: ReadonlyArray<string | null | false | undefined> }) {
  const shown = items.filter((x): x is string => !!x);
  return (
    <span className="ch-tour-pl-bits">
      <span>
        {shown.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </span>
    </span>
  );
}

/**
 * The list, the coach's season home in the player's terms: the next event as the page's one green card (where, when, how
 * far off, each day with its first tee), the rest of the calendar under it, and the events played as the player's own
 * scores round by round. On a desktop the two stand side by side; a phone runs them in one column.
 */
function ListPage({ data, phone }: { data: ChTourPlayerData; phone: boolean }) {
  const paths = useTourPaths();
  const { refresh, refreshing } = useRefresh();
  const today = teamToday(data.now, data.team.timezone);
  // TRN-C36: an event past its last day stands under Played with its scores pending, never as the next one.
  const { coming: upcoming, toClose } = openEvents(data.list, today);
  const played = [...toClose, ...data.list.filter((x) => x.status === 'complete')].sort((a, b) => b.startDate.localeCompare(a.startDate));
  // One season at a time under Played, the newest played one first; the picker is there once there is a second season.
  const [picked, setPicked] = useState<string | null>(null);
  const seasons = [...new Set(played.map((x) => seasonLabelOf(x.startDate)))];
  const season = picked && seasons.includes(picked) ? picked : seasons[0];
  const shown = played.filter((x) => seasonLabelOf(x.startDate) === season);
  const next = upcoming[0];
  const later = upcoming.slice(1);
  // On a phone a single following event is the green card's foot, not a titled card of one row; two or more keep their card.
  const then = phone && later.length === 1 ? later[0] : undefined;
  const card = next && (
    <NextCard data-ctl="CTL-P016-090" row={next} today={today} timezone={data.team.timezone} href={paths.player(next.eventId)} phone={phone} then={then && { row: then, href: paths.player(then.eventId) }} />
  );
  const rest = later.length > 0 && !then && <LaterRows data-ctl="CTL-P016-091" rows={later} today={today} href={paths.player} />;
  const calendar = data.calendar ?? [];
  const onCalendar = (calendar.length > 0 || data.errors.calendar) && (
    <TourCard id="ch-tour-pl-cal" icon={CalendarDays} title="On the calendar">
      {data.errors.calendar ? (
        <InlineNotice code="CH-16253" title="The calendar’s tournaments didn’t load" body={FAILURE_COPY.shown} onRetry={refresh} retrying={refreshing} />
      ) : (
        <CalendarRows rows={calendar} />
      )}
    </TourCard>
  );
  const comingUp = rest && (
    <TourCard id="ch-tour-pl-up" icon={CalendarDays} title="Coming up" count={plural(later.length, 'event')}>
      {rest}
    </TourCard>
  );
  const scoring = played.length > 0 && <MyScoring rows={shown} before={played.filter((x) => seasonLabelOf(x.startDate) === seasons[seasons.indexOf(season ?? '') + 1])} beforeName={seasons[seasons.indexOf(season ?? '') + 1] ?? ''} season={season ?? ''} phone={phone} />;
  return (
    <TourMain view="player" phone={phone} labelledBy={TITLE_ID} className="ch-tour-pl">
      <TourPhoneTop phone={phone} title="Tournaments" />
      {/* No line under the title: each section's caption already says what it holds, in its own place. */}
      <TourHead tightAlways id={TITLE_ID} phone={phone} eyebrow={data.team.label} title="Tournaments" />
      {data.errors.events ? (
        <InlineNotice code="CH-16290" title="The events didn’t load" body="Nothing has changed. Try again." onRetry={refresh} retrying={refreshing} />
      ) : data.list.length === 0 && !onCalendar ? (
        // The page card the coach sees here (#2853): a player cannot add events, so the one step is the calendar, where tournaments start.
        <div className="ch-br-empty"><EmptyState
          size="page"
          kind="first-run"
          icon={Trophy}
          code="CH-16390"
          title="No tournaments yet"
          body="When your coach adds a tournament, it shows here with the days, tee times and your scores."
          action={
            <Button data-ctl="CTL-P016-157" variant="secondary" leftIcon={CalendarDays} href="/golf/dashboard/calendar">
              Open the calendar
            </Button>
          }
        /></div>
      ) : (
        <div className={'ch-tour-pl-body ch-tour-pl-body--list' + ((upcoming.length > 0 || onCalendar) && played.length > 0 ? ' is-two' : '')}>
          {/* The next event's green card stands on the canvas; every group after it is a card of its own. */}
          {phone ? (
            <>
              {card}
              {comingUp}
              {onCalendar}
              {scoring}
            </>
          ) : (
            (card || onCalendar) && (
              // Their next event and how they score, beside what follows and what is done.
              <div className="ch-tour-pl-col">
                {card}
                {played.length > 0 ? scoring : comingUp}
                {!card || !played.length ? onCalendar : null}
              </div>
            )
          )}
          {played.length > 0 && (
            <div className="ch-tour-pl-col">
              {!phone && (card || onCalendar ? comingUp : scoring)}
              {!phone && card && onCalendar}
              <TourCard
                id="ch-tour-pl-played"
                icon={Rows3}
                title="Played"
                note={phone ? 'Your total, to par' : 'Your own scores, round by round'}
                actions={
                  seasons.length > 1 ? (
                    <Select
                      label="Season"
                      value={season ?? ''}
                      options={seasons.map((x) => ({ value: x, label: x }))}
                      onChange={(v) => {
                        haptic('select');
                        setPicked(v);
                      }}
                    />
                  ) : undefined
                }
              >
                {phone ? <PlayedRows data-ctl="CTL-P016-092" rows={shown} href={paths.player} /> : <PlayedTable data-ctl="CTL-P016-093" rows={shown} href={paths.player} />}
              </TourCard>
            </div>
          )}
        </div>
      )}
    </TourMain>
  );
}

/**
 * The next event (or the one being played): the kit's one green card. On a desktop the whole of it is the link to the
 * event, and it carries no label of its own, so a screen reader reads what the card says: where, when, how far off, and
 * each day's first tee. On a phone it is the coach's card (TournamentsHome): a named group whose title is the link, so
 * the foot can hold a second one, the single event that follows (`then`).
 */
function NextCard({ row: x, today, timezone, href, phone, then }: { row: ListRow; today: string; timezone: string; href: string; phone: boolean; then?: { row: ListRow; href: string } }) {
  const live = x.show === 'live';
  const days = daysUntil(today, x.startDate);
  return (
    <FeatureCard data-ctl="CTL-P016-094"
      className="ch-tour-pl-next"
      href={phone ? undefined : href}
      label={phone ? `Up next: ${x.name}` : undefined}
      kicker={<Bits items={[tourRange(x.startDate, x.endDate), x.courseName]} />}
      chip={!live && x.status === 'upcoming' && days > 1 ? <DaysOut days={days} /> : playerShowChip(x, today)}
      soon={live || (days >= 0 && days <= 1)}
      title={
        phone ? (
          <Link data-ctl="CTL-P016-095" href={href} className="ch-tour-pl-next__t ch-tour-pl-next__open">
            {x.name}
            <Icon icon={ChevronRight} size={16} />
          </Link>
        ) : (
          <span className="ch-tour-pl-next__t">
            {x.name}
            <Icon icon={ChevronRight} size={16} />
          </span>
        )
      }
      foot={
        then && (
          <Link data-ctl="CTL-P016-096" href={then.href} className="ch-tour-pl-next__then">
            <span className="ch-tour-pl-next__then-t">
              <span className="ch-sr-only">Also coming up: </span>
              <b>{then.row.name}</b>
              <Bits items={[tourRange(then.row.startDate, then.row.endDate), then.row.courseName, playerShowChip(then.row, today)]} />
            </span>
            <Icon icon={ChevronRight} size={16} />
          </Link>
        )
      }
      line={
        x.days.length === 0 ? (
          'Your coach hasn’t added the days yet.'
        ) : (
          <span className="ch-tour-pl-next__days">
            {x.days.map((d) => {
              const tee = firstTeeLabel(d.startType, d.firstTeeAt, timezone);
              return (
                <span key={d.number} className="ch-tour-pl-next__day">
                  <b>Round {d.number}</b>
                  <span>{tourDay(d.date, { weekday: 'short', month: 'short', day: 'numeric' })}</span>
                  <span className="ch-num">{tee ?? 'Tee time not set'}</span>
                </span>
              );
            })}
          </span>
        )
      }
    />
  );
}

/** The rest of the calendar: the day over the month, the event, where and how far off; each row a link to its event. */
function LaterRows({ rows, today, href }: { rows: ChTourPlayerData['list']; today: string; href: (id: string) => string }) {
  return (
    <LedgerList label="Also coming up" className="ch-tour-pl-later">
      {rows.map((x) => (
        <LedgerRow data-ctl="CTL-P016-097"
          key={x.eventId}
          href={href(x.eventId)}
          lead={
            <span className="ch-tour-pl-date" aria-hidden="true">
              <b className="ch-num">{tourDay(x.startDate, { day: 'numeric' })}</b>
              <span>{tourDay(x.startDate, { month: 'short' })}</span>
            </span>
          }
          title={x.name}
          meta={<Bits items={[tourRange(x.startDate, x.endDate), x.courseName, x.status === 'upcoming' && inDays(today, x.startDate)]} />}
          trail={x.show === 'live' ? <TourState show="live" viewer="player" /> : undefined}
        />
      ))}
    </LedgerList>
  );
}

/** The calendar's tournaments that are not set up here yet (TRN-C35): the player sees they are coming, and what is still to come here. */
function CalendarRows({ rows }: { rows: NonNullable<ChTourPlayerData['calendar']> }) {
  return (
    <>
      <p className="ch-tour-pl-muted">Lineup and scores come when your coach sets it up.</p>
      <LedgerList label="Tournaments on the calendar" className="ch-tour-pl-later">
        {rows.map((g) => (
          <LedgerRow data-ctl="CTL-P016-163"
            key={g.eventIds[0]}
            href={`/golf/dashboard/calendar?event=${g.eventIds[0]}`}
            lead={
              <span className="ch-tour-pl-date" aria-hidden="true">
                <b className="ch-num">{tourDay(g.first, { day: 'numeric' })}</b>
                <span>{tourDay(g.first, { month: 'short' })}</span>
              </span>
            }
            title={g.title}
            meta={tourRange(g.first, g.last)}
          />
        ))}
      </LedgerList>
    </>
  );
}

/** The player's total and what it is against par, the to-par in the gain only under par (MOTION-AND-VISUAL 4.7); a dash where no round of theirs is scored. */
function MyTotal({ mine }: { mine: ListRow['mine'] }) {
  if (!mine || mine.total == null) return <NoData label="No score" />;
  return (
    <>
      <span className="ch-num">{mine.total}</span> · <ToPar value={mine.toPar} />
    </>
  );
}

/** The events played on a phone (the ledger's phone row): the event and where, the player's total and to-par over their rounds. */
function PlayedRows({ rows, href }: { rows: ChTourPlayerData['list']; href: (id: string) => string }) {
  return (
    <ul className="ch-tour-pl-list">
      {rows.map((x) => (
        <li key={x.eventId}>
          <Link data-ctl="CTL-P016-098" href={href(x.eventId)} className="ch-tour-pl-row">
            <span className="ch-tour-pl-row__t">
              <b>{x.name}</b>
              <Bits items={[tourRange(x.startDate, x.endDate), x.courseName, x.status !== 'complete' && 'Not final yet']} />
            </span>
            <span className="ch-tour-pl-row__r">
              <b>
                <MyTotal mine={x.mine} />
              </b>
              {x.mine && <span className="ch-tour-pl-muted ch-num">{plural(x.mine.rounds, 'round')}</span>}
            </span>
            <Icon icon={ChevronRight} size={16} className="ch-tour-pl-row__go" />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The events played on a desktop: a table of the player's own numbers on the reading sheet, as Roster's list is, a column
 * a round (as many as the longest event has), then the total and the to-par. The event's name is the row's one link.
 */
function PlayedTable({ rows, href }: { rows: ChTourPlayerData['list']; href: (id: string) => string }) {
  const rounds = Math.max(1, ...rows.map((x) => x.days.length));
  const cols = Array.from({ length: rounds }, (_, i) => i + 1);
  return (
    <SideScroll className="ch-tour-pl-res" role="table" aria-label="Events played" style={{ ['--ch-tour-pl-rounds' as string]: rounds }}>
      <div className="ch-tour-pl-res__row is-head" role="row">
        <span role="columnheader">Event</span>
        {cols.map((n) => (
          <span key={n} role="columnheader" className="is-r ch-num" aria-label={`Round ${n}`}>
            R{n}
          </span>
        ))}
        <span role="columnheader" className="is-r">
          Total
        </span>
        <span role="columnheader" className="is-r">
          To par
        </span>
        <span role="columnheader" className="ch-sr-only">
          Open
        </span>
      </div>
      {rows.map((x) => (
        <div key={x.eventId} className="ch-tour-pl-res__row" role="row">
          <span role="cell" className="ch-tour-pl-res__name">
            <Link data-ctl="CTL-P016-099" href={href(x.eventId)} className="ch-tour-pl-res__open">
              {x.name}
            </Link>
            <Bits items={[tourRange(x.startDate, x.endDate), x.courseName, x.status !== 'complete' && 'Not final yet']} />
          </span>
          {cols.map((n) => {
            const score = x.mine?.scores.find((r) => r.number === n)?.total;
            return (
              <span key={n} role="cell" className="is-r ch-num ch-tour-pl-res__n">
                {/* A column past this event's last round is blank; a round of theirs with no score is the dash. */}
                {n > x.days.length ? null : score != null ? score : <NoData label="No score" />}
              </span>
            );
          })}
          <span role="cell" className="is-r ch-num ch-tour-pl-res__tot">
            {x.mine?.total ?? <NoData label="No score" />}
          </span>
          <span role="cell" className="is-r ch-tour-pl-res__tot">
            {x.mine?.toPar != null ? <ToPar value={x.mine.toPar} /> : <NoData label="No score" />}
          </span>
          <span role="cell" className="ch-tour-pl-res__go" aria-hidden="true">
            <Icon icon={ChevronRight} size={16} />
          </span>
        </div>
      ))}
    </SideScroll>
  );
}

function EventPage({ data, ev, phone }: { data: ChTourPlayerData; ev: ChTourPlayerEvent; phone: boolean }) {
  const paths = useTourPaths();
  const e = ev.event;
  const { refresh, refreshing } = useRefresh();
  const started = e.rounds.some((r) => r.status !== 'upcoming');
  const playing = e.rounds.some((r) => r.status === 'live' || r.status === 'suspended');
  const behind = useLiveRefresh(playing, data.now);
  const [lastCard, setLastCard] = useState(ev.card);
  if (ev.card && ev.card !== lastCard) setLastCard(ev.card);
  // A reflection is about golf they played: open with a score (or to change one already saved), promised to a player who
  // may still get one, and not asked of the alternate, of a player who stayed home, or after an event they have no score in.
  const wrote = !!ev.reflection?.body || !!data.errors.reflection;
  const out = ev.reveal?.status === 'alternate' || ev.reveal?.status === 'not_travelling' || e.status === 'complete' || e.cancelled;
  const reflects = wrote || e.playerRounds.some((p) => p.total != null) ? 'now' : out ? 'never' : 'later';
  const retry = { onRetry: refresh, retrying: refreshing };
  const spot = data.errors.reveal ? (
    <InlineNotice code="CH-16293" title="Your spot didn’t load" body={FAILURE_COPY.shown} {...retry} />
  ) : e.cancelled && !ev.reveal ? null : (
    <>
      <Lineup ev={ev} started={started} timezone={data.team.timezone} />
      {data.errors.finals && <InlineNotice code="CH-16293" title="Whether your scores counted didn’t load" body={FAILURE_COPY.shown} {...retry} />}
    </>
  );
  const own = e.playerRounds.filter((p) => p.playerId === data.me.id);
  // Rounds that stand: a cancelled one counts for nothing, and a withdrawal has no score to draw.
  const scored = own
    .filter((p) => p.status === 'ok' && p.total != null && p.toPar != null && !e.rounds.find((r) => r.roundEventId === p.roundEventId)?.cancelled)
    .sort((a, b) => a.roundNumber - b.roundNumber);
  const low = scored.reduce<(typeof scored)[number] | null>((b, p) => (b == null || p.toPar! < b.toPar! ? p : b), null);
  const rounds = (
    <TourCard id="ch-tour-pl-rounds" icon={Flag} title="Your rounds" note="Days, tee times and your own score">
      {e.rounds.length === 0 ? (
        <EmptyState compact kind="first-run" code="CH-16391" title="No rounds set yet" body="Your coach hasn’t added the days. They show here once they do." />
      ) : (
        <>
        {scored.length > 1 && (
          <>
            <LeadFigure value={scored.reduce((n, p) => n + p.total!, 0)} unit={`My total over ${plural(scored.length, 'round')}`}>
              {`${formatToPar(scored.reduce((n, p) => n + p.toPar!, 0))} to par. Best round ${low!.total}, round ${low!.roundNumber}`}
            </LeadFigure>
            <ParChart
              label="My rounds to par"
              height={phone ? 120 : 132}
              groups={scored.map((p) => ({ key: p.roundEventId, name: `Round ${p.roundNumber}`, label: `Round ${p.roundNumber}: ${p.total}, ${formatToPar(p.toPar)}`, bars: [{ key: p.roundEventId, value: p.toPar!, text: formatToPar(p.toPar), mark: p === low }] }))}
            />
          </>
        )}
        <ul className="ch-tour-pl-rounds">
          {e.rounds.map((r) => {
            const mine = own.find((p) => p.roundEventId === r.roundEventId);
            const tee = firstTeeLabel(r.startType, r.firstTeeAt, data.team.timezone);
            return (
              <li key={r.roundEventId} className="ch-tour-pl-round" data-ch-round={r.number}>
                <div className="ch-tour-pl-round__t">
                  <b>Round {r.number}</b>
                  <span className="ch-tour-pl-muted">
                    {tourDay(r.date, { weekday: 'short', month: 'short', day: 'numeric' })}
                    {tee ? ` · ${tee}` : ''}
                  </span>
                </div>
                <div className="ch-tour-pl-round__v">
                  {mine && mine.status !== 'ok' ? (
                    <TourChip tone="warn">{STATUS_WORDS[mine.status]}</TourChip>
                  ) : mine?.total != null ? (
                    <span className="ch-num">
                      {mine.total} {r.cancelled ? <span className="ch-tour-pl-muted">Cancelled, doesn’t count</span> : <ToPar value={mine.toPar} />}
                    </span>
                  ) : r.cancelled ? (
                    <span className="ch-tour-pl-muted">Cancelled</span>
                  ) : (
                    <span className="ch-tour-pl-muted">{r.status === 'upcoming' ? 'Not played yet' : 'No score yet'}</span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        </>
      )}
    </TourCard>
  );
  // A re-read that loses the holes keeps the card on screen (and the sheet open over it); it is only said when there is none.
  const shownCard = ev.card ?? (data.errors.card && e.rounds.some((r) => r.roundEventId === lastCard?.roundEventId && r.status === 'live') ? lastCard : null);
  const card = shownCard ? <MyCard me={data.me} card={shownCard} /> : data.errors.card && <InlineNotice code="CH-16297" title="Your card didn’t load" body="Every hole you saved is safe. Try again." {...retry} />;
  const trip = ev.trip ? <TripSection trip={ev.trip} className="ch-tour-pl-later" /> : data.errors.trip && <InlineNotice code="CH-16296" title="Your trip didn’t load" body={FAILURE_COPY.shown} {...retry} />;
  // Nothing in the app writes these yet, so an empty section would promise something that can't arrive. One already saved still shows.
  const notes = ev.sharedNotes.length === 0 && !data.errors.notes ? null : data.errors.notes ? (
    <InlineNotice code="CH-16291" title="Your coach’s notes didn’t load" body={FAILURE_COPY.shown} {...retry} />
  ) : (
    <TourCard id="ch-tour-pl-notes" icon={MessageSquareText} title="From your coach" note="Only what your coach chose to share with you">
      <ul className="ch-tour-pl-notes">
        {ev.sharedNotes.map((n) => (
          <li key={n.label} className="ch-tour-pl-note">
            <b>{n.label}</b>
            <p>{n.text}</p>
            <span className="ch-tour-pl-muted">{n.author}</span>
          </li>
        ))}
      </ul>
    </TourCard>
  );
  // Before the event: how long is left, the course, and what they have shot there. Once it starts the page is their scores.
  const ahead = daysToGo(e, data.now, data.team.timezone) != null;
  const runIn = ahead && <RunIn event={e} now={data.now} timezone={data.team.timezone} player />;
  const course = ahead && ev.courses.slice(0, 2).map((c) => <CourseCard key={c.id} course={c} />);
  const here =
    ahead &&
    (data.errors.past ? (
      <InlineNotice code="CH-16290" title="Your earlier rounds here didn’t load" body={FAILURE_COPY.shown} {...retry} />
    ) : (
      ev.courses.slice(0, 2).map((c) => <MyCourse key={c.id} rows={ev.past} course={c} phone={phone} />)
    ));
  const reflection = reflects !== 'never' && (
    <Reflection ev={ev} wait={reflects === 'later' ? (started ? 'You can write a reflection once your score is in.' : 'You can write a reflection once the first round has started.') : null} error={!!data.errors.reflection} retry={retry} />
  );
  return (
    <TourMain view="player" phone={phone} labelledBy={TITLE_ID} className="ch-tour-pl">
      <TourPhoneTop phone={phone} title={e.short} back={{ label: 'Tournaments', href: paths.player() }} />
      <TourHead
        tightAlways
        id={TITLE_ID}
        phone={phone}
        crumb={phone ? undefined : <TourCrumb data-ctl="CTL-P016-100" href={paths.player()} />}
        eyebrow={`${data.team.name} · ${e.seasonId.replace('-', '–')}`}
        title={e.name}
        line={[tourRange(e.startDate, e.endDate), ...ev.courseNames].join(' · ')}
        meta={
          <div className="ch-tour-pl-meta">
            {e.trust === 'suspended' || e.trust === 'official' ? <TrustChip state={e.trust} /> : <TourState show={e.show} viewer="player" cancelled={e.cancelled} />}
            {playing && <LiveStamp readAt={data.now} timezone={data.team.timezone} playing behind={behind} />}
            {e.resultsUrl && <OfficialResults data-ctl="CTL-P016-173" href={e.resultsUrl} />}
          </div>
        }
      />
      {/* No "Team results" here (retired 3 Dec 2026, catalog/tournaments.md): the team's result is worked out from the
          round lineups and the field's scores, which only a coach reads (D-85), so the player's page names no section it
          can never fill. */}
      {phone ? (
        <div className="ch-tour-pl-body">
          {runIn}
          {spot}
          {card}
          {rounds}
          {here}
          {course}
          {trip}
          {notes}
          {reflection}
        </div>
      ) : (
        // A desktop sets the golf beside what the player reads and writes about it; a narrow window runs the phone's order.
        <div className="ch-tour-pl-body ch-tour-pl-body--event">
          {runIn && <div className="ch-tour-pl-ahead">{runIn}</div>}
          <div className="ch-tour-pl-col">
            {/* While they play, the card in hand comes before the list of days. */}
            {card}
            {rounds}
            {here}
            {trip}
          </div>
          <div className="ch-tour-pl-col ch-tour-pl-col--side">
            <div className="ch-tour-pl-spot">{spot}</div>
            {notes}
            {course}
            {reflection}
          </div>
        </div>
      )}
    </TourMain>
  );
}

/** The player's own card for the round in play: hole by hole, on the same rows Fairway's round tracker keeps. */
function MyCard({ me, card }: { me: ChTourPlayerData['me']; card: NonNullable<ChTourPlayerEvent['card']> }) {
  const sheet = useSheet<true>();
  const line = cardLine(card.holes);
  return (
    <TourCard id="ch-tour-pl-card" icon={SquarePen} rank="lead" title="Your card" count={`Round ${card.roundNumber}`}>
      <div className="ch-tour-pl-card" data-ch-card="">
        {line.thru === 0 ? (
          <span className="ch-tour-pl-muted">Nothing scored yet.</span>
        ) : (
          <LeadFigure value={formatToPar(line.toPar)} unit={`Through ${line.thru} of ${card.holes.length}`}>
            {line.thru < card.holes.length ? `${plural(card.holes.length - line.thru, 'hole')} to play` : 'Every hole is in'}
          </LeadFigure>
        )}
        <Button data-ctl="CTL-P016-101" variant="primary" onClick={() => sheet.show(true)}>
          {line.thru === 0 ? 'Score your round' : line.thru >= card.holes.length ? 'Check your card' : 'Continue your card'}
        </Button>
      </div>
      {line.thru > 0 && <CardHoles holes={card.holes} />}
      {sheet.value && <HoleSheet key={`${card.roundEventId}:${sheet.key}`} open={sheet.open} onClose={sheet.hide} name={me.first} roundLabel={`round ${card.roundNumber}`} roundEventId={card.roundEventId} playerId={me.id} date={card.date} holes={card.holes} />}
    </TourCard>
  );
}

/** The card at a glance: a nine a row, each hole its strokes over its number, colored against par. A hole to play is a bare outline. */
function CardHoles({ holes }: { holes: NonNullable<ChTourPlayerEvent['card']>['holes'] }) {
  return (
    <div className="ch-tour-holes is-card">
      {[holes.slice(0, 9), holes.slice(9)].filter((n) => n.length).map((nine, k) => (
        <ol key={k} aria-label={k ? 'Second nine' : 'First nine'}>
          {nine.map((h) => {
            const d = h.strokes == null ? null : h.strokes - h.par;
            return (
              <li key={h.n}>
                <span className="ch-sr-only">{`Hole ${h.n}, par ${h.par}, ${h.strokes == null ? 'to play' : plural(h.strokes, 'stroke')}`}</span>
                <i aria-hidden="true" data-d={d == null ? undefined : d < 0 ? 'under' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'worse'} />
                <b className="ch-num" aria-hidden="true">{h.strokes ?? '\u00a0'}</b>
                <span className="ch-num" aria-hidden="true">{h.n}</span>
              </li>
            );
          })}
        </ol>
      ))}
    </div>
  );
}

const COUNT_WORDS: Record<ChTourReveal['counting'][number]['state'], string> = {
  counted: 'Your score counted',
  dropped: 'Your score did not count',
  tie: 'Tied for the last counting score',
  individual: 'Individual',
  none: 'No score',
  pending: 'Decided when the round is final',
  waiting: 'Waiting on the team’s scores',
  unread: 'Didn’t load',
  not_playing: 'Not playing',
};

const REVEAL_WORDS: Record<ChTourReveal['status'], string> = { lineup: 'You’re in the lineup', alternate: 'You’re the alternate', individual: 'You’re playing as an individual', not_travelling: 'You’re not travelling' };
const REVEAL_WORDS_OVER: Record<ChTourReveal['status'], string> = { lineup: 'You were in the lineup', alternate: 'You were the alternate and didn’t play', individual: 'You played as an individual', not_travelling: 'You didn’t travel' };

/** Whether this player is playing: their spot when the reveal is open to them, else a plain line that it is not shown here. */
function Lineup({ ev, started, timezone }: { ev: ChTourPlayerEvent; started: boolean; timezone: string }) {
  const r = ev.reveal;
  const over = ev.event.status === 'complete';
  const roundOver = (n: number) => ['final', 'official'].includes(ev.event.rounds.find((x) => x.number === n)?.status ?? '');
  // When it locked matters only while the event is still to come.
  const facts = r ? [r.status === 'lineup' && r.slot != null ? `Spot ${r.slot} of ${r.of}` : null, r.lockedAt && !started ? `Locked ${tourDayTime(r.lockedAt, timezone)}` : null] : [];
  return (
    <section className="ch-tour-pl-reveal" aria-label="Your spot" data-ch-reveal={r ? r.status : 'closed'}>
      {r ? (
        <>
          <span className="ch-tour-pl-reveal__head">
            <BrassSeat icon={Users} />
            <b>{(over ? REVEAL_WORDS_OVER : REVEAL_WORDS)[r.status]}</b>
          </span>
          {facts.some(Boolean) && <span className="ch-tour-pl-muted">{facts.filter(Boolean).join(' · ')}</span>}
          {r.lineup.length > 0 && <span className="ch-tour-pl-muted">{r.lineup.join(', ')}</span>}
          {r.counting.some((c) => c.state !== 'not_playing') && (
            <ul className="ch-tour-pl-count" aria-label="Whether your score counted">
              {r.counting.map((c) => (
                <li key={c.roundNumber} data-ch-count-round={c.roundNumber} data-ch-count-state={c.state}>
                  <span className="ch-tour-pl-muted">Round {c.roundNumber}</span> <TourChip tone={c.state === 'counted' ? 'ok' : undefined}>{c.state === 'not_playing' && roundOver(c.roundNumber) ? 'Didn’t play' : COUNT_WORDS[c.state]}</TourChip>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : (
        <>
          <span className="ch-tour-pl-reveal__head">
            <BrassSeat icon={Users} />
            <b>{ev.event.lineup.publishedAt ? 'Your coach has published the lineup' : 'The lineup isn’t published yet'}</b>
          </span>
          <span className="ch-tour-pl-muted">{ev.event.lineup.publishedAt ? 'Your spot isn’t shown here yet. Your coach will tell you where you play.' : 'Your coach will tell you where you play once it is.'}</span>
        </>
      )}
    </section>
  );
}

/** The player's reflection: one text, saved to the row their coach reads in the review. Writing opens with their first score. */
function Reflection({ ev, wait, error, retry }: { ev: ChTourPlayerEvent; /** Why it is not open yet; null when it is. */ wait: string | null; error: boolean; retry: { onRetry: () => void; retrying: boolean } }) {
  const router = useRouter();
  const paths = useTourPaths();
  const saved = ev.reflection?.body ?? '';
  const [text, setText] = useState(saved);
  const [last, setLast] = useState(saved);
  const dirty = text.trim() !== last.trim();
  const { question } = useLeaveGuard(dirty, paths.player());
  const left = TOUR_REFLECTION_MAX - text.length;
  const save = useAction<[], unknown>(
    'tournaments.reflection',
    async () => {
      const res = await saveTournamentReflection(ev.event.id, text);
      if (res.success) {
        setLast(text.trim());
        setText(text.trim());
        haptic('success');
        router.refresh();
      }
      return res;
    },
    () => ({ done: 'Reflection saved', failed: 'Couldn’t save your reflection', hint: 'What you wrote is still here. Try again.', code: 'CH-16092', about: `reflection ${ev.event.id}` }),
    (result, c) => (result.success ? c : { ...c, hint: result.error ?? c.hint }),
  );
  return (
    <TourCard id="ch-tour-pl-reflect" icon={NotebookPen} title="Your reflection" note="Your coach reads this in the event’s review">
      {question}
      {error ? (
        <InlineNotice code="CH-16292" title="Your reflection didn’t load" body={FAILURE_COPY.shown} {...retry} />
      ) : wait ? (
        <p className="ch-tour-pl-quiet">{wait}</p>
      ) : (
        <form
          className="ch-tour-pl-reflect"
          noValidate
          onSubmit={(ev2) => {
            ev2.preventDefault();
            if (dirty && text.trim()) void save.run();
          }}
        >
          <label className="ch-field">
            <span className="ch-field__label">What went well, what cost strokes, what you will work on</span>
            <Textarea kind="notes" className="ch-textarea ch-tour-pl-reflect__box" rows={5} maxLength={TOUR_REFLECTION_MAX} value={text} onChange={(x) => setText(x.target.value)} />
          </label>
          <div className="ch-tour-pl-reflect__a">
            <span className="ch-tour-pl-muted">
              <span>{ev.reflection?.updatedAt && !dirty ? 'Saved' : dirty ? 'Not saved yet' : ''}</span>
              {left <= REFLECTION_COUNT_FROM && (
                <>
                  {dirty || ev.reflection?.updatedAt ? ' · ' : ''}
                  {left <= 0 ? <span role="status">No characters left</span> : <span className="ch-num">{plural(left, 'character')} left</span>}
                </>
              )}
            </span>
            <Button data-ctl="CTL-P016-102" variant="primary" type="submit" busy={save.pending} disabled={!dirty || !text.trim()}>
              Save reflection
            </Button>
          </div>
        </form>
      )}
    </TourCard>
  );
}
