import type { LucideIcon } from 'lucide-react';
import { Icon } from './Icon';

/**
 * An icon that names a state and changes with it (show or hide a password, a rule met, a thread muted): both glyphs share
 * one cell and crossfade on opacity over the quick beat (styles/controls.css `.ch-iconswap`), so the swap reads as one
 * glyph becoming the other instead of a jump. Decorative, as Icon is: the control's own name or text says the state.
 */
export function IconSwap({ on, off, onIcon, size = 16, className }: { on: boolean; off: LucideIcon; onIcon: LucideIcon; size?: number; className?: string }) {
  return (
    <span className={'ch-iconswap' + (className ? ` ${className}` : '')} data-on={on || undefined} aria-hidden="true">
      <Icon icon={off} size={size} />
      <Icon icon={onIcon} size={size} />
    </span>
  );
}
