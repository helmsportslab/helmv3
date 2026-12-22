/**
 * What the research says about one product, picked out for reading before a call. The file is written by hand, so a
 * field can be a sentence, a list, a value with its source, or a note that nothing was found. A part with nothing in it
 * is left out: nothing here is guessed or filled in.
 */
export interface ProductProfile {
  /** The company, where it is, and in a few words what it sells. */
  line: string | null;
  since: string | null;
  employees: string | null;
  /** One plain sentence on how it stands to GolfHelm. */
  about: string | null;
  ours: string[];
  theirs: string[];
  /** A comparison that was written as text and not as two lists. */
  compared: string | null;
  goodToKnow: string[];
}

const NOTHING = /^(?:not |unknown\b|none\b|n\/a\b|no single\b)/i;

/** The researchers called their to-do lists lanes. That means nothing here, but that something came from one still counts. */
const plain = (words: string) => words
  .replace(/\bper the lane (?:list|note)|\blane note\b/gi, (found) => (found.startsWith('P') ? 'From the starting list' : 'from the starting list'))
  .replace(/\bcovered in lane \w+/g, 'covered separately')
  .trim();

/** The words of a field, without its source. */
function text(value: unknown): string | null {
  if (typeof value === 'number') return String(value);
  if (typeof value === 'string') return value.trim() && !NOTHING.test(value.trim()) ? plain(value) : null;
  if (value && typeof value === 'object' && !Array.isArray(value) && 'value' in value) return text(value.value);
  return null;
}

function list(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value]).flatMap((v) => text(v) ?? []);
}

const upperFirst = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

/** "2016 (incorporated 10 Feb 2016)" is 2016. A year that is about a parent or one product launch is not the company's. */
function since(value: unknown): string | null {
  const found = /^(about )?(\d{4})(?=$|[.;,]| \()(?! \((?:product launch|parent)\b)/i.exec(text(value) ?? '');
  return found ? upperFirst(`${found[1] ?? ''}${found[2]}`) : null;
}

/** The head count a sentence opens with. One that is about an old sale, one country or a parent company is left out. */
function employees(value: unknown): string | null {
  const found = /^((?:about|around|over|more than|fewer than) )?(\d[\d,]*)(\+|(?:-| to )\d[\d,]*)?(?=$|[.;]|, | \((?!parent)| (average)| people\b)/i.exec(text(value) ?? '');
  if (!found) return null;
  const range = (found[3] ?? '').replace('-', ' to ');
  return upperFirst(`${found[1] ?? (found[4] ? 'About ' : '')}${found[2]}${range}`);
}

/** A name or a place, up to where the sentence starts to explain itself. */
function opening(value: unknown): string | null {
  const first = (text(value) ?? '').replace(/\b(St|Inc|Ltd|Co|Corp)\. /g, '$1.\uE000').split(/;|\. |,? per | \(/)[0]!.replace(/\uE000/g, ' ').trim();
  return first && !/not confirmed|not checked/i.test(first) ? first : null;
}

/** A town and a country. Not a street, and not a sentence about where they might be. */
function place(value: unknown): string | null {
  const first = opening(value)?.replace(/\.$/, '');
  return first && !/[\d:"]|mailing/i.test(first) ? first : null;
}

function firstSentence(value: unknown): string | null {
  return /^.+?[.!?](?=\s|$)/.exec(text(value) ?? '')?.[0] ?? text(value);
}

/** Both sides written into one string, which the research does for some of the closest rivals. */
const TWO_SIDES = /^where they are ahead:\s*(.+?)\s*where golfhelm is ahead:\s*(.+)$/is;
/** Its points are kept apart by semicolons. One inside brackets belongs to its point. */
const points = (words: string) => words.split(/;\s+(?![^()]*\))/).map((point) => upperFirst(point.trim())).filter(Boolean);

export function readProfile(company: string | null, profile: unknown): ProductProfile {
  const of = (profile && typeof profile === 'object' ? profile : {}) as Record<string, unknown>;
  const who = [opening(company), place(of.headquarters)].filter(Boolean).join(', ');
  const sells = firstSentence(of.what_it_does);
  const reason = text(of.alignment_reason);
  const short = sells && reason && sells.length <= 90 ? sells : null;

  const versus = of.compared_with_golfhelm;
  const sides: Record<string, unknown> = versus && typeof versus === 'object' && !Array.isArray(versus) ? { ...versus } : {};
  const take = (keys: string[]) => keys.flatMap((key) => { const side = list(sides[key]); delete sides[key]; return side; });
  const written = TWO_SIDES.exec(text(versus) ?? '');
  const ours = written ? points(written[2]!) : take(['where_golfhelm_is_ahead', 'golfhelm_is_ahead', 'golfhelm_leads']);
  const theirs = written ? points(written[1]!) : take(['where_they_are_ahead', 'they_are_ahead', 'they_lead']);
  const rest = Object.values(sides).flatMap(list).join(' ');

  return {
    line: [who && short ? `${who.replace(/\.$/, '')}.` : who, short].filter(Boolean).join(' ') || null,
    since: since(of.founded_year),
    employees: employees(of.employees),
    about: reason ?? text(of.what_it_does),
    ours,
    theirs,
    compared: written ? null : text(versus) ?? (rest || null),
    goodToKnow: list(of.useful_to_know),
  };
}
