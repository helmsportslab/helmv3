/**
 * A page's HTML as a tree, for reading staff tables. It covers what those pages use: unclosed cells and rows, void
 * tags, scripts and entities. One pass over the text, so a page built to be slow can't make it slow.
 */
export interface El {
  tag: string;
  attrs: Record<string, string>;
  children: Array<El | string>;
  parent: El | null;
}

const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
/** Their content isn't words on the page. */
const SKIPPED = new Set(['script', 'style', 'svg', 'noscript', 'template', 'textarea', 'iframe', 'select']);
/** Opening one of these ends the open ones named, as far up as the nearest `within`. */
const ENDS = new Map(Object.entries({
  td: { closes: ['td', 'th'], within: ['tr', 'table'] },
  th: { closes: ['td', 'th'], within: ['tr', 'table'] },
  tr: { closes: ['td', 'th', 'tr'], within: ['table'] },
  tbody: { closes: ['td', 'th', 'tr', 'thead', 'tbody', 'tfoot'], within: ['table'] },
  thead: { closes: ['td', 'th', 'tr', 'thead', 'tbody', 'tfoot'], within: ['table'] },
  tfoot: { closes: ['td', 'th', 'tr', 'thead', 'tbody', 'tfoot'], within: ['table'] },
  li: { closes: ['li'], within: ['ul', 'ol'] },
  dt: { closes: ['dt', 'dd'], within: ['dl'] },
  dd: { closes: ['dt', 'dd'], within: ['dl'] },
  p: { closes: ['p'], within: ['div', 'td', 'th', 'li', 'section', 'article', 'table'] },
}));
const NAMED = new Map(Object.entries({
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', ndash: '–', mdash: '—',
  bull: '•', middot: '·', aacute: 'á', eacute: 'é', iacute: 'í', oacute: 'ó', uacute: 'ú', ntilde: 'ñ', uuml: 'ü', ouml: 'ö', auml: 'ä',
  egrave: 'è', ccedil: 'ç', oslash: 'ø', aring: 'å', commat: '@', period: '.', lpar: '(', rpar: ')',
}));
/** The deepest of 661 real pages has 75. Every element looks up through the ones around it, so more of them is slower. */
const MAX_DEPTH = 100;
/** No name, title or address on a staff page is longer, and patterns run on nothing longer. */
const MAX_LINE = 300;

export function decodeEntities(text: string): string {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,8});/gi, (whole, code: string) => {
    if (code[0] !== '#') return NAMED.get(code.toLowerCase()) ?? whole;
    const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : Number(code.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

function attributesOf(source: string): Record<string, string> {
  const attrs: Record<string, string> = Object.create(null) as Record<string, string>;
  for (const [, name, double, single, bare] of source.slice(0, 10_000).matchAll(/([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g)) {
    const key = name!.toLowerCase();
    if (!(key in attrs)) attrs[key] = decodeEntities(double ?? single ?? bare ?? '');
  }
  return attrs;
}

/** Where a tag that starts at `from` ends, minding a `>` inside quotes. */
function endOfTag(html: string, from: number): number {
  let quote = '';
  for (let i = from; i < html.length; i += 1) {
    const c = html[i]!;
    if (quote) {
      if (c === quote) quote = '';
    } else if ((c === '"' || c === "'") && html[i - 1] === '=') quote = c;
    else if (c === '>') return i;
  }
  return -1;
}

export function parseHtml(html: string): El {
  const root: El = { tag: '#root', attrs: {}, children: [], parent: null };
  // Only A to Z: some other capitals grow when made small, and then nothing would line up.
  const lower = html.replace(/[A-Z]+/g, (word) => word.toLowerCase());
  let open = root;
  let depth = 0;
  /** How many of each tag are open, so that nobody climbs the page for one that isn't. */
  const opened = new Map<string, number>();
  const leave = () => {
    opened.set(open.tag, opened.get(open.tag)! - 1);
    open = open.parent!;
    depth -= 1;
  };
  const closeTo = (el: El) => {
    while (open !== el) leave();
    if (open.parent) leave();
  };

  let at = 0;
  while (at < html.length) {
    const lt = html.indexOf('<', at);
    const text = html.slice(at, lt === -1 ? html.length : lt);
    if (text) open.children.push(decodeEntities(text));
    if (lt === -1) break;

    if (html.startsWith('<!--', lt)) {
      const end = html.indexOf('-->', lt + 4);
      at = end === -1 ? html.length : end + 3;
      continue;
    }
    const next = lower.charCodeAt(lt + 1);
    const closing = html[lt + 1] === '/';
    if (html[lt + 1] === '!' || html[lt + 1] === '?') {
      const end = html.indexOf('>', lt);
      at = end === -1 ? html.length : end + 1;
      continue;
    }
    if (!closing && !(next >= 97 && next <= 122)) {
      open.children.push('<');
      at = lt + 1;
      continue;
    }
    const end = endOfTag(html, lt + 1);
    if (end === -1) break;
    const inside = html.slice(lt + (closing ? 2 : 1), end);
    const tag = /^[a-z][a-z0-9:-]*/i.exec(inside)?.[0].toLowerCase();
    at = end + 1;
    if (!tag) continue;

    if (closing) {
      if (!opened.get(tag)) continue;
      // A stray `</div>` in a cell must not close the table around it.
      for (let el: El | null = open; el && el !== root; el = el.parent) {
        if (el.tag === tag) {
          closeTo(el);
          break;
        }
        if (el.tag === 'table' || (el.tag === 'td' && !['tr', 'table', 'tbody', 'thead', 'tfoot'].includes(tag))) break;
      }
      continue;
    }

    // A tag can be called “constructor”.
    const rule = ENDS.get(tag);
    if (rule?.closes.some((name) => opened.get(name))) {
      let last: El | null = null;
      for (let el: El | null = open; el && el !== root && !rule.within.includes(el.tag); el = el.parent) if (rule.closes.includes(el.tag)) last = el;
      if (last) closeTo(last);
    }
    if (SKIPPED.has(tag)) {
      if (!inside.endsWith('/')) {
        const close = lower.indexOf(`</${tag}`, at);
        const after = close === -1 ? -1 : html.indexOf('>', close);
        at = after === -1 ? html.length : after + 1;
      }
      continue;
    }
    const el: El = { tag, attrs: attributesOf(inside.slice(tag.length)), children: [], parent: open };
    open.children.push(el);
    if (!VOID.has(tag) && !(inside.endsWith('/') && tag.includes('-')) && depth < MAX_DEPTH) {
      open = el;
      depth += 1;
      opened.set(tag, (opened.get(tag) ?? 0) + 1);
    }
  }
  return root;
}

const BLOCKS = new Set(['p', 'div', 'br', 'li', 'td', 'th', 'tr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'dd', 'dt', 'section', 'article', 'ul', 'ol', 'table']);

/** Its text with a line break around each block, up to `most` characters and elements. `whole` is false when it is longer. */
function gather(el: El, most: number): { text: string; whole: boolean } {
  let text = '';
  let left = most;
  const walk = (node: El | string): boolean => {
    if (typeof node === 'string') {
      text += (node.length > left ? node.slice(0, left) : node).replace(/\s+/g, ' ');
      left -= node.length;
      return left >= 0;
    }
    left -= 1;
    if (left < 0) return false;
    const block = BLOCKS.has(node.tag);
    if (block) text += '\n';
    const whole = node.children.every(walk);
    if (block) text += '\n';
    return whole;
  };
  const whole = walk(el);
  return { text, whole };
}

/** Its first `most` characters, never half of a pair: the database refuses one. */
export const cutTo = (text: string, most: number) => text.slice(0, most).replace(/\p{Cs}$/u, '').trim();

/** Without what can't be seen or stored: control and direction characters, icons, and half of a pair. */
const tidy = (line: string) => line.replace(/[\s\u00a0\u200b]+/g, ' ').trim().slice(0, MAX_LINE).replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Co}]+/gu, '').trim();

const linesFrom = (text: string) => text.split('\n').map(tidy).filter(Boolean);

/** The words in it, one line for each block. A line longer than any on a staff page is cut. */
export const linesOf = (el: El): string[] => linesFrom(gather(el, Infinity).text);

/** The same, or null when it holds more than `most` characters and elements: too much to be one person's. */
export function fewLinesOf(el: El, most: number): string[] | null {
  const { text, whole } = gather(el, most);
  return whole ? linesFrom(text) : null;
}

export const textOf = (el: El): string => linesOf(el).join(' ');

/** Every word, however long the line, to look for something in all of a page. */
export const allTextOf = (el: El): string => gather(el, Infinity).text;

/** Every element under it that fits, in page order. */
export function findAll(el: El, fits: (el: El) => boolean): El[] {
  const found: El[] = [];
  const walk = (node: El | string) => {
    if (typeof node === 'string') return;
    if (fits(node)) found.push(node);
    node.children.forEach(walk);
  };
  el.children.forEach(walk);
  return found;
}

/** A table's own rows, and not those of a table inside it. */
export function rowsOf(table: El): El[] {
  const rows: El[] = [];
  const walk = (node: El | string) => {
    if (typeof node === 'string' || node.tag === 'table') return;
    if (node.tag === 'tr') rows.push(node);
    node.children.forEach(walk);
  };
  table.children.forEach(walk);
  return rows;
}

export const byTag = (el: El, ...tags: string[]): El[] => findAll(el, (node) => tags.includes(node.tag));
