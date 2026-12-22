import { describe, expect, it } from 'vitest';
import { oneLine, withoutLinks } from '../typed-text';

describe('what a visitor typed', () => {
  it('stays on one line', () => {
    expect(oneLine('  Sam\r\n\tJones\u2028Coach ')).toBe('Sam Jones Coach');
  });
  it('holds no link, and an ordinary name or school is left alone', () => {
    expect(withoutLinks('see https://evil.example/x or www.evil.example')).toBe('see https: //evil. example/x or www. evil. example');
    expect(withoutLinks("St. Mary's College")).toBe("St. Mary's College");
  });
});
