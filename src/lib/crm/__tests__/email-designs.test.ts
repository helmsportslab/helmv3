// Anyone can get one of these, so each has to pass the checks as it is, and be readable in every mail program.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BOOK_IN_EMAIL } from '../booking-link';
import { composeEmail } from '../compose-email';
import { COLORS, DESIGNS } from '../email-designs';
import { partsOf, readsSame, withPart } from '../email-words';
import { NO_SETTINGS } from '../settings';
import { lintTemplate } from '../spam-compliance';

const me = { signOff: 'Sam', bookingUrl: 'https://book.example.edu/sam', postalAddress: '12 Main Street, Springfield, NC 27000' };
const DEMO = 'https://helmsportslabs.com/golf/demo?ref={email}';
const each = DESIGNS.map((d) => [d.name, d] as const);
const wordsIn = (html: string) => partsOf(html).filter((p) => p.kind !== 'preview' && !p.inside).map((p) => p.text).join(' ');

const channel = (hex: string, at: number) => {
  const c = parseInt(hex.slice(at, at + 2), 16) / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const light = (hex: string) => 0.2126 * channel(hex, 1) + 0.7152 * channel(hex, 3) + 0.0722 * channel(hex, 5);
const ratio = (a: string, b: string) => {
  const [dark, bright] = [light(a), light(b)].sort((x, y) => x - y);
  return (bright! + 0.05) / (dark! + 0.05);
};

/** Every picture in it: the file has to be ours and there, drawn in its own shape (or it is squashed), and said in words. */
const checkPictures = (html: string) => {
  const drawn = [...html.matchAll(/<img src="https:\/\/helmsportslabs\.com\/([^"]+)" alt="([^"]*)" width="(\d+)" height="(\d+)"/g)];
  expect(drawn.length).toBe(html.split('<img').length - 1);
  for (const [, file, alt, width, height] of drawn) {
    const bytes = readFileSync(`public/${file}`);
    const [w, h] = file!.endsWith('.png') ? [bytes.readUInt32BE(16), bytes.readUInt32BE(20)] : jpegSize(bytes);
    expect(Math.abs(Number(width) / Number(height) / (w / h) - 1), `${file} keeps its shape`).toBeLessThan(0.01);
    expect(bytes.length, `${file} is quick to load`).toBeLessThan(200_000);
    expect(alt, `${file} is said in words`).not.toBe('');
  }
  return drawn.map(([, file]) => file);
};
const jpegSize = (bytes: Buffer): [number, number] => {
  for (let at = 2; at < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) if (bytes[at + 1]! >= 0xc0 && bytes[at + 1]! <= 0xc2) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
  throw new Error('no size in it');
};

describe('starting designs', () => {
  it.each(each)('%s carries the Clubhouse wheel, and its pictures are whole', (_name, design) => {
    expect(checkPictures(design.html(me)).join(' ')).toMatch(/email\/golfhelm(-mark)?\.png/);
  });
  it('the letter around a plain email carries it too', () => {
    const { html } = composeEmail({ subject: 'Hello', body: 'Hi', format: 'plain' }, { id: 'c', email: 'a@example.edu', name: 'Sam' }, { unsubscribeUrl: 'https://example.edu/u' });
    expect(checkPictures(html!)).toEqual(['email/golfhelm-mark.png']);
  });
  it.each(each)('%s has nothing to fix', (_name, design) => {
    const { checks } = lintTemplate({ subject: design.subject, body: design.html(me), format: 'html', postalAddress: me.postalAddress });
    expect(checks.filter((c) => c.level !== 'pass')).toEqual([]);
  });
  it.each(each)('%s is short, and says only what is true for everyone', (_name, design) => {
    const words = wordsIn(design.html({ ...me, postalAddress: '' }));
    expect(words.split(/\s+/).length).toBeGreaterThanOrEqual(60);
    expect(words.split(/\s+/).length).toBeLessThanOrEqual(120);
    expect(`${design.subject} ${design.name} ${design.when} ${design.html(me)}`).not.toMatch(/—|&mdash;/);
    expect(`${design.subject} ${words}`).not.toMatch(/\$|\bfree\b|\d|conference|\b(?:now|today|hurry|soon|last chance)\b/i);
  });
  it.each(each)('%s reads whole to someone with nothing on file, from a sender with nothing saved', (_name, design) => {
    const { subject, text } = composeEmail({ subject: design.subject, body: design.html(NO_SETTINGS), format: 'html' }, { id: 'c', email: 'a@example.edu', name: '' }, { unsubscribeUrl: 'https://x.example.edu/u' });
    expect(`${subject}\n${text}`).not.toMatch(/[{}]| ,|undefined|null/);
    expect(text).toContain('Hi Coach,');
    expect(text).toContain('https://helmsportslabs.com/golf/demo?ref=a@example.edu');
  });
  it.each(each)('%s has one way in, to the demo, and a way out', (_name, design) => {
    const parts = partsOf(design.html(me));
    expect(parts.filter((p) => p.href === DEMO)).toHaveLength(1);
    // A letter has a link, as a person would write it. Everything else has one button.
    expect(parts.filter((p) => p.kind === 'button').map((p) => p.href)).toEqual(design.id === 'letter' ? [] : [DEMO]);
    expect(parts.find((p) => p.text === 'Unsubscribe')?.href).toBe('{unsubscribe_url}');
    expect(parts[0]?.kind).toBe('preview');
    expect(parts.find((p) => p.text === 'Pick a time that suits you')?.href).toBe(BOOK_IN_EMAIL);
  });
  it.each(each)('%s keeps its bytes when a piece is saved as it was, and reads as typed when it is changed', (_name, design) => {
    const html = design.html(me);
    for (const part of partsOf(html)) {
      expect(withPart(html, part.id, { text: part.text, href: part.href })).toBe(html);
      const next = partsOf(withPart(html, part.id, { text: `${part.text} and more` }));
      expect(readsSame(next.find((p) => p.id === part.id)!.text, `${part.text} and more`)).toBe(true);
    }
  });
  it.each(each)('%s escapes the sender, and leaves out an address that is no link', (_name, design) => {
    const html = design.html({ signOff: '<b>Sam</b> & "Co"', bookingUrl: 'javascript:alert(1)', postalAddress: '9 Oak & Elm <Ave>' });
    expect(html).toContain('&lt;b&gt;Sam&lt;/b&gt; &amp; &quot;Co&quot;');
    expect(html).toContain('9 Oak &amp; Elm &lt;Ave&gt;');
    expect(html).not.toContain('javascript:');
  });
  it('can be read on its own colours', () => {
    const pairs = [[COLORS.onGreen, COLORS.green], ...[COLORS.ink, COLORS.text, COLORS.quiet, COLORS.green].map((ink) => [ink, COLORS.paper])] as const;
    for (const [ink, paper] of pairs) expect(ratio(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
  });
});
