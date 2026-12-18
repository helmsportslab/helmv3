/** Eight spokes, one every 45 degrees, on the 300-unit grid the mark is drawn on. */
const SPOKES = [0, 45, 90, 135, 180, 225, 270, 315];
/** The ball's five dimples: centre x, centre y, radius. */
const DIMPLES: ReadonlyArray<readonly [number, number, number]> = [
  [150, 126, 14.5],
  [124, 144, 13.05],
  [176, 144, 13.05],
  [137, 169, 12.325],
  [163, 169, 12.325],
];

/** A circle as path data, so the ball and its dimples are one shape and the dimples are holes (fill-rule evenodd). */
const ring = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;
/** The ball with its five dimples cut out of it. */
const BALL = [ring(150, 150, 58), ...DIMPLES.map(([cx, cy, r]) => ring(cx, cy, r))].join('');

/**
 * The brass Glyph (docs/clubhouse/top-bar, owner 2026-12-13: "I like brass glyph for logo"): the GolfHelm ball-wheel,
 * eight round-capped spokes on a heavy ring around a golf ball with five dimples cut out of it. Its colour is
 * currentColor, so the caller sets the brass (--ch-brass-glyph). Decorative where words sit beside it (the team switcher,
 * the phone's lead group); give it a `label` where it stands alone. The dimples are holes in one path, not a mask, so
 * two glyphs on a page never share an id and no colour is written into the drawing.
 */
export function HelmGlyph({ size = 30, label, className }: { size?: number; label?: string; className?: string }) {
  return (
    <svg
      className={'ch-helm-glyph' + (className ? ` ${className}` : '')}
      width={size}
      height={size}
      viewBox="0 0 300 300"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      focusable="false"
    >
      <g className="ch-helm-wheel" fill="none" stroke="currentColor">
        <circle cx="150" cy="150" r="94" strokeWidth="26" />
        {SPOKES.map((deg) => (
          <line key={deg} x1="150" y1="46" x2="150" y2="17" strokeWidth="30" strokeLinecap="round" transform={`rotate(${deg} 150 150)`} />
        ))}
      </g>
      <path d={BALL} fill="currentColor" fillRule="evenodd" />
    </svg>
  );
}
