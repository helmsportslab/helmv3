import { describe, expect, it } from 'vitest';
import { isStateCode, stateCodeFrom } from '../recruit-rules';

describe('stateCodeFrom', () => {
  it.each([
    ['nv', 'NV'],
    ['Nevada', 'NV'],
    [' nebraska ', 'NE'],
    ['ARKANSAS', 'AR'],
    ['West  Virginia', 'WV'],
    ['Washington', 'WA'],
    ['Washington, D.C.', 'DC'],
    ['N.C.', 'NC'],
    ['Québec', 'QC'],
    ['Puerto Rico', 'PR'],
  ])('%s is %s', (typed, code) => expect(stateCodeFrom(typed)).toBe(code));

  it.each(['', 'N', 'ZZ', 'Nevad', 'Carolina', 'constructor'])('%s is no state', (typed) => expect(stateCodeFrom(typed)).toBeNull());

  it('every code the save takes has a name, and every name gives a code the save takes', async () => {
    const { STATE_NAMES } = await import('../recruit-rules');
    for (const [code, name] of Object.entries(STATE_NAMES)) {
      expect(isStateCode(code)).toBe(true);
      expect(stateCodeFrom(name)).toBe(code);
    }
    expect(Object.keys(STATE_NAMES)).toHaveLength(50 + 1 + 5 + 13);
  });
});
