'use client';

import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { ChTeamStats } from '../../../data/stats-team';
import { formatFixed, formatSigned, printedDelta } from '../../../lib/format';
import { TERMS } from '../../../lib/glossary';
import { plural, pluralWord } from '../../../lib/plural';
import { Avatar } from '../../../ui/Avatar';
import { Icon } from '../../../ui/Icon';
import { LinkPending } from '../../../shell/LinkPending';
import { teamPlayerHref } from '../links';
import { LEDGER_LEG_PILLARS } from './ledger-pillars';
import { changeChip, figureOf, heatBest, heatMax, heatMix, heatRows, isEarlyRead, noParts, sgTone } from './ledger-model';
import { LedgerChip, LedgerSpark } from './LedgerParts';
import { PlayerScoring } from './PlayerScoring';

const WEEKS = 8;
const HEADS = ['Tee', 'Approach', TERMS.shortGame.short, 'Putting'] as const;

/** Arrow keys move between the rows' links, as the player list does (changes/2026-10-24-player-list-arrow-keys.md). */
export function arrowRows(e: KeyboardEvent<HTMLElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  const links = [...(e.currentTarget.closest('.ch-stl-card') ?? document).querySelectorAll<HTMLAnchorElement>('a[data-ch-ledger-player]')];
  const at = links.indexOf(document.activeElement as HTMLAnchorElement);
  if (at < 0) return;
  const next = links[at + (e.key === 'ArrowDown' ? 1 : -1)];
  if (!next) return;
  e.preventDefault();
  next.focus();
}

/** A click anywhere on a player's row follows the row's own link, so its arrow keeps its word; the link stays the one tab stop. */
function openRow(e: MouseEvent<HTMLTableRowElement>) {
  if ((e.target as Element).closest('a')) return;
  // Dragging across the row to copy its figures is not a click on it.
  if (window.getSelection()?.toString()) return;
  // Where it landed and its keys go with it: lib/nav-once.ts tells a double tap by the place.
  const link = e.currentTarget.querySelector<HTMLAnchorElement>('a[data-ch-ledger-player]');
  link?.dispatchEvent(new window.MouseEvent('click', { bubbles: true, cancelable: true, detail: e.detail, clientX: e.clientX, clientY: e.clientY, metaKey: e.metaKey, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, altKey: e.altKey }));
}

function Cell({ v, max, best = false }: { v: number | null; max: number; /** The most gained on the team in this part. */ best?: boolean }) {
  const tone = sgTone(v);
  return (
    <td className={['ch-stl-heat__c', tone !== 'flat' && `is-heat-${tone}`, best && 'is-best'].filter(Boolean).join(' ')} style={{ '--ch-stl-mix': `${heatMix(v, max)}%`, '--ch-stl-mix-dark': `${heatMix(v, max, true)}%` } as CSSProperties}>
      <span className="ch-num">{formatSigned(v)}</span>
      {best && <span className="ch-sr-only"> best on the team</span>}
    </td>
  );
}

/**
 * "Every player, every part of the game" (SPEC 3, Heat table): a real table, team first, each player's strokes gained a round in
 * each leg against the Tour, shaded by size (loss or gain fill, text always ink), then total, the last eight weeks, the change and
 * the scoring average. A row opens that player's stats. A player with no strokes gained yet is an early read, last, on one line.
 */
export function PlayerHeat({ data }: { data: ChTeamStats }) {
  return noParts(data) ? <PlayerScoring data={data} /> : <HeatTable data={data} />;
}

function HeatTable({ data }: { data: ChTeamStats }) {
  const max = heatMax(data.grid);
  const top = heatBest(data.grid);
  const rows = heatRows(data.grid);
  const ranked = rows.filter((r) => !isEarlyRead(r));
  const sgFig = figureOf(data, 'sg');
  const teamChip = changeChip(sgFig);
  const scoring = figureOf(data, 'score');
  const series = new Map(data.players.map((p) => [p.id, p.sg.slice(-WEEKS)]));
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
          {top.some((v) => v != null) && (
            <>
              <span className="is-best" />
              Best on the team
            </>
          )}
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
              <th scope="col">Last {WEEKS} weeks</th>
              <th scope="col">Change</th>
              <th scope="col">{TERMS.avg.short}</th>
              <th scope="col">
                <span className="ch-sr-only">Open</span>
              </th>
            </tr>
          </thead>
          <tbody>
            <tr className="is-team">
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
                <LedgerSpark values={data.team.sg.slice(-WEEKS)} token="var(--ch-chart-line)" zero />
              </td>
              <td>{teamChip ? <LedgerChip chip={teamChip} short /> : null}</td>
              <td className="ch-num">{formatFixed(scoring?.value ?? null)}</td>
              <td />
            </tr>
            {rows.map((r) => {
              const href = teamPlayerHref(r.id, data.filter);
              if (isEarlyRead(r))
                return (
                  <tr key={r.id} className="is-early">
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
                // The row’s own link is the control, for keys and screen readers; this only widens where a mouse can press it
                <tr data-ctl="CTL-P004-042" key={r.id} data-ch-ledger-open="" onClick={openRow}>
                  <th scope="row">
                    <Link data-ctl="CTL-P004-040" href={href} className="ch-stl-heat__who" data-ch-ledger-player="" onKeyDown={arrowRows} aria-label={`${r.name}: ${formatSigned(r.total)} a round vs the Tour. Open their stats`}>
                      <Avatar name={r.name} id={r.id} size="sm" />
                      <span>
                        <b>{r.name}</b>
                        <span>
                          {plural(r.rounds, 'round')}
                        </span>
                      </span>
                      <LinkPending />
                    </Link>
                  </th>
                  {r.legs.map((v, i) => (
                    <Cell key={i} v={v} max={max} best={v != null && printedDelta(v, 1) === top[i]} />
                  ))}
                  <td className={`ch-num ch-stl-heat__tot is-${sgTone(r.total)}`}>{formatSigned(r.total)}</td>
                  <td>
                    <LedgerSpark values={series.get(r.id) ?? []} token="var(--ch-chart-line)" zero />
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

/** The phone's Players list (SPEC 2.5): a row per player with the total, and its four parts under it as signed figures on their shade, in the head's columns; early reads last. */
export function PlayerList({ data }: { data: ChTeamStats }) {
  return noParts(data) ? <PlayerScoring data={data} phone /> : <LegList data={data} />;
}

function LegList({ data }: { data: ChTeamStats }) {
  const max = heatMax(data.grid);
  const top = heatBest(data.grid);
  const rows = heatRows(data.grid);
  return (
    <section className="ch-stl-card ch-stl-plist" data-ch-ledger-card="" aria-label="Players">
      <div className="ch-stl-plist__legs is-head" aria-hidden="true">
        {HEADS.map((h, i) => (
          <span key={h} className={data.biggestGap === LEDGER_LEG_PILLARS[i]!.kind.leg ? 'is-loss' : undefined}>
            {h}
          </span>
        ))}
      </div>
      <ul>
        {rows.map((r) => {
          const early = isEarlyRead(r);
          return (
            <li key={r.id}>
              <Link data-ctl="CTL-P004-041"
                href={teamPlayerHref(r.id, data.filter)}
                className={'ch-stl-plist__row' + (early ? ' is-early' : ' is-parts')}
                data-ch-ledger-player=""
                onKeyDown={arrowRows}
                aria-label={early ? `${r.name}, early read. Open their stats` : `${r.name}: ${formatSigned(r.total)} a round vs the Tour. ${r.legs.map((v, i) => `${HEADS[i]} ${v == null ? 'not measured' : formatSigned(v)}`).join(', ')}. Open their stats`}
              >
                <Avatar name={r.name} id={r.id} size="sm" />
                <span className="ch-stl-plist__id" aria-hidden="true">
                  <b>{r.name}</b>
                  <span>{early ? `Early read · ${r.sgRounds ?? 0} of ${r.rounds} with shots` : `${plural(r.rounds, 'round')} · ${formatFixed(r.avg)} avg`}</span>
                </span>
                <span className={`ch-stl-plist__v ch-num is-${sgTone(r.total)}`} aria-hidden="true">
                  {early ? '' : formatSigned(r.total)}
                </span>
                {!early && (
                  <span className="ch-stl-plist__legs" aria-hidden="true">
                    {r.legs.map((v, i) => (
                      <span key={i} className={['ch-stl-plist__leg ch-num', sgTone(v) !== 'flat' && `is-heat-${sgTone(v)}`, v != null && printedDelta(v, 1) === top[i] && 'is-best'].filter(Boolean).join(' ')} style={{ '--ch-stl-mix': `${heatMix(v, max)}%`, '--ch-stl-mix-dark': `${heatMix(v, max, true)}%` } as CSSProperties}>
                        {formatSigned(v)}
                      </span>
                    ))}
                  </span>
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
