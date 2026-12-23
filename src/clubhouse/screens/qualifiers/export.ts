import { chCsvName, csvRound, type ChCsvFile, type ChCsvValue } from '../../lib/csv';
import { ENTRY_OUT_LABEL } from '@/lib/golf/qualifier-adjustments';
import { SAVED_LABEL, STATE_LABEL, type ChQBoard, type ChQRow } from './model';

/**
 * Launch readiness F-02: a qualifier's standings as one spreadsheet, in the board's order (`buildBoard`, the rule the page
 * states). One row a player: place ("T3" for a tie), name, class, each round's gross score, total, to par, the rounds in,
 * the 18-hole average, and where they stand (Qualifying, Bubble, Selected, Coach’s pick, Tied at the line, Missed a round).
 * Entrants with no round in follow, with no place, then those out of the field (WD, DQ, left the team). When the qualifier
 * counts each player's best N, the rounds dropped are named in their own column (qualifiers audit 2026-12-02, P3 14).
 */
export function standingsCsv(input: {
  name: string;
  board: Pick<ChQBoard, 'rows' | 'unscored' | 'out'>;
  numRounds: number;
  /** The day it is exported, for the file name. */ day: string;
}): ChCsvFile {
  const rounds = Math.max(input.numRounds, ...input.board.rows.flatMap((r) => r.rounds.map((x) => x.number)), 1);
  const anyDropped = [...input.board.rows, ...(input.board.out ?? [])].some((r) => r.dropped?.length);
  const head = ['Place', 'Player', 'Class', ...Array.from({ length: rounds }, (_, i) => `R${i + 1}`), 'Total', 'To par', 'Rounds', ...(anyDropped ? ['Dropped'] : []), 'Average', 'Standing'];
  const droppedOf = (r: ChQRow) => {
    const ids = new Set(r.dropped ?? []);
    const names = r.rounds.filter((x) => ids.has(x.id)).map((x) => `R${x.number}`);
    return names.length ? names.join(', ') : null;
  };
  const row = (r: ChQRow, placed: boolean): ChCsvValue[] => [
    placed && r.position != null ? (r.tied ? `T${r.position}` : r.position) : null,
    r.name,
    r.classYear,
    ...Array.from({ length: rounds }, (_, i) => r.rounds.find((x) => x.number === i + 1)?.total ?? null),
    r.total,
    r.toPar,
    r.played,
    ...(anyDropped ? [droppedOf(r)] : []),
    csvRound(r.avg, 1),
    r.out ? ENTRY_OUT_LABEL[r.out].label : r.missed ? 'Missed a round' : r.saved ? SAVED_LABEL : r.state ? STATE_LABEL[r.state].label : null,
  ];
  return {
    name: chCsvName(input.name, 'standings', input.day),
    head,
    rows: [...input.board.rows.map((r) => row(r, true)), ...input.board.unscored.map((r) => row(r, false)), ...(input.board.out ?? []).map((r) => row(r, false))],
  };
}
