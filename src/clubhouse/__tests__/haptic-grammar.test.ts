import { describe, expect, it } from 'vitest';
import { hits, ROOT, walk } from './_scan';

/**
 * CONS-25: the haptic grammar holds (lib/haptics.ts, UI Constitution Article XX). `commit` is the medium one, kept for a
 * shot logged and, since the haptics review (Dec 2026), for a confirmed destructive action: a confirmed delete, discard or
 * remove is not a `warning` (nothing went wrong there; `warning` is a write refused). The bell and pull-to-refresh no
 * longer use it (haptics pass, 13 Dec 2026), and a sheet dragged shut lands on the soft `settle` (haptics v2, the same day).
 */
const SHOT = 'screens/rounds/track/ShotEntry.tsx';
/** A `commit` played: a call (a ternary inside it included), a key's feel or a menu pick's. */
const COMMIT = /haptic\([^)]*['"]commit['"]|feel=["']commit["']|feel: ['"]commit['"]/;
/** Each file that plays `commit` for a confirmed destructive action: its confirm key, its confirm handler or its write landing. */
const CONFIRMED_DESTRUCTIVE = new Set([
  'lib/use-action.ts',
  'ui/FormSheet.tsx',
  'screens/calendar/cancel-round.tsx',
  'screens/calendar/editor-round.tsx',
  'screens/calendar/editor.tsx',
  'screens/classes/ClassForm.tsx',
  'screens/classes/ImportSchedule.tsx',
  'screens/coachhelm/chat/History.tsx',
  'screens/coachhelm/chat/parts/ConfirmCard.tsx',
  'screens/coachhelm/read/actions.tsx',
  'screens/messages/api/use-details-api.ts',
  'screens/messages/api/use-overlay-api.ts',
  'screens/practice/builder/Builder.tsx',
  'screens/practice/builder/Sheets.tsx',
  'screens/practice/CoachPlanBar.tsx',
  'screens/practice/LibraryPages.tsx',
  'screens/qualifiers/QualifierForm.tsx',
  'screens/roster/RosterPhoneCrh.tsx',
  'screens/rounds/entry/parts.tsx',
  'screens/rounds/track/round-sheets.tsx',
  'screens/rounds/track/sheets.tsx',
  'screens/settings/CoachHelm.tsx',
  'screens/settings/Notifications.tsx',
  'screens/settings/parts.tsx',
  'screens/settings/phone/CoachHelmPhone.tsx',
  'screens/settings/SettingsView.tsx',
  'screens/tournaments/fields/RoundRow.tsx',
  'screens/tournaments/ImportResults.tsx',
  'screens/tournaments/LineupBuilder.tsx',
  'screens/tournaments/LiveRound.tsx',
  'screens/tournaments/track-actions.tsx',
]);

describe('haptic grammar (CONS-25)', () => {
  const files = () => walk(ROOT, /\.tsx?$/).filter((f) => !f.includes('__tests__'));

  it('a confirm opens silent: no warning hook or effect as a question opens (Article XX)', () => {
    expect(hits(/useWarnOnOpen|if \(open(?: && warn)?\) haptic\('warning'\)/, files())).toEqual([]);
  });

  it("haptic('commit') only for a shot logged or a confirmed destructive action", () => {
    const found = hits(COMMIT, files());
    expect(found.filter((h) => h.file !== SHOT && !CONFIRMED_DESTRUCTIVE.has(h.file))).toEqual([]);
  });

  it('every file on the confirmed-destructive list still plays commit (a stale entry is deleted)', () => {
    const found = new Set(hits(COMMIT, files()).map((h) => h.file));
    expect([...CONFIRMED_DESTRUCTIVE].filter((f) => !found.has(f))).toEqual([]);
  });

  it('no key or menu pick feels a warning: a confirmed delete is a commit, and a refusal plays from the refusing code', () => {
    expect(hits(/feel=["']warning["']|feel: ['"]warning['"]/, files())).toEqual([]);
  });
});
