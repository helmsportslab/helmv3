import { iconStroke } from '../ui/Icon';

const SPOKES = [0, 1, 2, 3, 4, 5].map((i) => ((i * 60 - 90) * Math.PI) / 180);

/**
 * CoachHelm's glyph in the phone section menu (docs/clubhouse/section-menu): a six-spoke ship's wheel (ring, spokes,
 * handle knobs, a filled hub) on Lucide's 24-unit grid at the Clubhouse stroke, so it sits beside Lucide icons as one
 * family (ui/Icon.tsx). Distinct from the GolfHelm mark (ui/HelmMark.tsx), which stays the logo. Used in the menu only:
 * whether it replaces BrainCircuit everywhere is Nick's call (OPEN-DECISIONS 5). Decorative; currentColor.
 */
export function CoachHelmGlyph({ size = 21, className }: { size?: number; className?: string }) {
  // Lucide's absoluteStrokeWidth: the weight is in screen px, so scale it back into the 24-unit viewBox.
  const sw = (iconStroke(size) * 24) / size;
  return (
    <svg
      className={'ch-coachhelm-glyph' + (className ? ` ${className}` : '')}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="5.9" />
      {SPOKES.map((t, i) => (
        <line key={i} x1={12 + 2.6 * Math.cos(t)} y1={12 + 2.6 * Math.sin(t)} x2={12 + 8.3 * Math.cos(t)} y2={12 + 8.3 * Math.sin(t)} />
      ))}
      {SPOKES.map((t, i) => (
        <circle key={`k${i}`} cx={12 + 9.5 * Math.cos(t)} cy={12 + 9.5 * Math.sin(t)} r="1.35" fill="currentColor" stroke="none" />
      ))}
      <circle cx="12" cy="12" r="1.7" fill="currentColor" stroke="none" />
    </svg>
  );
}
