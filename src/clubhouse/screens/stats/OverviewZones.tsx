import type { CSSProperties, ReactNode } from 'react';
import type { ChPlayerProfile } from '../../data/stats-player';
import { changeVerdict, formatAvg, formatFixed, formatSigned, formatToPar, NO_DATA, versusTeam } from '../../lib/format';
import { sgBaseline, sgScale } from '../../lib/sg';
import { deltaTone, deltaWords } from '../../lib/stats-signal';
import { holeCoverage } from '../../data/round-scope';
import { rebuiltHref } from '../../shell/nav';
import { Zone, ZoneBig as Big, ZoneBlock as Vis, ZoneNote as Missing, Zones } from '../../ui/Zone';
import { EmptyState } from '../../ui/States';
import { LegBars } from './LegBars';
import { RoundTrend } from './RoundTrend';
import { trendRounds, withValue } from './round-trend';
import { PuttBands } from './PuttBands';
import { ScoreMixBar } from './ScoreMixBar';
import { sgLegBars } from './leg-rows';
import { missSplit } from './miss-split';
import { teeSplit, type TeePart } from './tee-split';
import { plural, pluralWord } from '../../lib/plural';

/**
 * P005: the Overview as seven zones, one per stat area (strokes gained, scoring, off the tee, approach, short game, putting,
 * the last rounds). A zone is a band set off by a gold rule: on the left what the stat is and one big reading with the team
 * and Tour beside it, on the right the picture that fits it (a distribution, a fairway strip, a green with its misses, a
 * funnel, a make-rate curve). Every figure is read from the profile; a zone whose read failed says so instead of drawing
 * zeros, and the Game detail tab holds the rest of each area.
 */

type Stats = NonNullable<ChPlayerProfile['stats']>;

const fixed = formatFixed;
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const pos = (v: number, lo: number, hi: number) => clamp(((v - lo) / (hi - lo)) * 100);

/**
 * A single bar against the team and Tour marks: fill from the start, the team's tick (ink) and the Tour's (gold). The fill is
 * green, amber when `bad`, and neutral ink when `neutral`: a figure with nothing to judge it by is neither (stats visuals Q4).
 */
function Track({ value, lo = 0, hi = 100, team, tour, bad = false, neutral = false, from }: { value: number; lo?: number; hi?: number; team?: number | null; tour?: number | null; bad?: boolean; neutral?: boolean; from?: number }) {
  const a = pos(from ?? lo, lo, hi);
  const b = pos(value, lo, hi);
  return (
    <div className="ch-ztrack" aria-hidden="true">
      <i className={'ch-ztrack__fill' + (neutral ? ' is-neutral' : bad ? ' is-loss' : '')} style={{ '--ch-z-a': Math.min(a, b) / 100, '--ch-z-w': Math.abs(b - a) / 100 } as CSSProperties} />
      {team != null && <u className="ch-ztrack__tick is-team" style={{ '--ch-z-x': pos(team, lo, hi) } as CSSProperties} />}
      {tour != null && <u className="ch-ztrack__tick is-tour" style={{ '--ch-z-x': pos(tour, lo, hi) } as CSSProperties} />}
    </div>
  );
}

export function OverviewZones({ data, coach, ribbon, onOpenLeg }: { data: ChPlayerProfile; coach: boolean; ribbon: ReactNode; onOpenLeg?: (label: string) => void; }) {
  const w = data.win;
  const s: Stats | null = data.stats && !data.statsError ? data.stats : null;
  const cmp = (label: string) => data.comparisons.find((c) => c.label === label);
  const baseline = sgBaseline(data.tour);
  const ref = (label: string) => (coach ? cmp(label)?.team : cmp(label)?.bench) ?? null;
  const refName = coach ? 'Rest of team' : 'Tour';
  const first = data.firstName;

  // 1 · strokes gained
  const legs = sgLegBars(data, coach);
  const sg = w.sgPerRound;
  const openHref = (id: string) => rebuiltHref(`/golf/dashboard/rounds/${id}`, coach ? 'coach' : 'player');
  const scoreTrend = trendRounds(data.rounds, 'score');
  const sgTrend = trendRounds(data.rounds, 'sg');
  const sgTeam = coach ? (cmp('SG total')?.team ?? null) : null;
  // The track's ends come from the data (the player's and the team's figure, whole strokes either side of zero, never under one), so
  // no value clamps against a fixed end.
  const sgEnd = sgScale([sg, sgTeam]);
  const sgHi = sgEnd;
  const sgLo = -sgEnd;
  const sgTone = deltaTone(data.sgChange.delta, data.sgChange.se, false);
  // A rate's big reading is green or amber only against a reference (the team for a coach, the Tour for a player); none, no colour.
  // Toned on the whole percents it prints (A5): 61% beside a reference of 61% is level, no tone. An early read is untoned (A7).
  const against = (you: number | null | undefined, label: string): 'good' | 'bad' | undefined => {
    const r = ref(label);
    if (you == null || r == null || cmp(label)?.early || Math.round(you) === Math.round(r)) return undefined;
    return you > r ? 'good' : 'bad';
  };
  // What a rate under its floor needs, or its early-read tag (A7).
  const floorNote = (label: string) => {
    const c = cmp(label);
    const note = c?.you == null ? c?.floor : c.early;
    return note ? <span className="ch-zfloor">{note}</span> : null;
  };

  // 2 · scoring
  const holesScored = s ? s.totalEagles + s.totalBirdies + s.totalPars + s.totalBogeys + s.totalDoublePlus : 0;
  const mixCounts = s ? { eagle: s.totalEagles, birdie: s.totalBirdies, par: s.totalPars, bogey: s.totalBogeys, double: s.totalDoublePlus } : null;
  const mixPer = s ? { eagle: s.eaglesPerRound, birdie: s.birdiesPerRound, par: s.parsPerRound, bogey: s.bogeysPerRound, double: s.doublePlusPerRound } : null;
  const parRows = s
    ? ([3, 4, 5] as const).map((p) => {
        const d = s.scoringByPar[`par${p}` as const];
        const tourAvg = data.bench[`scoring_par_${p}`];
        return { p, you: d.avgToPar, tour: tourAvg == null ? null : tourAvg - p };
      })
    : [];
  // The window's own weighted to par a round, per 18 (A6): the same figure as the Stats hero, and a round with no par is left out, not 0.
  const toParAvg = w.toPar;

  // 3 · off the tee
  const fwOpp = s?.fairwayOpportunities ?? 0;
  const fwLeft = s?.missLeftCount ?? 0;
  const fwRight = s?.missRightCount ?? 0;
  const fwHit = s?.fairwaysHit ?? 0;
  const fwOther = Math.max(0, fwOpp - fwHit - fwLeft - fwRight);
  const fwPct = Object.fromEntries((s ? teeSplit(s) : []).map((x) => [x.key, x.p])) as Partial<Record<TeePart['key'], number>>;
  const missTotal = fwLeft + fwRight;
  const penBench = data.bench.penalty_rate_per_round ?? null;

  // 4 · approach
  const miss = s && s.approachMissTotal > 0 ? s : null;
  const { short: mShort, long: mLong } = miss ? missSplit(miss) : { short: 0, long: 0 };
  const mLeft = miss ? (miss.approachMissLeftPct ?? 0) : 0;
  const mRight = miss ? (miss.approachMissRightPct ?? 0) : 0;
  const mSum = Math.max(1, mShort + mLong + mLeft + mRight);
  const share = (v: number) => Math.round((v / mSum) * 100);
  const girYou = cmp('Greens in regulation')?.you ?? null;
  const proxAll = data.extra.approach ?? [];
  const prox = proxAll.filter((b) => b.value != null);
  const proxHi = Math.max(1, ...prox.flatMap((b) => [b.value ?? 0, b.bench ?? 0])) * 1.25;
  // A range under its sample floor says what it needs (CH-5318), as the standing table did.
  const floorOf = (label: string) => cmp(`Proximity ${label.replace('-', '–')}`)?.floor;
  // The bucket's label is its lookup key (leak-map-buckets.ts); on screen a range takes an en dash and yards are "yds".
  const rangeOf = (label: string) => label.replace('-', '–').replace(/ yd$/, ' yds');

  // 5 · short game
  const scrAtt = s?.scrambleAttempts ?? 0;
  const scrMade = s?.scramblesMade ?? 0;
  const sandAtt = s?.sandSaveAttempts ?? 0;
  const sandMade = s?.sandSavesMade ?? 0;
  const scrYou = cmp('Scrambling')?.you ?? null;

  // 6 · putting
  // The six bands the Tour grades (0–3 to 25+ ft), from the window's own putts.
  const bands = (data.puttBands ?? []).map((b) => ({ label: b.label, made: b.made, attempts: b.attempts, bench: b.bench }));
  const puttsYou = cmp('Putts per round')?.you ?? null;
  const threePutts = cmp('3-putts per round')?.you ?? null;

  // Hole-level stats read the rounds that have their holes scored, not a round posted as a total only (Q-123): say so when that is fewer.
  const coverage = holeCoverage(data.extra.holeRounds ?? w.rounds, w.rounds);
  return (
    <Zones>
      {coverage && (
        <p className="ch-zns__note">
          {coverage}; the scoring average and the pressure gap read all {w.rounds}. {coach ? 'Team values are pooled from the active players’ rounds in the same window, where the round cache has the figure. ' : ''}Bands need 10 shots or putts.
        </p>
      )}
      <Zone
        title="Strokes gained"
        def={
          <>
            Strokes gained or lost a round, shot by shot, against a benchmark. <b>Zero is {baseline.noun}.</b> Below zero is normal for most players; what matters is the gap {coach ? 'to the team' : `to ${baseline.name}`} and which leg it comes from.
          </>
        }
        read={
          <>
            {/* W12: the player's SG total is a named hero figure and rolls its changed digits; keyed by player, so another player shows still. */}
            <Big key={data.id} roll={sg != null} value={sg == null ? NO_DATA : formatSigned(sg)} tone={changeVerdict(sg)} />
            <div className="ch-znlines">
              {sgTeam != null && sg != null && (
                <span>
                  <b>Team {formatSigned(sgTeam)}</b> · {versusTeam(sg, sgTeam, false)}
                </span>
              )}
              {data.sgChange.delta != null && (
                <span>
                  <b className={sgTone === 'is-gain' ? 'ch-gain' : sgTone === 'is-loss' ? 'ch-loss' : undefined}>{formatSigned(data.sgChange.delta)}</b> · {deltaWords(data.sgChange.delta, sgTone, data.sgChange.context || 'vs previous 10')}
                </span>
              )}
            </div>
          </>
        }
      >
        {/* No figure at all yet: one line, as the phone says it (CH-5309), not a chart of dashes that reads as broken. */}
        {sg == null && legs.every((l) => l.value == null) ? (
          <EmptyState compact code="CH-5309" title="No strokes gained in this window." body="Strokes gained by leg appears after three rounds with shots." />
        ) : (
          <Vis title="Where the strokes go" note="The same number split by the shots it counts. Right of the line gains strokes, left loses them.">
            <LegBars rows={legs} baseline={`Zero is ${baseline.noun}`} teamName={coach ? 'Rest of team' : null} onOpen={onOpenLeg} />
          </Vis>
        )}
        {sg != null && (
          <Vis title={coach ? `Against the team and ${baseline.name}` : `Against ${baseline.name}`} note={`Total strokes gained a round, ${formatSigned(sgLo, 0)} to ${formatSigned(sgHi, 0)}.`}>
            <div className="ch-zpin">
              <span style={{ left: `${pos(sg, sgLo, sgHi)}%` }}>You {formatSigned(sg)}</span>
            </div>
            <Track value={sg} lo={sgLo} hi={sgHi} from={0} bad={sg < 0} team={sgTeam} tour={0} />
            <div className="ch-zlegend">
              {sgTeam != null && (
                <span>
                  <i className="is-team" />
                  Team {formatSigned(sgTeam)}
                </span>
              )}
              <span>
                <i className="is-tour" />
                {baseline.mark} 0.0
              </span>
            </div>
          </Vis>
        )}
        {withValue(sgTrend).length >= 3 && (
          <Vis title="Round by round" note={`Strokes gained in each round, per 18 holes. Zero is ${baseline.noun}; the line is the five-round average.`}>
            <RoundTrend firstView="stats-player" rounds={sgTrend} kind="sg" tour={data.tour} size="desktop" openHref={openHref} label="Strokes gained in each round of the window." />
          </Vis>
        )}
      </Zone>

      <Zone
        title="Scoring"
        def={
          <>
            The score a round, and how every hole played against par. <b>Lower is better.</b> Birdies and doubles decide a round more than pars do.
          </>
        }
        read={
          <>
            <Big value={fixed(w.avg)} />
            <div className="ch-znlines">
              {toParAvg != null && (
                <span>
                  <b>{formatToPar(toParAvg, 1)}</b> to par a round
                </span>
              )}
              {coach && data.teamAvg != null && w.avg != null && (
                <span>
                  Team <b>{formatAvg(data.teamAvg)}</b> · {versusTeam(w.avg, data.teamAvg, true)}
                </span>
              )}
            </div>
          </>
        }
      >
        {scoreTrend.length > 1 && (
          <Vis title="Round by round" note="Each round’s score per 18 holes; the line is the five-round average.">
            <RoundTrend firstView="stats-player" rounds={scoreTrend} kind="score" size="desktop" openHref={openHref} label={`Scores over the last ${scoreTrend.length} rounds.`} />
          </Vis>
        )}
        {s && holesScored > 0 ? (
          <>
            <Vis title="Every hole, by result" note={`${holesScored} holes over ${plural(s.roundsPlayed, 'round')}.`}>
              <ScoreMixBar counts={mixCounts!} perRound={mixPer} triple={data.extra.triplePlus} label="Every hole, by result" />
            </Vis>
            <Vis title="Each par against par" note="Average strokes over or under par a hole. The gold tick is the Tour.">
              <ParDots rows={parRows} />
            </Vis>
          </>
        ) : (
          <Missing>Hole-by-hole results appear once a round is posted with its holes.</Missing>
        )}
      </Zone>

      <Zone
        title="Off the tee"
        def={
          <>
            Tee shots on par 4s and 5s. <b>Fairways hit</b> is the share that finish on the fairway; penalties are strokes lost to a ball that could not be played.
          </>
        }
        read={
          <>
            <Big value={fixed(cmp('Fairways hit')?.you, 0)} unit="%" tone={against(cmp('Fairways hit')?.you, 'Fairways hit')} />
            <div className="ch-znlines">
              <span>
                fairways hit{ref('Fairways hit') != null && <> · <b>{refName} {Math.round(ref('Fairways hit')!)}%</b></>}
              </span>
              {floorNote('Fairways hit')}
              {s?.penaltiesPerRound != null && (
                <span>
                  <b>{formatFixed(s.penaltiesPerRound)}</b> penalty strokes a round
                </span>
              )}
              {w.sgLegs.tee != null && (
                <span>
                  Strokes gained <b>{formatSigned(w.sgLegs.tee)}</b>
                </span>
              )}
            </div>
          </>
        }
      >
        {fwOpp > 0 ? (
          <>
            <Vis title="Where tee shots finish" note={`${fwOpp} tee shots on par 4s and 5s. The strip reads left to right across the hole.`}>
              <div className="ch-zfw" role="img" aria-label={`Left ${fwLeft}, fairway ${fwHit}, right ${fwRight}${fwOther > 0 ? `, missed with the side not logged ${fwOther}` : ''}`}>
                <div className="is-rough" style={{ flexGrow: fwLeft }}>
                  <b className="ch-num">{fwPct.left}%</b>Left · {fwLeft}
                </div>
                {fwOther > 0 && (
                  <div className="is-other" style={{ flexGrow: fwOther }}>
                    <b className="ch-num">{fwPct.other}%</b>Missed, side not logged · {fwOther}
                  </div>
                )}
                <div className="is-fw" style={{ flexGrow: fwHit }}>
                  <b className="ch-num">{fwPct.fairway}%</b>Fairway · {fwHit}
                </div>
                <div className="is-rough" style={{ flexGrow: fwRight }}>
                  <b className="ch-num">{fwPct.right}%</b>Right · {fwRight}
                </div>
              </div>
              {missTotal > 0 && Math.abs(fwLeft - fwRight) >= 1 && (
                <p className="ch-zmeta">
                  When {first} misses, <b>{Math.round((Math.max(fwLeft, fwRight) / missTotal) * 100)}%</b> go {fwRight > fwLeft ? 'right' : 'left'}.
                </p>
              )}
            </Vis>
            <div className="ch-zpair">
              {s?.penaltiesPerRound != null && (
                <div className="ch-zmini">
                  <div className="l">
                    Penalty strokes<span>A round{penBench != null ? `. The Tour has ${penBench}.` : '.'}</span>
                  </div>
                  <b className="ch-num">{formatFixed(s.penaltiesPerRound)}</b>
                  <Track value={s.penaltiesPerRound} lo={0} hi={Math.max(1.2, (penBench ?? 0) * 2, s.penaltiesPerRound * 1.4)} bad={penBench != null && s.penaltiesPerRound > penBench} neutral={penBench == null} tour={penBench} />
                </div>
              )}
              {s?.fairwayPctPar4 != null && s.fairwayPctPar5 != null && (
                <div className="ch-zmini">
                  <div className="l">
                    By hole<span>Fairways hit on par 4s and 5s</span>
                  </div>
                  <b className="ch-num">
                    {Math.round(s.fairwayPctPar4)}
                    <small>% par 4</small> · {Math.round(s.fairwayPctPar5)}
                    <small>% par 5</small>
                  </b>
                  <Track value={s.fairwayPctPar4} neutral />
                </div>
              )}
            </div>
          </>
        ) : (
          <Missing>No tee shots are logged in this window, so fairways can’t be drawn yet.</Missing>
        )}
      </Zone>

      <Zone
        title="Approach"
        def={
          <>
            Full shots from over 30 yards into the green. <b>Greens in regulation</b> counts the green found in par minus two strokes.
          </>
        }
        read={
          <>
            <Big value={fixed(girYou, 0)} unit="%" tone={against(girYou, 'Greens in regulation')} />
            <div className="ch-znlines">
              <span>
                greens in regulation
                {ref('Greens in regulation') != null && <> · <b>{refName} {Math.round(ref('Greens in regulation')!)}%</b></>}
              </span>
              {floorNote('Greens in regulation')}
              {w.sgLegs.approach != null && (
                <span>
                  Strokes gained <b>{formatSigned(w.sgLegs.approach)}</b>
                  {w.sgLegs.approach < 0 && legs.every((l) => l.value == null || l.value >= w.sgLegs.approach!) ? ': the biggest cost' : ''}
                </span>
              )}
            </div>
          </>
        }
      >
        {miss ? (
          <Vis title="Where missed greens finish" note={`${miss.approachMissTotal} approaches that missed and logged a direction. The thicker the edge, the more misses finish there.`}>
            <GreenDiagram short={share(mShort)} long={share(mLong)} left={share(mLeft)} right={share(mRight)} gir={girYou} />
          </Vis>
        ) : (
          <Missing>Missed greens appear once approaches are logged with a direction.</Missing>
        )}
        {proxAll.length > 0 && prox.length > 0 && (
          <Vis title="How close approaches finish" note="Average distance from the hole after an approach, in feet. Shorter is better. The gold tick is the Tour.">
            <div className="ch-zrows">
              {proxAll.map((b) => {
                if (b.value == null) {
                  return (
                    <div key={b.label} className="ch-zrow">
                      <span className="l">
                        {rangeOf(b.label)}
                        <small>{b.shots} shots</small>
                      </span>
                      <em className="ch-zfloor" data-ch-code="CH-5318">
                        {floorOf(b.label) ?? 'Not enough shots yet.'}
                      </em>
                      <b className="ch-num">{NO_DATA}</b>
                    </div>
                  );
                }
                return (
                  <div key={b.label} className="ch-zrow">
                    <span className="l">
                      {rangeOf(b.label)}
                      <small>{b.shots} shots</small>
                    </span>
                    <Track value={b.value} lo={0} hi={proxHi} bad={b.bench != null && b.value > b.bench} neutral={b.bench == null} tour={b.bench} />
                    <b className="ch-num">{Math.round(b.value)} ft</b>
                  </div>
                );
              })}
            </div>
          </Vis>
        )}
      </Zone>

      <Zone
        title="Short game"
        def={
          <>
            <b>Scrambling</b> is par or better after missing the green, plus every sand save. <b>Sand saves</b> is getting down in two from a greenside bunker, whatever the score.
          </>
        }
        read={
          <>
            <Big value={fixed(scrYou, 0)} unit="%" tone={against(scrYou, 'Scrambling')} />
            <div className="ch-znlines">
              <span>
                scrambling{ref('Scrambling') != null && <> · <b>{refName} {Math.round(ref('Scrambling')!)}%</b></>}
              </span>
              {floorNote('Scrambling')}
              {sandAtt > 0 && (
                <span>
                  Sand saves <b>{sandMade} of {sandAtt}</b>
                </span>
              )}
              {w.sgLegs.around != null && (
                <span>
                  Strokes gained <b>{formatSigned(w.sgLegs.around)}</b>
                </span>
              )}
            </div>
          </>
        }
      >
        {scrAtt > 0 ? (
          <Vis title="From missed green to par" note="Of every green missed, how many were saved.">
            <div className="ch-zfn">
              <div className="r">
                <span>
                  Greens missed<small>Not in regulation</small>
                </span>
                <div>
                  <i style={{ '--ch-z-p': 1 } as CSSProperties} />
                </div>
                <b className="ch-num">{scrAtt}</b>
              </div>
              <div className="r">
                <span>
                  Saved par or better<small>The scramble</small>
                </span>
                <div>
                  <i className="is-made" style={{ '--ch-z-p': scrMade / scrAtt } as CSSProperties} />
                </div>
                <b className="ch-num is-made">{scrMade}</b>
              </div>
              {sandAtt > 0 && (
                <>
                  <div className="r is-gap">
                    <span>
                      Bunker shots<small>Greenside</small>
                    </span>
                    <div>
                      <i style={{ '--ch-z-p': 1 } as CSSProperties} />
                    </div>
                    <b className="ch-num">{sandAtt}</b>
                  </div>
                  <div className="r">
                    <span>
                      Saved<small>Sand saves</small>
                    </span>
                    <div>
                      <i className="is-sand" style={{ '--ch-z-p': sandMade / sandAtt } as CSSProperties} />
                    </div>
                    <b className="ch-num">{sandMade}</b>
                  </div>
                </>
              )}
            </div>
            <p className="ch-zmeta">
              {first} saves <b>{Math.round((scrMade / scrAtt) * 100)}</b> in 100 greens missed{sandAtt > 0 && sandAtt < 10 ? `. In the bunker it is ${sandMade} in ${sandAtt}, a small sample` : ''}.
            </p>
          </Vis>
        ) : (
          <Missing>Short-game chances appear once approaches miss the green and the next shots are logged.</Missing>
        )}
      </Zone>

      <Zone
        title="Putting"
        def={
          <>
            Putts a round counts every putt, so it rises with every green missed. <b>Make rate by distance</b> is the fair read: a 4-footer and a 25-footer are different putts.
          </>
        }
        read={
          <>
            <Big value={fixed(puttsYou)} />
            <div className="ch-znlines">
              <span>
                putts a round{ref('Putts per round') != null && <> · <b>{refName} {formatFixed(ref('Putts per round'))}</b></>}
              </span>
              {threePutts != null && (
                <span>
                  <b>{formatFixed(threePutts)}</b> 3-putts a round
                </span>
              )}
              {w.sgLegs.putting != null && (
                <span>
                  Strokes gained <b>{formatSigned(w.sgLegs.putting)}</b>
                </span>
              )}
            </div>
          </>
        }
      >
        {bands.filter((b) => b.attempts > 0).length >= 2 ? (
          <Vis title="Make rate by distance" note="Share of putts holed from each distance, against the Tour’s line. A dot shows from 10 putts in a band and grades from 30.">
            <PuttBands bands={bands} />
            {data.extra.puttsError && <p className="ch-zmeta">The putt read failed, so the curve stops at 20 feet.</p>}
          </Vis>
        ) : (
          <Missing>Make rates appear once putts are logged with their distances.</Missing>
        )}
      </Zone>

      <Zone
        title="The last rounds"
        def={
          <>
            Each round against {first}’s own average. Green rises when a round beat it, gold hangs when it didn’t. <b>Lower is better.</b>
          </>
        }
        read={<div className="ch-znlines">{data.rounds.length} {pluralWord(data.rounds.length, 'round')} in this window</div>}
      >
        {ribbon}
      </Zone>
    </Zones>
  );
}

/** Each par against par: a dot for the player and a gold tick for the Tour, either side of one par line. */
function ParDots({ rows }: { rows: Array<{ p: 3 | 4 | 5; you: number | null; tour: number | null }> }) {
  const vals = rows.flatMap((r) => [r.you, r.tour]).filter((v): v is number => v != null);
  const span = Math.max(0.6, Math.ceil(Math.max(0, ...vals.map((v) => Math.abs(v))) * 10) / 10);
  const x = (v: number) => 60 + ((v + span) / (2 * span)) * 500;
  const par = x(0);
  return (
    <svg className="ch-zsvg" viewBox="0 0 640 170" role="img" aria-label={rows.map((r) => `Par ${r.p} ${r.you == null ? 'no data' : formatSigned(r.you, 2)}`).join(', ')}>
      <line x1={par} y1={6} x2={par} y2={150} stroke="var(--ch-text-primary)" strokeWidth={1.5} />
      <text x={par} y={166} textAnchor="middle" fontSize={12} fontWeight={600} fill="var(--ch-text-tertiary)">Par</text>
      <text x={60} y={166} fontSize={12} fill="var(--ch-text-tertiary)">Under par</text>
      <text x={560} y={166} textAnchor="end" fontSize={12} fill="var(--ch-text-tertiary)">Over par</text>
      {rows.map((r, i) => {
        const y = 38 + i * 50;
        const over = (r.you ?? 0) > 0;
        return (
          <g key={r.p}>
            <text x={0} y={y + 4} fontSize={14} fontWeight={600} fill="var(--ch-text-primary)">Par {r.p}</text>
            {r.you != null && (
              <text x={640} y={y + 5} textAnchor="end" fontSize={16} fontWeight={700} fill={over ? 'var(--ch-warning-600)' : 'var(--ch-green-600)'}>
                {formatSigned(r.you, 2)}
              </text>
            )}
            {r.you != null && r.tour != null && <line x1={x(r.tour)} y1={y} x2={x(r.you)} y2={y} stroke="var(--ch-champagne-500)" strokeWidth={3} strokeLinecap="round" />}
            {r.tour != null && <rect x={x(r.tour) - 2} y={y - 12} width={4} height={24} rx={2} fill="var(--ch-champagne-500)" />}
            {r.you != null && (
              <>
                <circle cx={x(r.you)} cy={y} r={9} fill={over ? 'var(--ch-warning-600)' : 'var(--ch-green-500)'} stroke="var(--ch-ivory-25)" strokeWidth={3} />
              </>
            )}
          </g>
        );
      })}
    </svg>
  );
}

/** A green seen from above, its four edges thickened by the share of missed approaches that finish there. */
export function GreenDiagram({ short, long, left, right, gir }: { short: number; long: number; left: number; right: number; gir: number | null }) {
  const worst = Math.max(short, long, left, right);
  // Each arc's weight is its share, from nothing at 0% (stats and charts audit 2026-11-15, CH-22: 0% drew 5pt and 46% to 100% all
  // drew the 18pt cap): 0.36pt a point, and a side past half of the misses scales the four down together, so the thickest arc stays
  // at 18 and clear of the label beside it (STATS-2).
  const stroke = (v: number) => (v * 18) / Math.max(50, worst);
  const tone = (v: number) => (v === worst ? 'var(--ch-warning-600)' : 'var(--ch-champagne-500)');
  // The side most misses finish on is the one in bold, by the same test as its colour, never "Short" by default (A8.6).
  const lab = (v: number) => (v === worst ? { fontSize: 15, fontWeight: 700, fill: tone(v) } : { fontSize: 13, fontWeight: 600, fill: 'var(--ch-text-secondary)' });
  return (
    <svg className="ch-zsvg ch-zgreen" viewBox="0 0 340 250" role="img" aria-label={`Missed greens: ${short} percent short, ${long} long, ${left} left, ${right} right`}>
      <g transform="translate(20,6)">
        <circle cx={150} cy={115} r={66} fill="var(--ch-green-100)" stroke="var(--ch-green-400)" strokeWidth={2} />
        <circle cx={150} cy={115} r={30} fill="none" stroke="var(--ch-green-200)" strokeWidth={1.5} />
        <line x1={150} y1={115} x2={150} y2={90} stroke="var(--ch-ink-900)" strokeWidth={2} />
        <path d="M150 90 l16 6 l-16 6 z" fill="var(--ch-chart-flag)" />
        {gir != null && (
          <>
            <text x={150} y={132} textAnchor="middle" fontSize={26} fontWeight={700} fill="var(--ch-forest-900)" letterSpacing={-1}>{Math.round(gir)}%</text>
            <text x={150} y={148} textAnchor="middle" fontSize={11} fill="var(--ch-text-secondary)">greens hit</text>
          </>
        )}
        <path d="M 204 179.4 A 84 84 0 0 1 96 179.4" fill="none" stroke={tone(short)} strokeWidth={stroke(short)} />
        <path d="M 96 50.6 A 84 84 0 0 1 204 50.6" fill="none" stroke={tone(long)} strokeWidth={stroke(long)} />
        <path d="M 85.6 169 A 84 84 0 0 1 85.6 61" fill="none" stroke={tone(left)} strokeWidth={stroke(left)} />
        <path d="M 214.4 61 A 84 84 0 0 1 214.4 169" fill="none" stroke={tone(right)} strokeWidth={stroke(right)} />
        <text x={150} y={232} textAnchor="middle" {...lab(short)}>Short {short}%</text>
        <text x={150} y={24} textAnchor="middle" {...lab(long)}>Long {long}%</text>
        <text x={62} y={119} textAnchor="end" {...lab(left)}>Left {left}%</text>
        <text x={238} y={119} {...lab(right)}>Right {right}%</text>
      </g>
    </svg>
  );
}
