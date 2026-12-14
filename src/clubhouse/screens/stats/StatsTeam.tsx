import { ChartColumn, Medal } from 'lucide-react';
import Link from 'next/link';
import type { ChTeamStats } from '../../data/stats-team';
import { HowStatsCountLink } from '../../ui/StatTerm';
import { isFiltered, previousWords, type ChFilter } from '../../data/stats-filter';
import { Avatar } from '../../ui/Avatar';
import { EmptyState } from '../../ui/States';
import { PageRefreshNotice } from '../../ui/RefreshNotice';
import { StatsTeamFirstRun } from './StatsTeamFirstRun';
import { nineRoundsInWindow } from '../../data/stats-filter';
import { EarlyRead, NineHint } from './StatsFilter';
import { PageHero } from '../../ui/PageHero';
import { SectionBoundary, SectionGroup, SectionGroupNotice } from '../../ui/SectionBoundary';
import { formatSigned, NO_DATA } from '../../lib/format';
import { PuttingRings, YardagePage } from './charts';
import { PrintHead } from './PrintHead';
import { TAPE_MIN_SPAN, TeamTape } from './TeamTape';
import { teamPlayerHref } from './links';
import { puttingNote } from './notes';
import { LinkPending } from '../../shell/LinkPending';
import { StatsTeamPhoneShs } from './StatsTeamPhoneShs';
import { RetryNotice, ShowSeason, StatsTeamFrame, TeamCharts, TeamFilter, TeamFilterEmpty, TeamHeadActions } from './StatsTeamIslands';
import { pluralWord } from '../../lib/plural';
import { TeamInsight } from './StatsInsight';

/**
 * Team stats. Rendered on the server: the figures, putting and season bests
 * are plain HTML, and only the islands in StatsTeamIslands (the window switch,
 * Export, Try again, and the trend, leg cards and grid) ship as client code.
 */
/** `initialArea` is production's `?area=` (scoring, game, players): on the phone it opens that detail; desktop keeps its one board. */
export function StatsTeam({
  data,
  initialArea,
  layout = 'bento',
  ledger = false,
}: {
  data: ChTeamStats;
  initialArea?: string;
  /** clubhouse_team_stats_ledger, read by the route (server side): the Strokes ledger body on the desk and the phone. Off is today's page. */
  ledger?: boolean;
  /**
   * The desktop page. `bento` (the default, what a browser shows): the rebuilt cards with the chosen card's drill beside them.
   * `board`: the one long board, which paper still prints (printing always takes it). The phone has one page and ignores this.
   */
  layout?: 'bento' | 'board';
}) {
  const noRounds = !data.roundsError && data.roundCount === 0;
  // D-71's first-run page is for no round of either length: a team with only 9-hole rounds gets CH-4301 and the CH-4319 hint instead.
  const nineOnly = noRounds && nineRoundsInWindow(data.filter, data.filterOptions);
  const filtered = isFiltered(data.filter);
  // Nothing to filter before a round exists (the first-run page); a filter already on always shows, so it can be cleared.
  const showFilter = !data.roundsError && (data.filterOptions.total > 0 || filtered);
  // The first-run page (CH-4310): no round of either length in the season, or none at all in the default window.
  const firstRun = noRounds && !filtered && (data.window === 'season' || (data.window !== 'qualifiers' && data.filterOptions.total === 0)) && !nineOnly;
  // Two or more parts that didn't load are told once, under the head, with one Try again; each keeps its title (CH-1209).
  const failed: string[] = [];
  if (!data.roundsError && !noRounds) {
    if (data.cacheError) failed.push('some team figures');
    if (data.puttsError) failed.push('team putting');
    if (data.longestError) failed.push('the longest putt');
  }
  const covered = failed.length > 1;

  return (
    // One group per rendered tree (the phone view groups its own): sections that crash together are told once (CH-1210).
    <StatsTeamFrame
      filter={data.filter}
      phone={<StatsTeamPhoneShs data={data} initialArea={initialArea} ledger={ledger} />}
      desk={
        layout === 'bento' ? (
          <>
            <header className="ch-shs-dhead" data-canopy-head="tight">
              <div className="ch-shs-dhead__row">
                <div className="ch-shs-dhead__id">
                  {/* L-052 (owner, 18 Nov 2026): the team and season over the title, as Roster and Tournaments set them; the line
                      under it says what the figures count. The team is named once, here. */}
                  <span className="ch-shs-dhead__k">{[data.teamName, data.season].filter(Boolean).join('\u00a0· ')}</span>
                  <h1 className="ch-display">Team stats</h1>
                  {/* A roster that did not load is not "0 active players"; no figure sits in the head. */}
                  <p>{[data.roundsError ? null : `${data.activeCount} active ${pluralWord(data.activeCount, 'player')}`, 'countable rounds only'].filter(Boolean).join('\u00a0· ')}</p>
                </div>
                <div className="ch-shs-dhead__act">
                  {/* Never export a half-loaded window. */}
                  <TeamHeadActions exportOnly filter={data.filter} teamName={data.teamName} grid={data.roundsError ? null : data.grid} meta={data.exportMeta} />
                </div>
              </div>
            </header>
            <StatsTeamPhoneShs
              desk
              data={data}
              initialArea={initialArea}
              ledger={ledger}
              extra={
                ledger ? (
                  // The ledger keeps Team putting and Season bests, in that order, under the heat table (OPEN-DECISIONS 5).
                  <div className="ch-stl-keep">
                    <SectionBoundary surface="stats.team.putting" label="Team putting" code="CH-4207">
                      <TeamPutting putting={data.putting} failed={data.puttsError} covered={covered} />
                    </SectionBoundary>
                    <div id="ch-stl-bests">
                      <SectionBoundary surface="stats.team.bests" label="Season bests" code="CH-4208">
                        <SeasonBests bests={data.bests} filter={data.filter} longestError={data.longestError} covered={covered} />
                      </SectionBoundary>
                    </div>
                  </div>
                ) : (
                  <SectionBoundary surface="stats.team.bests" label="Season bests" code="CH-4208">
                    <SeasonBests bests={data.bests} filter={data.filter} longestError={data.longestError} covered={covered} />
                  </SectionBoundary>
                )
              }
            />
          </>
        ) : undefined
      }
    >
      <SectionGroup>
        <PrintHead subject={[data.teamName, data.season, 'Team stats'].filter(Boolean).join(' · ')} />
        <PageHero
          tight
          eyebrow={[data.teamName, data.season].filter(Boolean).join(' · ')}
          title="Team stats"
          figures={
            data.roundsError
              ? undefined
              : [
                  { label: 'Rounds', value: data.roundCount },
                  { label: 'Players', value: data.activeCount },
                  { label: 'Window', value: data.window === 'season' ? 'Season' : data.window === 'qualifiers' ? 'Qualifiers' : `Last ${data.last}` },
                ]
          }
          actions={
            /* Never export a half-loaded window. */
            <TeamHeadActions filter={data.filter} teamName={data.teamName} grid={data.roundsError ? null : data.grid} meta={data.exportMeta} />
          }
        >
          {/* The team is the eyebrow. A roster that did not load is not "0 active players". */}
          {data.roundsError ? 'Countable rounds only' : (
            <>
              <span className="ch-num">{data.activeCount}</span> active {pluralWord(data.activeCount, 'player')} &middot; countable rounds only &middot;{' '}
              <HowStatsCountLink data-ctl="CTL-P004-016" />
            </>
          )}
        </PageHero>

        {showFilter && <TeamFilter filter={data.filter} options={data.filterOptions} count={data.roundCount} />}

        {/* The page's one read failed, so the page says so as its whole body (CH-1211), not a notice over a blank page. */}
        {data.roundsError && (
          <EmptyState
            size="page"
            tone="danger"
            code="CH-4201"
            title="Team rounds didn’t load"
            // FAILURE_COPY.page, written out: this file renders on the server, and ui/Notices is a client module.
            body="Nothing you saved is lost. Try again."
          />
        )}
        <PageRefreshNotice parts={failed} />
        <SectionGroupNotice />

        {filtered && data.roundCount > 0 && data.roundsEffective < 3 && <EarlyRead code="CH-4314" count={data.roundCount} whole={data.roundsEffective} />}
        {noRounds && !filtered && <NineHint code="CH-4319" filter={data.filter} options={data.filterOptions} who="This team has" />}

        {noRounds && filtered ? (
          <TeamFilterEmpty />
        ) : firstRun ? (
          <StatsTeamFirstRun invite={data.activeCount === 0} />
        ) : noRounds ? (
          // The whole page body is empty, so it is the page's empty state, not a section's (states audit, 2026-10-08).
          <EmptyState
            size="page"
            code={data.window === 'qualifiers' ? 'CH-4302' : 'CH-4301'}
            icon={data.window === 'qualifiers' ? Medal : ChartColumn}
            title={data.window === 'qualifiers' ? 'No qualifier rounds this season yet' : 'No 18-hole rounds in this window yet'}
            body={data.window === 'qualifiers' ? 'Qualifier rounds appear here once they are posted as qualifying.' : 'Team stats fill in as players post countable rounds.'}
            action={data.window !== 'season' ? <ShowSeason /> : undefined}
          />
        ) : (
          !data.roundsError && (
            <>
              {/* Row 70: what changed, in words, before any figure. */}
              <SectionBoundary surface="stats.team.insight" label="What changed" code="CH-4204">
                <TeamInsight figures={data.figures} last={data.last} />
              </SectionBoundary>
              <TeamCharts
                tape={
                  <SectionBoundary surface="stats.team.figures" label="Team figures" code="CH-4204">
                    <TeamFigures figures={data.figures} starts={data.weekStarts} cacheError={data.cacheError} covered={covered} against={previousWords(data.last)} />
                  </SectionBoundary>
                }
                data={{
                  figures: data.figures,
                  window: data.window,
                  filter: data.filter,
                  weeks: data.weeks,
                  weekStarts: data.weekStarts,
                  team: data.team,
                  players: data.players,
                  legWeeks: data.legWeeks,
                  legHalves: data.legHalves,
                  grid: data.grid,
                  legTotals: data.legTotals,
                  tour: data.tour,
                  roundCount: data.roundCount,
                }}
              />

              <div className="ch-st-grid2">
                <SectionBoundary surface="stats.team.putting" label="Team putting" code="CH-4207">
                  <TeamPutting putting={data.putting} failed={data.puttsError} covered={covered} />
                </SectionBoundary>
                <SectionBoundary surface="stats.team.bests" label="Season bests" code="CH-4208">
                  <SeasonBests bests={data.bests} filter={data.filter} longestError={data.longestError} covered={covered} />
                </SectionBoundary>
              </div>
            </>
          )
        )}
      </SectionGroup>
    </StatsTeamFrame>
  );
}

/*
 * Each section below is its own component so that its SectionBoundary
 * contains everything it computes: a crash in one never reaches the page.
 */

function TeamFigures({
  figures,
  starts,
  cacheError,
  covered,
  against,
}: {
  figures: ChTeamStats['figures'];
  /** Each week's first day, so the tape's weeks sit where the trend's do (CH-11). */
  starts?: string[];
  cacheError: boolean;
  covered: boolean;
  against: string;
}) {
  // A note repeated under two or more cards is said once under the row; a card's own note stays on the card.
  const counts = new Map<string, number>();
  for (const x of figures) if (x.note) counts.set(x.note, (counts.get(x.note) ?? 0) + 1);
  const shared = [...counts].filter(([, n]) => n > 1).map(([note]) => note);
  return (
    <>
      {cacheError && (
        <RetryNotice
          code="CH-4202"
          title="Some team figures didn’t load"
          body="Scoring is correct; greens, putts and scrambling are missing."
          covered={covered}
        />
      )}
      {/* Strokes gained is the trend's headline above; the tape holds the other five, each with its own weekly line. */}
      <TeamTape
        against={against}
        starts={starts}
        items={figures.filter((x) => x.key !== 'sg').map((x) => ({
          label: x.label,
          value: x.value == null ? NO_DATA : x.signed ? formatSigned(x.value, x.digits) : x.value.toFixed(x.digits),
          unit: x.unit,
          delta: x.delta,
          se: x.se ?? null,
          deltaDigits: x.digits,
          lowerIsBetter: x.lowerIsBetter,
          context: x.context,
          note: x.note && shared.includes(x.note) ? undefined : x.note,
          code: x.state === 'empty' ? 'CH-4311' : x.state === 'no-comparison' ? 'CH-4312' : undefined,
          series: x.series,
          minSpan: TAPE_MIN_SPAN[x.key],
          gauge: x.gauge,
          n: x.value,
        }))}
      />
      {/* The line is there in every window (empty when no note is shared), so a window with a note and one without leave the page below where it was. */}
      {shared.length === 0 && <p className="ch-st-cover" aria-hidden="true" />}
      {shared.map((note) => (
        <p key={note} className="ch-st-cover">
          {note}
        </p>
      ))}
    </>
  );
}

function TeamPutting({ putting, failed, covered }: { putting: ChTeamStats['putting']; failed: boolean; covered: boolean }) {
  if (failed) return <RetryNotice code="CH-4203" title="Team putting didn’t load" body="Try again." covered={covered} />;
  if (!putting)
    return (
      <div className="ch-st-card">
        <EmptyState code="CH-4306" compact title="No putts logged in this window." body="Putting fills in from rounds posted with putt distances." />
      </div>
    );
  // The rings draw every band (CH-18), so the count is every putt.
  const drawn = putting.bands.reduce((a, b) => a + b.attempts, 0);
  return (
    <YardagePage title="Team putting" meta={`Make rate by distance · ${drawn} putts`} note={puttingNote(putting.bands)}>
      <PuttingRings bands={putting.bands} />
    </YardagePage>
  );
}

function SeasonBests({ bests, filter, longestError, covered }: { bests: ChTeamStats['bests']; filter: ChFilter; longestError: boolean; covered: boolean }) {
  const filtered = isFiltered(filter);
  return (
    <section className="ch-st-card">
      <div className="ch-st-card__head">
        <div>
          <h2>Season bests</h2>
          {/* CH-4317: the bests are the whole season's; they do not follow the filter. */}
          <span data-ch-code={filtered ? 'CH-4317' : undefined}>{filtered ? 'Countable rounds since August · the filter does not apply here' : 'Countable rounds since August'}</span>
        </div>
      </div>
      {bests.length === 0 && !longestError ? (
        <EmptyState code="CH-4307" compact title="No season bests yet." body="Low round, most birdies and the rest appear once rounds are posted." />
      ) : (
        bests.map((b) => (
          <div key={b.label} className="ch-best__r">
            <span className="ch-best__k">{b.label}</span>
            <Link data-ctl="CTL-P004-017" href={teamPlayerHref(b.playerId, filter)} className="ch-who" style={{ textDecoration: 'none', color: 'inherit' }}>
              <Avatar name={b.name} id={b.playerId} size={26} />
              <span>
                <b>{b.name}</b>
                <span className="ch-who__m">{b.meta}</span>
              </span>
              <LinkPending />
            </Link>
            <span className={'ch-num ch-best__v' + (b.under ? ' is-under' : '')}>{b.value}</span>
          </div>
        ))
      )}
      {/* A best that could not be read is said so, not left out: the line would read as "nobody holed a long putt" (CH-4211). */}
      {longestError && <RetryNotice code="CH-4211" title="The longest putt didn’t load" body="The other bests are right. Try again." covered={covered} />}
    </section>
  );
}
