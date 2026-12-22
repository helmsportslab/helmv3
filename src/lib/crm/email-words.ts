/**
 * The words of an HTML email, piece by piece, so a designed email can be changed by someone who doesn't write code.
 *
 * Nothing here builds HTML from a tree: an edit is cut into the original text at the characters that changed. So the
 * tags are never moved or lost, everything around the piece stays byte for byte the same, and a piece keeps its id
 * however often it is edited (ids count tags, and an edit adds no tag but <br>).
 *
 * Pure, with no DOM: the browser and the server both use it.
 */
import { escapeHtml } from './merge-tags';

export interface EmailPart {
  id: string;
  /** `preview` is the hidden line an inbox shows after the subject. */
  kind: 'preview' | 'text' | 'button' | 'link';
  /** As it reads, with a line break for each <br>. Empty once its words were taken out, so they can be put back. */
  text: string;
  href?: string;
  /** For a link in the middle of a paragraph: the paragraph's id. Its words are part of that paragraph's text too. */
  inside?: string;
  /** Set in large type, so it starts a new section. */
  heading?: boolean;
}

/** An <a>. `end` is after its closing tag, or -1 when it has none. */
interface Link { n: number; start: number; openEnd: number; end: number; button: boolean }
/** One stretch of the source inside a piece. */
interface Bit { kind: 'text' | 'br' | 'tag' | 'mark'; start: number; end: number; link: Link | null }
/** What sits between two block tags. */
interface Piece { id: string; bits: Bit[]; link: Link | null; hidden: boolean; heading: boolean }
/** One character as it reads, and where it is in the source: `&amp;` is one, and so is a run of spaces. */
interface Atom { ch: string; start: number; end: number; link: Link | null }
interface Found { part: EmailPart; bits: Bit[]; atoms: Atom[]; link: Link | null }

/** Holds the place of words that were taken out, so an empty piece is still found and new words land where the old were. */
const MARK = '<!--helm:words-->';

const INLINE = new Set('a abbr b bdi bdo big br cite code del em font i ins kbd label mark q s small span strike strong sub sup time tt u var wbr'.split(' '));
const VOID = new Set('area base br col embed hr img input link meta param source track wbr'.split(' '));
/** Nothing to read in these. */
const SKIPPED = new Set('head object script select style svg template textarea title xml'.split(' '));
const BIG = 20;

const NAMED: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: '\'', nbsp: '\u00A0', ensp: '\u2002', emsp: '\u2003', thinsp: '\u2009',
  shy: '\u00AD', zwnj: '\u200C', zwj: '\u200D', lrm: '\u200E', rlm: '\u200F', middot: '·', bull: '•', ndash: '–', mdash: '—',
  hellip: '…', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', laquo: '«', raquo: '»', copy: '©', reg: '®', trade: '™',
  larr: '←', uarr: '↑', rarr: '→', darr: '↓', rsaquo: '›', lsaquo: '‹', infin: '∞', times: '×', divide: '÷', plusmn: '±',
  minus: '−', deg: '°', frac12: '½', frac14: '¼', frac34: '¾', check: '✓', star: '☆', starf: '★', hearts: '♥', cent: '¢',
  pound: '£', euro: '€', sect: '§', eacute: 'é', egrave: 'è', aacute: 'á', iacute: 'í', oacute: 'ó', uacute: 'ú',
  ntilde: 'ñ', ouml: 'ö', uuml: 'ü', auml: 'ä', ccedil: 'ç',
};
const ENTITY = /&(?:#(\d{1,7})|#x([\da-f]{1,6})|([a-z][a-z\d]{1,9}));/iy;
/** Takes no room: soft hyphens, joiners, direction marks. Inbox filler after a preview line is made of these. */
const INVISIBLE = /^(?:\u00AD|\u034F|\u061C|\u115F|\u1160|\u17B4|\u17B5|\u180E|[\u200B-\u200F]|[\u2060-\u2064]|\uFEFF)$/;
const PICTURE = /\p{Extended_Pictographic}|\uFE0F|\p{Emoji_Modifier}/u;
const WORD_START = /^[\p{L}\p{N}'’]/u;
const WORD_END = /[\p{L}\p{N}]$/u;

/** One symbol or a row of dots is decoration. */
const readable = (text: string) => /[\p{L}\p{N}]/u.test(text);

function charOf(code: number): string | null {
  // 128 to 159 mean something else to a browser than to Unicode, so they stay as written.
  const real = code > 0 && code <= 0x10ffff && !(code >= 0x80 && code <= 0x9f) && !(code >= 0xd800 && code <= 0xdfff);
  return real ? String.fromCodePoint(code) : null;
}

/** The characters of `source` from `start` to `end`, with entities read. An entity we don't know stays as written. */
function charsOf(source: string, start: number, end: number, link: Link | null): Atom[] {
  const out: Atom[] = [];
  let at = start;
  while (at < end) {
    let ch = String.fromCodePoint(source.codePointAt(at)!);
    let size = ch.length;
    if (ch === '&') {
      ENTITY.lastIndex = at;
      const m = ENTITY.exec(source);
      const read = m && at + m[0].length <= end ? (m[1] ? charOf(Number(m[1])) : m[2] ? charOf(parseInt(m[2], 16)) : Object.hasOwn(NAMED, m[3]!) ? NAMED[m[3]!]! : null) : null;
      if (m && read !== null) { ch = read; size = m[0].length; }
    }
    out.push({ ch, start: at, end: at + size, link });
    at += size;
  }
  return out;
}
const decoded = (text: string) => charsOf(text, 0, text.length, null).map((a) => a.ch).join('');

const BREAK = '\n';
const isBlank = (atom: Atom | undefined) => atom?.ch === ' ' || atom?.ch === BREAK;

/** What a reader sees of these characters: spaces closed up, none beside a line break, and nothing blank at the ends. */
function reading(chars: ReadonlyArray<Atom & { br?: boolean }>): Atom[] {
  const out: Atom[] = [];
  let space: Atom | null = null;
  for (const c of chars) {
    const last = out.at(-1);
    if (c.br) {
      space = null;
      if (last) out.push({ ...c, ch: BREAK });
    } else if (INVISIBLE.test(c.ch) && !(c.ch === '\u200D' && last && !space && PICTURE.test(last.ch))) {
      continue;
    } else if (/^\s$/.test(c.ch)) {
      if (space && space.end === c.start) space = { ch: ' ', start: space.start, end: c.end, link: space.link };
      else if (!space && last && last.ch !== BREAK) space = { ...c, ch: ' ' };
    } else {
      if (space) out.push(space);
      space = null;
      out.push({ ch: c.ch, start: c.start, end: c.end, link: c.link });
    }
  }
  while (out.at(-1)?.ch === BREAK) out.pop();
  return out;
}
const atomsOf = (source: string, bits: readonly Bit[]) =>
  reading(bits.flatMap((b) => (b.kind === 'text' ? charsOf(source, b.start, b.end, b.link) : b.kind === 'br' ? [{ ch: BREAK, start: b.start, end: b.end, link: b.link, br: true }] : [])));
const textOf = (atoms: readonly Atom[]) => atoms.map((a) => a.ch).join('');

/** What someone typed, read the way the email will be. */
function typed(text: string): string[] {
  let at = 0;
  return reading([...text.replace(/\r\n?/g, '\n')].map((ch) => ({ ch, start: at, end: (at += ch.length), link: null, br: ch === '\n' }))).map((a) => a.ch);
}
/** Whether two texts read the same in an email. "Hello " does as "Hello", so a field can keep a space being typed. */
export const readsSame = (a: string, b: string): boolean => a === b || typed(a).join('') === typed(b).join('');

// ── Tags ──

/** Where the tag that starts at `start` ends. -1 when it never does. */
function tagEnd(html: string, start: number): number {
  let quote = '';
  let value = false;
  for (let i = start + 1; i < html.length; i += 1) {
    const c = html[i]!;
    if (quote) { if (c === quote) quote = ''; }
    else if (c === '>') return i + 1;
    else if (value && (c === '"' || c === '\'')) { quote = c; value = false; }
    else if (c === '=') value = true;
    else if (!/\s/.test(c)) value = false;
  }
  return -1;
}

interface Attribute { value: string; start: number; end: number; quoted: boolean }
const ATTRIBUTE = /([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'<>]+)))?/g;

/** One attribute of a tag, and where its value is inside the tag. */
function attribute(tag: string, name: string): Attribute | null {
  const from = /^<[^\s/>]+/.exec(tag)?.[0].length ?? 0;
  for (const m of tag.slice(from).matchAll(ATTRIBUTE)) {
    if (m[1]!.toLowerCase() !== name) continue;
    const quoted = m[4] === undefined && (m[2] ?? m[3]) !== undefined;
    const value = m[2] ?? m[3] ?? m[4] ?? '';
    const end = from + m.index + m[0].length - (quoted ? 1 : 0);
    return { value, start: end - value.length, end, quoted };
  }
  return null;
}

const HIDDEN = /display\s*:\s*none|visibility\s*:\s*hidden|max-height\s*:\s*0(?![.\d])|(?:^|[;\s])opacity\s*:\s*0(?![.\d])/i;
const OWN_BOX = /display\s*:\s*(?:block|inline-block|table|flex|grid)/i;
const FILLED = /(?:^|[;\s])(?:padding(?:-(?:top|left))?\s*:\s*0*[1-9]|background(?:-color)?\s*:\s*(?!none|transparent))/i;
const BUTTON_CLASS = /(?:^|[\s_-])(?:btn|button|cta)(?:$|[\s_-])/i;
const FONT_SIZE = /(?:^|[;\s])font(?:-size)?\s*:[^;]*?(\d+(?:\.\d+)?)px/i;

/** An open element, with what it hands down to those inside it. */
interface Open { name: string; breaks: boolean; hidden: boolean; big: boolean; link: Link | null; own: Link | null }

/** The email cut at every block tag, picture and Outlook-only block. */
function scan(html: string): { pieces: Piece[]; comments: Array<{ start: number; end: number }> } {
  const pieces: Piece[] = [];
  const comments: Array<{ start: number; end: number }> = [];
  const stack: Open[] = [];
  const top = () => stack.at(-1);
  let n = 0;
  let piece: Piece = { id: 'p0', bits: [], link: null, hidden: false, heading: false };
  const cut = () => {
    if (piece.bits.length > 0) pieces.push(piece);
    piece = { id: `p${n}`, bits: [], link: top()?.link ?? null, hidden: top()?.hidden ?? false, heading: top()?.big ?? false };
  };
  const add = (kind: Bit['kind'], start: number, end: number) => {
    const last = piece.bits.at(-1);
    if (kind === 'text' && last?.kind === 'text' && last.end === start) last.end = end;
    else piece.bits.push({ kind, start, end, link: top()?.link ?? null });
  };

  let at = 0;
  while (at < html.length) {
    const lt = html.indexOf('<', at);
    if (lt !== at) add('text', at, lt < 0 ? html.length : lt);
    if (lt < 0) break;
    at = lt;

    if (html[at + 1] === '!' || html[at + 1] === '?') {
      const isComment = html.startsWith('<!--', at);
      const close = html.indexOf(isComment ? '-->' : '>', at + 2);
      const end = close < 0 ? html.length : close + (isComment ? 3 : 1);
      const words = html.slice(at, end);
      if (words === MARK) add('mark', at, end);
      else {
        n += 1;
        if (isComment) comments.push({ start: at, end });
        // An ordinary note can sit inside a sentence. A condition changes who sees what comes next.
        if (!isComment || /^<!--\s*(?:\[if|<!\[)/i.test(words)) cut();
        else add('tag', at, end);
      }
      at = end;
      continue;
    }

    const name = /^<\/?([a-z][^\s/>]*)/i.exec(html.slice(at, at + 60))?.[1]?.toLowerCase();
    const end = name ? tagEnd(html, at) : -1;
    if (!name || end < 0) {
      add('text', at, at + 1); // "scores < 72"
      at += 1;
      continue;
    }
    const start = at;
    at = end;
    if (name === 'br') { add('br', start, end); continue; }
    n += 1;

    if (html[start + 1] === '/') {
      let from = stack.length - 1;
      while (from >= 0 && stack[from]!.name !== name && !(INLINE.has(name) && !INLINE.has(stack[from]!.name))) from -= 1;
      const open = stack[from]?.name === name ? stack[from]! : null;
      if (open?.own) open.own.end = end;
      if (open) stack.length = from;
      if (open ? open.breaks : !INLINE.has(name)) cut();
      else add('tag', start, end);
      continue;
    }

    const tag = html.slice(start, end);
    if (SKIPPED.has(name) && !tag.endsWith('/>')) {
      const close = new RegExp(`</${name}\\s*>`, 'gi');
      close.lastIndex = end;
      const m = close.exec(html);
      if (m) { at = m.index + m[0].length; cut(); continue; }
    }
    if (VOID.has(name) || (name.includes(':') && tag.endsWith('/>'))) {
      if (name === 'wbr') add('tag', start, end);
      else cut();
      continue;
    }
    const style = decoded(attribute(tag, 'style')?.value ?? '');
    const hides = HIDDEN.test(style) || attribute(tag, 'hidden') !== null;
    const isLink = name === 'a' && attribute(tag, 'href') !== null;
    const button = isLink && (FILLED.test(style) || BUTTON_CLASS.test(attribute(tag, 'class')?.value ?? ''));
    const own: Link | null = isLink ? { n, start, openEnd: end, end: -1, button } : null;
    const size = FONT_SIZE.exec(style)?.[1];
    const breaks = !INLINE.has(name) || hides || button || OWN_BOX.test(style);
    const big = /^h[1-3]$/.test(name) || (size ? Number(size) >= BIG : top()?.big ?? false);
    if (!breaks) {
      add('tag', start, end);
      if (big) piece.heading = true;
    }
    stack.push({ name, breaks, hidden: hides || (top()?.hidden ?? false), big, link: own ?? top()?.link ?? null, own });
    if (breaks) cut();
  }
  cut();
  return { pieces, comments };
}

// ── Pieces to parts ──

function hrefOf(html: string, link: Link): string {
  return decoded(attribute(html.slice(link.start, link.openEnd), 'href')?.value ?? '');
}

function find(html: string, pieces: readonly Piece[]): Found[] {
  const out: Found[] = [];
  const used = new Set<Link>();
  for (const { id, bits, link: around, hidden, heading } of pieces) {
    const atoms = atomsOf(html, bits);
    const text = textOf(atoms);
    const mark = bits.find((b) => b.kind === 'mark');
    if (!readable(text) && !mark) continue;
    if (hidden) {
      // Hidden words further down are for another screen size, not for the inbox.
      if (out.length === 0) out.push({ part: { id, kind: 'preview', text }, bits, atoms, link: null });
      continue;
    }
    const links = [...new Set(atoms.map((a) => a.link))];
    if (atoms.length > 0 && mark?.link && !links.includes(mark.link)) links.push(mark.link); // a link whose words were taken out
    const big = heading && !around?.button;
    const whole = around ?? (atoms.length === 0 ? mark?.link ?? null : links.length === 1 ? links[0]! : null);
    // A link around several pieces has one address, shown at the first of them.
    if (whole && !used.has(whole)) {
      used.add(whole);
      out.push({ part: { id, kind: whole.button ? 'button' : 'link', text, href: hrefOf(html, whole), ...(big && { heading }) }, bits, atoms, link: whole });
      continue;
    }
    out.push({ part: { id, kind: 'text', text, ...(big && { heading }) }, bits, atoms, link: whole });
    if (whole) continue;
    for (const link of links) {
      if (!link) continue;
      const own = bits.filter((b) => b.link === link);
      const words = atomsOf(html, own);
      out.push({ part: { id: `a${link.n}`, kind: 'link', text: textOf(words), href: hrefOf(html, link), inside: id }, bits: own, atoms: words, link });
    }
  }
  return out;
}

/** The readable pieces of an HTML email, in order. */
export const partsOf = (html: string): EmailPart[] => find(html, scan(html).pieces).map((f) => f.part);

// ── Changing one ──

/** Another tag could hold anything a coach typed in a form, and that is no address to send people to. */
const LINK_TAG = /^\{(?:[a-z_]+_)?url\}$/;
/** Whether an address can go in an email: a whole https: or mailto: one, or a tag that is an address itself. */
export function isEmailLink(href: string): boolean {
  const to = href.trim();
  return LINK_TAG.test(to) || /^https:\/\/[^\s/?#]+\.[^\s/?#]+\S*$/i.test(to) || /^mailto:[^\s@]*[@{]\S+$/i.test(to);
}

/** Cuts the new words in where they differ, so bold and links around the rest stay as they are. */
function withWords(html: string, { bits, atoms, link }: Found, text: string): string {
  const want = typed(text);
  let i = 0;
  while (i < atoms.length && i < want.length && atoms[i]!.ch === want[i]) i += 1;
  if (i === atoms.length && i === want.length) return html;
  let tail = 0;
  while (tail < atoms.length - i && tail < want.length - i && atoms.at(-1 - tail)!.ch === want.at(-1 - tail)) tail += 1;
  // A bare "&" or "<" in the source would join up with what is typed after it and become an entity or a tag.
  while (i > 0 && /^[&<]$/.test(html.slice(atoms[i - 1]!.start, atoms[i - 1]!.end))) i -= 1;
  const j = atoms.length - tail;
  const plain = want.slice(i, want.length - tail).join('');
  const words = escapeHtml(plain).replace(/\n/g, '<br>') + (readable(want.join('')) ? '' : MARK);

  const mark = bits.find((b) => b.kind === 'mark');
  /** The link in the middle of the piece that this character is in. */
  const inner = (atom: Atom | undefined) => (atom?.link && atom.link !== link ? atom.link : null);
  let from: number;
  let to: number;
  let put = words;
  if (atoms.length === 0) {
    if (!mark) return html;
    ({ start: from, end: to } = mark);
  } else if (i < j) {
    // Beside a space or a line break the source can hold more blanks that don't show. They go with it.
    from = i > 0 && isBlank(atoms[i]) ? atoms[i - 1]!.end : atoms[i]!.start;
    to = j < atoms.length && isBlank(atoms[j - 1]) ? atoms[j]!.start : atoms[j - 1]!.end;
    // Words that replace a link and its surroundings are the paragraph's, not the link's.
    const anchor = (atoms.slice(i, j).find((a) => !inner(a)) ?? atoms[i]!).start;
    const tags = bits.filter((b) => b.kind === 'tag' && b.start >= from && b.end <= to);
    const source = (list: Bit[]) => list.map((b) => html.slice(b.start, b.end)).join('');
    put = source(tags.filter((b) => b.start < anchor)) + words + source(tags.filter((b) => b.start >= anchor));
  } else {
    const before = atoms[i - 1];
    const after = atoms[i];
    if (before && (!isBlank(before) || !after)) {
      // Finishing the link's last word stays in the link. A new word after it doesn't.
      const left = inner(before);
      from = left && left !== inner(after) && left.end > 0 && !WORD_START.test(plain) ? left.end : before.end;
    } else {
      const next = inner(after);
      from = next && next !== inner(before) && !WORD_END.test(plain) ? next.start : after!.start;
    }
    to = from;
  }

  const cuts = [{ from, to, put }];
  if (mark && !(mark.start >= from && mark.end <= to)) cuts.push({ from: mark.start, to: mark.end, put: '' });
  return cuts.sort((a, b) => b.from - a.from || b.to - a.to).reduce((out, c) => out.slice(0, c.from) + c.put + out.slice(c.to), html);
}

function withHref(html: string, link: Link, href: string): string {
  const at = attribute(html.slice(link.start, link.openEnd), 'href');
  if (!at || decoded(at.value) === href) return html;
  const value = escapeHtml(href).replace(/'/g, '&#39;');
  return html.slice(0, link.start + at.start) + (at.quoted ? value : `"${value}"`) + html.slice(link.start + at.end);
}

const partIn = (html: string, id: string) => find(html, scan(html).pieces).find((f) => f.part.id === id);

/**
 * `html` with one piece changed and every other byte as it was. An address that can't go in an email changes nothing,
 * and neither does an id that isn't there.
 */
export function withPart(html: string, id: string, change: { text?: string; href?: string }): string {
  const href = change.href?.trim();
  const found = partIn(html, id);
  if (!found || (href !== undefined && href !== found.part.href && !isEmailLink(href))) return html;
  const out = change.text === undefined ? html : withWords(html, found, change.text);
  // The words are after the address in the source, so the link is still where it was found.
  return href === undefined || !found.link || found.part.href === undefined ? out : withHref(out, found.link, href);
}

const FOR_OUTLOOK = /^<!--\s*\[if(?![^\]]*!\s*\(?\s*mso)[^\]]*\bmso\b/i;
const COPY_WORDS = /(<(center|a|span|strong|font|p|td)\b[^>]*>)([^<]*)(<\/\2>)/gi;

/**
 * Like withPart(), and changes the copy that Outlook for Windows shows too. A designed button is often there twice, the
 * first time in a comment only Outlook reads. Left alone, coaches on Outlook would get the old words and the old link.
 */
export function withPartInOutlook(html: string, id: string, change: { text?: string; href?: string }): string {
  const { pieces, comments } = scan(html);
  const found = find(html, pieces).find((f) => f.part.id === id);
  const out = withPart(html, id, change);
  if (out === html || !found?.link) return out;

  // The nearest one before the link, with nothing but other comments between them.
  let edge = found.link.start;
  const copy = comments.filter((c) => c.end <= edge).reverse().find((c) => {
    if (html.slice(c.end, edge).trim()) { edge = -1; return false; }
    edge = c.start;
    return FOR_OUTLOOK.test(html.slice(c.start, c.end));
  });
  if (!copy) return out;

  const { text, href = '' } = found.part;
  let done = false;
  const block = html
    .slice(copy.start, copy.end)
    .replace(/(\bhref=")([^"]*)(")/i, (all, open: string, value: string, close: string) =>
      change.href !== undefined && decoded(value) === href ? open + escapeHtml(change.href.trim()) + close : all)
    .replace(COPY_WORDS, (all, open: string, _name: string, words: string, close: string) => {
      if (done || change.text === undefined || !readsSame(decoded(words), text)) return all;
      done = true;
      return open + escapeHtml(typed(change.text).join('')).replace(/\n/g, ' ') + close;
    });
  // Everything that changed in `out` comes after the comment.
  return out.slice(0, copy.start) + block + out.slice(copy.end);
}
