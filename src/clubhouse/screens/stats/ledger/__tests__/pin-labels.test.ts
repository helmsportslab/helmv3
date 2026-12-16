/**
 * The trend's tournament names (review-team pass 2026-12-16): at phone width two events a week apart printed on top of each other,
 * and the first was cut off at the chart's left edge.
 */
import { describe, expect, it } from 'vitest';
import { placePinLabels } from '../ledger-model';

const bounds = { minX: 0, maxX: 330 };
const box = (l: { text: string; x: number; anchor: string }, charW = 7.5) => {
  const w = l.text.length * charW;
  const start = l.anchor === 'start' ? l.x : l.anchor === 'end' ? l.x - w : l.x - w / 2;
  return [start, start + w] as const;
};

describe('placePinLabels', () => {
  it('drops a name that would print over the one before it, and keeps its own pin out of the way', () => {
    const out = placePinLabels(
      [
        { id: 'a', name: 'Harbor Lakes', x: 220 },
        { id: 'b', name: 'Whispering Pines Invitational', x: 245 },
      ],
      bounds,
    );
    expect(out.map((l) => l.id)).toEqual(['a']);
  });

  it('keeps names that clear each other, and no two kept names overlap', () => {
    const out = placePinLabels(
      [
        { id: 'c', name: 'Stonegate Collegiate', x: 160 },
        { id: 'a', name: 'Cedar Ridge', x: 20 },
        { id: 'd', name: 'Harbor Lakes', x: 300 },
      ],
      bounds,
    );
    expect(out.map((l) => l.id)).toEqual(['a', 'c', 'd']);
    const boxes = out.map((l) => box(l));
    for (let i = 1; i < boxes.length; i++) expect(boxes[i]![0]).toBeGreaterThanOrEqual(boxes[i - 1]![1]);
  });

  it('anchors a name near an edge to that edge so it stays inside the chart', () => {
    const [first, last] = placePinLabels(
      [
        { id: 'a', name: 'Stonegate Collegiate', x: 12 },
        { id: 'b', name: 'Whispering Pines', x: 325 },
      ],
      bounds,
    );
    expect(first).toMatchObject({ anchor: 'start', x: 0 });
    expect(last).toMatchObject({ anchor: 'end', x: 330 });
    for (const l of [first!, last!]) {
      const [s, e] = box(l);
      expect(s).toBeGreaterThanOrEqual(0);
      expect(e).toBeLessThanOrEqual(330);
    }
  });

  it('shortens a long name to 18 characters', () => {
    const [l] = placePinLabels([{ id: 'a', name: 'Stonegate Collegiate Invitational', x: 165 }], bounds);
    expect(l!.text).toBe('Stonegate Collegi…');
  });
});
