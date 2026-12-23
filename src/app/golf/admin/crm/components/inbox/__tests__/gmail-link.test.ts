import { describe, expect, it } from 'vitest';
import { gmailLink } from '../gmail-link';

describe('gmailLink', () => {
  it('searches by the Message-ID header, without its brackets', () => {
    expect(gmailLink('<abc+1@mail.school.edu>')).toBe('https://mail.google.com/mail/u/0/#search/rfc822msgid%3Aabc%2B1%40mail.school.edu');
  });

  it('opens a message that only has Gmail’s id', () => {
    expect(gmailLink('gmail:18f2a')).toBe('https://mail.google.com/mail/u/0/#all/18f2a');
  });

  it('has no link without an id', () => {
    expect(gmailLink(null)).toBeNull();
    expect(gmailLink(' ')).toBeNull();
  });
});
