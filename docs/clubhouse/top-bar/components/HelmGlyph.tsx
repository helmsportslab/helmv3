/**
 * The brass Glyph: the GolfHelm ball-wheel picked by Nick in round 2 of the top bar work (2026-12-13, "I like brass glyph
 * for logo"). Eight round-capped spokes on a heavy ring around a golf ball with five dimples cut out of it.
 * Drawn on a 300-unit grid; colour is currentColor so the caller sets brass (--ch-brass-glyph, tokens-proposed.css).
 * Decorative where a label sits beside it (the team switcher, the phone menu group); give it a label where it stands alone.
 * Proposal: not under src/. When built it can replace the ui/HelmMark.tsx drawing in the sidebar and the phone top bar.
 */
import { useId } from 'react';

const SPOKES = [0, 45, 90, 135, 180, 225, 270, 315];
const DIMPLES: Array<[number, number, number]> = [
  [150, 126, 14.5],
  [124, 144, 13.05],
  [176, 144, 13.05],
  [137, 169, 12.325],
  [163, 169, 12.325],
];

export function HelmGlyph({ size = 30, label, className }: { size?: number; label?: string; className?: string }) {
  // Each instance needs its own mask id, or two glyphs on one page share (and break) the first one's mask.
  const mask = `ch-glyph-${useId().replace(/:/g, '')}`;
  return (
    <svg
      className={'ch-helm-glyph' + (className ? ` ${className}` : '')}
      width={size}
      height={size}
      viewBox="0 0 300 300"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <defs>
        <mask id={mask}>
          <rect width="300" height="300" fill="#fff" />
          {DIMPLES.map(([cx, cy, r]) => (
            <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} fill="#000" />
          ))}
        </mask>
      </defs>
      <g fill="none" stroke="currentColor">
        <circle cx="150" cy="150" r="94" strokeWidth="26" />
        {SPOKES.map((deg) => (
          <line key={deg} x1="150" y1="46" x2="150" y2="17" strokeWidth="30" strokeLinecap="round" transform={`rotate(${deg} 150 150)`} />
        ))}
      </g>
      <circle cx="150" cy="150" r="58" fill="currentColor" mask={`url(#${mask})`} />
    </svg>
  );
}
