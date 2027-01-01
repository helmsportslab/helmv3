import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import postcss from 'postcss';
import { describe, expect, it } from 'vitest';
import { ratchet, slack, type Hit } from '../../__tests__/_scan';

/**
 * One toggle (Nick, 15 Nov 2026; audit SYS-10, spec S4.5, Batch 5 item 1): the Practice style, a recessed linen well and a
 * raised green chip with ivory words, for a mode, a filter, a sort or a form choice alike. The 11 Nov light `filter`
 * weight is gone. Page stylesheets may size the control to their layout, never draw its look, and the selected states
 * other controls still paint outside it can only fall, file by file, as each moves onto `Segmented`.
 */
const STYLES = join(__dirname, '../../styles');
const sheets = readdirSync(STYLES).filter((f) => f.endsWith('.css'));
const parse = (f: string) => postcss.parse(readFileSync(join(STYLES, f), 'utf8'));
const segmented = readFileSync(join(__dirname, '../Segmented.tsx'), 'utf8');

/** A selected state painted outside the segmented control: a rule for an on, active, selected or current item that sets a
 * fill or a shadow. Counted where it stands today (15 Nov 2026); move a control onto Segmented and lower its file. */
const SELECTED_PAINTS: Record<string, number> = {
  // Seven, for days and the player filter, never a mode: the week strip's brass day, its mark, today's ring and the two
  // washes of the days around it, the month's chosen day, and the open filter on the band. Calendar approved design A (30 Dec 2026).
  // Eighth: an unpicked type in the event form, drawn as a tile of its own (design A, screens D11 and P9, 31 Dec 2026).
  // Ninth: a person's team hours in the picked row of the hours card, in the brass edge that says picked (Nick, 1 Jan 2027: "They need more brass. They need more widgets and detail").
  'styles/calendar.css': 9,
  'styles/classes.css': 4,
  'styles/coachhelm-ask-v2.css': 2,
  'styles/coachhelm-ask.css': 1,
  'styles/coachhelm-dive.css': 2,
  'styles/coachhelm-file.css': 1,
  'styles/coachhelm-plan.css': 1,
  'styles/coachhelm-team.css': 1,
  'styles/coachhelm.css': 1,
  'styles/hub.css': 9,
  // Second: the picked row on Live's green board (Nick, 1 Jan 2027: "They need more brass. They need more widgets and detail").
  'styles/live.css': 2,
  'styles/messages-details.css': 3,
  'styles/messages-overlays.css': 1,
  'styles/messages.css': 5,
  'styles/onboard.css': 3,
  'styles/practice.css': 5,
  'styles/qualifiers.css': 4,
  'styles/quick-chat.css': 2,
  'styles/recruiting.css': 8,
  'styles/roster.css': 5,
  'styles/rounds-setup.css': 9,
  'styles/rounds-track.css': 15,
  // Five, for rows picked from a list, never a mode (Rounds approved design A, 31 Dec 2026): a compare row and its tick, the
  // missed penalty's chosen reason and its dot, and one hover rule that leaves a picked row alone.
  // Sixth: a hole picked in What decided it (Nick, 1 Jan 2027: "They need more brass. They need more widgets and detail").
  'styles/rounds.css': 6,
  'styles/settings.css': 6,
  'styles/shell.css': 10,
  'styles/stats.css': 2,
  'styles/tournaments-compare.css': 2,
  'styles/tournaments-live.css': 1,
  'styles/ui.css': 5,
};
/** Page rules that draw the segmented control's look. Practice's desk head sits on the green band, so its labels take the
 * band's ivory ink; nothing else may. */
const SEGMENT_LOOK: Record<string, number> = {
  // The event form's six types are tiles in two rows, not one well (Calendar approved design A, 30 Dec 2026): the well goes, the
  // unpicked tiles get a field's fill and edge, their icons green. The picked one keeps the shared chip.
  'styles/calendar.css': 3,
  'styles/coachhelm-team.css': 1,
  'styles/practice.css': 3,
  // The chosen window in the shared brass chip: this page's own id weight outranks .ch-br-seg, so it says it again (Nick, 1 Jan 2027: "They need more brass. They need more widgets and detail").
  'styles/stats-player.css': 1,
};

const SELECTED = /\.is-(on|active|selected|current)\b|\[aria-(pressed|selected|checked)=['"]?true|\[aria-current/;

describe('one toggle', () => {
  it('has one weight: no filter class in any stylesheet and no weight on Segmented', () => {
    for (const f of sheets) expect(readFileSync(join(STYLES, f), 'utf8'), f).not.toContain('ch-seg--filter');
    expect(segmented).not.toMatch(/weight\??:|weight =|ch-seg--filter/);
  });

  it('draws its well and chip in controls.css only', () => {
    const found: Hit[] = [];
    for (const f of sheets.filter((x) => x !== 'controls.css')) {
      parse(f).walkRules(/\.ch-seg(__b|__pill|\b)/, (r) => {
        let look = false;
        r.walkDecls(/^(background(-color|-image)?|box-shadow|color|text-shadow|font-weight|--ch-seg-on-[\w-]+|--ch-well-(bg|shadow))$/, () => {
          look = true;
        });
        if (look) found.push({ file: `styles/${f}`, line: r.source?.start?.line ?? 0, text: r.selector });
      });
    }
    const { over, stale } = ratchet(found, SEGMENT_LOOK);
    expect(over, 'a page draws the toggle its own way: use Segmented as it is').toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, SEGMENT_LOOK)).toEqual([]);
  });

  it('no new selected state is painted outside it, file by file', () => {
    const found: Hit[] = [];
    for (const f of sheets.filter((x) => x !== 'controls.css')) {
      parse(f).walkRules((r) => {
        if (!SELECTED.test(r.selector)) return;
        let paints = false;
        r.walkDecls(/^(background(-color|-image)?|box-shadow)$/, () => {
          paints = true;
        });
        if (paints) found.push({ file: `styles/${f}`, line: r.source?.start?.line ?? 0, text: r.selector });
      });
    }
    const { over, stale } = ratchet(found, SELECTED_PAINTS);
    expect(over, 'a new selected state outside Segmented: use the one toggle').toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, SELECTED_PAINTS)).toEqual([]);
  });
});
