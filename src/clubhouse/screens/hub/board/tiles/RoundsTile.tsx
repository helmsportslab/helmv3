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
import { HubFigure } from '../../next/HubFigure';
import { useBoardArrival } from '../arrival';
import { slipView, type SlipView } from '../board-model';
import { GreensStrip } from '../GreensStrip';
import { parSpread, quietPlayers } from '../../detail/model';
import { ParSpread, spreadLine } from '../../detail/ParSpread';
import { Tile, TileFailed, type OpenTile } from './Tile';

/** The score to par: the sign and E are drawn, the number counts (RD-003). The full text is its name from the first frame. */
export function SlipScore({ toPar, under, tile }: { toPar: number | null; under: boolean; tile: number }) {
  const { first } = useBoardArrival();
  if (toPar == null) return <span className="ch-sl-par ch-num">—</span>;
  const sign = toPar === 0 ? '' : toPar < 0 ? '−' : '+';
  return (
    <span className={'ch-sl-par ch-num' + (under ? ' is-under' : '')} role="img" aria-label={formatToPar(toPar)}>
      <span aria-hidden="true">
        {toPar === 0 ? 'E' : sign}
        {toPar === 0 ? null : <HubFigure value={Math.abs(toPar)} slips={{ tile, first }} />}
      </span>
    </span>
  );
}

function Slip({ r, coach, tile }: { r: ChHubRound; coach: boolean; tile: number }) {
  const v: SlipView = slipView(r, coach);
  const { first } = useBoardArrival();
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
              <b aria-hidden="true">{r.score == null ? v.strokes : <HubFigure value={r.score} slips={{ tile, first }} />}</b>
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
            <dd className={'ch-num' + (v.sgTone ? ` ${v.sgTone}` : '')}>{v.sg}</dd>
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

/** Under the slips: how the last full rounds stand against par, and for a coach how many of the team have been out. */
function RoundsRun({ rounds, pulse, coach }: { rounds: ChHubRound[]; pulse: ChTeamHub['pulse']; coach: boolean }) {
  const spread = parSpread(rounds, coach);
  const out = coach ? quietPlayers(pulse) : null;
  if (!spread && !out) return null;
  return (
    <div className="ch-hd-run">
      {spread ? (
        <>
          <p className="ch-hd-run__t">{spreadLine(spread)}</p>
          <ParSpread spread={spread} coach={coach} />
        </>
      ) : null}
      {out ? <p className="ch-hd-run__n ch-num">{`${out.active ? `${out.active} of ${out.players} players have a scoring round in the last 14 days` : 'No scoring rounds in the last 14 days'}. Practice rounds don’t count.`}</p> : null}
    </div>
  );
}

export function RoundsTile({ rounds, pulse, role, covered, open }: { rounds: ChTeamHub['rounds']; pulse?: ChTeamHub['pulse']; role: ChTeamHub['role']; covered: boolean; open: OpenTile }) {
  const coach = role === 'coach';
  const aside = coach ? 'Team rounds' : 'My rounds';
  const post = rebuiltHref('/golf/dashboard/rounds/new', role);
  if (rounds.error) {
    return (
      <Tile index={0} tab="rounds" icon={Flag} title="Recent rounds" aside={aside} open={open} className="is-failed">
        <TileFailed what="rounds" code="CH-10213" covered={covered} warn />
      </Tile>
    );
  }
  const [first, ...rest] = rounds.rows;
  if (!first) {
    return (
      <Tile index={0} tab="rounds" icon={Flag} title="Recent rounds" aside={aside} open={open} className="is-empty">
        <div className="ch-sl-empty">
          <span className="ch-sl-outline ch-sl-outline--slip" aria-hidden="true" />
          <b>{coach ? 'No rounds posted yet' : 'No rounds posted yet'}</b>
          <span>{coach ? 'Rounds your players post show up here, newest first.' : 'Post a round and it shows up here.'}</span>
          {!coach && post ? (
            <Link data-ctl="CTL-P010-112" href={post} className="ch-sl-btn" data-slips-act>
              <Icon icon={Flag} size={16} />
              Post a round
            </Link>
          ) : null}
        </div>
      </Tile>
    );
  }
  const peek = rest.slice(0, 2);
  if (coach) {
    return (
      <Tile index={0} tab="rounds" icon={Flag} title="Recent rounds" aside={aside} open={open} className="ch-sl-t-rounds ch-br-frame">
        <div className="ch-sl-scorecard">
          <Slip r={first} coach tile={0} />
          {peek.map((r) => {
            const v = slipView(r, true);
            return (
              <details key={r.id} className="ch-sl-peek ch-sl-previous">
                <summary data-ctl="CTL-P010-130">
                  <b>{v.title}</b>
                  <span>{v.date}</span>
                  <span className="ch-num">{v.toPar}</span>
                </summary>
                <Slip r={r} coach tile={0} />
              </details>
            );
          })}
        </div>
        <RoundsRun rounds={rounds.rows} pulse={pulse} coach />
      </Tile>
    );
  }
  return (
    <Tile index={0} tab="rounds" icon={Flag} title="Recent rounds" aside={aside} open={open} className="ch-sl-t-rounds ch-br-frame">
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
      <RoundsRun rounds={rounds.rows} pulse={pulse} coach={false} />
    </Tile>
  );
}
