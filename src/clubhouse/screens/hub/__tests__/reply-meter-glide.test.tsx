import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The reply meter and the tracks glide by transform from the left edge (motion audit 2026-12-03, lane 4): never a width
 * or flex transition. "Next up" draws them as one scaled bar (team-hub.css), stilled by Reduce Motion and Animations off.
 */
describe('reply meter', () => {
  const css = readFileSync(join(__dirname, '../../../styles/team-hub.css'), 'utf8');
  // The coach's "N not accepted" reply meter lives in the "This week" workspace now (RD-003; it was Home's Waiting on).
  const week = readFileSync(join(__dirname, '../board/workspaces.tsx'), 'utf8');

  it('the bar scales from the left and nothing transitions flex or width', () => {
    expect(css).toMatch(/\.ch-hn-meter__bar > i,\n\.ch-hn-track > i \{[^}]*transform-origin: left center;/);
    expect(css).not.toMatch(/transition:[^;]*(flex-grow|width)/);
    expect(week).toMatch(/<i style=\{\{ transform: `scaleX\(\$\{r\.counts\.going \/ asked\}\)` \}\} \/>/);
    expect(week).not.toMatch(/style=\{\{[^}]*width:/);
  });

  it('the glide runs on the marks beat and the iOS curve, and never under Reduce Motion or Animations off', () => {
    expect(css).toMatch(/\.ch-hn-meter__bar > i,\n\.ch-hn-track > i \{[^}]*transition: transform var\(--ch-dur-marks\) var\(--ch-ease-ios\);/);
    const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduce.slice(0, reduce.indexOf('}'))).toContain('.ch-hn-meter__bar > i');
    expect(css).toMatch(/\[data-motion="off"\] \.ch-hn \* \{\s*transition: none !important;/);
  });
});
