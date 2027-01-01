'use client';

import Link from 'next/link';
import { ArrowRight, Flag, Play, Plus, Search } from 'lucide-react';
import { CH_SECTION_ICON } from '../../shell/nav';
import { useMemo, type MouseEvent } from 'react';
import type { ChQList, ChQListItem } from '../../data/qualifiers';
import { Button } from '../../ui/Button';
import { EmptyState } from '../../ui/States';
import { Icon } from '../../ui/Icon';
import { InlineNotice } from '../../ui/Notices';
import { SearchField } from '../../ui/SearchField';
import { Segmented } from '../../ui/Segmented';
import { SectionBoundary } from '../../ui/SectionBoundary';
import { useChSessionState } from '../../lib/session-state';
import { useRefresh } from '../../lib/use-refresh';
import { RovingRows } from '../../ui/RovingRows';
import { usePageKeys, type ChPageKey } from '../../shell/command/page-keys';
import { chTrail } from '../../lib/track';
import { formatToPar } from '../../lib/format';
import { PhoneTop } from '../../shell/phone-chrome';
import { ctaLabel, endedLive, listLede, roundsDue } from './model';
import { Meta, Pos, StatusPill, ToParPlate, viewerStandingShare } from './parts';
import { isPlainClick, noteOpenedFromList } from './return-state';
import { playRoundHref } from './RoundsShowcase';
import '../../styles/qualifiers.css';
import { SerifText } from '../../ui/SerifText';
import { usePressPrefetch } from '../../shell/use-prefetch-tabs';
import { pluralWord } from '../../lib/plural';
import { LargeTitle } from '../../ui/LargeTitle';
import { LIVE_COPY } from '../../live/copy';
import type { ChQLiveLine } from './on-course';
import '../../styles/live.css';
import { QualifierStrip, ResultLine, RowNow, SeasonWidget, Seats } from './QualifierWidgets';
import '../../styles/qualifier-widgets.css';

type Filter = 'all' | 'active' | 'concluded';
const isActive = (i: ChQListItem) => i.status !== 'completed';
const LIST = '/golf/dashboard/qualifiers';
const detailHref = (id: string) => `${LIST}/${id}`;
/** Opening a qualifier leaves a note, so its Back steps back to the list as it is (return-state.ts); a new-tab click leaves none. */
const opened = (id: string, from: 'hero' | 'card') => (e: MouseEvent) => {
  chTrail('qualifiers open', { from });
  if (isPlainClick(e)) noteOpenedFromList(id);
};

/** Qualifiers list, coach and player: the one list (a player's own entries come first, D-30; My qualifiers is retired). */
const ROW_KEYS: readonly ChPageKey[] = [{ label: 'Move between qualifiers', keys: ['Up', 'Down'] }];

export function QualifiersList({ data, live }: { data: ChQList; live?: Record<string, ChQLiveLine> }) {
  const { refresh, refreshing } = useRefresh();
  usePageKeys('Qualifiers', ROW_KEYS);
  const coach = data.role === 'coach';
  // The filter and the search come back when the coach returns to the list (Back from a qualifier, the sidebar, a tab): the shell keeps
  // them for this tab under the page and the team (`useChSessionState`), and the list's place comes back through RouteFrame (owner rule 8).
  const [filter, setFilter] = useChSessionState<Filter>('filter', 'all');
  const [q, setQ] = useChSessionState('q', '');

  // Prod audit 2026-11-15, N13P-51: past its last day, a qualifier has nothing left for a player to do, so it files under Past and
  // reads "Not final yet"; a player saw "Active, Waiting on 7 rounds" 45 days on. The coach keeps it under Active:
  // closing it is theirs (P009-D3).
  const open = (i: ChQListItem) => isActive(i) && (coach || !endedOf(i, data.standingsError, data.today));
  const act = data.items.filter(open);
  const con = data.items.filter((i) => !open(i));
  const { active, concluded } = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const match = (i: ChQListItem) => !needle || [i.name, i.description ?? '', i.course ?? ''].join(' ').toLowerCase().includes(needle);
    const isOpen = (i: ChQListItem) => isActive(i) && (coach || !endedOf(i, data.standingsError, data.today));
    return {
      active: filter !== 'concluded' ? data.items.filter(isOpen).filter(match) : [],
      concluded: filter !== 'active' ? data.items.filter((i) => !isOpen(i)).filter(match) : [],
    };
  }, [data.items, data.standingsError, data.today, coach, filter, q]);
  const hero = active.find((i) => i.status === 'in_progress') ?? active[active.length - 1];
  // W34: under the hero, live ones first, then the upcoming by start date (Nov 20 above Nov 23).
  const rest = active
    .filter((i) => i !== hero)
    .sort((a, b) => Number(b.status === 'in_progress') - Number(a.status === 'in_progress') || a.startDate.localeCompare(b.startDate));
  // One past its last day is not upcoming, whatever its status (coach audit, 13 Nov 2026).
  const restUpcoming = rest.length > 0 && rest.every((i) => i.status === 'upcoming' && !endedOf(i, data.standingsError, data.today));
  // The Segmented ticks the select haptic itself; the trail is still this page's.
  const choose = (f: Filter) => {
    if (f !== filter) chTrail('qualifiers filter', { filter: f });
    setFilter(f);
  };

  // W34: one name for the page, the one the sidebar, the breadcrumb and the phone's top bar use ("Lineup decisions" was the
  // coach's title alone). The lede still says the job.
  const title = 'Qualifiers';
  const lede = listLede(coach);
  // A player's holds the ones past their last day that aren't final yet, so it can't be called Finished.
  const doneWord = coach ? 'Finished' : 'Past';

  return (
    <main className="ch-qf ch-qf--list" data-canopy="">
      {/* Phone (board 01): Qualifiers opens from More (D-66), so the top bar goes back there. */}
      <PhoneTop heading={false} title="Qualifiers" start />
      <header className="ch-qf-head ch-head--home" data-canopy-head="tight">
        <div>
          {/* The title says the page's name, so the eyebrow never repeats it: a player's is the squad and the season, as the
              Tournaments head; a coach, or a team that didn't load, has none. */}
          {!coach && data.teamLabel && (
            <span className="ch-qf-eyebrow ch-num is-bare">
              <span className="ch-qf-eyebrow__k">{data.teamLabel}</span>
            </span>
          )}
          <LargeTitle>{title}</LargeTitle>
          <p>{lede}</p>
        </div>
        {/* One primary per screen: with no qualifiers the page empty state (CH-09301) carries Create qualifier. */}
        {coach && (data.listError || data.items.length > 0) && (
          <div className="ch-qf-head__act">
            <Button data-ctl="CTL-P009-056" variant="primary" leftIcon={Plus} href={`${LIST}/new`}>
              New qualifier
            </Button>
          </div>
        )}
      </header>

      {data.listError ? (
        <EmptyState tone="danger" size="page" code="CH-09201" title="The qualifiers didn’t load" body="Nothing has changed. Try again." />
      ) : data.items.length === 0 ? (
        <EmptyState
          size="page"
          code="CH-09301"
          icon={CH_SECTION_ICON.qualifiers}
          title="No qualifiers yet"
          body={coach ? 'Set up a qualifier to rank players across counted rounds and pick your lineup.' : 'Your coach’s qualifiers show here once they’re set up.'}
          action={
            coach ? (
              <Button data-ctl="CTL-P009-057" variant="primary" leftIcon={Plus} href={`${LIST}/new`}>
                New qualifier
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          <div className="ch-qf-tools ch-br-seg">
            {/* S6 (owner, 10 Dec 2026): the status filter is the app's one segmented control, a radio group, not a row of
                pressed pills that drew their own selected state. CH-09601: a card or the hero still answers a press with a
                deeper tint, never a scale. */}
            <Segmented<Filter>
              label="Filter qualifiers by status"
              value={filter}
              onChange={choose}
              options={(
                [
                  ['all', 'All', data.items.length],
                  ['active', 'Active', act.length],
                  ['concluded', doneWord, con.length],
                ] as const
              ).map(([k, label, n]) => ({
                value: k,
                label: (
                  <>
                    {label}
                    <span className="ch-qf-n ch-num">{n}</span>
                  </>
                ),
              }))}
            />
            <SearchField className="ch-qf-search" value={q} onChange={setQ} placeholder="Search qualifiers" label="Search qualifiers" />
          </div>

          {data.standingsError && (
            <InlineNotice
              code="CH-09202"
              title="Standings didn’t load"
              body="The qualifiers are listed, but entrants, rounds in and leaders are missing until they load."
              onRetry={refresh}
              retrying={refreshing}
            />
          )}

          <SectionBoundary surface="qualifiers.list" label="The qualifiers" code="CH-09211">
            {/* B11: Up and Down walk the qualifiers (the hero, then the cards, in reading order), Home and End go to the
                ends; the list is one Tab stop. */}
            <RovingRows selector=".ch-qf-hero, .ch-qf-card" within=".ch-qf--list" />
            {!active.length && !concluded.length ? (
              <div className="ch-qf-empty ch-br-empty ch-sheet">
                <EmptyState
                  kind="filtered"
                  compact
                  code="CH-09302"
                  icon={Search}
                  title="No qualifiers match your filters"
                  body="Try a different search, or clear the status filter."
                  action={
                    <Button data-ctl="CTL-P009-059"
                      size="sm"
                      onClick={() => {
                        setFilter('all');
                        setQ('');
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              </div>
            ) : (
              <>
                {/* The active qualifier is the page's focus (owner, 2026-10-16): its own raised sheet under its own head. */}
                {hero && (
                  <section className="ch-qf-sec is-focus" aria-labelledby="ch-qf-now">
                    <h2 id="ch-qf-now">Active</h2>
                    <HeroWithNext item={hero} standingsError={data.standingsError} today={data.today} line={live?.[hero.id]} coach={coach} carry={!data.rulesError} />
                    <SectionBoundary surface="qualifiers.list-highlights" label="The highlights" code="CH-09228">
                      <QualifierStrip item={hero} brief={hero.brief} coach={coach} today={data.today} viewerId={data.viewerId} from="list" />
                    </SectionBoundary>
                  </section>
                )}
                {rest.length > 0 && (
                  <section className="ch-qf-sec" aria-labelledby="ch-qf-active">
                    {/* P009-D14: the section holds upcoming qualifiers as well as live ones; under the Active hero, the rest. */}
                    <h2 id="ch-qf-active">{restUpcoming ? 'Upcoming' : hero ? 'Also active' : 'Upcoming and live'}</h2>
                    <div className="ch-qf-grid is-ledger">
                      {rest.map((i) => (
                        <Card key={i.id} item={i} standingsError={data.standingsError} today={data.today} line={live?.[i.id]} coach={coach} carry={!data.rulesError} />
                      ))}
                    </div>
                  </section>
                )}
                {filter !== 'active' && (
                  <section className="ch-qf-sec is-done" aria-labelledby="ch-qf-concluded">
                    <h2 id="ch-qf-concluded">{doneWord}</h2>
                    <div className="ch-qf-past">
                    {concluded.length ? (
                      <div className="ch-qf-grid is-ledger">
                        {concluded.map((i) => (
                          <Card key={i.id} item={i} standingsError={data.standingsError} today={data.today} line={live?.[i.id]} coach={coach} carry={!data.rulesError} />
                        ))}
                      </div>
                    ) : (
                      <div className="ch-qf-empty ch-br-empty ch-sheet">
                        <EmptyState compact code="CH-09303" icon={Flag} title={coach ? 'No finished qualifiers yet' : 'No past qualifiers yet'} body={coach ? 'Qualifiers move here once you close them.' : 'Qualifiers move here after their last day.'} />
                      </div>
                    )}
                    <SectionBoundary surface="qualifiers.list-season" label="The highlights" code="CH-09228">
                      <SeasonWidget data={data} />
                    </SectionBoundary>
                    </div>
                  </section>
                )}
              </>
            )}
          </SectionBoundary>
        </>
      )}
    </main>
  );
}

/** A standing as the Hub says it: "3" reads "3rd", a tie "T3" reads "tied 3rd". */
const placeOf = (position: string | null) => {
  const m = /^(T?)(\d+)$/.exec(position ?? '');
  if (!m) return position;
  const n = Number(m[2]);
  return `${m[1] ? 'tied ' : ''}${n}${['th', 'st', 'nd', 'rd'][n % 100 > 10 && n % 100 < 14 ? 0 : n % 10] ?? 'th'}`;
};

/** "Round 2 live · 3 on the course" (CH-16622): the coach's list says a round is under way before the qualifier is opened. */
export function LiveLine({ line }: { line?: ChQLiveLine }) {
  if (!line) return null;
  return (
    <span className="ch-qf-live ch-lv-line" data-ch-code="CH-16622">
      <span className="ch-lv-dot" aria-hidden="true" />
      {LIVE_COPY.qualifierLine(line.round, line.n)}
    </span>
  );
}

/**
 * Where you stand on a card, set as the qualifier's own page states a place and a total ("You vs the line", parts.tsx): what you
 * are in the strong line, the total on its plate, the rest quiet beside them, in the sentence's order. It is read, and found, as
 * the one sentence it was.
 */
function Standing({ lead, place, toPar, rest, share }: { lead: string; place?: string | null; toPar?: number | null; rest?: string | null; share?: string | null }) {
  const said = [lead, place, toPar !== undefined ? formatToPar(toPar) : null, rest].filter(Boolean).join(' · ');
  return (
    <span className="ch-qf-mine ch-qf-you-line__me ch-num">
      <span className="ch-sr-only">{said}</span>
      <span className="ch-qf-mine__v" aria-hidden="true">
        <b>{lead}</b>
        {place && <span>{place}</span>}
        {/* W12: the viewer's own standing is a named figure; its total rolls on a real change (DigitRoll). */}
        {/* MO-6: the plate travels into 'You vs the line' as the qualifier's page pushes in (lib/share-morph.ts). */}
        {toPar !== undefined && <ToParPlate value={toPar} size="card" roll share={share} />}
        {rest && <span>{rest}</span>}
      </span>
    </span>
  );
}

function Mine({ item, carry = false }: { item: ChQListItem; carry?: boolean }) {
  if (!item.mine) return null;
  // MO-6: the figure the player came to check carries into the qualifier's page; not when the tie rule didn't load (the
  // page may order a tie differently, Q15), and a player with no rounds in has no figure to carry.
  const share = carry ? viewerStandingShare(item.id) : null;
  if (item.mine.out) return <Standing lead={item.mine.out === 'withdrawn' ? 'You withdrew' : item.mine.out === 'disqualified' ? 'You were disqualified' : 'You left the team'} />;
  if (!item.mine.entered) return <span className="ch-qf-mine ch-qf-you-line__me is-out">You aren’t entered</span>;
  if (!item.mine.played && item.mine.squad != null) return <Standing lead={item.mine.squad ? 'You made the squad' : 'Not selected'} rest="no rounds in" />;
  if (!item.mine.played) return <Standing lead="You’re entered" rest="no rounds in yet" />;
  // Once the coach confirms the squad, the line says whether you made it (wave 7); before that, or with the read failed, the standing.
  if (item.mine.squad === true) return <Standing lead="You made the squad" place={placeOf(item.mine.position)} toPar={item.mine.toPar} share={share} />;
  if (item.mine.squad === false) return <Standing lead={`You’re ${placeOf(item.mine.position)}`} toPar={item.mine.toPar} rest="not selected" share={share} />;
  return <Standing lead={`You’re ${placeOf(item.mine.position)}`} toPar={item.mine.toPar} rest={`${item.mine.played} of ${item.numRounds} ${pluralWord(item.numRounds, 'round')}`} share={share} />;
}

/**
 * The live qualifier's card. With a round of yours still to play it stands in a box that carries the card's material, and the round
 * is the action at the card's foot (the ivory key on the phone's green) with the way to the board beside it. The card is one link
 * already, so the foot is its sibling, never inside it: round setup with this qualifier chosen. The card's link still covers the
 * whole box, so "View leaderboard" at the foot is its words, not a second link. Not past the qualifier's last day (the
 * player's page offers the round then), and not before round setup is rebuilt for players.
 */
function HeroWithNext({ item, standingsError, today, line, coach = false, carry = false }: { item: ChQListItem; standingsError: boolean; today?: string; line?: ChQLiveLine; coach?: boolean; carry?: boolean }) {
  const next = item.mine?.next;
  const href = playRoundHref(item.id);
  if (!next || !href || standingsError || endedOf(item, standingsError, today)) return <Hero item={item} standingsError={standingsError} today={today} line={line} coach={coach} carry={carry} />;
  return (
    <div className="ch-qf-herobox">
      <Hero item={item} standingsError={standingsError} today={today} line={line} foot coach={coach} carry={carry} />
      <div className="ch-qf-herobox__foot" data-ch-code="CH-09906">
        <Button data-ctl="CTL-P009-060" variant="primary" leftIcon={Play} href={href} className="ch-qf-herobox__go">
          {[`Play round ${next.round}`, next.course].filter(Boolean).join(' · ')}
        </Button>
        <span className="ch-qf-cta ch-qf-herobox__more" aria-hidden="true">
          {ctaLabel(item.status)}
          <Icon icon={ArrowRight} size={16} />
        </span>
      </div>
    </div>
  );
}

/** P009-D3: a live qualifier past its last day; its outstanding rounds are unknown when the standings didn't load. */
const endedOf = (item: ChQListItem, standingsError: boolean, today: string | undefined) =>
  endedLive({ status: item.status, endDate: item.endDate, startDate: item.startDate, today, entrants: item.entrants, numRounds: item.numRounds, submitted: standingsError ? null : item.submitted, owed: standingsError ? null : (item.owed ?? null) });

function Hero({ item, standingsError, today, line, foot = false, coach = false, carry = false }: { item: ChQListItem; standingsError: boolean; today?: string; line?: ChQLiveLine; foot?: boolean; coach?: boolean; carry?: boolean }) {
  const press = usePressPrefetch();
  const live = item.status === 'in_progress' && !standingsError && item.leaders.length > 0;
  const ended = endedOf(item, standingsError, today);
  return (
    <Link data-ctl="CTL-P009-061" href={detailHref(item.id)} className="ch-qf-hero" onClick={opened(item.id, 'hero')} {...press(detailHref(item.id))}>
      <div className="ch-qf-hero__main">
        <StatusPill status={item.status} startDate={item.startDate} today={today} ended={ended} viewer={coach ? 'coach' : 'player'} />
        <h2>
          <SerifText text={item.name} />
        </h2>
        {item.description && <p>{item.description}</p>}
        <Meta startDate={item.startDate} endDate={item.endDate} squad={item.squad} course={item.course} today={today} />
        <LiveLine line={line} />
        {!standingsError && <Mine item={item} carry={carry} />}
        {/* With a foot under the card, the foot carries this link's words. */}
        {!foot && (
          <span className="ch-qf-cta">
            {ctaLabel(item.status, coach && !!ended)}
            <Icon icon={ArrowRight} size={16} />
          </span>
        )}
      </div>
      {live && item.brief && item.squad <= 12 && (item.brief.holding.length > 0 || item.brief.level) && (
        <span className="ch-qf-hero__sq">
          <span>On score now</span>
          <span className="ch-sr-only">{[...item.brief.holding.map((p) => p.name), item.brief.level && `${item.brief.level.names} level`].filter(Boolean).join(', ')}</span>
          <Seats named squad={item.squad} picks={item.picks} taken={item.brief.holding} level={!!item.brief.level} />
        </span>
      )}
      {live && (
        <div className="ch-qf-lead ch-scoreboard">
          <div className="ch-qf-lead__h ch-num">
            {/* This qualifier's standings, its top few (only the active qualifier shows a board). */}
            <span>Standings · top {item.leaders.length}</span>
            <span>
              {item.submitted} of {roundsDue(item, item.entrants, item.numRounds)} rounds in
            </span>
          </div>
          {item.leaders.map((r, i) => (
            <div key={r.playerId}>
              {i === item.topScore && i > 0 && (
                <div className="ch-qf-line ch-qf-line--s">
                  <span>Top-score line</span>
                </div>
              )}
              {/* P009-A1: the leaders hang on plates, as on the board, with their movement since the previous round. */}
              <div className={'ch-qf-lead__r' + (r.isYou ? ' is-me' : '')}>
                <Pos position={r.position} tied={r.position.startsWith('T')} move={r.move} />
                <span className="ch-qf-lead__n">
                  {r.name}
                  {r.isYou && <span className="ch-qf-you">You</span>}
                </span>
                <span className="ch-qf-lead__th">
                  {r.played}/{item.numRounds}
                </span>
                <ToParPlate value={r.toPar} size="card" />
              </div>
            </div>
          ))}
        </div>
      )}
    </Link>
  );
}

function Card({ item, standingsError, today, line, coach = false, carry = false }: { item: ChQListItem; standingsError: boolean; today?: string; line?: ChQLiveLine; coach?: boolean; carry?: boolean }) {
  const press = usePressPrefetch();
  const ended = endedOf(item, standingsError, today);
  return (
    <Link data-ctl="CTL-P009-062" href={detailHref(item.id)} className="ch-qf-card ch-lift" onClick={opened(item.id, 'card')} {...press(detailHref(item.id))}>
      <div className="ch-qf-card__h">
        <div>
          <h3>{item.name}</h3>
          {item.description && <p>{item.description}</p>}
        </div>
        <StatusPill status={item.status} startDate={item.startDate} today={today} ended={ended} viewer={coach ? 'coach' : 'player'} />
      </div>
      {/* A player's own place comes before who leads. */}
      {!standingsError && <Mine item={item} carry={carry} />}
      {!standingsError && (item.status === 'completed' ? <ResultLine brief={item.brief} /> : <RowNow item={item} />)}
      <Meta startDate={item.startDate} endDate={item.endDate} squad={item.squad} course={item.course} today={today} />
      <LiveLine line={line} />
      <span className="ch-qf-cta is-quiet">
        {ctaLabel(item.status, coach && !!ended)}
        <Icon icon={ArrowRight} size={15} />
      </span>
    </Link>
  );
}
