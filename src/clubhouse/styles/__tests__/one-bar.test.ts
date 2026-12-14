import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/** #2900: every CoachHelm stats bar is one bar: a square --ch-chart-track and a square fill read from --ch-bar-fill. */
const dir = join(__dirname, '..');
const decls = (file: string, selector: string) => {
  const out: Record<string, string> = {};
  postcss.parse(readFileSync(join(dir, file), 'utf8')).walkRules((r) => {
    if (r.selector === selector) r.walkDecls((d) => void (out[d.prop] = d.value));
  });
  return out;
};
const TRACK = { 'border-radius': '0', background: 'var(--ch-chart-track)', 'box-shadow': 'none' };
const FILL = { 'border-radius': '0', background: 'var(--ch-bar-fill, var(--ch-chart-gain-fill))', opacity: '1' };

describe('one chart bar (#2900)', () => {
  it.each([
    ['coachhelm.css', ':where(.ch-hl-bars__t)', ':where(.ch-hl-bars__t i)'],
    ['coachhelm-standing.css', ':where(.ch-hs-tr)', ':where(.ch-hs-tr__gap)'],
    ['coachhelm-profile.css', ':where(.ch-hg-sc__t)', ':where(.ch-hg-sc__f)'],
  ])('%s draws the shared track and fill', (file, track, fill) => {
    expect(decls(file, track)).toEqual(TRACK);
    expect(decls(file, fill)).toEqual(FILL);
  });
  it('the Team board level bar fills the same way', () => {
    expect(decls('coachhelm-team.css', ':where(.ch-htb .lv .t i)')).toEqual(FILL);
  });
  it('no stats bar paints a gradient', () => {
    const BAR = /\.ch-(hs-tr|hg-sc__[tf]|hl-bars__t|htb \.lv \.t)\b/;
    for (const f of ['coachhelm.css', 'coachhelm-standing.css', 'coachhelm-profile.css', 'coachhelm-team.css'])
      postcss.parse(readFileSync(join(dir, f), 'utf8')).walkRules((r) => {
        if (BAR.test(r.selector)) r.walkDecls((d) => expect(d.value, `${f} ${r.selector}`).not.toMatch(/gradient/));
      });
  });
});
