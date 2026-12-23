import { describe, expect, it } from 'vitest';
import type { EvidenceInsight } from '@/app/golf/actions/insight-delivery';
import { projectInsightForPlayer } from '@/lib/coachhelm/delivery/player-projection';
import { penalties, slope } from '../../preview/fixtures-coachhelm';
import { toChDeepInsight } from '../coachhelm-dive-shape';
import { isNotEnoughYet } from '../coachhelm-firm';
import { toChInsight } from '../coachhelm-map';
import { READ_CALLS } from '../coachhelm-read-calls';
import { toChReadDetail } from '../coachhelm-read-view-shape';
import { partitionInsights } from '../coachhelm-shape';

/**
 * coachhelm-02: the support pass rates a read `not_enough_yet`, and a player still read "Solid read" on it, because the player's copy
 * lost the rating and the word came from the sample size alone.
 */
const rated = (row: EvidenceInsight, ladder: string | null, over: Record<string, unknown> = {}): EvidenceInsight =>
  ({ ...row, evidence: { ...row.evidence, sample_n: 49, confidence: 1, confidence_reason: '49 observations. Enough for a solid read.', confidence_factors: { sample_adequacy: 1, recency: 1, variance: 1, factors_measured: false }, ...(ladder ? { ladder, support: {} } : {}), ...over } }) as unknown as EvidenceInsight;

const VERDICT = /solid read|early read|thin read/i;

const detail = (row: EvidenceInsight, role: 'coach' | 'player') => {
  const raw = role === 'player' ? projectInsightForPlayer(row) : row;
  const base = toChInsight(raw, { viewer: role === 'player' ? { role: 'player' } : undefined });
  const deep = toChDeepInsight(raw, base, { rounds: new Map(), focusAreas: [], goals: [], themes: null }, (t: string) => t, role);
  return { base, deep, page: toChReadDetail(raw, deep, role, 'Eli', READ_CALLS, {}) };
};

describe('a read with 49 attempts rated not_enough_yet', () => {
  for (const role of ['player', 'coach'] as const) {
    it(`never prints Solid read, or "Enough for a solid read", for a ${role}`, () => {
      const { base, deep, page } = detail(rated(slope('p'), 'not_enough_yet'), role);
      expect(base.evidence.read).toEqual({ level: 1, word: 'Not enough yet' });
      expect(JSON.stringify({ base, deep, page })).not.toMatch(VERDICT);
      const sample = page.sure.rows.find((r) => r.k === 'Sample');
      expect(sample?.text).toMatch(/^49 /);
      if (role === 'coach') expect(sample?.text).toMatch(/Not enough yet\.$/);
    });
  }

  it('a firm read, and one the pass never rated, keep their words', () => {
    expect(toChInsight(projectInsightForPlayer(rated(slope('p'), 'observed'))).evidence.read?.word).toBe('Solid read');
    expect(toChInsight(rated(slope('p'), null)).evidence.read?.word).toBe('Solid read');
  });

  it('the player copy says learning or firm and nothing else of the rating', () => {
    const learning = projectInsightForPlayer(rated(slope('p'), 'not_enough_yet')).evidence as unknown as Record<string, unknown>;
    const firm = projectInsightForPlayer(rated(slope('p'), 'observed')).evidence as unknown as Record<string, unknown>;
    expect(learning.read_state).toBe('learning');
    expect(firm.read_state).toBe('firm');
    for (const k of ['ladder', 'support', 'ladder_reasons', 'what_ladder']) expect(learning).not.toHaveProperty(k);
    expect(isNotEnoughYet(learning)).toBe(true);
    expect(isNotEnoughYet(firm)).toBe(false);
  });
});

describe('reads still learning sit in their own group', () => {
  const card = (row: EvidenceInsight, id: string, ladder: string | null) => toChInsight(rated({ ...row, id } as EvidenceInsight, ladder));

  it('never leads, is not listed with the firm reads, and is not counted as more in the Deep dive', () => {
    const p = partitionInsights([card(slope('p'), 'l1', 'not_enough_yet'), card(penalties('p'), 'f1', 'observed')]);
    expect(p.focus?.id).toBe('f1');
    expect(p.also).toEqual([]);
    expect(p.learning.map((i) => i.id)).toEqual(['l1']);
    expect(p.more).toBe(0);
  });

  it('with nothing firm there is no focus, even one that was asked for', () => {
    const p = partitionInsights([card(slope('p'), 'l1', 'not_enough_yet')], 'l1');
    expect(p.focus).toBeNull();
    expect(p.learning).toHaveLength(1);
  });

  it('a firm card is the shape it was', () => {
    expect('learning' in card(slope('p'), 'f', 'observed')).toBe(false);
  });
});
