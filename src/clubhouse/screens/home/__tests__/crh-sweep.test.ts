import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { CH_KEYBOARD, type ChKeyboardKind } from '../../../ui/keyboard';

const src = (file: string) => readFileSync(join(process.cwd(), 'src/clubhouse', file), 'utf8');
const css = (name: string) => src(`styles/${name}.css`);
const rule = (sheet: string, selector: string) => {
  const at = sheet.indexOf(`${selector} {`);
  expect(at, selector).toBeGreaterThan(-1);
  return sheet.slice(at, sheet.indexOf('}', at));
};

/** The rules behind the sweep's Home, Classes and Roster bugs. The gate sees the layouts; these hold what it can't. */
describe('Home, Classes and Roster lane', () => {
  const home = css('home');
  it('rows sit 16 inside the card, with their margins reset (CRH-1, CRH-2)', () => {
    const reset = home.slice(home.indexOf("(SYS-3)"), home.indexOf('(SYS-3)') + 400);
    expect(reset).toContain('margin-inline: 0');
    expect(reset).toContain('padding: 8px 16px');
  });
  it('this week is the card body, not a card in a card (CRH-4)', () => {
    const week = rule(home, ".ch-hm[data-ch-crh='on'] .ch-hm-week");
    expect(week).not.toContain('background');
    expect(week).not.toContain('box-shadow');
  });
  it('name links carry an underline, and bars no draw-in (CRH-8, CRH-20)', () => {
    expect(rule(home, "  .ch-hm[data-ch-crh='on'] .ch-hm-legs__a")).toContain('text-decoration: underline');
    expect(home).not.toContain('ch-hm-leg-grow');
  });
  it('no dead # link (CRH-21)', () => {
    for (const f of ['CoachHome', 'PlayerHome', 'HomeBoard', 'HomeTile', 'UpNext', 'UpNextSlot', 'WeekTile', 'RoundsTile', 'ScoringTile', 'QueueTile']) {
      expect(src(`screens/home/${f}.tsx`), f).not.toContain("?? '#'");
    }
  });
  it('the week strip reads at 3:1 and grows with its words (CRH-11, CRH-12)', () => {
    const ui = css('ui');
    expect(rule(ui, '.ch-wks__d i span')).toContain('--ch-green-500');
    expect(rule(ui, '.ch-wks__d')).toContain('min-height: calc(64 * var(--ch-type-k))');
    expect(rule(ui, '.ch-wks__d')).not.toMatch(/\bheight: 64px/);
  });

  const classes = css('classes');
  it('the class list has one definition: one card with the card paper and edge, and its rows draw none of their own (CRH-14, CRH-28; RD-011)', () => {
    // One generation of rules: the list and its row are defined once, so no older rule can take the card's ring away again.
    expect(classes.match(/^\.ch-cl-card \{/gm)).toHaveLength(1);
    expect(classes.match(/^\.ch-cl-deck \{/gm)).toHaveLength(1);
    const deck = rule(classes, '\n.ch-cl-deck');
    expect(deck).toContain('background: var(--ch-card-bg)');
    expect(deck).toContain('box-shadow: var(--ch-elevation-card-banded)');
    const row = rule(classes, '\n.ch-cl-card');
    expect(row).toContain('background: none');
    expect(row).not.toContain('box-shadow');
    // Pressed, a row washes in place: it neither leaves the list nor draws a card's shadow.
    const pressed = rule(classes, '.ch-cl-deck > .ch-cl-card[data-ch-pressed]');
    expect(pressed).toContain('translate: none');
    expect(pressed).toContain('box-shadow: none');
    // The shadow values sit on the card, where its tone exists: declared at the root they computed to nothing.
    expect(classes).not.toContain('--ch-classes-shadow-2');
    expect(classes).not.toMatch(/--ch-classes-x[345]:/);
  });
  it('the ribbon labels sit at their hours and an out-of-hours class still shows (CRH-15, CRH-27)', () => {
    const view = src('screens/classes/ClassesCrh.tsx');
    // Placed from the bar's own hours since it can run past 5 PM (CAL-C73).
    expect(view).toContain('const marks = [0.3, 0.6]');
    expect(view).toContain('left: `${((m - range.from) / (range.to - range.from)) * 100}%`');
    expect(view).toContain('is-out');
    expect(rule(classes, "[data-ch-crh='on'] .ch-cl-ribbon i.is-out")).toContain('min-width');
  });
  it('the term card has no raw hex and its Soon list is two columns, a long name clamped to two lines (design review 10 Nov; CRH-18, CRH-35)', () => {
    expect(rule(classes, "[data-ch-crh='on'] .ch-cl-term__now")).toContain('--ch-on-green-ink');
    expect(rule(classes, "[data-ch-crh='on'] .ch-cl-term__soon")).toContain('grid-template-columns: 1fr 1fr');
    // Real event names once wrapped to three lines in a column (CRH-18): they clamp at two, so four dates are always two rows.
    expect(rule(classes, "[data-ch-crh='on'] .ch-cl-term__soon dd")).toContain('-webkit-line-clamp: 2');
    expect(classes).not.toContain('.ch-cl-term:not(.is-desk) .ch-cl-term__soon');
  });
  it('one binder wrapper (CRH-33); Return moves to the next field (MOB-CRH-8)', () => {
    expect(src('screens/classes/ClassesView.tsx')).not.toContain('<div className="ch-cl-deck">{deck}</div>');
    const form = src('screens/classes/ClassForm.tsx');
    // The six one-line fields are ui/Input: each return key is the one written, or its kind's (input-keyboards, 3 Dec).
    const fields = form.match(/<Input\b[\s\S]*?\/>/g) ?? [];
    expect(fields).toHaveLength(6);
    const hints = fields.map((f) => f.match(/enterKeyHint="(\w+)"/)?.[1] ?? CH_KEYBOARD[f.match(/kind="([\w-]+)"/)![1] as ChKeyboardKind].enterKeyHint);
    expect(hints).toEqual(['next', 'next', 'next', 'next', 'next', 'done']);
  });

  const roster = css('roster');
  it('leaders and year chips get their year colour wherever data-year sits (CRH-13)', () => {
    expect(roster).toContain("[data-ch-crh='on'] [data-year='sr'] {");
    expect(roster).not.toContain(":is(.ch-rs-mix, .ch-rs-mix__lg) [data-year='sr']");
  });
  it('coin initials meet the 12 floor; the profile note stays above the keyboard (CRH-25, MOB-CRH-1)', () => {
    expect(roster).not.toContain('--ch-av-type: 11px');
    expect(src('screens/roster/RosterPhoneCrh.tsx')).toMatch(/key=\{`player-\$\{open\.id\}`\} keyboardAware/);
  });
  it('the sort bar sits directly above the players it sorts, and the coaches follow them (CRH-30; design review 10 Nov)', () => {
    const team = src('screens/roster/TeamRosterPhoneCrh.tsx');
    expect(team.indexOf('ch-rsx-sort')).toBeLessThan(team.indexOf('title="Players"'));
    expect(team.indexOf('title="Players"')).toBeLessThan(team.indexOf('title="Coaches"'));
  });
  // QA-13 made the desk toolbar's layout switch one control. #2955 then retired Team view, so desk Roster has one
  // layout and no switch at all (docs/clubhouse/pages/P003-roster/changes/2026-12-16-one-desk-layout.md).
  it('the desk toolbar has no layout switch (one layout, #2955); no form yet is a dash, not grey bars (QA-13)', () => {
    const desk = src('screens/roster/Roster.tsx');
    expect(desk).not.toContain('label="Layout"');
    expect(desk).not.toContain('ch-roster-view');
    expect(desk).not.toContain('<FormStubs');
    expect(desk).toContain('aria-label="Needs 3 rounds"');
  });
});
