import '../../../styles/messages-widgets.css';

/** Past this many people a pip is too thin to count, so the meter draws one bar. */
export const PIP_MAX = 24;

/**
 * How many of a known group of people have done something, one mark per person, so "6 of 9" is seen as three gaps. The words
 * beside it say the figure, so this is hidden from a screen reader.
 */
export function Pips({ done, total, small = false }: { done: number; total: number; small?: boolean }) {
  if (total < 1) return null;
  const n = Math.min(Math.max(done, 0), total);
  const cls = 'ch-msw-pips' + (small ? ' is-small' : '');
  if (total > PIP_MAX) {
    return (
      <span className={cls + ' is-bar'} aria-hidden="true">
        <i className="is-in" style={{ inlineSize: `${(n / total) * 100}%` }} />
      </span>
    );
  }
  return (
    <span className={cls} aria-hidden="true">
      {Array.from({ length: total }, (_, i) => (
        <i key={i} className={i < n ? 'is-in' : undefined} />
      ))}
    </span>
  );
}
