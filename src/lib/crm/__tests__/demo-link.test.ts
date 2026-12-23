import { describe, expect, it } from 'vitest';
import { isDemoLink } from '../demo-link';

describe('our demo’s address', () => {
  it.each(['https://helmsportslabs.com/golf/demo', 'helmsportslabs.com/golf/demo?ref=a@x.edu', 'http://www.helmsportslabs.com/demo', ' https://HelmSportsLabs.com/golf/demo/ '])('knows %s', (url) => expect(isDemoLink(url)).toBe(true));
  it.each(['https://helmsportslabs.com/golf/demos', 'https://helmsportslabs.com/book', 'https://calendar.app.google/abc', 'https://example.com/?u=helmsportslabs.com/golf/demo', ''])('leaves %s alone', (url) => expect(isDemoLink(url)).toBe(false));
});
