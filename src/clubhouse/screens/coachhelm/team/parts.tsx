'use client';

import { ChevronRight, Target, TriangleAlert } from 'lucide-react';
import { createContext, useContext, type ReactNode } from 'react';
import { Avatar } from '../../../ui/Avatar';
import { Button } from '../../../ui/Button';
import { Icon } from '../../../ui/Icon';
import { Badge } from '../../../ui/Badge';
import { formatFixed } from '../../../lib/format';
import { gapOf } from '../gap-marks';
import type { ChInsight } from '../../../data/coachhelm-shape';
import type { ChReadWorth, ChTeamPlayer } from '../../../data/coachhelm-team-shape';

/**
 * Each drawn read's worth, from the board's themes part: the cascade's figure, the one the Read page and the Player file print.
 * `pending` while that part is still arriving: a row then holds the chip's place, so nothing moves when the figure lands.
 */
export const ReadWorthContext = createContext<{ byRead: Readonly<Record<string, ChReadWorth>> | null; pending: boolean }>({ byRead: null, pending: false });

export function Coin({ player, small = false }: { player: Pick<ChTeamPlayer, 'id' | 'name' | 'early'>; small?: boolean }) {
  return small ? <Avatar name={player.name} id={player.id} size="xs" dim={!!player.early} /> : <Avatar name={player.name} id={player.id} size="sm" dim={!!player.early} />;
}

/**
 * A read's title beside its player's coin or name, without that player's name in front: the row said "Dylan: " before every title,
 * and reads stored by the old generator carry it in the title too ("Dylan: 50–125 yd approach: …"), so a row read "Dylan: Dylan: …"
 * (W12's prefix, staging 11 Nov). Only a leading "First: " or "First Last: " goes; a name inside the sentence stays.
 */
export function readTitle(player: Pick<ChTeamPlayer, 'first' | 'name'>, title: string): string {
  for (const who of [player.name, player.first]) {
    if (who && title.startsWith(`${who}: `)) return title.slice(who.length + 2).trimStart() || title;
  }
  return title;
}

export function Chevron() {
  return <Icon icon={ChevronRight} size={16} className="chev" />;
}

/** A read's figures, when the teammates' or the Tour's is on file to set beside the player's own. */
function gaugeOf(read: ChInsight, first: string) {
  const gap = gapOf(read, first);
  const you = gap.marks[0];
  const team = gap.marks.find((m) => m.label === 'Team');
  const tour = gap.marks.find((m) => m.label === 'Tour');
  return you && (team || tour) ? { gap, you, team, tour, to: (tour ?? team)! } : null;
}

/** What a read counts in ("ft avg", "per round"), from its figure without its aside in brackets: reads in one unit share one ruler. */
const unitOf = (read: ChInsight) => read.value.replace(/\([^)]*\)/g, '').replace(/[\d.,+\u2212-]/g, '').trim();

/** The unit said once on a line, after the player's own figure, when that is the figure the read states and the scale prints it bare. */
function unitWords(read: ChInsight, figure: string): string {
  const num = (t: string) => parseFloat(t.replace('\u2212', '-'));
  const word = unitOf(read).match(/^(ft|yds?|per \w+)\b/)?.[1];
  return word && /^[\d.,+\u2212-]+$/.test(figure) && Math.abs(num(read.value) - num(figure)) < 0.1 ? ` ${word}` : '';
}

/** One unit's ruler: its furthest figure, and whether any figure on it is below zero. */
export type ReadRuler = { top: number; below: boolean };

/** One ruler a unit for a list of reads, so two lines one under the other can be compared as the bars beside them can. */
export function readRulers(rows: ReadonlyArray<{ player: Pick<ChTeamPlayer, 'first'>; read: ChInsight }>): ReadonlyMap<string, ReadRuler> {
  const tops = new Map<string, ReadRuler>();
  for (const { player, read } of rows) {
    const g = gaugeOf(read, player.first);
    if (!g || g.gap.percent) continue;
    const values = g.gap.marks.map((m) => m.value);
    const so = tops.get(unitOf(read));
    tops.set(unitOf(read), { top: Math.max(so?.top ?? 0, ...values.map(Math.abs)), below: !!so?.below || values.some((v) => v < 0) });
  }
  return tops;
}

/** Whether any of these reads draws its line, so the list says which way is better once. */
export const anyGauge = (rows: ReadonlyArray<{ player: Pick<ChTeamPlayer, 'first'>; read: ChInsight }>) => rows.some(({ player, read }) => gaugeOf(read, player.first) != null);

/**
 * A read's figure between the teammates' and the Tour's, better to the right: the same figures its own sheet draws (`gapOf`). The team
 * figure leaves the player out (the team pool), so it is the teammates', not the whole team's average on the bars beside it.
 */
function ReadLine({ read, first, rulers }: { read: ChInsight; first: string; rulers?: ReadonlyMap<string, ReadRuler> }) {
  const g = gaugeOf(read, first);
  if (!g) return null;
  const { gap, you, team, tour, to } = g;
  const values = gap.marks.map((m) => m.value);
  const ruler = rulers?.get(unitOf(read)) ?? { top: Math.max(...values.map(Math.abs)), below: values.some((v) => v < 0) };
  const top = gap.percent ? 100 : ruler.top * 1.08 || 1;
  const low = !gap.percent && ruler.below ? -top : 0;
  const at = (v: number) => {
    const share = ((Math.min(top, Math.max(low, v)) - low) / (top - low)) * 100;
    return gap.higherBetter ? share : 100 - share;
  };
  const left = (v: number) => ({ left: `${formatFixed(at(v), 2)}%` });
  const ahead = at(you.value) >= at(to.value);
  return (
    <span className="rg">
      <span className="rg__l" aria-hidden="true">
        <i className={'rg__run' + (ahead ? ' is-ahead' : '')} style={{ left: `${formatFixed(Math.min(at(you.value), at(to.value)), 2)}%`, width: `${formatFixed(Math.abs(at(you.value) - at(to.value)), 2)}%` }} />
        <i className="rg__you" style={left(you.value)} />
        {team && <i className="rg__team" style={left(team.value)} />}
        {tour && <i className="rg__tour" style={left(tour.value)} />}
      </span>
      <span className="rg__w ch-num">
        <span>
          <i className="rg__ky" aria-hidden="true" />
          {first} {you.figure}
          {unitWords(read, you.figure)}
        </span>{' '}
        {team && (
          <span>
            <i className="rg__kt" aria-hidden="true" />
            Teammates {team.figure}
          </span>
        )}{' '}
        {tour && (
          <span>
            <i className="tourkey" aria-hidden="true" />
            Tour {tour.figure}
          </span>
        )}
      </span>
    </span>
  );
}

/** One read row, on a spot or on Course: size chip only with an estimate; the read's own sample; sureness in the app's words (AC-SPOT-07, 12, 13). */
export function ReadRow({ player, read, onOpen, drill = false, rulers }: { /** The list's rulers (`readRulers`); alone, a read takes its own. */ rulers?: ReadonlyMap<string, ReadRuler>; player: ChTeamPlayer; read: ChInsight; onOpen: (id: string) => void; /** On a spot: the read's figure against the team and Tour, and its drill when it has one. */ drill?: boolean }) {
  const word = read.evidence.read?.word;
  const { byRead, pending } = useContext(ReadWorthContext);
  const worth = byRead?.[read.id] ?? null;
  return (
    <button data-ctl="CTL-P013-271" type="button" className="rd tapp" data-ch-press-scale=".97" onClick={() => onOpen(read.id)}>
      <Coin player={player} />
      <span>
        {/* The coin says whose read it is; the name is said for a screen reader only, since the coin is hidden from it. */}
        <b className="ch-num">
          <span className="ch-sr-only">{player.first}: </span>
          {readTitle(player, read.title)}
        </b>
        <span className="ev">
          {read.evidence.sample && <span>{read.evidence.sample}</span>}
          {word && <Badge tone={word === 'Solid read' ? 'positive' : 'neutral'}>{word}</Badge>}
          {read.stale && <Badge>Out of date</Badge>}
          {/* Last in the line, and its place held while it is on its way, so the words before it never move when it lands. */}
          {worth ? (
            <Badge tone="warning">{worth.strokes} a round</Badge>
          ) : (
            pending && (
              <span className="ev__hold" aria-hidden="true">
                <Badge tone="warning">0.0 a round</Badge>
              </span>
            )
          )}
        </span>
        {drill && <ReadLine read={read} first={player.first} rulers={rulers} />}
        {drill && read.week?.title && (
          <span className="nx">
            <Icon icon={Target} size={14} />
            <span>
              Drill: {read.week.title}
              {read.week.meta ? ` · ${read.week.meta.split(' · ')[0]}` : ''}
            </span>
          </span>
        )}
      </span>
      <Chevron />
    </button>
  );
}

/** One notice for every part of the board, with its icon tile (TEAM-29). */
export function Notice({ title, body, onRetry }: { title: ReactNode; body?: ReactNode; onRetry?: () => void }) {
  return (
    <div className="notice">
      <span className="ni">
        <Icon icon={TriangleAlert} size={18} />
      </span>
      <div>
        <b>{title}</b>
        {body && <span>{body}</span>}
        {onRetry && (
          <Button data-ctl="CTL-P013-272" variant="ghost" size="sm" onClick={onRetry}>
            Try again
          </Button>
        )}
      </div>
    </div>
  );
}
