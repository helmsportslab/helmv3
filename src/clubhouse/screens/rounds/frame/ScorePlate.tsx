import '../../../styles/rounds-frame.css';

/** Which plate a score to par takes. One and two over share the paler sand, as the approved pictures draw them. */
function plate(toPar: number | null): string {
  if (toPar === null) return 'none';
  if (toPar <= -2) return 'under-2';
  if (toPar === -1) return 'under-1';
  if (toPar === 0) return 'level';
  return toPar <= 2 ? 'over-1' : 'over-3';
}

/** A score to par on its plate. `text` is what it prints, `label` what VoiceOver says; the color never says it alone. */
export function ScorePlate({ toPar, text, label, className }: { toPar: number | null; text: string; label: string; className?: string }) {
  return (
    <span className={`ch-rf-plate is-${plate(toPar)} ch-num` + (className ? ` ${className}` : '')}>
      <span aria-hidden="true">{text}</span>
      <span className="ch-sr-only">{label}</span>
    </span>
  );
}
