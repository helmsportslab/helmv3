import type { ReactNode } from 'react';
import { iconStroke } from './Icon';

/**
 * The part-of-the-game glyphs lucide has no match for (tee, chip, putt), with the flag and target drawn beside them so the
 * five read as one set (02 Override 6). Hand-drawn glyphs live in `ui/` and take `iconStroke` (#2906): the strokes are
 * written in rendered px, so at 16 px they weigh what every other 16 px glyph does. Outline only; the tee's peg and the
 * chip's ball are the two filled marks the shapes need to read.
 */
const PATHS = {
  flag: () => <path d="M4 14.5V2m0 .5h7.5l-1.8 2.8 1.8 2.7H4" fill="none" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" />,
  tee: () => (
    <>
      <circle cx="8" cy="4.5" r="3" fill="none" stroke="currentColor" />
      <path d="M5.5 8.5h5L8.6 10v4.5H7.4V10z" fill="currentColor" />
    </>
  ),
  target: () => (
    <>
      <circle cx="8" cy="8" r="6.2" fill="none" stroke="currentColor" />
      <circle cx="8" cy="8" r="2.6" fill="none" stroke="currentColor" />
    </>
  ),
  chip: () => (
    <>
      <path d="M2 12.5c2.5-6 6.5-8 12-8" fill="none" stroke="currentColor" strokeLinecap="round" strokeDasharray="2 2.6" />
      <circle cx="13.2" cy="4.6" r="1.8" fill="currentColor" />
    </>
  ),
  putt: () => (
    <>
      <ellipse cx="8" cy="12.5" rx="5.5" ry="2" fill="none" stroke="currentColor" />
      <path d="M8 12.5V2l4 1.8L8 5.6" fill="none" stroke="currentColor" strokeLinejoin="round" />
    </>
  ),
} satisfies Record<string, () => ReactNode>;

export type GolfGlyphName = keyof typeof PATHS;

/** One golf glyph, drawn on a 16 grid and scaled to `size`, its stroke `iconStroke(size)` in rendered px. Decorative. */
export function GolfGlyph({ name, size = 16 }: { name: GolfGlyphName; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" strokeWidth={(iconStroke(size) * 16) / size} aria-hidden="true" focusable="false">
      {PATHS[name]()}
    </svg>
  );
}
