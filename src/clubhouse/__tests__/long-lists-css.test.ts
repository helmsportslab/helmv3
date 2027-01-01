import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT } from './_scan';

/** B8: the long lists draw only what is near the screen, and the mono face (desktop key hints only) is not preloaded. */
const css = (f: string) => readFileSync(join(ROOT, 'styles', f), 'utf8');

describe('long lists and fonts (B8)', () => {
  it.each([
    ['messages.css', '.ch-ms-row'],
    ['messages.css', '.ch-ms-row.is-hit'],
    // The bell's desktop popover list was here; the glass Bell (top bar package) lists at most 30 rows in the phone
    // sheet's list, which never skipped its rows: its containment would clip their focus rings.
    ['rounds.css', '.ch-rd.is-phone .ch-rd-grp'],
    // The phone roster's rows (premium feel pass): inset ring, wash inside the box, no sticky part.
    ['roster.css', '.ch-rsm-row'],
  ])('%s %s skips its off-screen work with an intrinsic size', (file, sel) => {
    const s = css(file);
    const at = s.lastIndexOf(`${sel} {`);
    const rule = s.slice(at, s.indexOf('}', at));
    expect(rule).toMatch(/content-visibility: auto;/);
    // A plain height, or one counted from the rows it holds.
    expect(rule).toMatch(/contain-intrinsic-size: auto (\d+px|calc\(\d+px \+ \d+px \* var\(--ch-[a-z-]+, \d+\)\));/);
  });

  it('the desktop rounds Ledger does not skip its groups: their containment would clip the row tint, card shadow and focus ring (auditor #12)', () => {
    const s = css('rounds.css');
    expect(s).not.toMatch(/(^|\})\s*\.ch-rd-grp \{[^}]*content-visibility/);
  });

  it('the calendar agenda does not skip its days: each day’s label is sticky inside it and today’s list casts a shadow past its box', () => {
    expect(css('calendar.css')).not.toMatch(/\.ch-ag__day[^{]*\{[^}]*content-visibility/);
  });

  it('nothing that skips its off-screen work sits on a message bubble (thread heights vary too much for an estimate)', () => {
    expect(css('messages.css')).not.toMatch(/\.ch-ms-msg[^{]*\{[^}]*content-visibility/);
  });

  it('JetBrains Mono is not preloaded', () => {
    const fonts = readFileSync(join(ROOT, 'lib/fonts.ts'), 'utf8');
    expect(fonts.slice(fonts.indexOf('JetBrains_Mono({'), fonts.indexOf('});', fonts.indexOf('JetBrains_Mono({')))).toMatch(/preload: false/);
  });
});
