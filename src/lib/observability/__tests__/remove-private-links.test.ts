import { describe, expect, it } from 'vitest';
import { removePrivateLinks } from '../remove-private-links';

const PART = 'invented0123456789abcdef0123456789abcdef';
const clean = (message: string) => removePrivateLinks({ message }).message;

describe('removePrivateLinks', () => {
  it.each([
    ['plain', `/api/calendar/coach/${PART}`, '/api/calendar/coach/[redacted]'],
    ['followed by punctuation', `(at /api/calendar/feeds/${PART}), again`, '(at /api/calendar/feeds/[redacted] again'],
    ['with a query', `/api/calendar/feeds/${PART}?x=1#y`, '/api/calendar/feeds/[redacted]?x=1#y'],
    ['encoded', `/x?u=%2Fapi%2Fcalendar%2Fcoach%2F${PART}&v=1`, '/x?u=%2Fapi%2Fcalendar%2Fcoach%2F[redacted]&v=1'],
    ['encoded twice', `/x?u=%252Fapi%252Fcalendar%252Fcoach%252F${PART}`, '/x?u=%252Fapi%252Fcalendar%252Fcoach%252F[redacted]'],
    ['inside JSON', `{\\"u\\":\\"/api/calendar/coach/${PART}\\",\\"n\\":1}`, '{\\"u\\":\\"/api/calendar/coach/[redacted]\\",\\"n\\":1}'],
    ['in a database filter', `eq(feed_token, ${PART})`, 'eq(feed_token, [redacted])'],
    ['in a Postgres message', `Key (feed_token)=(${PART}) exists`, 'Key (feed_token)=([redacted]) exists'],
    ['with doubled slashes', `/api//calendar/coach//${PART}`, '/api//calendar/coach//[redacted]'],
    ['cut in the middle of a character', '/api/calendar/coach/abcdefgh\ud83d', '/api/calendar/coach/[redacted]'],
    ['in the route name, in a sentence', 'at (/api/calendar/feeds/[token]): boom', 'at (/api/calendar/feeds/[token]): boom'],
    ['in the route name', '/api/calendar/feeds/[token]/route.ts', '/api/calendar/feeds/[token]/route.ts'],
    ['in another sign-in link', '/api/crm/unsubscribe?c=1&t=abc', '/api/crm/unsubscribe?c=1&t=[redacted]'],
  ])('%s', (_name, from, to) => {
    expect(clean(from)).toBe(to);
  });

  it('finds the private part alone when it is written in another encoding', () => {
    const out = removePrivateLinks({ a: '/api/calendar/coach/invented%2Dprivate%2Dpart%2D0001', b: 'invented-private-part-0001' });
    expect(out).toEqual({ a: '/api/calendar/coach/[redacted]', b: '[redacted]' });
  });

  it('reads a formatted text object as the text it is', () => {
    expect(removePrivateLinks({ message: new String(`at /api/calendar/coach/${PART}`) }).message).toBe('at /api/calendar/coach/[redacted]');
  });

  it('does not search for a short last part, which could be an ordinary word', () => {
    expect(removePrivateLinks({ a: '/api/calendar/coach/undefined', b: 'x is undefined' })).toEqual({
      a: '/api/calendar/coach/[redacted]',
      b: 'x is undefined',
    });
  });

  it('returns a copy, keeps live SDK state, and survives a loop', () => {
    const scope = { live: true };
    const extra: Record<string, unknown> = { url: new URL(`https://a.test/api/calendar/coach/${PART}`) };
    extra.self = extra;
    const event = { extra, sdkProcessingMetadata: { scope, dynamicSamplingContext: { transaction: PART } } };
    const out = removePrivateLinks(event);
    expect(out.extra.url).toBe('https://a.test/api/calendar/coach/[redacted]');
    expect(out.extra.self).toBe(out.extra);
    expect(out.sdkProcessingMetadata.scope).toBe(scope);
    expect(out.sdkProcessingMetadata.dynamicSamplingContext.transaction).toBe('[redacted]');
    expect(event.sdkProcessingMetadata.dynamicSamplingContext.transaction).toBe(PART);
  });

  it('keeps a field named __proto__ as an ordinary field', () => {
    const out = removePrivateLinks({ extra: JSON.parse('{"__proto__":{"polluted":1}}') as object });
    expect(Object.hasOwn(out.extra, '__proto__')).toBe(true);
    expect((out.extra as { polluted?: number }).polluted).toBeUndefined();
  });

  it('stays quick on a large hostile text', () => {
    const start = performance.now();
    clean(`${'/api/calendar/coach/'.repeat(5000)}${'%25'.repeat(20000)} ${'feed_token'.repeat(5000)}`);
    expect(performance.now() - start).toBeLessThan(2000);
  });
});
