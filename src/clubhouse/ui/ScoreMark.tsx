import type { ReactNode } from 'react';
import { NO_DATA } from '../lib/format';

export type ScoreKind = 'eagle' | 'birdie' | 'bogey' | 'double' | '';

/**
 * How a hole reads against par: the one place a score is classed (RD-002 C-12), so the sheet's marks and Home's
 * scorecard strip can't disagree. Two or more under is an eagle, two or more over a double.
 */
export function scoreKind(score: number | null | undefined, par: number | null | undefined): ScoreKind {
  if (score == null || par == null) return '';
  const d = score - par;
  return d <= -2 ? 'eagle' : d === -1 ? 'birdie' : d === 1 ? 'bogey' : d >= 2 ? 'double' : '';
}

/**
 * One hole in classic scorecard notation: circles under par (red), squares
 * over par (green outline), doubled for eagle and double bogey.
 */
export function ScoreMark({ score, par, size = 'md', hidden = false, figure }: { score: number | null; par: number | null; size?: 'sm' | 'md'; hidden?: boolean; /** The score wrapped by a caller that moves it apart from its ring or square. */ figure?: ReactNode }) {
  const kind = scoreKind(score, par);
  const cls = ['ch-score', size === 'sm' && 'ch-score--sm', kind && `ch-score--${kind}`, score == null && 'ch-score--empty']
    .filter(Boolean)
    .join(' ');
  return (
    // One picture of the hole's score: an image to VoiceOver, which reads a plain span's label unreliably (A19). Inside a
    // button or link (`hidden`) the control's own name says the score, and an image role there is invalid (MAC-20).
    <span className={cls} {...(hidden ? { 'aria-hidden': true } : { role: 'img', 'aria-label': score == null ? 'Not played' : `${score}${kind ? ` (${kind})` : ''}` })}>
      {score == null ? NO_DATA : (figure ?? score)}
    </span>
  );
}
