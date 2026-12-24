import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import type { ToolContext } from '../engine/tool';
import type { ToolEnvelope } from '../provenance';
import { showVisual, toBlockSpecs, withBareRefs } from '../readers-direct';

/**
 * Staging, 12 Nov: the model names a read the way it was cited to it, `read:e1`, and show_visual's reads are keyed `e1`. Two
 * of four chart questions came back "no usable read named read:e1" and the coach got the answer in words.
 */
const putts: ToolEnvelope = {
  summary: 'Putts by distance',
  measurements: [],
  series: [],
  detail: { kind: 'putt_profile', profile: { buckets: [{ id: '0-3', label: '0–3 ft', attempts: 10, made: 9, rate: 0.9 }, { id: '3-5', label: '3–5 ft', attempts: 15, made: 14, rate: 0.93 }] } },
  coverage: 'complete',
  coverage_note: null,
  as_of: '2026-11-12T00:00:00.000Z',
};
const ctx = { reads: new Map([['e1', putts]]) } as unknown as ToolContext;
const parts = (r: unknown) => ((r as { parts?: Array<{ type: string }> }).parts ?? []).map((p) => p.type);

describe('show_visual takes a read by either name', () => {
  it('draws a block whose ref is the cited source, read:e1', async () => {
    const r = await showVisual.run(ctx, { kind: 'compose', title: 'Putts by distance', blocks: [{ type: 'putt_profile', ref: 'read:e1' }] });
    expect(parts(r)).toEqual(['data-visual-composition']);
  });

  it('draws the same block named e1', async () => {
    const r = await showVisual.run(ctx, { kind: 'compose', title: 'Putts by distance', blocks: [{ type: 'putt_profile', ref: 'e1' }] });
    expect(parts(r)).toEqual(['data-visual-composition']);
  });

  it('strips the prefix from ref, refs and evidenceRefs, and leaves other names alone', () => {
    const out = withBareRefs({ kind: 'compose', title: 't', evidenceRefs: ['read:e2'], blocks: [{ type: 'compare', refs: ['read:e1', 'e3'] }, { type: 'trend', ref: 'xread:e4' }] });
    expect(out.evidenceRefs).toEqual(['e2']);
    expect(out.blocks?.[0]?.refs).toEqual(['e1', 'e3']);
    expect(out.blocks?.[1]?.ref).toBe('xread:e4');
  });
});

/** Production, 15 Nov to 18 Dec 2026: five designs came back "invalid input: blocks.0" for one of the slips below, and took the good block with them. */
describe('show_visual reads a design the way it was meant', () => {
  it('takes one read or one measure in either field', () => {
    expect(toBlockSpecs([{ type: 'split', ref: 'e2' }])[0]).toMatchObject({ refs: ['e2'] });
    expect(toBlockSpecs([{ type: 'trend', refs: ['e1'] }])[0]).toMatchObject({ ref: 'e1' });
    expect(toBlockSpecs([{ type: 'bars', ref: 'e1', metricIds: ['sg_total'] }])[0]).toMatchObject({ metricId: 'sg_total' });
    expect(toBlockSpecs([{ type: 'chart', ref: 'e1', mark: 'bar', by: 'player', metricId: 'sg_putting' }])[0]).toMatchObject({ refs: ['e1'], metricIds: ['sg_putting'] });
    // Two reads for a block that draws one is a real choice, so it is not guessed.
    expect((toBlockSpecs([{ type: 'trend', refs: ['e1', 'e2'] }])[0] as { ref?: string }).ref).toBeUndefined();
  });

  it('draws the good block when another is incomplete, and names the one it left out', async () => {
    const r = (await showVisual.run(ctx, { kind: 'compose', title: 'Putts by distance', blocks: [{ type: 'chart', ref: 'e1' }, { type: 'putt_profile', ref: 'e1' }] })) as { parts?: unknown[]; progress_detail?: string };
    expect(parts(r)).toEqual(['data-visual-composition']);
    expect(JSON.stringify(r)).toMatch(/Not drawn: block 1 \(chart\): mark/);
    expect(r.progress_detail).toBe('1 block not drawn');
  });

  it('refuses, and says which block and why, when none is complete', async () => {
    const r = (await showVisual.run(ctx, { kind: 'compose', title: 'Putts by distance', blocks: [{ type: 'chart', ref: 'e1' }] })) as { progress_detail?: string };
    expect(parts(r)).toEqual([]);
    expect(r.progress_detail).toMatch(/^invalid input: block 1 \(chart\)/);
  });

  it('a title with a number costs the number, not the chart, and is not counted as a missing block', async () => {
    const r = (await showVisual.run(ctx, { kind: 'compose', title: 'Team putting, last 10 rounds', blocks: [{ type: 'putt_profile', ref: 'e1' }] })) as { progress_detail?: string };
    expect(parts(r)).toEqual(['data-visual-composition']);
    expect(JSON.stringify(r)).toMatch(/Shown: Team putting \(putt_profile\)\. Drawn with a change: the title held a number/);
    expect(r.progress_detail).toBeUndefined();
  });
});
