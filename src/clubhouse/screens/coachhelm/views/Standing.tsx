'use client';

import { FAILURE_COPY } from '../../../ui/Notices';
import { ArrowRight, ChevronDown, Flag, Plus, TrendingDown } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ladderHeadlineFor, type ChLadderRow } from '../../../data/coachhelm-ladder-shape';
import { worthMost, type ChStandRow, type ChStanding, type ChStandPart, type ChStandSense } from '../../../data/coachhelm-standing-shape';
import { useChReducedMotion } from '../../../lib/reduced-motion';
import type { ChGameLoad } from '../../../data/coachhelm-profile-shape';
import { diveReadHref, helmViewHref, PLAYER_HELM_HREF, PLAYER_VOICE, STANDING_GAME_ID, type ChViewLoad, type ChViewVoice } from '../../../data/coachhelm-views-shape';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { PageRefreshNotice, RefreshNotice } from '../../../ui/RefreshNotice';
import { SectionBoundary } from '../../../ui/SectionBoundary';
import { EmptyState } from '../../../ui/States';
import { Meter, StatFigure } from '../../../ui/Brass';
import { Tile } from '../../../ui/Tile';
import { coachHelmLinks } from '../links';
import { Figures } from './Figures';
import { HelmOff, PlayerHelmFrame } from './Frame';
import { HowYouPlay } from './HowYouPlay';
import { KeepReading } from './KeepReading';
import { groupChart } from './StandingCharts';
import { plural, pluralWord } from '../../../lib/plural';

/** Below this many rounds the ladder's bars are drawn hollow: a figure, but not one to lean on yet (the studio's under-5 rule). */
const THIN_ROUNDS = 5;

/** The page's context line is its scope, one line on a phone (#2902): the hero below says where they stand. */
const LINE = 'Against the Tour and your team';

/**
 * `?view=profile` (Game profile's old address) opens Standing at "How you play" (CH-13913): once, as the page opens, with no
 * animation (a landing, not a move the person made). Only when the section is drawn; nothing happens on any other address.
 */
function useLandOnGame(at: 'game' | undefined) {
  // A passive effect, keyed by the address alone: it runs after the shell's own layout-effect reset to the top (RouteFrame,
  // CH-1904), so the landing is the last word, and a re-render on the same address never moves the page again.
  useEffect(() => {
    if (at !== 'game') return;
    document.getElementById(STANDING_GAME_ID)?.scrollIntoView?.({ block: 'start' });
  }, [at]);
}

/** The page's own words for whose page it is (spec A): the player's, as they always were, or a coach's about the player by first name. */
function wordsFor(voice: ChViewVoice) {
  if (voice.role !== 'coach') {
    return { you: 'You', average: 'your scoring average', where: 'Where you stand', team: 'your team', numbers: 'Your numbers are in, and the comparisons fill in as they are ready', label: 'Your standing' };
  }
  const f = voice.first;
  return { you: f, average: `${f}’s scoring average`, where: `Where ${f} stands`, team: 'the team', numbers: `${f}’s numbers are in, and the comparisons fill in as they are ready`, label: `${f}’s standing` };
}

/**
 * A coach's way from a stat to the open read on it (spec A): "Open the read", the Deep dive open on that read. Only where an open read
 * shares the stat's metric (`ChStanding.reads`); never on the player's own page. Kept apart so a section that is rewritten can put it back.
 */
export function OpenRead({ href, 'data-ctl': ctl }: { href: string | null; 'data-ctl'?: string }) {
  if (!href) return null;
  return (
    <Link data-ctl={ctl ?? 'CTL-P013-292'} className="ch-hs-open" href={href}>
      Open the read
      <Icon icon={ArrowRight} size={14} />
    </Link>
  );
}

/** Where a metric's open read is, on a coach's page; null on the player's own and where there is none. */
export const readHrefFor = (s: Pick<ChStanding, 'reads'>, voice: ChViewVoice) => (metric: string): string | null => {
  const id = voice.role === 'coach' ? s.reads?.[metric] : undefined;
  return id ? diveReadHref(id, voice) : null;
};

/** The row's colour: against the Tour, the only benchmark (Q-88); against the team when the Tour has no comparable value. */
const senseOf = (r: ChStandRow): ChStandSense | 'none' => r.vsTour?.sense ?? r.vsTeam?.sense ?? 'none';

/** Where a part's card and a stat's row are on the page, for the board and "Worth the most" to go to. */
const partId = (id: string) => `ch-hs-part-${id}`;
const rowId = (id: string) => `ch-hs-row-${id}`;

/**
 * A way down the page: the card or the row comes to the top (smoothly, unless motion is reduced) and takes the focus, so a keyboard
 * and a screen reader are where the eye is. It writes nothing to the address.
 */
function useGoTo() {
  const reduced = useChReducedMotion();
  return (id: string) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView?.({ block: 'start', behavior: reduced ? 'auto' : 'smooth' });
  };
}

/** One mark for each stat: brass when ahead, hollow when behind, a dash when level. The words say the same. */
function Marks({ of, against }: { of: readonly ChStandSense[]; against: string }) {
  const n = (s: ChStandSense) => of.filter((v) => v === s).length;
  const order: ChStandSense[] = ['ahead', 'level', 'behind'];
  return (
    <span className="ch-hs-marks">
      <span className="ch-sr-only">
        {of.length === 0 ? `Nothing to compare with ${against}` : `Against ${against}: ${order.filter((s) => n(s) > 0).map((s) => `${n(s)} ${s}`).join(', ')}`}
      </span>
      {of.length === 0 ? (
        <i className="is-none" aria-hidden="true" />
      ) : (
        order.flatMap((s) => Array.from({ length: n(s) }, (_, i) => <i key={`${s}${i}`} className={'is-' + s} aria-hidden="true" />))
      )}
    </span>
  );
}

/**
 * "Part by part", on the board: every stat as a mark, by part of the game, against the Tour and against the team. The marks add up to
 * the board's own "ahead on 4 of 22". Each part goes to its card.
 */
function Parts({ parts, tourName, teamName }: { parts: readonly ChStandPart[]; tourName: string; teamName: string }) {
  const go = useGoTo();
  return (
    <div className="ch-hs-parts">
      <div className="ch-hs-parts__h" aria-hidden="true">
        <span>Part by part</span>
        <span>Tour</span>
        <span>Team</span>
      </div>
      <ul aria-label="Part by part">
        {parts.map((p) => (
          <li key={p.id}>
            <button type="button" data-ctl="CTL-P013-380" className="ch-hs-parts__r" onClick={() => go(partId(p.id))}>
              <span>{p.label}</span>
              <Marks of={p.tour} against={tourName} />
              <Marks of={p.team} against={teamName} />
            </button>
          </li>
        ))}
      </ul>
      <p className="ch-hs-parts__k" aria-hidden="true">
        <i className="is-ahead" /> Ahead <i className="is-level" /> Level <i className="is-behind" /> Behind
      </p>
    </div>
  );
}

/**
 * "Worth the most": the three stats that would take the most off the scoring average, each with the average it would leave. One at a
 * time, said on the card, because they overlap. A row goes to the stat; a coach's goes to the open read on it where there is one.
 */
function Worth({ s, voice, readHref }: { s: ChStanding; voice: ChViewVoice; readHref: (metric: string) => string | null }) {
  const go = useGoTo();
  const list = worthMost(s.groups);
  if (list.length === 0 || !s.scoringAverage) return null;
  const tourName = s.tour === 'Tour' ? 'the Tour' : 'the LPGA Tour';
  return (
    <Tile title="Worth the most" icon={TrendingDown} rank="rim" meta={`From ${s.scoringAverage}`} className="ch-hs-worth" flush>
      <p className="ch-hs-worth__p">
        {voice.role === 'coach' ? `${voice.first}’s` : 'Your'} scoring average if one stat matched {tourName}. These are single stats, not whole parts of the game, so they don’t add up.
      </p>
      <ol>
        {list.map((r) => {
          const href = readHref(r.id);
          const body = (
            <>
              <span className="ch-hs-worth__l">
                <b>
                  <Figures text={r.label} />
                </b>
                <em className="ch-num">
                  {r.projection.clamped ? 'Up to ' : ''}
                  {r.projection.strokes} strokes a round
                </em>
              </span>
              <span className="ch-hs-worth__b" aria-hidden="true">
                <Meter value={r.pct} label="" />
              </span>
              <span className="ch-hs-worth__v ch-num">
                <span className="ch-sr-only">would be </span>
                {r.projection.to}
              </span>
              <Icon icon={ArrowRight} size={15} />
            </>
          );
          return (
            <li key={r.id}>
              {href ? (
                <Link data-ctl="CTL-P013-382" className="ch-hs-worth__r" href={href}>
                  {body}
                </Link>
              ) : (
                <button type="button" data-ctl="CTL-P013-381" className="ch-hs-worth__r" onClick={() => go(rowId(r.id))}>
                  {body}
                </button>
              )}
            </li>
          );
        })}
      </ol>
    </Tile>
  );
}

/** "4 of 22", the count drawn in its own colour so the sentence does not read as plain black numbers. */
function Count({ ahead, of }: { ahead: number; of: number }) {
  return (
    <span className="ch-hs-count ch-num">
      {ahead} of {of}
    </span>
  );
}

/**
 * A section's tally: how many of its stats are ahead and how many behind, so the group reads at a glance. `by` is what the board above
 * counts against (the Tour, or the team when no stat has a Tour value), so the sections always add up to its "ahead on 4 of 22".
 */
function Tally({ rows, by }: { rows: ChStandRow[]; by: 'vsTour' | 'vsTeam' }) {
  const ahead = rows.filter((r) => r[by]?.sense === 'ahead').length;
  const behind = rows.filter((r) => r[by]?.sense === 'behind').length;
  if (!ahead && !behind) return null;
  return (
    <span className="ch-hs-tally ch-num">
      {ahead > 0 && <span className="is-ahead">{ahead} ahead</span>}
      {behind > 0 && <span className="is-behind">{behind} behind</span>}
    </span>
  );
}

function Row({ r, voice = PLAYER_VOICE, readHref = null }: { r: ChStandRow; voice?: ChViewVoice; readHref?: string | null }) {
  const sense = senseOf(r);
  // Better is always to the right: a stat where lower is better is drawn turned.
  const at = (pct: number) => (r.lowerBetter ? 100 - pct : pct);
  const w = wordsFor(voice);
  return (
    <li id={rowId(r.id)} tabIndex={-1} className={'ch-hs-r is-' + sense}>
      <div className="ch-hs-r__h">
        <h3>
          <Figures text={r.label} />
        </h3>
        <p>
          {r.vsTour && <span className={'ch-hs-vs is-' + r.vsTour.sense}>{r.vsTour.text}</span>}
          {r.percentile && <span className="ch-hs-pct">{r.percentile}</span>}
          {!r.vsTour && r.vsTeam && <span className={'ch-hs-vs is-' + r.vsTeam.sense}>{r.vsTeam.text}</span>}
          {/* The rounds this row stands on (season rows carry it; the lifetime table does not, and then nothing is said). */}
          {r.rounds != null && <span className="ch-hs-n ch-num">{plural(r.rounds, 'round')}</span>}
        </p>
      </div>
      <div className="ch-hs-tr" aria-hidden="true">
        {/* The gap to the Tour, filled in the row's colour so how far you sit from it reads at a glance (owner, 2026-10-16). */}
        {r.tour && (
          <i className="ch-hs-tr__gap" style={{ left: `${Math.min(at(r.tour.pct), at(r.youPct))}%`, width: `${Math.abs(r.youPct - r.tour.pct)}%` }} />
        )}
        {r.team && <i className="ch-hs-tr__team" style={{ left: `${at(r.team.pct)}%` }} />}
        {r.tour && <i className="ch-hs-tr__tour" style={{ left: `${at(r.tour.pct)}%` }} />}
        <i className="ch-hs-tr__you" style={{ left: `${at(r.youPct)}%` }} />
      </div>
      <dl className="ch-hs-r__f">
        <div className="is-you">
          <dt>{w.you}</dt>
          <dd className="ch-num">{r.you}</dd>
        </div>
        <div className="is-tour">
          <dt>{r.tour?.label ?? 'Tour'}</dt>
          <dd className="ch-num">{r.tour ? r.tour.text : '—'}</dd>
        </div>
        <div className="is-team">
          <dt>Team</dt>
          <dd className="ch-num">{r.team ? r.team.text : '—'}</dd>
        </div>
      </dl>
      {r.tourNote && (
        <p className="ch-hs-note" data-ch-code="CH-13373">
          {r.tourNote}
        </p>
      )}
      {r.teamNote && (
        <p className="ch-hs-note" data-ch-code="CH-13372">
          {r.teamNote}
        </p>
      )}
      {r.projection && (
        <p className="ch-hs-proj">
          <b className="ch-num">About {r.projection.strokes} strokes a round</b> if it matched {r.tour?.ref ?? 'the Tour'}: {w.average}{' '}
          <span className="ch-num">
            {r.projection.from} to {r.projection.to}
          </span>
          {r.projection.clamped ? '. The projection is capped, so it is a ceiling, not a forecast' : ''}.
        </p>
      )}
      {readHref && (
        // A div, not a p: the app's narrow-width rule for links in a paragraph (globals.css) would make the link inline-block.
        <div className="ch-hs-read">
          <OpenRead data-ctl="CTL-P013-293" href={readHref} />
        </div>
      )}
    </li>
  );
}

/** Which rounds this season's scoring average covers, after the figure: nothing when it is the season count the hero has already said. */
function scoringWindow(behind: number, said: number | null, season: boolean): string {
  if (season && behind === said) return '';
  return `${season ? ' over' : ' this season,'} ${plural(behind, 'round')}`;
}

function Hero({ s, voice = PLAYER_VOICE }: { s: ChStanding; voice?: ChViewVoice }) {
  const w = wordsFor(voice);
  // The window first, so every number after it is read as that window's (owner decision 9). The loader's scoring average is this
  // season's (SC-01): under the season's rows it names its own rounds only when they are not the count already said; beside all-time
  // rows it says it is this season's. One that names no rounds is a lifetime figure (the stats cache), never stated under "This season".
  const season = s.window.kind === 'season';
  const scoring = !s.scoringAverage ? null : s.scoringRounds != null ? `Scoring average ${s.scoringAverage}${scoringWindow(s.scoringRounds, s.rounds, season)}` : season ? null : `Scoring average ${s.scoringAverage}, practice included`;
  const meta = [
    season && s.window.since ? `${s.window.label} from ${s.window.since.replace(' ', '\u00a0')}` : s.window.label,
    s.window.testRounds ? 'test rounds included' : null,
    s.rounds != null ? `${plural(s.rounds, 'round')}` : null,
    scoring,
    s.refreshed ? `Refreshed ${s.refreshed.replace(' ', '\u00a0')}` : null,
  ].filter(Boolean);
  const { tour, team } = s.counts;
  const top = s.ladder.top;
  const go = useGoTo();
  const tourName = s.tour === 'Tour' ? 'the Tour' : 'the LPGA Tour';
  // The round's total against the Tour, in brass: the figure the four rows of Where strokes go add up to.
  const costly = s.ladder.rows.find((r) => r.id === top) ?? null;
  const seeId = top === 'approach' || top === 'putting' ? partId(top) : top ? partId('sg') : null;
  const total = s.groups.find((g) => g.id === 'sg')?.rows.find((r) => r.id === 'sg_total') ?? null;
  return (
    // On the team board's green (Nick, 2026-10-16: "same with standing"): one sentence, then the ladder under it.
    <section className={'ch-hs-hero ch-scoreboard' + (s.parts.length > 0 ? '' : ' is-solo')} aria-labelledby="ch-hs-hero-t">
      <div className="ch-hs-hero__main">
        <div className="ch-hs-hero__k">
          <span>{w.where}</span>
          {/* No-break spaces keep a date whole ("Sep 30") and a dot off the start of a line. */}
          {meta.length > 0 && <span className="ch-num">{meta.join('\u00a0· ')}</span>}
        </div>
        {/* A headline, so no closing full stop (states audit, 2026-10-08). It names the part of the round that loses the most,
            once; its number is on the ladder (design call: the hero, Most to gain and the rows drew the same gap three times). */}
        <h2 id="ch-hs-hero-t">
          {top ? (
            ladderHeadlineFor(top, voice.role === 'coach' ? voice.first : null).replace('the Tour', tourName)
          ) : tour.of > 0 ? (
            <>
              Ahead of {tourName} on <Count ahead={tour.ahead} of={tour.of} /> stats
            </>
          ) : team.of > 0 ? (
            <>
              Ahead of {w.team} on <Count ahead={team.ahead} of={team.of} /> stats
            </>
          ) : (
            w.numbers
          )}
        </h2>
        <p className="ch-hs-hero__sub">
          {top && tour.of > 0 ? `Ahead of ${tourName} on ${tour.ahead} of ${tour.of} stats. ` : top && team.of > 0 ? `Ahead of ${w.team} on ${team.ahead} of ${team.of} stats. ` : ''}
          Every stat, strokes gained included, is measured against {tourName}.
        </p>
        {costly && seeId && (
          <button type="button" data-ctl="CTL-P013-387" className="ch-hs-hero__go" onClick={() => go(seeId)}>
            {seeId === partId('sg') ? 'See where strokes go' : `See ${costly.label.toLowerCase()}`}
            <Icon icon={ArrowRight} size={16} />
          </button>
        )}
      </div>
      {total?.vsTour && (
        <div className="ch-hs-hero__tot">
          {costly?.strokes && (
            <div className="ch-br-green">
              <StatFigure size="lg" label={costly.label} value={costly.strokes} context="strokes a round" />
            </div>
          )}
          <StatFigure label="All four parts" value={total.you} context={`against ${tourName}`} />
          {total.team && <StatFigure label="Team average" value={total.team.text} context="all four parts" />}
        </div>
      )}
      {s.parts.length > 0 && <Parts parts={s.parts} tourName={tourName} teamName={w.team} />}
    </section>
  );
}

/** One part of the round: its strokes against the Tour on a bar either side of zero, and "Because" opening the reads behind it in place. */
function LadderRow({ r, open, onToggle, readsFailed, voice, thin, zero }: { r: ChLadderRow; open: boolean; onToggle: () => void; readsFailed: boolean; voice: ChViewVoice; thin: boolean; zero: number }) {
  const room = r.sense === 'loss' ? zero : 100 - zero;
  const length = `${(r.pct / 100) * room}%`;
  const id = `ch-hs-ld-${r.id}`;
  const canOpen = !readsFailed && r.causes.length > 0;
  return (
    <li className={'ch-hs-ld__r' + (r.sense ? ' is-' + r.sense : ' is-none')}>
      <div className="ch-hs-ld__h">
        <h3>
          <Figures text={r.label} />
        </h3>
        <span className="ch-hs-ld__v ch-num">{r.strokes ?? '—'}</span>
      </div>
      {r.strokes != null ? (
        // Strokes gained is signed, so the bar runs from the Tour's own line, in brass: a gain to the right, a loss to the left
        // (look-09: each card's chart fits what it shows). Its length is against the largest of the four, and the line stands where
        // the four leave it (`zeroOf`), so four losses use the whole row. No track behind it, and hollow while the page stands on fewer than 5 rounds (the yardage-book bars of Ask, audit 2026-12-02).
        <div className="ch-hs-ld__bar" aria-hidden="true" data-hollow={thin ? '' : undefined}>
          <i style={r.sense === 'loss' ? { right: `${100 - zero}%`, width: length } : { left: `${zero}%`, width: length }} />
          <b style={{ left: `${zero}%` }} />
        </div>
      ) : (
        <p className="ch-hs-ld__miss" data-ch-code="CH-13374">
          {r.missing}
        </p>
      )}
      {canOpen ? (
        <>
          <button data-ctl="CTL-P013-294" type="button" className="ch-hs-ld__why" aria-expanded={open} aria-controls={`${id}-b`} onClick={onToggle}>
            <span>Because</span>
            <span className="ch-hs-ld__n ch-num">
              {r.causes.length} {pluralWord(r.causes.length, 'open read')}
            </span>
            <Icon icon={ChevronDown} size={15} className="ch-chev" />
          </button>
          {/* Opens in place on height and opacity (base, --ch-ease; review 7.6); closed, it is out of the reading order. */}
          <div id={`${id}-b`} className="ch-hs-ld__b" data-open={open ? 'true' : 'false'} aria-hidden={open ? undefined : true} inert={!open}>
            <ul>
              {r.causes.map((c) => (
                <li key={c.id}>
                  <Link data-ctl="CTL-P013-295" className="ch-num" href={diveReadHref(c.id, voice)}>
                    <Figures text={c.title} />
                  </Link>
                  {c.line && (
                    <p>
                      <Figures text={c.line} />
                    </p>
                  )}
                  {c.firmness && <em>{c.firmness}</em>}
                </li>
              ))}
            </ul>
          </div>
        </>
      ) : (
        // A part with no figure already says why in words; "No open read" is said only beside a figure.
        !readsFailed && r.strokes != null && <p className="ch-hs-ld__none">No open read here.</p>
      )}
    </li>
  );
}

/** Where the Tour's line stands across the bars: the middle when some parts gain and some lose, near one end when all go one way. */
const zeroOf = (rows: readonly ChLadderRow[]): number => {
  const gain = rows.some((r) => r.sense === 'gain');
  const loss = rows.some((r) => r.sense === 'loss');
  return gain === loss ? 50 : loss ? 92 : 8;
};

/**
 * Where strokes go (design call, Standing; review 7.4): four flush rows, Off the tee, Approach, Around the green and Putting, each
 * the strokes a round it gains or loses against the Tour, with a true minus, a bar either side of zero (losses amber to the left, gains green to the right) and "Because"
 * opening the open reads behind it. One row opens at a time. It replaces "Most to gain".
 */
function Ladder({ s, voice = PLAYER_VOICE, covered = false }: { s: ChStanding; voice?: ChViewVoice; covered?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const tourName = s.tour === 'Tour' ? 'the Tour' : 'the LPGA Tour';
  const thin = s.rounds != null && s.rounds < THIN_ROUNDS;
  const zero = zeroOf(s.ladder.rows);
  return (
    <div id={partId('sg')} tabIndex={-1} className="ch-hs-part">
    <Tile title="Where strokes go" icon={Flag} className="ch-hs-g ch-hs-ld">
      <p className="ch-hs-g__p">
        Strokes a round against {tourName}, from {voice.role === 'coach' ? `${voice.first}’s` : 'your'} strokes gained.
        {thin && ` Hollow bars stand on fewer than ${THIN_ROUNDS} rounds, so read them as a first look.`}
      </p>
      <p className="ch-hs-ld__axis" aria-hidden="true">
        <b style={{ left: `${zero}%` }} className={zero > 60 ? 'is-end' : zero < 40 ? 'is-start' : undefined}>
          {s.tour}
        </b>
      </p>
      <ol className="ch-hs-rows">
        {s.ladder.rows.map((r) => (
          <LadderRow key={r.id} r={r} zero={zero} open={open === r.id} readsFailed={s.ladder.readsFailed} voice={voice} thin={thin} onToggle={() => setOpen((v) => (v === r.id ? null : r.id))} />
        ))}
      </ol>
      {s.ladder.readsFailed && (
        <RefreshNotice code="CH-13273" title="The reads behind these didn’t load" body="The strokes are not affected; only what is behind them is missing. Try again." covered={covered} />
      )}
    </Tile>
    </div>
  );
}

/** A group of stats: a card, its name and tally, then its rows. `about`: the note on how the figures are made, behind a disclosure at the card's foot (#2902). */
function Group({ g, by, voice, readHref, about, tour }: { tour: string; g: ChStanding['groups'][number]; by: 'vsTour' | 'vsTeam'; voice: ChViewVoice; readHref: (metric: string) => string | null; about?: string }) {
  const chart = groupChart(g, wordsFor(voice).you, tour);
  return (
    // Strokes gained's part of the board is Where strokes go; the id is that card's.
    <div id={g.id === 'sg' ? undefined : partId(g.id)} tabIndex={-1} className={'ch-hs-part' + (chart ? ' has-viz' : '')}>
    <Tile title={g.label} meta={<Tally rows={g.rows} by={by} />} className="ch-hs-g">
      <p className="ch-hs-g__p">
        {g.description} {g.rows.length > 1 && <span className="ch-hs-dir">Better is to the right.</span>}
      </p>
      <div className={chart ? 'ch-hs-split' : undefined}>
      {chart}
      <ol className="ch-hs-rows">
        {g.rows.map((r) => (
          <Row key={r.id} r={r} voice={voice} readHref={readHref(r.id)} />
        ))}
      </ol>
      </div>
      {about && (
        <details className="ch-hs-about">
          <summary data-ctl="CTL-P013-308">
            <span>About these numbers</span>
            <Icon icon={ChevronDown} size={15} />
          </summary>
          <p>{about}</p>
        </details>
      )}
    </Tile>
    </div>
  );
}

/**
 * The player's Standing (P013, `?view=standing`): every tracked stat against the Tour and against their team, each with the
 * percentile, what it is worth to close, and the basis it stands on. Their own and read-only. A comparison that cannot be made
 * says why in place (a team too small, a Tour value that is not comparable); it is never drawn as a zero.
 *
 * `voice`: a coach's Standing of one player (spec A) is the same page about the player by first name, against "the team average",
 * with no Start a round, and a way from each stat with an open read to that read in the Deep dive.
 *
 * `game`: "How you play", the Game profile folded in as Standing's last section (CH-13915), read on its own beside the rows; absent,
 * the section is not drawn. `at`: `game` when the address was Game profile's (`?view=profile`), which opens the page there.
 */
export function Standing({ load, voice = PLAYER_VOICE, game, at }: { load: ChViewLoad<ChStanding>; voice?: ChViewVoice; game?: ChGameLoad; at?: 'game' }) {
  useLandOnGame(at);
  const coach = voice.role === 'coach' ? voice : null;
  const startHref = coach ? null : coachHelmLinks.startRound();
  const f = coach?.first;
  // How ranks and the Tour mark are made: behind "About these numbers" at the foot of the first stats card, not on the page (#2902).
  const about = `${f ? 'Ranks come from the team’s overnight refresh' : 'Ranks come from your team’s refresh overnight'} and use the teammates who have the stat. The Tour mark is the Tour’s value for the same stat; where it is not comparable, the row says so and draws none.`;

  if (load.status === 'off') {
    return (
      <PlayerHelmFrame view="standing" line={LINE} off voice={voice}>
        <HelmOff reason={load.reason} voice={voice} />
      </PlayerHelmFrame>
    );
  }
  if (load.status === 'failed') {
    return (
      <PlayerHelmFrame view="standing" line={LINE} voice={voice}>
        <EmptyState
          tone="danger"
          size="page"
          code="CH-13270"
          title={f ? `${f}’s standing didn’t load` : 'Your standing didn’t load'}
          body={f ? 'Nothing is lost. The stats are still saved.' : 'Nothing is lost. Your stats are still saved.'}
        />
      </PlayerHelmFrame>
    );
  }
  const s = load.data;
  const w = wordsFor(voice);
  const readHref = readHrefFor(s, voice);
  // An early read counts the rounds the projections wait on: this season's behind the scoring average when the read names them.
  const early = s.scoringRounds ?? s.rounds ?? 0;
  // The parts whose own read failed. Two or more are said once at the top with the page's one Try again, and each keeps its title.
  const failed = [
    s.baselineFailed && (f ? `${f}’s scoring average` : 'your scoring average'),
    s.cohortFailed && (f ? 'the team’s Tour' : 'your team’s Tour'),
    s.ladder?.readsFailed && (f ? `the reads behind ${f}’s strokes` : 'the reads behind your strokes'),
    game?.status === 'failed' && (f ? `how ${f} plays` : 'how you play'),
  ].filter((x): x is string => !!x);
  const covered = failed.length > 1;
  // What the board's own count is against; every section counts the same.
  const by = s.counts.tour.of > 0 ? 'vsTour' : 'vsTeam';
  return (
    <PlayerHelmFrame view="standing" line={LINE} voice={voice}>
      {s.state === 'empty' ? (
        <>
          {/* Only what this page draws: the empty page has no Tour marks and no strokes to be behind. */}
          <PageRefreshNotice parts={s.baselineFailed && game?.status === 'failed' ? (f ? [`${f}’s scoring average`, `how ${f} plays`] : ['your scoring average', 'how you play']) : []} />
          {s.baselineFailed && <RefreshNotice code="CH-13271" title={f ? `${f}’s scoring average didn’t load` : 'Your scoring average didn’t load'} body="Standing is empty for now, and projections need it. Try again." covered={game?.status === 'failed'} />}
          {/* The whole view is empty, so it is the page's empty state. A coach has nothing to press: the player's rounds fill it. */}
          <div className="ch-br-empty">
            <EmptyState
              code="CH-13370"
              size="page"
              shape="rows"
              title="Standing starts with a few rounds"
              body={
                f
                  ? `Standing puts ${f}’s stats next to the Tour and the team, and refreshes overnight.${s.rounds ? ` ${f} has posted ${plural(s.rounds, 'round')} so far.` : ''} It fills in once ${f}’s first rounds are in.`
                  : `Standing puts your stats next to the Tour and your team. It fills in once your first rounds are in, and refreshes overnight.${s.rounds ? ` You have posted ${plural(s.rounds, 'round')}.` : ''}`
              }
              {...(startHref
                ? {
                    action: (
                      <Button data-ctl="CTL-P013-296" variant="primary" leftIcon={Plus} href={startHref.href}>
                        {startHref.label}
                      </Button>
                    ),
                  }
                : { next: 'none' as const })}
            />
          </div>
          {/* With no stats yet the page is its empty state; how they play is drawn under it once a measure has a read, or when its
              read failed, so a failed read is said (CH-13260) and never shown as nothing to read. */}
          {game && (game.status === 'failed' || game.data.state !== 'empty') && <HowYouPlay load={game} voice={voice} covered={s.baselineFailed} />}
        </>
      ) : (
        <SectionBoundary surface="coachhelm.standing" label={w.label} code="CH-13204">
          {/* Reads beside the rows failed in more than one part: said once, with one Try again (CH-1209), and each keeps its title (states audit, 2026-10-08). */}
          <PageRefreshNotice parts={failed} />
          {s.baselineFailed &&
            (f ? (
              <RefreshNotice code="CH-13271" title={`${f}’s projections didn’t load`} body={FAILURE_COPY.shown} covered={covered} />
            ) : (
              <RefreshNotice code="CH-13271" title="Your projections didn’t load" body={FAILURE_COPY.shown} covered={covered} />
            ))}
          {/* CH-13272: the Tour the rows are against is the men's default because the cohort lookup failed; it is not stated as theirs. */}
          {s.cohortFailed &&
            (f ? (
              <RefreshNotice code="CH-13272" title="The team’s Tour couldn’t be confirmed" body="The rows below are against the men’s Tour, the default, which may not be the one for this team. The stats are not affected. Try again." covered={covered} />
            ) : (
              <RefreshNotice code="CH-13272" title="Your team’s Tour couldn’t be confirmed" body="The rows below are against the men’s Tour, the default, which may not be the one for your team. Your stats and your team’s are not affected. Try again." covered={covered} />
            ))}
          {s.state === 'early' && (
            <p className="ch-hs-early" role="note" data-ch-code="CH-13371">
              <b className="ch-num">{early} {pluralWord(early, 'round')}</b> {s.scoringRounds != null ? 'this season' : 'so far'}, so this is an early read. Projections start at 5 rounds
              {/* The team clause only where a row is short of teammates: rows with team values say otherwise. */}
              {s.groups.some((g) => g.rows.some((r) => r.teamNote)) ? `, and a comparison with ${w.team} needs 5 teammates with the stat` : ''}.
            </p>
          )}
          <Hero s={s} voice={voice} />
          {/* Desktop: Where strokes go keeps a reading width, and the strokes gained total, the figure its four rows add up to,
              sits beside it (`.ch-hs-pair`). On the phone the wrapper draws nothing and the two stack as before. */}
          {s.groups[0]?.id === 'sg' ? (
            <div className="ch-hs-pair">
              <Ladder s={s} voice={voice} covered={covered} />
              <div className="ch-hs-pair__c ch-tiles">
                <Group g={s.groups[0]} by={by} voice={voice} readHref={readHref} about={about} tour={s.tour} />
                <Worth s={s} voice={voice} readHref={readHref} />
              </div>
            </div>
          ) : (
            <div className="ch-hs-pair">
              <Ladder s={s} voice={voice} covered={covered} />
              <Worth s={s} voice={voice} readHref={readHref} />
            </div>
          )}
          <div className="ch-hs-groups ch-tiles">
          {(s.groups[0]?.id === 'sg' ? s.groups.slice(1) : s.groups).map((g, i) => (
            <Group key={g.id} g={g} by={by} voice={voice} readHref={readHref} about={s.groups[0]?.id !== 'sg' && i === 0 ? about : undefined} tour={s.tour} />
          ))}
          </div>
          {game && <HowYouPlay load={game} voice={voice} covered={covered} />}
          {f ? (
            <KeepReading
              title={`Also for ${f}`}
              items={[{ href: helmViewHref('deep-dive', voice), title: 'Deep dive', note: `What is behind ${f}’s biggest gaps` }]}
            />
          ) : (
            <KeepReading items={[{ href: PLAYER_HELM_HREF['deep-dive'], title: 'Deep dive', note: 'What is behind your biggest gaps' }]} />
          )}
        </SectionBoundary>
      )}
    </PlayerHelmFrame>
  );
}
