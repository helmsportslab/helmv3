import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { code, ROOT } from './_scan';

/**
 * Premium feel pass (16 Dec 2026), Article XX: one haptic per moment, and a write the coach made says how it ended.
 * - A key whose write plays its own outcome (useAction, or a hand-rolled write that plays success) has no `feel="press"`.
 * - The hand-rolled writes below play `error` beside their failure, and `success` (or `warning`, destructive) once the
 *   server confirmed; a destructive confirm key plays no `feel="warning"` of its own, since the warning lands with the write.
 */
const src = (f: string) => code(join(ROOT, f));

describe('premium feel: outcome haptics without a double buzz', () => {
  it.each(['screens/coachhelm/Proposals.tsx', 'screens/recruiting/ProspectForm.tsx', 'screens/practice/MakeupCard.tsx', 'screens/practice/ScheduledPublish.tsx'])(
    '%s: its committing key has no feel="press", its write plays the outcome',
    (f) => {
      expect(src(f)).not.toMatch(/feel="press"/);
    },
  );

  it.each([
    ['screens/practice/PlanAlerts.tsx', 'success'],
    ['screens/practice/MakeupCard.tsx', 'success'],
    ['screens/practice/ScheduledPublish.tsx', 'success'],
    ['screens/practice/PlanFollowUp.tsx', 'success'],
    ['screens/practice/LibraryPages.tsx', 'success'],
    ['screens/practice/LibraryPages.tsx', 'warning'],
    ['screens/practice/CoachPlanBar.tsx', 'success'],
    ['screens/practice/CoachPlanBar.tsx', 'warning'],
    ['screens/coachhelm/chat/cards/NoteChip.tsx', 'success'],
  ])('%s plays %s on a landed write and error on a failed one', (f, landed) => {
    const s = src(f);
    expect(s).toMatch(new RegExp(`haptic\\('${landed}'\\)`));
    expect(s).toMatch(/haptic\('error'\)/);
  });

  it('a landed write plays its outcome only after the result is read (never before the server answers)', () => {
    for (const f of ['screens/practice/PlanAlerts.tsx', 'screens/practice/MakeupCard.tsx', 'screens/practice/ScheduledPublish.tsx', 'screens/practice/PlanFollowUp.tsx', 'screens/practice/CoachPlanBar.tsx']) {
      const s = src(f);
      const firstOutcome = s.search(/haptic\('(?:success|warning)'\)/);
      const firstCheck = s.search(/if \(!r(?:es\?)?\.success\)/);
      expect(firstCheck, f).toBeGreaterThan(-1);
      expect(firstOutcome, f).toBeGreaterThan(firstCheck);
    }
  });

  it.each(['screens/practice/LibraryPages.tsx', 'screens/practice/CoachPlanBar.tsx'])('%s: a destructive confirm key has no feel="warning"', (f) => {
    expect(src(f)).not.toMatch(/feel="warning"/);
  });

  it("the Bell's Keep until tomorrow is a snooze that landed: success", () => {
    expect(readFileSync(join(ROOT, 'shell/BellSheet.tsx'), 'utf8')).toMatch(/haptic\('success'\);\s*toast\(\{ title: 'Kept until tomorrow' \}\)/);
  });
});
