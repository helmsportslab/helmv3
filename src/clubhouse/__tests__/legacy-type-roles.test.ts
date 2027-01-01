import { join } from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { hits, ratchet, ROOT, slack, walk } from './_scan';

/**
 * Type (MOTION-AND-VISUAL 4.3, Nick 15 Nov 2026): nine roles, scaled by --ch-type-k so text follows iPhone Text Size.
 * Large title, title, headline, body, callout, footnote, caption, the hero figure and the row figure. Every older named
 * role (serif, display, label, eyebrow, meta, row, section, card and bar titles, the 52 hero, the 40 and 44 figures) was
 * mapped onto one of the nine at its every use and deleted. The numeric steps (--ch-type-11 to -34) are the next to go:
 * their reads are counted per stylesheet and may only fall, a screen at a time, with before and after screenshots.
 * The sizes are the design's to choose (docs/design/DESIGN_GUIDE.md); that they scale with Text Size is not.
 */
const tokens = readFileSync(join(ROOT, 'styles/tokens.css'), 'utf8');
const css = walk(join(ROOT, 'styles'), /\.css$/).filter((f) => !f.endsWith('tokens.css'));
const NINE = ['large-title', 'title', 'headline', 'body', 'callout', 'footnote', 'caption', 'figure-hero', 'figure'];
const OLD = /--ch-(?:type|track)-(?:serif-[lms]|display-[ls]|body-[ls]|label|label-s|figure-l|figure-40-500|figure-44-500|bar-title|card-title|section|eyebrow|row|meta|hero)(?![a-z0-9-])/;
const STEP = /var\(--ch-type-\d+(?:-medium|-strong)?\)/;

describe('type roles (MOTION-AND-VISUAL 4.3)', () => {
  it('the nine roles, the subhead and the detail are defined and scale with --ch-type-k', () => {
    for (const r of [...NINE, 'subhead', 'detail']) {
      const all = [...tokens.matchAll(new RegExp(`--ch-type-${r}: ([^;]+);`, 'g'))].map((m) => m[1]!);
      expect(all.length, r).toBeGreaterThan(0);
      for (const v of all) expect(v, r).toMatch(/^\d{3} calc\([\d.]+ \* var\(--ch-type-k(?:-read)?\)\)/);
    }
  });
  it('the subhead and the detail get heavier under iOS Bold Text (NA-9)', () => {
    for (const r of ['subhead', 'detail']) {
      const weights = [...tokens.matchAll(new RegExp(`--ch-type-${r}: (\\d{3}) `, 'g'))].map((m) => Number(m[1]));
      expect(weights.at(-1)!, r).toBeGreaterThan(weights[0]!);
    }
  });
  it('no older named role is defined or read anywhere in Clubhouse', () => {
    expect(hits(OLD, walk(ROOT, /\.(tsx?|css)$/))).toEqual([]);
  });
  it('reads of the numeric steps only fall, file by file', () => {
    const found = hits(STEP, css);
    expect(ratchet(found, STEP_READS)).toEqual({ over: [], stale: [] });
    expect(slack(found, STEP_READS)).toEqual([]);
  });
});

/** Lines reading a numeric type step per stylesheet on 15 Nov 2026, after the named roles moved. Only falls. */
const STEP_READS: Record<string, number> = {
  'styles/auth.css': 1,
  'styles/calendar.css': 84, // Calendar approved design A, stage 2 (31 Dec 2026): +4, the forms' type tiles, the drag question, the List's overlap line and the sunset
  'styles/component-playground.css': 3,
  'styles/controls.css': 28,
  'styles/coachhelm-gap.css': 1,
  'styles/home.css': 163, // +37, the new cards' figures and lines (Nick, 1 Jan 2027, "They need more widgets and detail").
  // Before them: RD-002 PR 1: +18 reads in the new tile block (package names the numeric steps); PR 2 deletes the old Home CSS and lowers this
  'styles/hours.css': 11, // Calendar approved design A (30 Dec 2026): the page title and the lines under it; stage 2 part 6: +8, the two sheets' fields and keys
  'styles/hub.css': 91,
  'styles/messages-inbox.css': 11,
  'styles/messages-overlays.css': 8,
  'styles/messages.css': 107,
  'styles/onboard.css': 35,
  'styles/practice.css': 116,
  'styles/qualifiers.css': 66,
  'styles/roster.css': 66,
  'styles/rounds-setup.css': 48,
  'styles/rounds-track.css': 75,
  'styles/rounds-frame.css': 15, // Rounds approved design A, Masthead (31 Dec 2026): a new sheet; its table of text sizes names these steps
  'styles/rounds.css': 260, // +98, the list, course and round detail cards (Nick, 1 Jan 2027, "They need more widgets and detail").
  // Before them: Rounds approved design A (31 Dec 2026): its table of text sizes names these steps, in place of raw sizes
  'styles/settings.css': 42,
  'styles/shell.css': 37,
  'styles/stats-redesign.css': 91,
  'styles/stats.css': 180,
  'styles/tournaments-compare.css': 31,
  'styles/tournaments-home.css': 3,
};
