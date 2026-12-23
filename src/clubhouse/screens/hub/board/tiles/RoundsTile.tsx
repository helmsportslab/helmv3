'use client';

/**
 * Recent rounds (RD-003, tile 1): a tray holding the newest round as a full slip with the two before it peeking 10px above,
 * like cards in Wallet. The slip: who or where, tees, the date, the score to par in hero type, the strokes, the greens strip
 * and "14 of 18 greens", then Putts, Strokes gained and Posted. Coach: the team's newest; player: their own ("My rounds").
 */
import Link from 'next/link';
import { Flag } from 'lucide-react';
import type { ChHubRound } from '../../../../data/hub-rounds-shape';
import type { ChTeamHub } from '../../../../data/hub';
import { formatToPar } from '../../../../lib/format';
import { Icon } from '../../../../ui/Icon';
import { rebuiltHref } from '../../../../shell/nav';
import { HubCoin } from '../../next/cards';
import { useHubCountUp } from '../../next/HubFigure';
import { useBoardArrival } from '../arrival';
import { slipView, type SlipView } from '../board-model';
import { GreensStrip } from '../GreensStrip';
import { Tile, TileFailed, type OpenTile } from './Tile';

/** The score to par, counted: the sign and E are drawn, the number counts (RD-003). The full text is its name from the first frame. */
export function SlipScore({ toPar, under, tile }: { toPar: number | null; under: boolean; tile: number }) {
  const { first } = useBoardArrival();
  const abs = Math.abs(toPar ?? 0);
  const shown = useHubCountUp(abs, 0, { tile, first });
  if (toPar == null) return <span className="ch-sl-par ch-num">—</span>;
  const sign = toPar === 0 ? '' : toPar < 0 ? '−' : '+';
  return (
    <span className={'ch-sl-par ch-num' + (under ? ' is-under' : '')} role="img" aria-label={formatToPar(toPar)}>
      <span aria-hidden="true">{toPar === 0 ? 'E' : `${sign}${shown}`}</span>
    </span>
  );
}

function Slip({ r, coach, tile }: { r: ChHubRound; coach: boolean; tile: number }) {
  const v: SlipView = slipView(r, coach);
  const strokes = useStrokes(r.score, tile);
  return (
    <div className="ch-sl-slip">
      <div className="ch-sl-slip__main">
        <div className="ch-sl-slip__top">
          {coach ? <HubCoin name={r.player} /> : null}
          <span className="ch-sl-slip__who">
            <b>{v.title}</b>
            {v.sub ? <span>{v.sub}</span> : null}
          </span>
          <span className="ch-sl-slip__date">{v.date}</span>
        </div>
        <div className="ch-sl-slip__hero">
          <SlipScore toPar={r.toPar} under={v.under} tile={tile} />
          {v.strokes ? (
            <span className="ch-sl-slip__strokes ch-num" role="img" aria-label={v.strokes}>
              <b aria-hidden="true">{strokes}</b>
              <span aria-hidden="true">strokes</span>
            </span>
          ) : null}
        </div>
        {v.strip ? (
          <div className="ch-sl-slip__greens">
            <GreensStrip strip={v.strip} />
            {v.greens ? <span className="ch-num">{v.greens}</span> : null}
          </div>
        ) : v.asTotal ? (
          <p className="ch-sl-slip__total">Posted as a total</p>
        ) : null}
      </div>
      <dl className="ch-sl-slip__foot">
        {v.putts !== '—' ? (
          <div>
            <dt>Putts</dt>
            <dd className="ch-num">{v.putts}</dd>
          </div>
        ) : null}
        {v.sg !== '—' ? (
          <div>
            <dt>Strokes gained</dt>
            <dd className={'ch-num' + (v.sgSign > 0 ? ' is-gain' : '')}>{v.sg}</dd>
          </div>
        ) : null}
        {v.posted !== '—' ? (
          <div>
            <dt>Posted</dt>
            <dd className="ch-num">{v.posted}</dd>
          </div>
        ) : null}
      </dl>
    </div>
  );
}

/** The strokes, counted with the score (RD-003: "the hero's score to par and strokes"). */
function useStrokes(score: number | null, tile: number): number {
  const { first } = useBoardArrival();
  return useHubCountUp(score ?? 0, 0, { tile, first });
}

export function RoundsTile({ rounds, role, covered, open }: { rounds: ChTeamHub['rounds']; role: ChTeamHub['role']; covered: boolean; open: OpenTile }) {
  const coach = role === 'coach';
  const aside = coach ? 'Team rounds' : 'My rounds';
  const post = rebuiltHref('/golf/dashboard/rounds/new', role);
  if (rounds.error) {
    return (
      <Tile index={0} tab="rounds" title="Recent rounds" aside={aside} open={open} className="is-failed">
        <TileFailed what="rounds" code="CH-10213" covered={covered} warn />
      </Tile>
    );
  }
  const [first, ...rest] = rounds.rows;
  if (!first) {
    return (
      <Tile index={0} tab="rounds" title="Recent rounds" aside={aside} open={open} className="is-empty">
        <div className="ch-sl-empty">
          <span className="ch-sl-outline ch-sl-outline--slip" aria-hidden="true" />
          <b>{coach ? 'No rounds posted yet' : 'No rounds posted yet'}</b>
          <span>{coach ? 'Rounds your players post show up here, newest first.' : 'Post a round and it shows up here.'}</span>
          {!coach && post ? (
            <Link data-ctl="CTL-P010-110" href={post} className="ch-sl-btn" data-slips-act>
              <Icon icon={Flag} size={16} />
              Post a round
            </Link>
          ) : null}
        </div>
      </Tile>
    );
  }
  const peek = rest.slice(0, 2);
  return (
    <Tile index={0} tab="rounds" title="Recent rounds" aside={aside} open={open} className="ch-sl-t-rounds">
      <div className={'ch-sl-tray' + (peek.length ? ` has-peek-${peek.length}` : '')}>
        {peek
          .slice()
          .reverse()
          .map((r, i) => {
            const v = slipView(r, coach);
            return (
              <span key={r.id} className={`ch-sl-peek is-${peek.length - i}`} aria-hidden="true">
                {coach ? <HubCoin name={r.player} /> : null}
                <b>{v.title}</b>
                <span className={'ch-num' + (v.under ? ' is-under' : '')}>{v.toPar}</span>
              </span>
            );
          })}
        <Slip r={first} coach={coach} tile={0} />
      </div>
    </Tile>
  );
}
