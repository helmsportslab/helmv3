import { describe, expect, it } from 'vitest';
import { DEMO_LINK, isDemoLink, withOurDemoLink } from '../demo-link';

const PAT = '3f0c9a52-6d1e-4b7a-9c55-0a1b2c3d4e5f';
const THEIRS = `${DEMO_LINK}?c=${PAT}`;

describe('a coach’s own demo link', () => {
  it.each([
    ['a new template', 'Look here: https://helmsportslabs.com/demo', `Look here: ${THEIRS}`],
    ['an older one, with their address in it', 'https://helmsportslabs.com/golf/demo?ref={email}.', `${THEIRS}.`],
    ['a link in HTML', '<a href="https://helmsportslabs.com/golf/demo?ref={email}">Go</a>', `<a href="${THEIRS}">Go</a>`],
    ['one that opens CoachHelm', 'https://www.helmsportslabs.com/golf/demo?ref={email}&amp;destination=coachhelm', `${THEIRS}&destination=coachhelm`],
    ['somebody else’s link, pasted', `https://helmsportslabs.com/demo?c=someone-else`, THEIRS],
  ])('is put in %s', (_what, before, after) => expect(withOurDemoLink(before, PAT)).toBe(after));
  it('names nobody in an email to many, and leaves other pages alone', () => {
    expect(withOurDemoLink('https://helmsportslabs.com/golf/demo?ref={email}', '')).toBe(DEMO_LINK);
    for (const other of ['https://helmsportslabs.com/demos', 'https://helmsportslabs.com/golf/demo-day', 'https://helmsportslabs.com/baseball/demo', 'https://example.edu/demo']) expect(withOurDemoLink(other, PAT)).toBe(other);
  });
});

describe('our demo’s address', () => {
  it.each(['https://helmsportslabs.com/golf/demo', 'helmsportslabs.com/golf/demo?ref=a@x.edu', 'http://www.helmsportslabs.com/demo', ' https://HelmSportsLabs.com/golf/demo/ '])('knows %s', (url) => expect(isDemoLink(url)).toBe(true));
  it.each(['https://helmsportslabs.com/golf/demos', 'https://helmsportslabs.com/book', 'https://calendar.app.google/abc', 'https://example.com/?u=helmsportslabs.com/golf/demo', ''])('leaves %s alone', (url) => expect(isDemoLink(url)).toBe(false));
});
