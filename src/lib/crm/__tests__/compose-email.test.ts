import { describe, expect, it } from 'vitest';
import { composeEmail } from '../compose-email';
import type { Recipient } from '../merge-tags';

const COACH: Recipient = { id: 'c1', email: 'a@x.edu', name: 'Dr. Alex Reed', school: 'A&M' };
const LINK = 'https://example.com/u?c=1&t=2';
const footer = { unsubscribeUrl: LINK, postalAddress: '1 Main St' };

describe('an HTML template', () => {
  const words = { subject: 'For {school}', body: '<p>Hi <b>{school}</b></p><a href="{unsubscribe_url}">Stop</a>', format: 'html' as const };

  // Escaping the finished page is what sent coaches the raw code.
  it('keeps its own markup and escapes only the details', () => {
    const email = composeEmail(words, COACH, footer);
    expect(email.html).toBe('<p>Hi <b>A&amp;M</b></p><a href="https://example.com/u?c=1&amp;t=2">Stop</a>');
    expect(email.subject).toBe('For A&M');
    expect(email.text).toContain('Hi A&M');
  });

  it('says to reply where no link can be made', () => {
    expect(composeEmail(words, COACH).text).toContain('Stop (reply STOP)');
  });

  it('is recognised by its first line when it was saved as something else', () => {
    expect(composeEmail({ ...words, body: '<!DOCTYPE html><p>Hi</p>', format: 'plain' }, COACH).html).toBe('<!DOCTYPE html><p>Hi</p>');
  });
});

// Google can't say who opened its booking page, so an older template's bare link has to become ours.
describe('a link to book a call', () => {
  const OURS = `https://helmsportslabs.com/book?c=${COACH.id}`;
  it.each(['text', 'plain', 'html'] as const)('is the one that knows whose it is, in %s', (format) => {
    const { html, text } = composeEmail({ subject: 'Hi', body: '<a href="https://calendar.app.google/s9DBb3bKD2teLLBT7">Book</a> or https://calendar.app.google/8b3kwUaiMpprbnxR9.', format }, COACH, footer);
    expect(`${html}${text}`).not.toContain('calendar.app.google');
    expect(html ?? text).toContain(`${OURS}.`);
  });

  it('is the same one when the template has ours already, and leaves other pages alone', () => {
    const words = { subject: 'Hi', body: 'https://helmsportslabs.com/book. https://helmsportslabs.com/books https://helmsportslabs.com/book/x', format: 'text' as const };
    expect(composeEmail(words, COACH).text).toBe(`${OURS}. https://helmsportslabs.com/books https://helmsportslabs.com/book/x`);
    expect(composeEmail(words, { ...COACH, id: '' }).text).toBe(words.body);
  });
});

describe('a Helm letter', () => {
  const words = { subject: 'Hello', body: 'Is 5 < 6 at {school}?', format: 'plain' as const };

  it('has the same greeting, signature and footer in HTML and in plain text', () => {
    const { html, text } = composeEmail(words, COACH, footer);
    expect(text).toBe('Coach Reed,\n\nIs 5 < 6 at A&M?\n\nBest,\nLeah Potter & Nick Rini\nCo-Founders, Helm Sports Labs\nhelmsportslabs.com\n\n1 Main St\nUnsubscribe: https://example.com/u?c=1&t=2');
    for (const part of ['Coach Reed,', 'Is 5 &lt; 6 at A&amp;M?', 'Leah Potter &amp; Nick Rini', '1 Main St', 'href="https://example.com/u?c=1&amp;t=2"']) expect(html).toContain(part);
  });

  it('asks for a reply where no link can be made, and leaves out an address nobody saved', () => {
    const { html, text } = composeEmail(words, COACH);
    expect(text.endsWith('helmsportslabs.com\n\nDon’t want these emails? Reply STOP.')).toBe(true);
    expect(html).toContain('Reply STOP');
    expect(html).not.toContain('null');
  });

  it('greets a coach without a name', () => {
    expect(composeEmail(words, { ...COACH, name: '' }).text).toMatch(/^Hi Coach,/);
  });
});

it('sends plain text as typed, with no HTML', () => {
  expect(composeEmail({ subject: 'Hi', body: 'Hi {first_name}\n', format: 'text' }, COACH, footer)).toEqual({ subject: 'Hi', text: 'Hi Alex', html: null });
});

it('keeps the subject on one line', () => {
  expect(composeEmail({ subject: 'Hi {name}', body: 'x', format: 'text' }, { ...COACH, name: 'Alex\r\nBcc: b@x.edu' }).subject).toBe('Hi Alex Bcc: b@x.edu');
});
