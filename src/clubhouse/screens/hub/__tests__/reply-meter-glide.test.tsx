import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * The reply meter and the tracks glide by transform from the left edge (motion audit 2026-12-03, lane 4): never a width
 * or flex transition. "Next up" draws them as one scaled bar (team-hub.css), stilled by Reduce Motion and Animations off.
 */
describe('reply meter', () => {
  const css = readFileSync(join(__dirname, '../../../styles/team-hub.css'), 'utf8');
  const home = readFileSync(join(__dirname, '../next/home.tsx'), 'utf8');

  it('the bar scales from the left and nothing transitions flex or width', () => {
    expect(css).toMatch(/\.ch-hn-meter__bar > i,\n\.ch-hn-track > i \{[^}]*transform-origin: left center;/);
    expect(css).not.toMatch(/transition:[^;]*(flex-grow|width)/);
    expect(home).toMatch(/<i style=\{\{ transform: `scaleX\(\$\{pct\}\)` \}\} \/>/);
    expect(home).not.toMatch(/style=\{\{[^}]*width:/);
  });

  it('the glide runs on the marks beat and the iOS curve, and never under Reduce Motion or Animations off', () => {
    expect(css).toMatch(/\.ch-hn-meter__bar > i,\n\.ch-hn-track > i \{[^}]*transition: transform var\(--ch-dur-marks\) var\(--ch-ease-ios\);/);
    const reduce = css.slice(css.indexOf('@media (prefers-reduced-motion: reduce)'));
    expect(reduce.slice(0, reduce.indexOf('}'))).toContain('.ch-hn-meter__bar > i');
    expect(css).toMatch(/\[data-motion="off"\] \.ch-hn \* \{\s*transition: none !important;/);
  });
});
