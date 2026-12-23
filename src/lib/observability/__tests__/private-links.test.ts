import { describe, expect, it } from 'vitest';
import { cleanAddress, isPrivateLinkPage } from '../private-links';

describe('isPrivateLinkPage', () => {
  it.each(['/golf/reset-password', '/golf/join', '/golf/join/ABC', '/golf/staff/join/x', '/baseball/packet/x', '/lifting/join/x', '/auth/callback'])('%s is private', (path) => {
    expect(isPrivateLinkPage(path)).toBe(true);
  });

  it.each(['/', '/golf', '/golf/joined', '/golf/dashboard/roster', '/golf/signup', '/baseball/dashboard', null, undefined])('%s is counted as before', (path) => {
    expect(isPrivateLinkPage(path)).toBe(false);
  });

  it('an ordinary page opened with a code is private too', () => {
    expect(isPrivateLinkPage('/golf/signup', 'joinCode=ABC')).toBe(true);
    expect(isPrivateLinkPage('/golf/signup', 'utm_source=mail')).toBe(false);
  });
});

describe('cleanAddress', () => {
  it.each([
    ['https://a.test/golf/dashboard', 'https://a.test/golf/dashboard'],
    ['https://a.test/x?token=1&utm_source=mail&utm_campaign=may#frag', 'https://a.test/x?utm_source=mail&utm_campaign=may'],
    ['https://a.test/golf/join/ABC/confirm?x=1', 'https://a.test/golf/join/[code]/confirm'],
    ['/api/calendar/coach/secret', '/api/calendar/coach/[code]'],
    ['$direct', '$direct'],
    ['', ''],
  ])('%s becomes %s', (from, to) => {
    expect(cleanAddress(from)).toBe(to);
  });
});
