'use client';

import { AnimatePresence, m } from 'motion/react';
import { ArrowRight, ChevronLeft, ChevronRight, Flag } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { ChCoachHome, ChHoleScore } from '../../data/home';
import { Avatar } from '../../ui/Avatar';
import { Badge } from '../../ui/Badge';
import { Button, IconButton } from '../../ui/Button';
import { Icon } from '../../ui/Icon';
import { rebuiltHref } from '../../shell/nav';
import { firstName } from './model';
import { MY_STATS, roundHref } from './player-links';
import { ScoreMark } from '../../ui/ScoreMark';
import { EmptyState } from '../../ui/States';
import { ScrollRegion } from '../../ui/ScrollRegion';
import { haptic } from '../../lib/haptics';
import { prepareSelect } from '../../lib/haptic-prepare';
import { chSwap } from '../../lib/motion';
import { useChReducedMotion } from '../../lib/reduced-motion';
import { changeTone, formatSigned, formatToPar } from '../../lib/format';
import { NoData } from '../../ui/NoData';
import { RefreshNotice } from '../../ui/RefreshNotice';
import { GirViz, PuttsViz, SgViz } from './RoundViz';
import { noCardNote, pageIndex, pageStep, roundSaid } from './latest-round-model';
import { Abbr } from '../../ui/Abbr';

function Nine({ label, holes }: { label: string; holes: ChHoleScore[] }) {
  const par = holes.every((h) => h.par != null) ? holes.reduce((a, h) => a + (h.par ?? 0), 0) : null;
  const tot = holes.every((h) => h.score != null) ? holes.reduce((a, h) => a + (h.score ?? 0), 0) : null;
  return (
    <div className="ch-h-nine" role="table" aria-label={`${label} nine`}>
      <div className="ch-h-nine__row ch-h-nine__holes" role="row">
        <span role="rowheader">{label}</span>
        {holes.map((h) => (
          <span key={h.n} role="columnheader">{h.n}</span>
        ))}
        <span role="columnheader">Tot</span>
      </div>
      <div className="ch-h-nine__row ch-h-nine__par" role="row">
        <span role="rowheader">Par</span>
        {holes.map((h) => (
          <span key={h.n} role="cell">{h.par ?? <NoData />}</span>
        ))}
        <span role="cell">{par ?? <NoData />}</span>
      </div>
      <div className="ch-h-nine__row" role="row">
        <span role="rowheader">
          <span className="ch-sr-only">Score</span>
        </span>
        {holes.map((h) => (
          <span key={h.n} role="cell">
            <ScoreMark score={h.score} par={h.par} size="sm" />
          </span>
        ))}
        <span role="cell" className="ch-h-nine__tot ch-num">{tot ?? <NoData />}</span>
      </div>
    </div>
  );
}

const statsHref = (id: string) => rebuiltHref(`/golf/dashboard/stats?player=${id}`);

/**
 * `mine`: the player's Home ("Your latest round", Player - Home.html): a flag in
 * place of the avatar, and My stats in place of the player's stats.
 */
/**
 * `lead`: what opens the pane above the round (the player's Up next on desktop, so the two columns balance).
 * `covered`: the page's notice (CH-1209) carries the one Try again, so a failed read keeps only its notice's title.
 */
export function LatestRound({
  data,
  mine = false,
  lead,
  covered = false,
  nines = false,
}: {
  data: ChCoachHome['latestRounds'];
  mine?: boolean;
  lead?: ReactNode;
  covered?: boolean;
  /** Rounds are posted, none of them 18 holes (a player's nines, `ChPlayerHome.hasRounds`): never "No rounds posted" (CH-2317). */
  nines?: boolean;
}) {
  const [i, setI] = useState(0);
  const [dir, setDir] = useState<1 | -1>(1);
  const reduced = useChReducedMotion();
  const { rounds } = data;
  // A re-read can bring fewer rounds than the page held: the page and its counter stay in range.
  const at = pageIndex(i, rounds.length);
  const r = rounds[at];
  // HOME-9: what the one live region says after a page (empty until then); the player's own card leaves their name out.
  const [said, setSaid] = useState('');
  const show = (to: number) => {
    setI(to);
    const next = rounds[to];
    if (next) setSaid(roundSaid(next, to, rounds.length, !mine));
  };
  const step = (d: 1 | -1) => {
    setDir(d);
    show(pageStep(at, d, rounds.length));
  };
  const swap = chSwap(dir, reduced);

  return (
    <section className="ch-h-pane" aria-labelledby="ch-round-title">
      {lead}
      <div className="ch-h-pane__head">
        <h2 id="ch-round-title">{mine ? 'Your latest round' : 'Latest round'}</h2>
        {rounds.length > 1 && (
          <div className="ch-h-pager ch-well-soft">
            <span className="ch-num">
              {at + 1} of {rounds.length}
            </span>
            <IconButton data-ctl="CTL-P002-041" icon={ChevronLeft} label="Previous round" size="sm" feel="select" onClick={() => step(-1)} />
            <IconButton data-ctl="CTL-P002-042" icon={ChevronRight} label="Next round" size="sm" feel="select" onClick={() => step(1)} />
          </div>
        )}
        <span className="ch-sr-only" aria-live="polite">
          {said}
        </span>
      </div>

      {data.error ? (
        <RefreshNotice
          code="CH-2202"
          title="Recent rounds didn’t load"
          body="Posted rounds are safe. Try again."
          covered={covered}
        />
      ) : !r ? (
        <EmptyState
          code={nines ? 'CH-2317' : 'CH-2302'}
          shape="rows"
          shapeCount={2}
          title={nines ? 'No 18-hole rounds posted yet this season.' : 'No rounds posted yet this season.'}
          body={mine ? 'Your newest 18-hole round appears here, hole by hole, as soon as you post it.' : 'The newest 18-hole round appears here as soon as a player posts it.'}
        />
      ) : (
        <div className="ch-h-round-frame">
          {/* Paging rounds slides 12px in the direction of travel (CH-2601). */}
          <AnimatePresence mode="popLayout" initial={false} custom={dir}>
            <m.div
              key={r.id}
              className="ch-h-round"
              initial={reduced ? { opacity: 0 } : swap.initial}
              animate={reduced ? { opacity: 1 } : swap.animate}
              exit={reduced ? { opacity: 0 } : swap.exit}
              transition={swap.transition}
            >
              <div className="ch-h-round__top">
                <div className="ch-h-round__who">
                  {mine ? (
                    <span className="ch-h-flag" aria-hidden="true">
                      <Icon icon={Flag} size={16} />
                    </span>
                  ) : (
                    <Avatar name={r.playerName} id={r.playerId} size="md" />
                  )}
                  <div>
                    <div className="ch-h-round__name">{mine ? (r.meta.split(' · ')[0] ?? r.meta) : r.playerName}</div>
                    <div className="ch-h-round__meta">{mine ? r.meta.split(' · ').slice(1).join(' · ') : r.meta}</div>
                  </div>
                </div>
                <div className="ch-h-round__score">
                  <span className="ch-num">{r.score}</span>
                  <span className={'ch-h-topar ch-num' + (r.toPar != null && r.toPar < 0 ? ' is-under' : '')}>{formatToPar(r.toPar)}</span>
                </div>
              </div>

              {r.holes ? (
                <ScrollRegion label={mine ? 'Your scorecard' : `${r.playerName}’s scorecard`} className="ch-h-card ch-scoreboard" fade={false}>
                  <Nine label="Out" holes={r.holes.slice(0, 9)} />
                  <Nine label="In" holes={r.holes.slice(9)} />
                </ScrollRegion>
              ) : (
                <div className="ch-h-card ch-h-card--none ch-well-soft" data-ch-code={data.holesError ? 'CH-2203' : 'CH-2303'}>
                  {data.holesError
                    ? 'Hole-by-hole scores didn’t load for this round. The total above is correct.'
                    : noCardNote(r, roundHref(r.id, mine ? 'player' : 'coach') ? 'Open recap' : null)}
                </div>
              )}

              <div className="ch-h-round__foot">
                <div className="ch-h-round__stats">
                  <span>
                    <em><Abbr k="GIR" /></em>
                    {r.gir ?? <NoData />}
                    <GirViz gir={r.gir} />
                  </span>
                  <span>
                    <em>Putts</em>
                    {r.putts ?? <NoData />}
                    <PuttsViz putts={r.putts} />
                  </span>
                  <span>
                    <em><Abbr k="SG" /></em>
                    <b className={changeTone(r.sg, false) || undefined}>{formatSigned(r.sg)}</b>
                    <SgViz sg={r.sg} />
                    {/* S3 (owner decision 2 Dec): strokes gained left out, too few holes shot-tracked. */}
                    {r.sgTracked && <Badge>Tracked {r.sgTracked.n} of {r.sgTracked.of}</Badge>}
                  </span>
                </div>
                {roundHref(r.id, mine ? 'player' : 'coach') ? (
                  // The board's "Open recap": the round's own review.
                  <Button data-ctl="CTL-P002-043" href={roundHref(r.id, mine ? 'player' : 'coach')!} ahead variant="ghost" size="sm" rightIcon={ArrowRight} className="ch-h-round__more">
                    Open recap
                  </Button>
                ) : mine ? (
                  // The review isn't rebuilt for this role; My stats holds every round.
                  <Button data-ctl="CTL-P002-044" href={MY_STATS} variant="ghost" size="sm" rightIcon={ArrowRight} className="ch-h-round__more">
                    My stats
                  </Button>
                ) : (
                  statsHref(r.playerId) && (
                    // The review isn't rebuilt for this role; this opens the player's stats, and says so.
                    <Button data-ctl="CTL-P002-045" href={statsHref(r.playerId)!} variant="ghost" size="sm" rightIcon={ArrowRight} className="ch-h-round__more">
                      {firstName(r.playerName)}’s stats
                    </Button>
                  )
                )}
              </div>
            </m.div>
          </AnimatePresence>
        </div>
      )}

      {/* Coach desktop: the week beside this pane runs longer, so the other recent rounds fill the pane's foot as a
          picker (same rounds as the pager); a tap shows that round above. */}
      {!mine && !lead && !data.error && rounds.length > 1 && (
        <div className="ch-h-rail" role="group" aria-label="Recent rounds">
          <h3 className="ch-h-rail__title">Recent rounds</h3>
          <ul>
            {rounds.map((x, j) => (
              <li key={x.id}>
                <button data-ctl="CTL-P002-046"
                  type="button"
                  className={'ch-h-rail__item' + (j === at ? ' is-on' : '')}
                  aria-pressed={j === at}
                  onPointerDown={prepareSelect}
                  onClick={() => {
                    if (j === at) return;
                    haptic('select');
                    setDir(j > at ? 1 : -1);
                    show(j);
                  }}
                >
                  <Avatar name={x.playerName} id={x.playerId} size={26} />
                  <span className="ch-h-rail__who">
                    <span className="ch-h-rail__name">{x.playerName}</span>
                    <span className="ch-h-rail__meta">{x.meta.split(' · ').slice(0, 2).join(' · ')}</span>
                  </span>
                  <span className="ch-h-rail__score ch-num">{x.score}</span>
                  <span className={'ch-h-rail__par ch-num' + (x.toPar != null && x.toPar < 0 ? ' is-under' : '')}>
                    {formatToPar(x.toPar)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
