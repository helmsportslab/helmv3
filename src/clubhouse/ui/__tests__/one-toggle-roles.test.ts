import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hits, ratchet, ROOT, slack, walk } from '../../__tests__/_scan';

/**
 * The one toggle (DESIGN_LANGUAGE §9 and §10; #2918): ui/Segmented draws every single-choice switch, as a radio group when it
 * sets a value and as a tab list when it swaps a panel. A screen that writes its own `role="tablist"` or `role="radiogroup"`
 * has built another switch beside it. The ones that stay are named here with the reason, file by file, and may only fall.
 */
const SCREENS = walk(join(ROOT, 'screens'), /\.tsx$/);
// A role written on an element; a CSS-style selector string (`[role="radiogroup"]`) is not one.
const TABLIST = /(?<!\[)\brole=["']tablist["']/;
const RADIOGROUP = /(?<!\[)\brole=["']radiogroup["']/;

/** Tab lists that are not a segmented switch. */
const TABLISTS: Record<string, number> = {
  // The tabbed profile is drawn only for print; on screen the profile is the bento layout (StatsPlayer.tsx).
  'screens/stats/StatsPlayer.tsx': 1,
  // A vertical list of strokes-gained legs, each a row with its own figures, not a row of peer keys.
  'screens/stats/StatsTeamPhone.tsx': 1,
};

/**
 * Radio groups that are not a segmented switch: option lists with a description or a picture per option, grids, tiles and
 * big separate keys for one hand on the course. Each is its own control, not a second look for the toggle.
 */
const RADIOGROUPS: Record<string, number> = {
  // A compass rose of miss directions (a picture, eight points).
  'screens/coachhelm/chat/studio/MissCompass.tsx': 1,
  // Event pick: rows with a date and a place under each name.
  'screens/hub/sheets.tsx': 1,
  // Onboarding tiles (division, gender, graduation year, I am a): large picture tiles in a grid.
  'screens/onboard/CoachSteps.tsx': 2,
  'screens/onboard/Steps.tsx': 2,
  // Practice: option rows with a description each.
  'screens/practice/NewPlanSheet.tsx': 3,
  // A player's recruiting stages: a stepped track, not peer keys.
  'screens/recruiting/RecruitingPhone.tsx': 1,
  // The hole map's bars, one per hole, each opening its detail (course page design A, 31 Dec 2026: moved out of HoleMap).
  'screens/rounds/HoleBars.tsx': 1,
  // Tee colour swatches, and the qualifier option rows.
  'screens/rounds/setup/AddCourseSheet.tsx': 1,
  'screens/rounds/setup/RoundSetup.tsx': 1,
  // Round tracking: big separate keys for a thumb on the course (owner, 18 Oct), the miss grid and the penalty rows. On a
  // desk the keys sit in the toggle's well (#2918).
  'screens/rounds/track/ShotEntry.tsx': 1,
  'screens/rounds/track/parts.tsx': 1,
  'screens/rounds/track/sheets.tsx': 2,
  // Settings' phone pick sheets: a list of rows with a check, as iOS Settings draws a choice.
  'screens/settings/phone/sheets.tsx': 1,
};

describe('the one toggle draws every single-choice switch', () => {
  it('no screen writes its own tab list', () => {
    const found = hits(TABLIST, SCREENS);
    const { over, stale } = ratchet(found, TABLISTS);
    expect(over, 'a hand-built tab row: use <Segmented panel={…}>').toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, TABLISTS)).toEqual([]);
  });

  it('no screen writes a new radio group', () => {
    const found = hits(RADIOGROUP, SCREENS);
    const { over, stale } = ratchet(found, RADIOGROUPS);
    expect(over, 'a hand-built single choice: use <Segmented>, or name the control here with its reason').toEqual([]);
    expect(stale).toEqual([]);
    expect(slack(found, RADIOGROUPS)).toEqual([]);
  });
});
