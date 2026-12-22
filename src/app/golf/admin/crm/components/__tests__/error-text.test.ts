import { describe, expect, it } from 'vitest';
import { errorText } from '../error-text';

describe('errorText', () => {
  it('shows a real message, and a plain one when Next.js hid it', () => {
    expect(errorText(new Error('Reconnect it in Settings'))).toBe('Reconnect it in Settings');
    const hidden = Object.assign(new Error('An error occurred in the Server Components render.'), { digest: '123' });
    expect(errorText(hidden)).toBe('Please try again.');
    expect(errorText(undefined, 'Could not load this mail')).toBe('Could not load this mail');
  });
});
