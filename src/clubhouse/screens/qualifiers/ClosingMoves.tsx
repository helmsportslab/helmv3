import { closingMovesText, type ChQClosingMoves } from './model';

/** Under the question before the standings close: whose place on score changes, and why. Draws nothing when none does. */
export function ClosingMoves({ moves }: { moves: ChQClosingMoves | null | undefined }) {
  const lines = closingMovesText(moves);
  if (!lines.length) return null;
  const ranked = !!moves && moves.gain.length + moves.lose.length + moves.tied.length > 0;
  return (
    <div className="ch-qf-moves">
      <b>What changes</b>
      <ul>
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
      {ranked && <p>Once the standings close, players with every round in rank first.</p>}
    </div>
  );
}
