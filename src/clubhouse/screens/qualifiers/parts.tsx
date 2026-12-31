import { CalendarDays, ChevronDown, ChevronUp, Flag, MapPin } from 'lucide-react';
import { Badge } from '../../ui/Badge';
import { Icon } from '../../ui/Icon';
import { ENTRY_OUT_LABEL } from '@/lib/golf/qualifier-adjustments';
import { InlineNotice } from '../../ui/Notices';
import { eventStateTone, eventStateWord, type ChEventViewer } from '../../lib/event-state';
import { formatToPar } from '../../lib/format';
import type { ChPlayerPeek } from '../../ui/PlayerPeek';
import { endedLabel, findViewer, lineGapText, otherCourseText, positionLabel, rangeLabel, shortRange, viewerOutcomeText, viewerVsLines, yearOf, stateOf, STATE_LABEL, type ChQBoard, type ChQMixedRound, type ChQOtherCourse, type ChQRow, type ChQRowState, type ChQStatus, type ChQViewerSelection } from './model';
import { firstName } from '../../lib/names';
import { plural, pluralWord } from '../../lib/plural';
import { DigitRoll } from '../../ui/DigitRoll';

/**
 * The qualifier's state in the words every screen shares (lib/event-state), as it reads to this viewer. Live is a static dot: no
 * pulse (D-33). One past its last day and still open is never Live (P009-D3, F-0068): it needs this coach to close it, and a
 * player reads that it isn't final yet; what it waits on stands beside the word, not in its place (N13P-51).
 */
export function StatusPill({
  status,
  startDate,
  today,
  ended = null,
  viewer,
}: {
  status: ChQStatus;
  startDate?: string | null;
  today?: string | null;
  ended?: { outstanding: number | null } | null;
  viewer: ChEventViewer;
}) {
  const state = stateOf({ status, startDate, today, ended: !!ended });
  return (
    <span className="ch-qf-status">
      <Badge tone={eventStateTone(state, viewer)} dot={state === 'live'}>
        {eventStateWord(state, viewer)}
      </Badge>
      {ended && <span className="ch-qf-status__d ch-num">{endedLabel(ended, viewer)}</span>}
    </span>
  );
}

export function StateBadge({ state }: { state: ChQRowState }) {
  if (!state) return null;
  const s = STATE_LABEL[state];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

/** Score to par. The gain only under par. */
export function ToPar({ value, big = false }: { value: number | null; big?: boolean }) {
  return <span className={'ch-qf-tp' + (value != null && value < 0 ? ' is-under' : '') + (big ? ' is-big' : '')}>{formatToPar(value)}</span>;
}

/**
 * To par on a hand-hung plate (P009-A1): a fixed-aspect ivory plate with the numeral in the condensed cell role.
 * The gain only under par; even and over par are ink. `size` is the board's (desktop, phone) or the list's live card.
 */
/** MO-6: the shared-figure key (lib/share-morph.ts) of the viewer's own to-par plate on one qualifier: the list card's and 'You vs the line'. */
export const viewerStandingShare = (qualifierId: string): string => `qf-standing-${qualifierId}`;

/**
 * `share`: a key that carries this plate into the same plate on the page a tap pushes (lib/share-morph.ts, E-6); the ghost
 * reads the figure from `data-ch-share-text`, never a digit roll's columns. A plate with no figure carries nothing.
 */
export function ToParPlate({ value, size = 'board', roll = false, share = null, text }: { value: number | null; /** Another figure of the same score, like its pace; the plate keeps the score's colour. */ text?: string; size?: 'board' | 'card'; roll?: boolean; share?: string | null }) {
  const carried = share && value != null ? { 'data-ch-share': share, 'data-ch-share-text': formatToPar(value) } : {};
  return (
    <span className={'ch-qf-plate' + (size === 'card' ? ' is-card' : '') + (value != null && value < 0 ? ' is-under' : '') + (value == null ? ' is-none' : '')} {...carried}>
      {/* `roll`: a named standing (the viewer's own line) rolls its digits on a real change; board plates never do (DigitRoll). */}
      {roll ? <DigitRoll value={formatToPar(value)} /> : (text ?? formatToPar(value))}
    </span>
  );
}

/**
 * A board position: "T3" for a tie, its T set small and raised; under it, the quiet movement since the previous round
 * (an up chevron and "2" gained in green, a down chevron and "1" lost in amber; SVG, never a triangle glyph). The
 * words are read, the glyph is not. Nothing here animates.
 */
export function Pos({ position, tied, move }: { position: number | string | null; tied: boolean; move: number | null }) {
  const n = typeof position === 'string' ? position.replace(/^T/, '') : position;
  return (
    <span className="ch-qf-pos">
      <span className="ch-qf-pos__n">
        {n == null ? (
          '—'
        ) : (
          <>
            {tied && <span className="ch-qf-pos__t">T</span>}
            {n}
          </>
        )}
      </span>
      {move ? (
        <span className={'ch-qf-move ' + (move > 0 ? 'is-gain' : 'is-loss')}>
          <span aria-hidden="true">
            <Icon icon={move > 0 ? ChevronUp : ChevronDown} size={12} />
            {Math.abs(move)}
          </span>
          <span className="ch-sr-only">
            , {move > 0 ? 'up' : 'down'} {Math.abs(move)} since the last round
          </span>
        </span>
      ) : null}
    </span>
  );
}

export function Meta({
  startDate,
  endDate,
  squad,
  course,
  today,
}: {
  startDate: string;
  endDate: string | null;
  squad: number;
  course: string | null;
  /** The loader's day (P009-D11): a range inside its year drops the year ("Sep 22 – Oct 1"). Left out, the year stays. */
  today?: string;
}) {
  const thisYear = !!today && yearOf(startDate) === yearOf(today) && (!endDate || yearOf(endDate) === yearOf(today));
  return (
    <div className="ch-qf-meta">
      <span>
        <Icon icon={CalendarDays} size={15} />
        {thisYear ? shortRange(startDate, endDate) : rangeLabel(startDate, endDate)}
      </span>
      <span>
        <Icon icon={Flag} size={15} />
        {squad} {pluralWord(squad, 'spot')}
      </span>
      {course && (
        <span className="ch-qf-meta__w">
          <Icon icon={MapPin} size={15} />
          {course}
        </span>
      )}
    </div>
  );
}

/** The player peek (P003-C1) from a leaderboard row: what the board already holds, no reads of its own. Coaches only. */
export function qualifierPeek(r: ChQRow, numRounds: number): ChPlayerPeek {
  return {
    id: r.playerId,
    name: r.name,
    sub: [r.classYear, `${r.played} of ${plural(numRounds, 'round')} in`].filter(Boolean).join(' \u00b7 '),
    avg: r.avg,
  };
}

/**
 * Thru as dots (owner, 2026-10-16): one per scheduled round, green for each one played. A long qualifier (more than
 * eight rounds) keeps the figure, since a row of dots that long stops being countable at a glance.
 */
export function ThruDots({ played, total, hidden = false }: { played: number; total: number; hidden?: boolean }) {
  const label = `${played} of ${plural(total, 'round')}`;
  // MAC-20: inside a button the row's own name already says it, and a button's children are presentational, so the
  // dots are drawn only: an image role there is an invalid descendant.
  const named = hidden ? ({ 'aria-hidden': true } as const) : ({ role: 'img', 'aria-label': label } as const);
  if (total > 8) {
    return (
      <span className="ch-num" {...named}>
        {played}/{total}
      </span>
    );
  }
  return (
    <span className="ch-qf-dots" {...named}>
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < played ? 'is-on' : undefined} />
      ))}
    </span>
  );
}

/**
 * "You vs the line" (row 74): the viewer's own row (place, to par, rounds in) kept at the top of the board, so it is in
 * view however long the field, and how far it sits from the top-score line and the travel cut; once the squad is
 * confirmed, the outcome instead (viewerVsLines). A player with no round in, or out of the field, has no place to compare, so the
 * card says that instead of leaving them off their own page. Nothing for a coach (no row of their own) or when the board draws no line.
 */
export function ViewerLineCard({
  board,
  viewerId,
  numRounds,
  selection,
  share = null,
}: {
  board: Pick<ChQBoard, 'rows' | 'topScore' | 'squad'> & Partial<Pick<ChQBoard, 'unscored' | 'out' | 'final' | 'countBest'>>;
  viewerId: string | null | undefined;
  numRounds: number;
  selection: ChQViewerSelection;
  /** MO-6: the key the list card's plate carries in on (viewerStandingShare); null when the tie rule didn't load. */
  share?: string | null;
}) {
  const v = viewerVsLines(board, viewerId, selection, numRounds);
  if (!v) return <Unplaced row={findViewer(board, viewerId)} numRounds={numRounds} confirmed={selection === 'confirmed'} final={board.final !== false} />;
  const { me, gaps, outcome } = v;
  const said = outcome ? viewerOutcomeText(outcome) : null;
  return (
    <section className="ch-qf-you-line" aria-labelledby="ch-qf-you-line-h" data-ch-code="CH-09908">
      <h3 id="ch-qf-you-line-h">{said ? 'Your result' : 'You vs the line'}</h3>
      <p className="ch-qf-you-line__me ch-num">
        {/* The place is named, as the board's Pos column names it, so the line never opens on a bare number (Round 3). */}
        {/* W12 (motion audit 2026-12-03): the viewer's standing is a named figure, so its place and total roll on a real change. */}
        <b>
          Place <DigitRoll value={positionLabel(me)} />
        </b>
        {/* MO-6: the plate the list card carried in lands here; a re-read during the push lands the new figure, which then rolls. */}
        <ToParPlate value={me.toPar} size="card" roll share={share} />
        <span>
          {me.played} of {plural(numRounds, 'round')}
        </span>
      </p>
      <ul>
        {said && (
          <li className={outcome === 'not_selected' ? 'is-outside' : 'is-inside'}>
            <b>{said.label}</b> {said.text}
          </li>
        )}
        {gaps.map((g) => (
          <li key={g.line} className={g.tie || g.picks ? 'is-tie' : g.inside ? 'is-inside' : 'is-outside'}>
            <b>{g.label}</b> {lineGapText(g, me, numRounds, firstName)}
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The viewer's card when they hold no place on the board: no round in yet, or out of the field. A ranked row draws nothing here. */
function Unplaced({ row, numRounds, confirmed, final }: { row: ChQRow | null; numRounds: number; confirmed: boolean; final: boolean }) {
  if (!row || row.position != null) return null;
  const made = row.state === 'selected' || row.state === 'pick';
  const said = made ? viewerOutcomeText(row.state === 'pick' ? 'pick' : 'selected') : confirmed && !row.out ? viewerOutcomeText('not_selected') : null;
  const without = row.out ? 'You hold no place in this qualifier. Your rounds stay here.' : final ? 'You hold no place in these standings.' : 'You join the standings when your first round is in.';
  return (
    <section className="ch-qf-you-line" aria-labelledby="ch-qf-you-line-h" data-ch-code="CH-09908">
      <h3 id="ch-qf-you-line-h">Your qualifier</h3>
      <p className="ch-qf-you-line__me ch-num">
        <b>{row.out ? ENTRY_OUT_LABEL[row.out].label : 'No rounds in yet'}</b>
        {row.played > 0 && <ToParPlate value={row.toPar} size="card" />}
        <span>
          {row.played} of {plural(numRounds, 'round')}
        </span>
      </p>
      <ul>
        <li className={made ? 'is-inside' : 'is-outside'}>
          {said ? (
            <>
              <b>{said.label}</b> {said.text}
            </>
          ) : (
            without
          )}
        </li>
      </ul>
    </section>
  );
}

/** CH-09912: a round number with a card from another course. The board still adds it; whether the card or the plan is wrong is the coach's to settle. */
export function OtherCourses({ rounds }: { rounds: readonly ChQOtherCourse[] }) {
  const first = rounds[0]!;
  const title =
    rounds.length > 1 ? `${plural(rounds.length, 'round')} have cards from different courses` : first.set ? `Round ${first.number} has a card from another course` : `Round ${first.number} was played at ${plural(first.played.length, 'course')}`;
  return <InlineNotice code="CH-09912" title={title} body={`${rounds.map(otherCourseText).join(' ')} The standings count ${rounds.length > 1 || first.played.length > 1 ? 'them' : 'it'} as posted, so check the round number and course with your players.`} />;
}

/**
 * CH-09909: a round whose cards mix 9 and 18 holes, and what the order does with them: per 18 holes while play is on, below the
 * full cards once the standings are final. Everyone is told; only the coach is asked to check the cards.
 */
export function MixedRounds({ mixed, final, coach = false }: { mixed: readonly ChQMixedRound[]; final?: boolean; coach?: boolean }) {
  const first = mixed[0]!;
  const title = mixed.length === 1 ? `Round ${first.number} mixes 9- and 18-hole cards` : `${plural(mixed.length, 'round')} mix 9- and 18-hole cards`;
  const order = final === false ? 'Players are ranked to par per 18 holes until the qualifier closes; then a nine-hole card sits below the full ones.' : 'A nine-hole card sits below the full ones.';
  const check = coach ? ' Check those cards if everyone was meant to play the same length.' : '';
  const who =
    mixed.length === 1
      ? `${plural(first.nine, 'player')} played 9 holes and ${plural(first.full, 'player')} played 18.`
      : `Rounds ${mixed.map((m) => m.number).join(', ')} each have 9- and 18-hole cards.`;
  const body = `${who} ${order}${check}`;
  return <InlineNotice code="CH-09909" title={title} body={body} />;
}
