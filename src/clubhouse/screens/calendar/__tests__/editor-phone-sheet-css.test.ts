import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Owner, 6 Dec 2026: Calendar's New event editor takes the whole page on a phone and reads at the phone's type roles.
// This pins the rules by their source, since a phone sheet can't be laid out in jsdom.
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');
const start = css.indexOf('/* Editor, on the phone');
const block = css.slice(start, css.indexOf('/* Editor */\n.ch-ed {'));

describe('Calendar: the event editor on a phone', () => {
  it('has its own phone block', () => {
    expect(start).toBeGreaterThan(-1);
    expect(block).toMatch(/@media \(max-width: 820px\)/);
  });
  it('stops 8 under the status bar (approved design, 30 Dec 2026), and still shrinks above the keyboard', () => {
    expect(block).toMatch(/\.ch-modal\.ch-ed-sheet > \.ch-modal__panel \{[^}]*--ch-modal-max-h: calc\(100dvh - env\(safe-area-inset-top, 0px\) - var\(--ch-space-2\)\);[^}]*height: var\(--ch-modal-max-h\)/);
    // The panel's rule out-ranks the shared keyboard rule (`body.keyboard-open .ch-modal__panel`), so it carries its own.
    expect(block).toMatch(/body\.keyboard-open \.ch-root \.ch-modal\.ch-ed-sheet > \.ch-modal__panel \{[^}]*var\(--keyboard-height/);
  });
  it('sizes only its own panel: a date or time picker opened inside it keeps every sheet’s 92dvh cap', () => {
    // The picker's sheet is a Modal portalled into this dialog, so a descendant `.ch-modal__panel` rule would stretch it too.
    expect(block).not.toMatch(/\.ch-ed-sheet \.ch-modal__panel/);
  });
  it('reads at the phone roles: no pixel font sizes, no numeric type steps', () => {
    expect(block).not.toMatch(/font-size:\s*\d/);
    expect(block).not.toMatch(/var\(--ch-type-\d+/);
    for (const m of block.matchAll(/\bfont:\s*([^;]+);/g)) expect(m[1]).toMatch(/var\(--ch-type-(title|body|callout)\)/);
  });
  // The approved design of 30 Dec 2026 gives every form the same foot and keys, so these read the shared form rules.
  const forms = css.slice(css.indexOf('/* Stage 2, Part 8 */'));
  const phone = forms.slice(forms.indexOf('@media (max-width: 820px)'), forms.indexOf('@media (forced-colors'));
  it('puts the note above two full-size keys, the main one twice as wide', () => {
    expect(phone).toMatch(/> \.ch-ed__note \{[^}]*flex: 1 0 100%; order: -1;/);
    expect(phone).toMatch(/> \.ch-modal__foot > \.ch-btn \{[^}]*min-height: calc\(50 \* var\(--ch-type-k\)\)/);
    expect(phone).toMatch(/> \.ch-btn--primary \{ flex-grow: 2; \}/);
  });
  it('with the keyboard up the note steps out and the foot tightens, so the field and both keys stay in view', () => {
    expect(phone).toMatch(/body\.keyboard-open [^{]*\.ch-ed__note \{ display: none; \}/);
    expect(phone).toMatch(/body\.keyboard-open [^{]*\.ch-modal__foot \{ padding-block: var\(--ch-space-2\); \}/);
    expect(forms).toMatch(/scroll-padding-block: 16px 28px;/);
  });
  it('lays the six types out three across in 72-high keys, and two across when the words need it', () => {
    expect(phone).toMatch(/\.ch-ed__types \.ch-seg \{ grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, calc\(102 \* var\(--ch-type-k\)\)\), 1fr\)\); \}/);
    expect(phone).toMatch(/\.ch-ed__types \.ch-seg__b \{ min-height: calc\(72 \* var\(--ch-type-k\)\)/);
  });
  it('attendance: each mark is 44 to the finger and none lies over the next (W40)', () => {
    expect(phone).toMatch(/\.ch-in__att \.ch-seg__b \{[^}]*min-height: 44px/);
    expect(phone).toMatch(/\.ch-in__att \.ch-seg__b::after \{ inset: 0; \}/);
  });
  it('on the green plate a link or key takes the light focus ring, in both themes (W29)', () => {
    expect(forms).toMatch(/\.ch-in__plate :is\(a, button\):focus-visible[^{]*\{ outline: 2px solid var\(--ch-border-focus-on-dark\); outline-offset: 2px; \}/);
  });
});
