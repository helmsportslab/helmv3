/**
 * What a read's stored strokes a round are measured against, from the comparison the generator wrote beside them. Every generator
 * sizes `strokes_impact` and its counterfactual on that one comparison, so the words belong next to the figure: a three-putt read sized
 * on teammates and a putting read sized on the Tour are not one scale. Null when the row names none that can be said.
 */
export type StrokesBasis = 'tour' | 'lpga' | 'teammates' | 'own' | 'target';

export function strokesBasis(ev: { comparison_source?: unknown; comparison_label?: unknown } | null | undefined): StrokesBasis | null {
  switch (ev?.comparison_source) {
    case 'pga_baseline':
      return typeof ev.comparison_label === 'string' && /^LPGA\b/.test(ev.comparison_label.trim()) ? 'lpga' : 'tour';
    case 'team_avg':
      return 'teammates';
    case 'your_baseline':
      return 'own';
    case 'absolute_target':
    case 'estimated_target':
      return 'target';
    default:
      return null;
  }
}
