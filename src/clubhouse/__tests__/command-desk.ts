import { CH_COMMAND_DESKTOP } from '../shell/command/palette-open';

/**
 * Makes this window a desk where the command layer runs (CH_COMMAND_DESKTOP matches; every other query answers as it did),
 * so a page's one-key shortcuts listen (usePageKeys follows the layer's gate, #2874). Returns the way back.
 */
export function asCommandDesk(): () => void {
  const real = window.matchMedia;
  window.matchMedia = ((q: string) => {
    const base = real(q);
    return q === CH_COMMAND_DESKTOP ? { ...base, matches: true } : base;
  }) as typeof window.matchMedia;
  return () => {
    window.matchMedia = real;
  };
}
