'use client';

import { useContext } from 'react';
import { plural } from '../../../lib/plural';
import { day } from './CourseCard';
import Link from 'next/link';
import { Badge } from '../../../ui/Badge';
import { pluralWord } from '../../../lib/plural';

import { Clock, Flag, Target, X } from 'lucide-react';
import { worthWords, type ChTeamBoardData, type ChTeamPlayer } from '../../../data/coachhelm-team-shape';
import type { ChInsight } from '../../../data/coachhelm-shape';
import { coachReadHref, playerFileHref, readHref } from '../../../data/coachhelm-views-shape';
import type { CourseHistoryRow } from '@/lib/coachhelm/v3/team-board/course-shape';
import { formatFixed, formatSigned } from '../../../lib/format';
import { parColumns, zeroBars } from '../../../lib/chart';
import { Icon } from '../../../ui/Icon';
import type { ChDeepInsight } from '../../../data/coachhelm-dive-shape';
import { ReadAnswer } from '../ReadAnswer';
import type { ChReadAnswers } from '../use-read-answers';
import { FocusActions, type ChFocusActions } from '../parts';
import { askAboutReadHref } from '../chat/ask-links';
import { Button } from '../../../ui/Button';
import { toPar } from './CourseCard';
import { STATION_NAME } from './hole-geometry';
import { Chevron, Coin, ReadRow, ReadWorthContext, readTitle } from './parts';
import { stretchWords } from './Cards';
import { sgMixShort } from '../../../data/stats-sg-mix';

const areaName = (r: ChInsight) => (r.area ? STATION_NAME[r.area] : 'Course and scoring');

/** The sheet's line has room for "Jr", not "Junior" (AC-PSHEET). */
const yearShort = (year: string) => ({ Freshman: 'Fr', Sophomore: 'So', Junior: 'Jr', Senior: 'Sr' })[year] ?? year;

function Head({ lead, name, line, onClose }: { lead: React.ReactNode; name: string; line: string; onClose: () => void }) {
  return (
    <div className="insh">
      {lead}
      <span className="c">
        <b>{name}</b>
        {/* GAP-H-24: no line is no row, never an empty one under the name. */}
        {line && <span>{line}</span>}
      </span>
      <button data-ctl="CTL-P013-264" type="button" className="xb" aria-label="Close" onClick={onClose}>
        <Icon icon={X} size={16} />
      </button>
    </div>
  );
}

/**
 * Your figure, the team pool and the Tour, as bars from zero in one scale; the Team row only with a pool of five or more
 * (W-TEAM-11). A signed figure (strokes gained) runs from a zero rule, a loss to its left (stats and charts audit 2026-11-15,
 * CH-23): a negative value once drew no bar at all.
 */
function Comparison({ read, first }: { read: ChInsight; first: string }) {
  const c = read.compare;
  if (!c || c.own == null) return null;
  const rows: Array<[string, number, string]> = [[first, c.own, 'you']];
  if (c.team != null) rows.push(['Team', c.team, '']);
  if (c.tour != null) rows.push(['Tour', c.tour, 'tour']);
  const { zero, bars } = zeroBars(rows.map(([, v]) => v));
  // A gap between two rates is in points ("23 pts", as its row and its page say), never a rate of its own: it printed "23%".
  const unit = c.unit === '%' && /\bpts?$/.test(read.value) ? ' pts' : c.unit;
  const fmt = (v: number) => `${formatFixed(v, c.unit === '%' ? 0 : Math.abs(v) < 10 ? 2 : 1)}${unit}`;
  const row = ([label, v, cls]: [string, number, string], k: number) => (
    <div className="ld" key={label}>
      <span>{label}</span>
      <span className="t">
        {zero > 0 && <b style={{ left: `${zero}%` }} />}
        <i className={cls} style={{ left: `${bars[k]!.left}%`, width: `${bars[k]!.width}%` }} />
      </span>
      <span className="v">{fmt(v)}</span>
    </div>
  );
  return (
    <section className="card">
      <div className="ch">
        <h4>{read.evidence.label}</h4>
        <span className="meta">{c.higherBetter ? 'Higher is better' : unit === ' pts' ? 'Smaller gap is better' : 'Lower is better'}</span>
      </div>
      <div className="lad">{rows.map(row)}</div>
      {c.team == null && <p className="nordss ch-htb-ladnote">Team: not measured for this read</p>}
    </section>
  );
}

const toParText = (v: number) => toPar(v).replace(/\.0$/, '');
/** "average 3.2 over par", for the spoken sentence. */
const averageToPar = (v: number) => (Math.abs(v) < 0.05 ? 'average even par' : `average ${formatFixed(Math.abs(v), 1)} ${v > 0 ? 'over' : 'under'} par`);

/** The least range the read's score strip is drawn on, in strokes to par (CH-14). */
const EVIDENCE_MIN_SPAN = 10;

/**
 * The read's own rounds, holes and why, when the host has them (06 CP shared read sheet). Each only when the read has it. The
 * score strip runs from a par line, better up, as every score chart does (stats and charts audit 2026-11-15, CH-14): it once drew
 * taller for further over par. Penalties are a count, plain bars from zero with no floor.
 */
function ReadEvidence({ deep, penalties, coach }: { deep: ChDeepInsight; penalties?: ReadonlyArray<{ label: string; value: number }> | null; coach: boolean }) {
  const toPar = deep.rounds.strip;
  const counting = !!penalties?.length;
  const strip = counting ? penalties!.map((p) => p.value) : toPar;
  const most = Math.max(1, ...strip);
  const par = counting ? null : parColumns(strip, EVIDENCE_MIN_SPAN);
  // Said in one sentence for a screen reader, and the newest value printed for everyone: the bars alone were a picture (EAR-C41).
  const mean = strip.length ? strip.reduce((a, v) => a + v, 0) / strip.length : 0;
  const newest = strip[strip.length - 1] ?? 0;
  const spoken = counting
    ? `Penalties over ${plural(strip.length, 'round')}: average ${formatFixed(mean, 1)} a round, newest round ${newest}.`
    : `Score to par over ${plural(strip.length, 'round')}: ${averageToPar(mean)}, newest round ${newest === 0 ? 'even par' : toParText(newest)}.`;
  const b = deep.base;
  const meta = [b.evidence.sample, b.evidence.window, deep.firmness, b.evidence.asOf?.replace(/^As/, 'as')].filter(Boolean).join(' · ');
  return (
    <>
      {strip.length > 0 && (
        <section className="card">
          <div className="ch">
            <h4>{penalties?.length ? `Penalties in the last ${strip.length} rounds` : `Score to par, last ${strip.length} rounds`}</h4>
            <span className="meta">
              Newest {counting ? newest : toParText(newest)}
              {par ? ' · under par above the line' : ''}
            </span>
          </div>
          <p className="ch-sr-only">{spoken}</p>
          {par ? (
            <div className="ch-hf-strip is-par" aria-hidden="true">
              <b style={{ top: `${par.zero}%` }} />
              {par.bars.map((bar, i) => (
                <i key={i} className={bar.under ? 'is-under' : ''} style={{ top: `${bar.top}%`, height: `${bar.height}%` }} />
              ))}
            </div>
          ) : (
            <div className="ch-hf-strip" aria-hidden="true">
              {strip.map((v, i) => (
                <i key={i} className={v >= 2 ? 'hi' : ''} style={{ height: `${Math.round((Math.max(0, v) / most) * 1000) / 10}%` }} />
              ))}
            </div>
          )}
        </section>
      )}
      {deep.where && deep.where.holes.length > 0 && (
        <section className="card">
          <div className="ch">
            <h4>Where it happened</h4>
          </div>
          <div className="ch-hf-holes">
            {deep.where.holes.slice(0, 3).map((h, i) => (
              <div key={h.key || i}>
                <span>
                  {h.date} · Hole {h.hole}
                </span>
                <p>{[h.course, h.what].filter(Boolean).join(' · ')}</p>
              </div>
            ))}
          </div>
        </section>
      )}
      {b.why && (
        <section className="card">
          <div className="ch">
            <h4>{coach ? 'Why we think this' : 'Why CoachHelm thinks this'}</h4>
          </div>
          <p className="ch-hf-why">{b.why}</p>
          {meta && <p className="ch-hf-whym">{meta}</p>}
        </section>
      )}
    </>
  );
}

/** The read, one component in the phone sheet and the desktop inspector (AC-READ). */
export function ReadPanel({
  read,
  player,
  fa,
  missing,
  roster,
  onClose,
  role = 'coach',
  deep,
  answers,
  penalties,
  dismissible = false,
  fileHost = false,
}: {
  read: ChInsight;
  player: Pick<ChTeamPlayer, 'id' | 'name' | 'first' | 'rounds' | 'early'>;
  fa?: ChFocusActions;
  missing?: ChTeamBoardData['missing'];
  roster: ReadonlyArray<{ id: string }>;
  onClose: () => void;
  /** A player's sheet: their words, no coin, no footer, no cause (06 CP shared read sheet). */
  role?: 'coach' | 'player';
  /** The file's host adds the read's rounds, holes, why and corrections. */
  deep?: ChDeepInsight;
  /** The answers given in this visit, kept by the file's host while its pop-up closes and opens. */
  answers?: ChReadAnswers;
  /** `golf_rounds.total_penalties`, last 8 countable rounds, oldest first; only on a penalty read. */
  penalties?: ReadonlyArray<{ label: string; value: number }> | null;
  /** Lenses has a place for Undo; Team doesn't (W-TEAM-12). */
  dismissible?: boolean;
  /** Lenses leaves "Open the full read" out with Read off; Team links today's Deep dive. */
  fileHost?: boolean;
}) {
  const coach = role === 'coach';
  const cause = coach ? read.engine?.cause?.word : undefined;
  const word = read.evidence.read?.word;
  const canLink = fileHost || !!coachReadHref(player.id, read.id, roster);
  const href = !canLink ? null : coach ? readHref(player.id, read.id) : readHref(null, read.id);
  // The question names the player once: "Tell me about Dylan: …", never "Dylan: Dylan: …" from a title stored with the name.
  const ask = coach ? askAboutReadHref({ insightId: read.id, title: readTitle(player, read.title), first: player.first }) : null;
  const cx = deep?.base.engine?.corrections;
  // One worth for a read: the file's host hands over the read's own deep figure; the board reads the same function's from its themes.
  const boardWorth = useContext(ReadWorthContext);
  const worth = deep ? deep.closes : (boardWorth.byRead?.[read.id] ?? null);
  const worthPending = !deep && boardWorth.pending;
  return (
    <>
      {coach ? <Head lead={<Coin player={player} />} name={player.name} line={`${areaName(read)} · ${read.evidence.span ?? (player.rounds === 0 ? 'no counted rounds yet' : `last ${plural(player.rounds, 'round')}`)}`} onClose={onClose} /> : <Head lead={null} name={areaName(read)} line="" onClose={onClose} />}
      <h3 className="ch-num">{readTitle(player, read.title)}</h3>
      <p className="lede ch-num">{read.lede}</p>
      <div className="evs">
        {read.stale && <Badge>Out of date</Badge>}
        {word && <Badge tone={word === 'Solid read' ? 'positive' : 'neutral'}>{word}</Badge>}
        {cause && <Badge>Cause: {cause}</Badge>}
        {read.evidence.window && <Badge>{read.evidence.window}</Badge>}
        {/* Last, with its place held while it is on its way, so the badges before it never move when it lands. */}
        {worth ? (
          <Badge tone="warning">{worthWords(worth)}</Badge>
        ) : (
          worthPending && (
            <span className="ev__hold" aria-hidden="true">
              <Badge tone="warning">{worthWords({ strokes: '0.0', anchor: 'team' })}</Badge>
            </span>
          )
        )}
      </div>
      <Comparison read={read} first={coach ? player.first : 'You'} />
      {deep && <ReadEvidence deep={deep} penalties={penalties} coach={coach} />}
      {read.week?.title ? (
        <section className="card">
          <div className="drill">
            <span className="dicon">
              <Icon icon={Target} size={20} />
            </span>
            <span>
              <b>{read.week.title}</b>
              {read.week.meta && <span>{read.week.meta}</span>}
            </span>
          </div>
        </section>
      ) : (
        // GAP-H-24: no drill is no drill card. The read's own next step, when it has one, keeps the slot under its own name; with
        // neither, the slot closes rather than holding a "Still gathering" filler.
        read.week?.text && (
          <section className="card">
            <div className="drill">
              <span className="dicon">
                <Icon icon={Clock} size={20} />
              </span>
              <span>
                <b>What to work on</b>
                <span>{read.week.text}</span>
              </span>
            </div>
          </section>
        )
      )}
      {cx && answers && (
        <section className="card ch-hf-cx">
          <ReadAnswer c={cx} answers={answers} />
        </section>
      )}
      {coach && fa && !read.stale && (
        <div className="acts" data-acts="">
          <FocusActions propose fa={fa} target={{ playerId: player.id, first: player.first, ins: read }} missing={missing} where="board" noDismiss={!dismissible} />
          {ask && (
            <Button data-ctl="CTL-P013-265" variant="ghost" href={ask}>
              Ask about this
            </Button>
          )}
        </div>
      )}
      {href && (
        <Link data-ctl="CTL-P013-266" className="lk" href={href}>
          Open the full read <Chevron />
        </Link>
      )}
    </>
  );
}

/**
 * A peek at one player (Dashboard cuts, 2026-11-07): who, their rounds and their strokes gained on one line, and the way into their file,
 * which is the one place the player is drawn. A player with no rounds says so and still opens it.
 */
export function PlayerPanel({ player, onClose }: { player: ChTeamPlayer; onClose: () => void }) {
  const year = player.classYear ?? 'Player';
  const line = player.rounds === 0 ? `${yearShort(year)} · no rounds yet this season` : `${yearShort(year)} · ${stretchWords(player)} · ${formatSigned(player.total)} a round to Tour${player.early ? ' · early' : ''}${player.total != null && sgMixShort(player.sgMix) ? ` · ${sgMixShort(player.sgMix)!.toLowerCase()}` : ''}`;
  return (
    <>
      <Head lead={<Coin player={player} />} name={player.name} line={line} onClose={onClose} />
      <Link data-ctl="CTL-P013-267" className="lk" href={playerFileHref(player.id)}>
        Open {player.first}’s page <Chevron />
      </Link>
    </>
  );
}

/** One course: players here against their own season (S-TEAM.course-sheet). */
export function CourseSheet({ row, data, onPlayer, onRead, onClose, story = null }: { row: CourseHistoryRow; data: ChTeamBoardData; onPlayer: (id: string) => void; onRead: (id: string) => void; story?: { when: string; open: () => void } | null; onClose: () => void }) {
  const season = data.course.history?.season ?? 0;
  const d = Math.round((row.value - season) * 10) / 10;
  const list = data.players.list;
  const byId = new Map(list.map((p) => [p.id, p]));
  const reads = data.course.reads.filter((r) => r.courseId === row.id);
  const here = [...row.players].sort((a, b) => a.value - b.value);
  const all = here.flatMap((x) => [x.value, x.season]);
  const lo = Math.min(...all, 0) - 0.6;
  const hi = Math.max(...all, 0) + 0.6;
  const at = (v: number) => ((v - lo) / (hi - lo || 1)) * 100;
  return (
    <>
      <Head
        lead={
          <span className="cicon" aria-hidden="true">
            <Icon icon={Flag} size={16} />
          </span>
        }
        name={row.name}
        line={`${plural(row.rounds, 'round')} this season · last ${day(row.last)}`}
        onClose={onClose}
      />
      <div className="cmk sh">
        <b className="ch-num">{toPar(row.value)}</b>
        <span>
          a round to par here
          <br />
          {d ? `${formatFixed(Math.abs(d), 1)} ${d > 0 ? 'over' : 'under'} the team’s season of ${toPar(season)}` : 'Level with the team’s season'}
        </span>
      </div>
      <section className="card">
        <div className="ch">
          <h4>Players here</h4>
          <span className="meta">Against their own season</span>
        </div>
        <div className="cpl">
          {here.map((x) => {
            const p = byId.get(x.id);
            if (!p) return null;
            const dd = Math.round((x.value - x.season) * 10) / 10;
            return (
              <button data-ctl="CTL-P013-268" type="button" className="cp tapp" key={x.id} onClick={() => onPlayer(x.id)} aria-label={`${p.name}: ${toPar(x.value)} a round here from ${x.rounds} ${pluralWord(x.rounds, 'round', 'rounds')}, season ${toPar(x.season)}`}>
                <Coin player={p} small />
                <span className="n">
                  <b>{p.first}</b>
                  <span>
                    {x.rounds} {pluralWord(x.rounds, 'round', 'rounds')} here
                  </span>
                </span>
                <span className="db" aria-hidden="true">
                  <i className={dd > 0 ? '' : 'g'} style={{ left: `${Math.min(at(x.value), at(x.season))}%`, width: `${Math.abs(at(x.value) - at(x.season))}%` }} />
                  <u className="s" style={{ left: `${at(x.season)}%` }} />
                  <u className="h" style={{ left: `${at(x.value)}%` }} />
                </span>
                <span className="v">
                  <b className="ch-num">{toPar(x.value)}</b>
                  <span className={dd > 0 ? 'l' : dd < 0 ? 'g' : 'e'}>{dd ? `${formatFixed(Math.abs(dd), 1)} ${dd > 0 ? 'over' : 'under'}` : 'Level'}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div className="dbkey">
          <span>
            <u className="h" />
            Here
          </span>
          <span>
            <u className="s" />
            Their season
          </span>
        </div>
      </section>
      {reads.length > 0 && (
        <section className="card">
          <div className="ch">
            <h4>Reads about {row.name}</h4>
            <span className="meta">{reads.length}</span>
          </div>
          <div className="rds">
            {reads.map((r) => {
              const p = byId.get(r.playerId);
              return p ? <ReadRow key={r.id} player={p} read={r} onOpen={onRead} /> : null;
            })}
          </div>
        </section>
      )}
      {story && (
        <button data-ctl="CTL-P013-269" type="button" className="lk" onClick={story.open}>
          Read the story from {story.when} at {row.name} <Chevron />
        </button>
      )}
      <p className="lede cnote">Every counted round here this season. To par uses the tees each player played.</p>
    </>
  );
}

/** A read that's gone: the deep link's card, loading no figures (CP-TEAM-8, 23). */
export function GonePanel({ onClose }: { onClose: () => void }) {
  return (
    <>
      <Head lead={null} name="This read isn’t on the board anymore" line="It may have been resolved, or the player has left the team." onClose={onClose} />
      <Button data-ctl="CTL-P013-270" variant="ghost" size="lg" onClick={onClose}>
        Close
      </Button>
    </>
  );
}
