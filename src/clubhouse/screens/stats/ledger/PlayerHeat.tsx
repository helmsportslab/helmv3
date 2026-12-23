'use client';

import type { CSSProperties, KeyboardEvent } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatSigned } from '../../../lib/format';
import { TERMS } from '../../../lib/glossary';
import { plural, pluralWord } from '../../../lib/plural';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { LinkPending } from '../../../shell/LinkPending';
import { teamPlayerHref } from '../links';
import { LEDGER_LEG_PILLARS } from './ledger-pillars';
import { changeChip, figureOf, heatMax, heatMix, heatRows, isEarlyRead, partsSentence, playedWeeks, sgTone, weakestPart } from './ledger-model';
import { LedgerChip, LedgerSpark } from './LedgerParts';

const WEEKS = 8;
const HEADS = ['Tee', 'Approach', TERMS.shortGame.short, 'Putting'] as const;

/** Arrow keys move between the rows' links, as the player list does (changes/2026-10-24-player-list-arrow-keys.md). */
function arrowRows(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const links = [...(e.currentTarget.closest('.ch-stl-card') ?? document).querySelectorAll<HTMLAnchorElement>('a[data-ch-ledger-player]')];
  const at = links.indexOf(document.activeElement as HTMLAnchorElement);
  if (at < 0) return;
  const next = links[at + (e.key === 'ArrowDown' ? 1 : -1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

function Cell({ v, max }: { v: number | null; max: number }) {
  const tone = sgTone(v);
  return (
    <td className={tone === 'flat' ? 'ch-stl-heat__c' : `ch-stl-heat__c is-heat-${tone}`} style={{ '--ch-stl-mix': `${heatMix(v, max)}%`, '--ch-stl-mix-dark': `${heatMix(v, max, true)}%` } as CSSProperties}>
      <span className="ch-num">{formatSigned(v)}</span>
    </td>
  );
}

/**
 * "Every player, every part of the game" (SPEC 3, Heat table): a real table, team first, each player's strokes gained a round in
 * each leg against the Tour, shaded by size (loss or gain fill, text always ink), then total, the last eight weeks played, the change and
 * the scoring average. A row opens that player's stats. A player with no strokes gained yet is an early read, last, on one line.
 */
export function PlayerHeat({ data }: { data: ChTeamStats }) {
  const max = heatMax(data.grid);
  const rows = heatRows(data.grid);
  const ranked = rows.filter((r) => !isEarlyRead(r));
  const sgFig = figureOf(data, 'sg');
  const teamChip = changeChip(sgFig);
  const scoring = figureOf(data, 'score');
  const series = new Map(data.players.map((p) => [p.id, playedWeeks(p.sg, data.weekStarts, WEEKS)]));
  const teamWeeks = playedWeeks(data.team.sg, data.weekStarts, WEEKS, data.sgWeekRounds);
  return (
    <section className="ch-stl-card ch-stl-heat" data-ch-ledger-card="" aria-labelledby="ch-stl-heat-t">
      <div className="ch-stl-heat__head">
        <div>
          <h2 id="ch-stl-heat-t" className="ch-stl-title">
            Every player, every part of the game
          </h2>
          <p className="ch-stl-sub">Strokes gained a round vs the Tour</p>
        </div>
        <span className="ch-stl-legend" aria-hidden="true">
          <span className="is-heat-loss" />
          Loses
          <span className="is-heat-gain" />
          Gains
        </span>
      </div>
      <div className="ch-stl-heat__scroll">
        <table className="ch-stl-heat__t ch-num">
          <thead>
            <tr>
              <th scope="col">Player</th>
              {HEADS.map((h, i) => (
                <th key={h} scope="col" className={data.biggestGap === LEDGER_LEG_PILLARS[i]!.kind.leg ? 'is-loss' : undefined}>
                  {h}
                </th>
              ))}
              <th scope="col">Total</th>
              <th scope="col">Last {WEEKS} weeks played</th>
              <th scope="col">Change</th>
              <th scope="col">{TERMS.avg.short}</th>
              <th scope="col">
                <span className="ch-sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="is-team" data-ch-ledger-heat-row="0">
              <th scope="row">
                <span className="ch-stl-heat__who">
                  <b>Team</b>
                  <span>{plural(ranked.length, 'player')}</span>
                </span>
              </th>
              {LEDGER_LEG_PILLARS.map((p) => (
                <Cell key={p.id} v={data.legTotals[p.kind.leg] ?? null} max={max} />
              ))}
              <td className={`ch-num ch-stl-heat__tot is-${sgTone(data.team.sgMean)}`}>{formatSigned(data.team.sgMean)}</td>
              <td>
                <LedgerSpark values={teamWeeks.values} thin={teamWeeks.thin} token="var(--ch-chart-line)" zero />
              </td>
              <td>{teamChip ? <LedgerChip chip={teamChip} short /> : null}</td>
              <td className="ch-num">{formatFixed(scoring?.value ?? null)}</td>
              <td />
            </tr>
            {rows.map((r, idx) => {
              const href = teamPlayerHref(r.id, data.filter);
              if (isEarlyRead(r))
                return (
                  <tr key={r.id} className="is-early" data-ch-ledger-heat-row={idx + 1}>
                    <td colSpan={10}>
                      <Link data-ctl="CTL-P004-039" href={href} className="ch-stl-heat__early" data-ch-ledger-player="" onKeyDown={arrowRows}>
                        {r.name} · Early read · {r.sgRounds ?? 0} of {r.rounds} {pluralWord(r.rounds, 'round')} with shots
                        <LinkPending />
                      </Link>
                    </td>
                  </tr>
                );
              const chip = r.change == null ? null : changeChip({ delta: r.change, se: r.changeSe ?? null, lowerIsBetter: false, digits: 1, context: 'vs their earlier rounds' });
              return (
                <tr key={r.id} data-ch-ledger-heat-row={idx + 1}>
                  <th scope="row">
                    <Link data-ctl="CTL-P004-040" href={href} className="ch-stl-heat__who" data-ch-ledger-player="" onKeyDown={arrowRows} aria-label={`${r.name} ${plural(r.rounds, 'round')}, ${formatSigned(r.total)} a round vs the Tour. Open their stats`}>
                      <Avatar name={r.name} id={r.id} size="sm" />
                      <span>
                        <b>{r.name}</b>{' '}
                        <span>
                          {plural(r.rounds, 'round')}
                        </span>
                      </span>
                      <LinkPending />
                    </Link>
                  </th>
                  {r.legs.map((v, i) => (
                    <Cell key={i} v={v} max={max} />
                  ))}
                  <td className={`ch-num ch-stl-heat__tot is-${sgTone(r.total)}`}>{formatSigned(r.total)}</td>
                  <td>
                    <LedgerSpark values={series.get(r.id)?.values ?? []} token="var(--ch-chart-line)" zero />
                  </td>
                  <td>{chip ? <LedgerChip chip={chip} short /> : null}</td>
                  <td className="ch-num">{formatFixed(r.avg)}</td>
                  <td aria-hidden="true">
                    <Icon icon={ChevronRight} size={16} />
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

/** The phone's Players list (SPEC 2.5): a row per player, their weakest part in words, four heat swatches and the total; early
 * reads last. The link is named by its own words, with the four parts after them, since the swatches' colours say nothing aloud. */
export function PlayerList({ data }: { data: ChTeamStats }) {
  const max = heatMax(data.grid);
  const rows = heatRows(data.grid);
  return (
    <section className="ch-stl-card ch-stl-plist" data-ch-ledger-card="" aria-label="Players">
      <ul>
        {rows.map((r) => {
          const early = isEarlyRead(r);
          const weakest = early ? null : weakestPart(r.legs);
          return (
            <li key={r.id}>
              <Link data-ctl="CTL-P004-041"
                href={teamPlayerHref(r.id, data.filter)}
                className={'ch-stl-plist__row' + (early ? ' is-early' : '')}
                data-ch-ledger-player=""
                onKeyDown={arrowRows}
              >
                <Avatar name={r.name} id={r.id} size="sm" />
                <span className="ch-stl-plist__id">
                  <b>{r.name}</b>{' '}
                  <span>{early ? `Early read · ${r.sgRounds ?? 0} of ${r.rounds} with shots` : `${plural(r.rounds, 'round')} · ${formatFixed(r.avg)} avg`}</span>{' '}
                  {weakest && <span>Weakest: {weakest}</span>}
                </span>
                {!early && (
                  <span className="ch-stl-plist__sw" aria-hidden="true">
                    {r.legs.map((v, i) => (
                      <span key={i} className={sgTone(v) === 'flat' ? undefined : `is-heat-${sgTone(v)}`} style={{ '--ch-stl-mix': `${heatMix(v, max)}%`, '--ch-stl-mix-dark': `${heatMix(v, max, true)}%` } as CSSProperties} />
                    ))}
                  </span>
                )}
                {!early && (
                  <>
                    {' '}
                    <span className={`ch-stl-plist__v ch-num is-${sgTone(r.total)}`}>{formatSigned(r.total)}</span>
                    <span className="ch-sr-only"> a round vs the Tour. {partsSentence(r.legs)}</span>
                  </>
                )}
                <LinkPending />
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
