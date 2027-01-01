/**
 * The Strokes ledger's five pillars (docs/clubhouse/team-stats-ledger DATA-CONTRACT "LEDGER_PILLARS", OPEN-DECISIONS 1):
 * one list, so the set can change without touching layout code. Four are a strokes gained leg (an index into `LEGS` and
 * `legTotals`, against the team's Tour); Scoring is the scoring average, a score and not strokes gained.
 */
import type { ChFigure } from '../../../data/stats-team';

export type LedgerPillarId = 'tee' | 'approach' | 'short' | 'putting' | 'scoring';

/** Where a pillar's key stat comes from: a ledger field on `ChTeamStats`, or one of the page's figures by key. */
export type LedgerKeyStat =
  | { from: 'fairways'; label: string }
  | { from: 'doubles'; label: string }
  | { from: 'figure'; key: ChFigure['key']; label: string };

export interface LedgerPillar {
  id: LedgerPillarId;
  /** The pillar's name, as the widget, the ledger row and the phone list print it. */
  name: string;
  /** A strokes gained leg (its index in `LEGS`), or the scoring average. */
  kind: { type: 'sg'; leg: number } | { type: 'score' };
  /** The colour that marks it (a dot, a sparkline): identity only, never text (SPEC 5). */
  token: string;
  keyStat: LedgerKeyStat;
  /** The team detail a tap opens (OPEN-DECISIONS 6): the team game at this leg, or team scoring. */
  area: 'game' | 'scoring';
  /** What the part is made of, said while it has no figure. */
  covers: string;
}

/** Opens a part's detail. `from`: the control that did, when it isn't the part's own pillar, so focus comes back to it (`data-ch-opens`). */
export type OpenPillar = (p: LedgerPillar, from?: string) => void;

export const LEDGER_PILLARS: readonly LedgerPillar[] = [
  { id: 'tee', name: 'Off the tee', kind: { type: 'sg', leg: 0 }, token: 'var(--ch-leg-tee)', keyStat: { from: 'fairways', label: 'Fairways' }, area: 'game', covers: 'Drives on par 4s and 5s' },
  { id: 'approach', name: 'Approach', kind: { type: 'sg', leg: 1 }, token: 'var(--ch-leg-approach)', keyStat: { from: 'figure', key: 'gir', label: 'Greens' }, area: 'game', covers: 'Shots into the green, par-3 tee shots included' },
  { id: 'short', name: 'Around the green', kind: { type: 'sg', leg: 2 }, token: 'var(--ch-leg-short)', keyStat: { from: 'figure', key: 'scramble', label: 'Scrambling' }, area: 'game', covers: 'Chips, pitches and bunker shots' },
  { id: 'putting', name: 'Putting', kind: { type: 'sg', leg: 3 }, token: 'var(--ch-leg-putting)', keyStat: { from: 'figure', key: 'putts', label: 'Putts a round' }, area: 'game', covers: 'Every putt, by its length' },
  { id: 'scoring', name: 'Scoring', kind: { type: 'score' }, token: 'var(--ch-ink-500)', keyStat: { from: 'doubles', label: 'Doubles or worse' }, area: 'scoring', covers: 'The average score' },
];

/** The four strokes gained pillars, in `LEGS` order (the ledger rows and the heat table's columns). */
export const LEDGER_LEG_PILLARS = LEDGER_PILLARS.filter((p): p is LedgerPillar & { kind: { type: 'sg'; leg: number } } => p.kind.type === 'sg');
