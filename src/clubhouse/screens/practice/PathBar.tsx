/** Whose each stretch of a practice is: the whole team's, a group's station, a player's own work, the course or a break. */
export type PathKind = 'team' | 'group' | 'own' | 'course' | 'break';

/** A practice to scale: each part as wide as its minutes, its kind by shade. `label` says it in words; without one it is decorative. */
export function PathBar({ parts, label }: { parts: ReadonlyArray<{ kind: PathKind; min: number; now?: boolean }>; label?: string }) {
  return (
    <span className="ch-prw-path__bar" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
      {parts.map((p, i) => (
        <i key={i} data-kind={p.kind} data-now={p.now || undefined} style={{ flexGrow: p.min }} />
      ))}
    </span>
  );
}
