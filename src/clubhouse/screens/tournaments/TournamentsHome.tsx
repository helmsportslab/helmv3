'use client';

import { ArrowRight, CalendarPlus, ChevronDown, ClipboardCheck, Flag, GitCompare, Link2, Plus, Radio, Send, Users, type LucideIcon } from 'lucide-react';
import { CH_SECTION_ICON } from '../../shell/nav';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { todayIsoInZone } from '@/lib/golf/timezone';
import { Icon } from '../../ui/Icon';
import { useArrivals, useSeasonHomeLive } from './live';
import type { ChTourSetupGroup } from './setup-groups';
import { Button } from '../../ui/Button';
import { FeatureCard, LedgerList, LedgerRow } from '../../ui/Ledger';
import { EMPTY_COPY, FAILURE_COPY, InlineNotice } from '../../ui/Notices';
import { Section } from '../../ui/Section';
import { EmptyState, SkelRows, Skeleton } from '../../ui/States';
import { useRefresh } from '../../lib/use-refresh';
import { openEvents } from './event-order';
import { closeLabel, countLabel, countsEachRound, holesLabel, daysUntil, showChip, teamToday, plural, playLabel, roundToStart, startLabel, tourDay, tourRange } from './format';
import { SeasonLedger } from './SeasonLedger';
import { TourChip, TourFailed, TourHead, TourLoading, TourMain, TourPhoneTop, TourViewSwitch, rememberTourLinks, tourGate, useTourPhone } from './parts';
import { useTourPaths } from './paths';
import type { ChTourEvent, ChTourHomeData, ChTourNextUp, TournamentsHomeProps } from './types';
import '../../styles/tournaments-home.css';

const TITLE_ID = 'ch-tour-home-title';
const LINE = 'What happened at each event, who counted, and how it compares with qualifying, practice and last season.';

/** The hero's one primary action by state (5.1.1): where it goes and what it says. */
const ACTION: Record<ChTourNextUp['action'], { label: string; icon: LucideIcon; to: 'lineup' | 'desk' | 'live' | 'review' }> = {
  build: { label: 'Build lineup', icon: Users, to: 'lineup' },
  publish: { label: 'Publish lineup', icon: Send, to: 'lineup' },
  open: { label: 'Open event', icon: ArrowRight, to: 'desk' },
  // The label names the round (startLabel).
  start: { label: 'Start the round', icon: Radio, to: 'live' },
  follow: { label: 'Follow live', icon: Radio, to: 'live' },
  review: { label: 'Open review', icon: ClipboardCheck, to: 'review' },
  // The label names the round (closeLabel); this is its icon and where it goes.
  close: { label: 'Close the round', icon: Flag, to: 'live' },
};

/**
 * Season home (board `Home`; phone `MEvents`): the next event as the screen's one green card, the other events on the
 * calendar, then the season ledger. Desktop and phone. The hero's action follows the state of the week (`next.action`);
 * Add event is the head's quiet key, and the page's one primary when there are no events yet.
 */
export function TournamentsHome({ data, load, phone: forced, live = false }: TournamentsHomeProps) {
  const phone = useTourPhone(forced);
  return tourGate(load, {
    loading: () => <HomeLoading phone={phone} />,
    failed: () => <TourFailed view="home" phone={phone} id={TITLE_ID} eyebrow={data.team.label} title="Tournaments" className="ch-tour-home" />,
    ready: () => <HomeReady data={data} phone={phone} live={live} />,
  });
}

function HomeLoading({ phone }: { phone: boolean }) {
  return (
    <TourLoading view="home" phone={phone} title="Tournaments" className="ch-tour-home">
      {phone ? (
        <>
          <Skeleton width="100%" height={132} radius={16} shape="solid" />
          <SkelRows rows={4} trail />
        </>
      ) : (
        <>
          <div className="ch-tour-home__up">
            <Skeleton width="100%" height={196} radius={16} shape="solid" />
            <SkelRows rows={3} lead trail />
          </div>
          <SkelRows rows={5} trail />
        </>
      )}
    </TourLoading>
  );
}

function HomeReady({ data, phone, live }: { data: ChTourHomeData; phone: boolean; live: boolean }) {
  const paths = useTourPaths();
  const { refresh, refreshing } = useRefresh();
  // Empty only with no events in any season: the ledger reads every season, and a team whose events are all last
  // season's (or next's) lost the ledger and Add event to "No tournaments yet" once the season turned.
  const empty = !data.errors.events && data.events.length === 0;
  // Link rounds shows beside the view switch only when there is something to link; the loading head holds its place from this.
  const showsLinks = Boolean(data.links || data.errors.links);
  useEffect(() => rememberTourLinks(showsLinks), [showsLinks]);
  const courseName = (id: string | undefined) => (id ? (data.courses[id]?.name ?? null) : null);
  const today = todayIsoInZone(data.team.timezone, new Date(data.now));
  // TRN-C36: an event past its last day that nobody closed is not "up next". It waits under its own heading, and leads only
  // when nothing is still to come.
  const { coming, toClose } = useMemo(() => openEvents(data.events.filter((e) => !e.cancelled), today), [data.events, today]);
  const upcoming = useMemo(() => [...coming, ...toClose], [coming, toClose]);
  // P-5 4.11.2: the hero looks across the season boundary; the rest of next season folds into its own group.
  const hero = (data.next && upcoming.find((e) => e.id === data.next?.eventId)) ?? upcoming[0] ?? null;
  const later = upcoming.filter((e) => e !== hero && e.seasonId > data.season.id);
  const others = coming.filter((e) => e !== hero && !later.includes(e));
  const closing = toClose.filter((e) => e !== hero);
  // P-5 8.7 and M9: follows the calendar while open; a tournament that arrives is washed once and said once.
  useSeasonHomeLive(data.team.id, live);
  const { arrived, said } = useArrivals(upcoming);
  const madeToday = (e: ChTourEvent) => !!e.createdAt && todayIsoInZone(data.team.timezone, new Date(e.createdAt)) === today;
  const untracked = data.untracked ?? [];
  const setUp = (untracked.length > 0 || !!data.errors.untracked) && (
    <SetUpFromCalendar groups={untracked} failed={!!data.errors.untracked} onRetry={refresh} retrying={refreshing} />
  );
  const closeOut = closing.length > 0 && (
    <Section id="ch-tour-home-close" title={`${plural(closing.length, 'event')} to close out`}>
      <OtherEvents label="Events to close out" events={closing} data={data} madeToday={madeToday} arrived={arrived} phone={phone} />
    </Section>
  );
  // One primary per screen: with no events at all the page's empty state carries Add event, so the head leaves it out.
  // On a phone it is the bar's plus (TourPhoneTop), so the next event starts under the switch.
  const add = !phone && !empty && (
    <Button data-ctl="CTL-P016-108" leftIcon={Plus} href={paths.newEvent()}>
      Add event
    </Button>
  );

  // Rounds waiting to be linked: a key in the desk's head, a row under the card on a phone.
  const linkRow = phone && showsLinks && (
    <LedgerList label="Rounds to link">
      <LedgerRow data-ctl="CTL-P016-172" href={paths.links()} lead={<Icon icon={Link2} size={18} />} title="Link rounds" meta={data.links ? (data.links.candidates > 0 ? `${plural(data.links.candidates, 'round')} waiting` : 'Nothing waiting') : 'Match GolfHelm rounds to events'} />
    </LedgerList>
  );

  return (
    <TourMain view="home" phone={phone} labelledBy={TITLE_ID} className="ch-tour-home">
      <TourPhoneTop phone={phone} title="Tournaments" add={!empty} />
      <TourHead
        id={TITLE_ID}
        phone={phone}
        eyebrow={data.team.label}
        title="Tournaments"
        line={phone ? undefined : LINE}
        actions={
          <>
            <TourViewSwitch current="home" phone={phone} />
            {/* Link rounds (coach audit, 13 Nov 2026): the inbox existed and nothing opened it. Always here, with its count, 0 too. */}
            {!phone && showsLinks && (
              <Button data-ctl="CTL-P016-109" leftIcon={Link2} href={paths.links()}>
                {data.links ? `Link rounds (${data.links.candidates})` : 'Link rounds'}
              </Button>
            )}
            {add}
          </>
        }
      />
      {data.errors.events ? (
        <>
          <InlineNotice code="CH-16210" title="The events didn’t load" body="Nothing has changed. Try again." onRetry={refresh} retrying={refreshing} />
          {linkRow}
        </>
      ) : empty ? (
        <>
          <FirstRun untracked={untracked} newEvent={paths.newEvent()} />
          {linkRow}
          {setUp}
        </>
      ) : (
        <>
          {phone ? (
            // The phone board (MEvents): the card, then the ledger's own season headings. Other events on the calendar
            // are not on the board; they follow the card so none is unreachable.
            <>
              {hero ? <NextCard event={hero} data={data} phone today={madeToday(hero)} arrived={arrived.has(hero.id)} /> : <EmptyState compact kind="first-run" code="CH-16312" title={EMPTY_COPY.noEvents('coming up')} body="Add an event and it shows here with its lineup." />}
              {linkRow}
              {others.length > 0 && (
                <Section id="ch-tour-home-more" title="Coming up">
                  <OtherEvents events={others} data={data} madeToday={madeToday} arrived={arrived} phone />
                </Section>
              )}
              {closeOut}
              {setUp}
              <SeasonLedger events={data.events} seasons={data.seasons} players={data.players} courseName={courseName} currentSeasonId={data.season.id} phone />
              <NextSeason events={later} data={data} madeToday={madeToday} arrived={arrived} phone />
            </>
          ) : (
            <>
              <Section id="ch-tour-home-up" title="Up next" meta={coming.length ? `${plural(coming.length, 'event')} on the calendar` : undefined}>
                {hero ? (
                  <div className="ch-tour-home__up">
                    <NextCard event={hero} data={data} phone={false} today={madeToday(hero)} arrived={arrived.has(hero.id)} />
                    {others.length > 0 && <OtherEvents events={others} data={data} madeToday={madeToday} arrived={arrived} />}
                  </div>
                ) : (
                  <EmptyState compact kind="first-run" code="CH-16312" title={EMPTY_COPY.noEvents('coming up')} body="Add an event and it shows here with its lineup." />
                )}
              </Section>
              {closeOut}
              {setUp}
              <Section id="ch-tour-home-led" title="Season ledger" meta="Official finish and counting totals · open an event for rounds and players">
                <SeasonLedger events={data.events} seasons={data.seasons} players={data.players} courseName={courseName} currentSeasonId={data.season.id} phone={false} />
                <NextSeason events={later} data={data} madeToday={madeToday} arrived={arrived} />
              </Section>
            </>
          )}
        </>
      )}
      {/* CH-16850: a tournament that arrived while the page was open, said once. */}
      <span className="ch-sr-only" role="status" aria-live="polite" data-ch-code="CH-16850">
        {said}
      </span>
    </TourMain>
  );
}

/** The one green card: the next event, what is missing before it, and the one thing to do about it. */
function NextCard({ event: e, data, phone, today = false, arrived = false }: { event: ChTourEvent; data: ChTourHomeData; phone: boolean; today?: boolean; arrived?: boolean }) {
  const paths = useTourPaths();
  const next = data.next?.eventId === e.id ? data.next : null;
  // Past its day and not final, the event asks to be closed: "Finish round 1" when it was left live, "Score round 1" when it never
  // started (coach audit, 13 Nov 2026). It is never "Live now".
  const closing = e.show === 'needs_closing' ? e.close : null;
  const base = ACTION[closing ? 'close' : (next?.action ?? 'open')];
  const starting = !closing && next?.action === 'start' ? roundToStart(e) : null;
  const act = closing ? { ...base, label: closeLabel(closing) } : starting ? { ...base, label: startLabel(starting) } : base;
  const round = closing?.round ?? starting?.round;
  const href = round != null ? paths.live(e.id, round) : { lineup: paths.lineup(e.id), desk: paths.desk(e.id), live: paths.live(e.id), review: paths.review(e.id) }[act.to];
  const missing = closing ? undefined : next?.readiness.find((r) => !r.done);
  const live = e.show === 'live';
  const days = daysUntil(teamToday(data.now, data.team.timezone), e.startDate);
  const place = data.courses[e.courseIds[0] ?? '']?.name;
  const summary = `${holesLabel(e)} · ${playLabel(e.format)}${countsEachRound(e.format) ? ` · ${countLabel(e.format)} each round` : ` · ${countLabel(e.format)}`}.`;
  const pickLineup = act.to === 'lineup';
  return (
    <FeatureCard
      className={'ch-tour-home-feat ch-tour-washable' + (arrived ? ' ch-tour-changed' : '')}
      kicker={`${tourRange(e.startDate, e.endDate)}${place ? ` · ${place}` : ''}`}
      chip={showChip(e, teamToday(data.now, data.team.timezone))}
      soon={live || !!closing || e.show === 'today' || (days >= 0 && days <= 1)}
      label={`Up next: ${e.name}`}
      title={
        <Link data-ctl="CTL-P016-110" href={paths.desk(e.id)} className="ch-tour-home-feat__t">
          {e.name}
        </Link>
      }
      line={
        <>
          <span className="ch-tour-home-feat__p">
            {summary}
            {e.note ? ` ${e.note}.` : ''}
          </span>
          {missing && <span className="ch-tour-home-feat__ready">{missing.label}</span>}
          {today && <span className="ch-tour-home__today">Set up today</span>}
        </>
      }
      foot={
        <>
          <Button data-ctl="CTL-P016-111" size="sm" variant="primary" leftIcon={act.icon} href={href} className="ch-tour-home-feat__go">
            {act.label}
          </Button>
          {!phone && pickLineup && (
            <Button data-ctl="CTL-P016-112" size="sm" variant="ghost" leftIcon={GitCompare} href={paths.compare(e.id)} className="ch-btn--on-green">
              Compare lineup options
            </Button>
          )}
        </>
      }
    />
  );
}

/**
 * The rest of the calendar: a date, the event and where, each one a link to its desk. On the phone the list stands under
 * a heading that already says these are coming up, so a row carries no "Upcoming" chip there (it cut the row's own line
 * short at 390px); a live event still says Live.
 */
function OtherEvents({ events, data, madeToday, arrived, phone = false, label = 'Also on the calendar' }: { label?: string; events: ChTourEvent[]; data: ChTourHomeData; madeToday: (e: ChTourEvent) => boolean; arrived: ReadonlySet<string>; phone?: boolean }) {
  const paths = useTourPaths();
  return (
    <LedgerList label={label} className="ch-tour-home-others">
      {events.map((e) => (
        <LedgerRow data-ctl="CTL-P016-113"
          key={e.id}
          href={paths.desk(e.id)}
          // P-5 M9 (CH-16650): arrived while the page was open, washed once; on a fresh load the caption says it instead.
          className={'ch-tour-washable' + (arrived.has(e.id) ? ' ch-tour-changed' : '')}
          // F-0011 (WCAG 2.5.3): the row is named by what it shows, the date first; the space between the day and the month
          // is not drawn (a flex column) but keeps them apart in the name.
          lead={
            <span className="ch-tour-home-date">
              <b className="ch-num">{tourDay(e.startDate, { day: 'numeric' })}</b>{' '}
              <span>{tourDay(e.startDate, { month: 'short' })}</span>
            </span>
          }
          title={e.name}
          trail={
            <span className="ch-tour-home__trail">
              {madeToday(e) && <span className="ch-tour-home__today">Set up today</span>}
              {e.show === 'needs_closing' ? (
                <TourChip tone="warn" dot>
                  Needs closing
                </TourChip>
              ) : e.show === 'live' ? (
                <TourChip tone="live">Live</TourChip>
              ) : e.show === 'today' ? (
                <TourChip tone="live">Today</TourChip>
              ) : (
                !phone && <TourChip>Upcoming</TourChip>
              )}
            </span>
          }
          meta={[data.courses[e.courseIds[0] ?? '']?.name, holesLabel(e), e.note].filter(Boolean).join(' · ')}
        />
      ))}
    </LedgerList>
  );
}

/** The calendar editor on an untracked tournament's first day with Track on (P-5 4.11.3). */
const setUpHref = (g: ChTourSetupGroup) => `/golf/dashboard/calendar?event=${g.eventIds[0]}&setup=1`;

/**
 * P-5 4.11.1 (CH-16352): the first run. The season starts on the calendar: Add a tournament opens the calendar editor
 * on Tournament; the secondary plans from here. W38 (preview walk, 11 Nov): when the calendar already holds untracked
 * tournaments the page leads with them ("2 tournaments on your calendar to set up"), and W36: its primary opens the first
 * one's setup, where "Set up from calendar (2)" only jumped to the list already on screen.
 */
function FirstRun({ untracked, newEvent }: { untracked: ChTourSetupGroup[]; newEvent: string }) {
  const first = untracked[0];
  if (first) {
    return (
      // L-003: with candidates the list under it is the content, so this leads as a compact line, not a page-size card.
      // On its own card (owner, 9 Dec 2026, readable first): a section's line never sits loose on the page.
      <div className="ch-trn-lead">
        <EmptyState
          compact
          kind="first-run"
          code="CH-16352"
          icon={CH_SECTION_ICON.tournaments}
          title={`${plural(untracked.length, 'tournament')} on your calendar to set up`}
          body="Set one up and it shows here with its rounds, lineup and results."
          action={
            <>
              <Button data-ctl="CTL-P016-114" variant="primary" href={setUpHref(first)}>
                {`Set up ${first.title}`}
              </Button>
              <Button data-ctl="CTL-P016-115" variant="ghost" leftIcon={CalendarPlus} href="/golf/dashboard/calendar?new=1&type=tournament">
                Add a tournament
              </Button>
            </>
          }
        />
      </div>
    );
  }
  return (
    <EmptyState
      size="page"
      code="CH-16352"
      icon={CH_SECTION_ICON.tournaments}
      title="Your season starts on the calendar"
      body="Add a tournament on the calendar and it shows up here with its rounds, lineup and results."
      action={
        <>
          <Button data-ctl="CTL-P016-116" variant="primary" leftIcon={CalendarPlus} href="/golf/dashboard/calendar?new=1&type=tournament">
            Add a tournament
          </Button>
          <Button data-ctl="CTL-P016-117" variant="ghost" href={newEvent}>
            Plan from here instead
          </Button>
        </>
      }
    />
  );
}

/** "Thu 5 to Sat 7 Nov · 3 calendar entries". */
export function setUpLine(g: ChTourSetupGroup): string {
  const n = g.eventIds.length;
  return `${tourRange(g.first, g.last)} · ${plural(n, 'calendar entry', 'calendar entries')}`;
}

/**
 * P-5 4.11.3: tournaments on the calendar that aren't tracked yet, newest first, consecutive days of one name as one row.
 * A row opens the calendar editor on its first day with Track on. A failed read says so in place (CH-16253).
 */
function SetUpFromCalendar({ groups, failed, onRetry, retrying }: { groups: ChTourSetupGroup[]; failed: boolean; onRetry: () => void; retrying: boolean }) {
  return (
    <Section id="ch-tour-home-setup" title="Set up from calendar" meta={failed ? undefined : `${plural(groups.length, 'tournament')} not tracked yet`}>
      {failed ? (
        <InlineNotice code="CH-16253" title="The calendar’s tournaments didn’t load" body={FAILURE_COPY.shown} onRetry={onRetry} retrying={retrying} />
      ) : (
        <LedgerList label="Untracked tournaments on the calendar" className="ch-tour-home-setup">
          {groups.map((g) => (
            <LedgerRow data-ctl="CTL-P016-118"
              key={g.eventIds[0]}
              href={setUpHref(g)}
              lead={
                <span className="ch-tour-home-setup__plate" aria-hidden="true">
                  <Icon icon={CH_SECTION_ICON.tournaments} size={16} />
                </span>
              }
              title={g.title}
              meta={setUpLine(g)}
              trail={<span className="ch-tour-home-setup__go">Set up</span>}
            />
          ))}
        </LedgerList>
      )}
    </Section>
  );
}

/** P-5 4.11.2: next season's events, folded at the end of the ledger: "Next season · 2027–28 (2)". */
function NextSeason({ events, data, madeToday, arrived, phone = false }: { events: ChTourEvent[]; data: ChTourHomeData; madeToday: (e: ChTourEvent) => boolean; arrived: ReadonlySet<string>; phone?: boolean }) {
  const [open, setOpen] = useState(false);
  if (!events.length) return null;
  const id = events[0]!.seasonId;
  const label = `Next season · ${id.slice(0, 4)}–${id.slice(5)}`;
  return (
    <div className="ch-tour-home-next">
      <button data-ctl="CTL-P016-119" type="button" className="ch-tour-home-next__row" aria-label={`${label} (${events.length})`} aria-expanded={open} aria-controls="ch-tour-home-next-list" onClick={() => setOpen(!open)}>
        <span>{label}</span>
        <span className="ch-tour-home-next__n ch-num">{`(${events.length})`}</span>
        <Icon icon={ChevronDown} size={16} className="ch-tour-home-next__chev" />
      </button>
      {open && (
        <div id="ch-tour-home-next-list">
          <OtherEvents events={events} data={data} madeToday={madeToday} arrived={arrived} phone={phone} />
        </div>
      )}
    </div>
  );
}
