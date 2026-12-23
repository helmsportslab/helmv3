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

/** Mail programs draw a picture at the size it is given, so a wrong pair squashes it. */
const logoIsSquashed = (html: string) => {
  const png = readFileSync('public/helm-golf-logo-transparent.png');
  const [width, height] = [png.readUInt32BE(16), png.readUInt32BE(20)];
  const drawn = html.match(/helm-golf-logo-transparent\.png"[^>]*?width="(\d+)" height="(\d+)"/);
  expect(drawn, 'the logo is there, with its size').not.toBeNull();
  return Math.abs(Number(drawn![1]) / Number(drawn![2]) / (width / height) - 1) > 0.03;
};

describe('starting designs', () => {
  it.each(each)('%s keeps the shape of the logo', (_name, design) => {
    expect(logoIsSquashed(design.html(me))).toBe(false);
  });
  it('the letter around a plain email keeps it too', () => {
    const { html } = composeEmail({ subject: 'Hello', body: 'Hi', format: 'plain' }, { id: 'c', email: 'a@example.edu', name: 'Sam' }, { unsubscribeUrl: 'https://example.edu/u' });
    expect(logoIsSquashed(html!)).toBe(false);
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
  it.each(each)('%s has one button, to the demo, and a way out', (_name, design) => {
    const parts = partsOf(design.html(me));
    expect(parts.filter((p) => p.kind === 'button').map((p) => p.href)).toEqual([DEMO]);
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
    const pairs = [[COLORS.onGreen, COLORS.green], [COLORS.green, COLORS.card], [COLORS.text, COLORS.card], [COLORS.text, COLORS.wash], [COLORS.ink, COLORS.card], [COLORS.quiet, COLORS.page], [COLORS.onDeep, COLORS.deep], [COLORS.ink, COLORS.wash], [COLORS.quiet, COLORS.wash]] as const;
    for (const [ink, paper] of pairs) expect(ratio(ink, paper), `${ink} on ${paper}`).toBeGreaterThanOrEqual(4.5);
  });
});
