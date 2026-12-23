import { describe, expect, it } from 'vitest';
import { activeBody, withActiveLayout, type PlanBodyV2 } from '../model';

const block = (id: string) => ({ id, kind: 'team' as const, title: id, len: 30, coach: null, note: '', place: 'Range', drill: null });
const draft = { v: 2, focus: '', notes: '', place: '', arrivalBufferMin: 15, bring: [], players: [], groups: [], variants: { main: { blocks: [block('dry')] }, rain: { blocks: [block('wet')] } } } as unknown as PlanBodyV2;

describe('the layout that is on (PRAC-C12)', () => {
  it('is the rain one only when it is on and there is one', () => {
    expect(activeBody(draft, 'rain').variants.main.blocks[0]?.id).toBe('wet');
    expect(activeBody(draft, 'main')).toBe(draft);
    expect(activeBody(draft, undefined)).toBe(draft);
    const dryOnly = { ...draft, variants: { ...draft.variants, rain: null } };
    expect(activeBody(dryOnly, 'rain')).toBe(dryOnly);
  });
  it('an edit made on it goes back where it came from, and the other layout is kept', () => {
    const edit = (b: PlanBodyV2): PlanBodyV2 => ({ ...b, focus: 'Lag', variants: { ...b.variants, main: { blocks: b.variants.main.blocks.map((x) => ({ ...x, len: 20 })) } } });
    const wet = withActiveLayout(draft, 'rain', edit(activeBody(draft, 'rain')));
    expect([wet.focus, wet.variants.main.blocks[0]?.len, wet.variants.rain?.blocks[0]?.len]).toEqual(['Lag', 30, 20]);
    const dry = withActiveLayout(draft, 'main', edit(activeBody(draft, 'main')));
    expect([dry.variants.main.blocks[0]?.len, dry.variants.rain?.blocks[0]?.len]).toEqual([20, 30]);
  });
});
