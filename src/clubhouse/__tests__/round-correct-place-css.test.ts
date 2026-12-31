// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';

/**
 * The correction pop-ups are drawn in the hole card's foot row, and a pop-up is centred (a sheet: set at the bottom) by its
 * own margin. A row rule on ":last-child" took that margin away, so Add a missed penalty and Change shot opened in the
 * window's top corner. No rule in this file may set a margin on them.
 */
describe('the correction pop-ups keep their place', () => {
  it('no rounds.css rule sets a margin on a pop-up in the foot row', () => {
    document.body.innerHTML = `<div class="ch-root"><section class="ch-rv"><div class="ch-rv-foot"><a class="ch-rv-foot__go"></a><div class="ch-rv-fix"></div>
      <dialog class="ch-modal ch-modal--large ch-rv-fixm"></dialog><dialog class="ch-modal ch-modal--large ch-rv-pen"></dialog><dialog class="ch-modal ch-rt-edit"></dialog></div></section></div>`;
    const dialogs = [...document.querySelectorAll('dialog')];
    const found: string[] = [];
    postcss.parse(readFileSync(join(process.cwd(), 'src/clubhouse/styles/rounds.css'), 'utf8')).walkDecls(/^margin/, (d) => {
      const rule = d.parent;
      if (rule?.type !== 'rule') return;
      const { selector } = rule as postcss.Rule;
      let hit = false;
      try {
        hit = dialogs.some((x) => x.matches(selector));
      } catch {
        // A selector jsdom can't read (a pseudo-element) is never the pop-up itself.
      }
      if (hit) found.push(selector);
    });
    expect(found).toEqual([]);
  });
});
