import { describe, expect, it } from 'vitest';
import { insertAt, tokensIn } from '../template-words';

describe('templates', () => {
  it('puts a detail where the cursor is, over anything selected', () => {
    expect(insertAt('Hi there', '{first_name}', 3, 8)).toEqual({ text: 'Hi {first_name}', cursor: 15 });
  });
  it('lists the details an email fills in', () => {
    expect(tokensIn('Hi {first_name} at {school}, {not_one}').sort()).toEqual(['first_name', 'school']);
  });
});
