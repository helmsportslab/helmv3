'use client';

import { ArrowRight, ChartColumn, MessageSquare } from 'lucide-react';
import type { ChCoachHome, ChLatestRound } from '../../data/home';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { Abbr } from '../../ui/Abbr';
import { NoData } from '../../ui/NoData';
import { coachHelmPlayerHref, type ChPlayerPeek } from '../../ui/PlayerPeek';
import { changeInk, formatSigned, formatToPar } from '../../lib/format';
import { rebuiltHref } from '../../shell/nav';
import { leaderPeek } from './Leaderboard';
import { noCardNote } from './latest-round-model';
import { roundHref } from './player-links';

/** The player peek for a latest round's row: the board's row when the player has one, else what the round says. */
export function roundPeek(r: ChLatestRound, rows: ChCoachHome['leaderboard']['rows'] | null, rounds: ChLatestRound[]): ChPlayerPeek {
  const row = rows?.find((p) => p.playerId === r.playerId);
  if (row) return leaderPeek(row, rounds);
  return { id: r.playerId, name: r.playerName, lastRound: { score: r.score, toPar: r.toPar, label: r.meta.split(' · ').slice(0, 2).join(' · ') } };
}

/** A latest round's card (board 05): the figures, then Out and In; Message and the player's stats. */
/** The sheet's scorecard (06 12): holes, par and score for each nine, marks on the score by its distance from par. */
function CrhScorecard({ holes }: { holes: NonNullable<ChLatestRound['holes']> }) {
  const nines = [
    { label: 'Out', list: holes.filter((h) => h.n <= 9) },
    { label: 'In', list: holes.filter((h) => h.n > 9) },
  ].filter((n) => n.list.length > 0);
  const total = (list: typeof holes, of: (h: (typeof holes)[number]) => number | null | undefined) => list.reduce((sum, h) => sum + (of(h) ?? 0), 0);
  const mark = (score: number | null | undefined, par: number | null | undefined) => {
    if (score == null || par == null) return '';
    const d = score - par;
    return d <= -1 ? ' is-birdie' : d === 1 ? ' is-bogey' : d >= 2 ? ' is-double' : '';
  };
  return (
    <div className="ch-hm-card">
      {nines.map((nine) => (
        <div className="ch-hm-card__g" role="table" aria-label={nine.label === 'Out' ? 'Front nine' : 'Back nine'} key={nine.label}>
          <div className="ch-hm-card__r is-holes" role="row">
            <span role="columnheader">Hole</span>
            {nine.list.map((h) => (
              <span role="columnheader" key={h.n}>
                {h.n}
              </span>
            ))}
            <span role="columnheader">{nine.label}</span>
          </div>
          <div className="ch-hm-card__r" role="row">
            <b role="rowheader">Par</b>
            {nine.list.map((h) => (
              <span role="cell" key={h.n}>
                {h.par ?? <NoData />}
              </span>
            ))}
            <b role="cell">{total(nine.list, (h) => h.par)}</b>
          </div>
          <div className="ch-hm-card__r" role="row">
            <b role="rowheader">Score</b>
            {nine.list.map((h) => (
              <span role="cell" key={h.n} className={'ch-hm-card__s' + mark(h.score, h.par)}>
                {h.score ?? <NoData />}
              </span>
            ))}
            <b role="cell">{total(nine.list, (h) => h.score)}</b>
          </div>
        </div>
      ))}
    </div>
  );
}

/** The round hole by hole as one bar: how many birdies, pars, bogeys and worse, each named with its count. */
export function roundMix(holes: NonNullable<ChLatestRound['holes']>): Array<{ key: 'birdie' | 'par' | 'bogey' | 'double'; n: number; text: string }> {
  const count = { birdie: 0, par: 0, bogey: 0, double: 0 };
  for (const h of holes) {
    if (h.score == null || h.par == null) continue;
    const d = h.score - h.par;
    count[d < 0 ? 'birdie' : d === 0 ? 'par' : d === 1 ? 'bogey' : 'double'] += 1;
  }
  const words = { birdie: ['birdie or better', 'birdies or better'], par: ['par', 'pars'], bogey: ['bogey', 'bogeys'], double: ['double or worse', 'doubles or worse'] } as const;
  return (['birdie', 'par', 'bogey', 'double'] as const).filter((k) => count[k] > 0).map((k) => ({ key: k, n: count[k], text: `${count[k]} ${words[k][count[k] === 1 ? 0 : 1]}` }));
}

function RoundMix({ holes }: { holes: NonNullable<ChLatestRound['holes']> }) {
  const mix = roundMix(holes);
  if (!mix.length) return null;
  return (
    <div className="ch-hm-mix">
      <span className="ch-hm-mix__bar" aria-hidden="true">
        {mix.map((m) => (
          <i key={m.key} className={`is-${m.key}`} style={{ flexGrow: m.n }} />
        ))}
      </span>
      <ul>
        {mix.map((m) => (
          <li key={m.key} className="ch-num">
            <i className={`is-${m.key}`} aria-hidden="true" />
            {m.text}
          </li>
        ))}
      </ul>
    </div>
  );
}

export function RoundSheet({ round, holesError, onClose }: { round: ChLatestRound | null; holesError: boolean; onClose: () => void }) {
  const message = round ? rebuiltHref(`/golf/dashboard/messages?player=${round.playerId}`) : null;
  const recap = round ? roundHref(round.id, 'coach') : null;
  const stats = round ? rebuiltHref(`/golf/dashboard/stats?player=${round.playerId}`) : null;
  // The player peek's CoachHelm action, after Player stats (spec B §3).
  const helm = round ? coachHelmPlayerHref(round.playerId) : null;
  return (
    <Modal
      open={!!round}
      onClose={onClose}
      detent={0.74}
      title={round?.playerName ?? ''}
      description={round?.meta}
      footer={
        (message || recap || stats || helm) && (
          <>
            {message && (
              <Button data-ctl="CTL-P002-038" leftIcon={MessageSquare} href={message}>
                Message
              </Button>
            )}
            {/* The board's "Round recap": the round's own review; the player's stats when it isn't rebuilt. */}
            {recap ? (
              <Button data-ctl="CTL-P002-039" variant="primary" rightIcon={ArrowRight} href={recap} ahead>
                Round recap
              </Button>
            ) : (
              stats && (
                <Button data-ctl="CTL-P002-040" variant="primary" leftIcon={ChartColumn} href={stats}>
                  Player stats
                </Button>
              )
            )}
          </>
        )
      }
    >
      {round && (
        <div className={'ch-hm-sheet' + ' is-crh'}>
          <dl className="ch-hm-strip ch-well-soft">
            <div>
              <dt>Score</dt>
              <dd className="ch-num">
                {round.score} <span className={(round.toPar ?? 0) < 0 ? 'is-under' : undefined}>{formatToPar(round.toPar)}</span>
              </dd>
            </div>
            <div>
              <dt><Abbr k="GIR" /></dt>
              <dd className="ch-num">{round.gir ?? <NoData />}</dd>
            </div>
            <div>
              <dt>Putts</dt>
              <dd className="ch-num">{round.putts ?? <NoData />}</dd>
            </div>
            <div>
              <dt><Abbr k="SG" /></dt>
              <dd className={'ch-num' + (round.sg != null ? ` ${changeInk(round.sg)}` : '')}>{round.sg != null ? formatSigned(round.sg) : <NoData />}</dd>
            </div>
          </dl>
          {holesError ? (
            <p className="ch-hm-muted" data-ch-code="CH-2203">
              Hole-by-hole scores didn’t load for this round. The total is right.
            </p>
          ) : round.holes ? (
            <>
              <RoundMix holes={round.holes} />
              <CrhScorecard holes={round.holes} />
            </>
          ) : (
            <p className="ch-hm-muted" data-ch-code="CH-2303">
              {noCardNote(round, recap ? 'Open the round recap' : null)}
            </p>
          )}
        </div>
      )}
    </Modal>
  );
}
