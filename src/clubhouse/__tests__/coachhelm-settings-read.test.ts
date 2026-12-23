import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { getCoachPhilosophy } from '@/app/golf/actions/insights-shared';
import { START_INSIGHT_DETAIL } from '@/lib/coachhelm/philosophy-map';

/**
 * settings-29: every setting on the CoachHelm page is one CoachHelm or Stats reads. Eighteen controls were saved and read by nothing
 * outside Settings (the priority order, the alert kinds and their thresholds, the delivery choice, three dashboard switches). A new
 * control joins this list with the file that acts on it.
 */
const read = (path: string) => readFileSync(join(process.cwd(), path), 'utf8');

const READ_BY: Record<string, string> = {
  alertSensitivity: 'src/lib/coachhelm/constants.ts',
  minInsightConfidence: 'src/lib/coachhelm/constants.ts',
  minRoundsForSignal: 'src/app/golf/actions/insights-coachhelm.ts',
  minHolePlaysForRanking: 'src/lib/golf/player-signal-settings.ts',
  patternLookbackDays: 'src/app/golf/actions/insights-coachhelm.ts',
  statsBenchmarkWindowDays: 'src/app/golf/actions/stats-data.ts',
  insightVerbosity: 'src/app/golf/actions/insights-coachhelm.ts',
};

const offered = (path: string) => [...new Set([...read(path).matchAll(/\bchange\(\{ (?:\[)?(\w+)/g)].map((m) => m[1]!))].sort();

describe('CoachHelm settings', () => {
  it.each(['src/clubhouse/screens/settings/CoachHelm.tsx', 'src/clubhouse/screens/settings/phone/CoachHelmPhone.tsx'])('%s offers only settings something reads', (page) => {
    expect(offered(page)).toEqual(Object.keys(READ_BY).sort());
  });

  it.each(Object.entries(READ_BY))('%s is acted on in %s', (field, reader) => {
    expect(read(reader)).toMatch(new RegExp(`\\.${field}\\b`));
  });

  it('with no saved row, the page starts on the detail the notes are written with (settings-62)', async () => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: null, error: null }) };
    const used = await getCoachPhilosophy('c1', { from: () => q } as never);
    expect(used.insightVerbosity).toBe(START_INSIGHT_DETAIL);
    expect(START_INSIGHT_DETAIL).toBe('detailed');
    expect(read('src/clubhouse/data/settings.ts')).toContain('insightVerbosity: START_INSIGHT_DETAIL');
  });

  it('the confidence settings reach the engine that writes the notes', () => {
    expect(read('src/app/golf/actions/insights-coachhelm.ts')).toMatch(/effectiveConfidenceThreshold\(philosophy\)/);
  });
});
