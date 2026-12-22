/**
 * Which schools use which products, and how it reads on screen. The word for how sure we are comes from the database
 * view v_crm_school_uses, which is the only place that decides it: nothing here works it out again.
 *
 * Pure: the browser and the server both use it.
 */
import { schoolKey } from './school-key';

/** GolfHelm's price, for the line under a rival's. Nick, 2026-12-22. */
export const GOLFHELM_PRICE = 'GolfHelm is $1,000 a year a team, or $1,500 a year for men’s and women’s together.';

export type ProductKind = 'app' | 'office' | 'gear' | 'board';
export type FoundWord = 'confirmed' | 'likely' | 'unsure' | 'past';
export type UseWord = FoundWord | 'no';
export type AnswerWord = 'uses' | 'stopped' | 'never';
export type Team = 'mens' | 'womens' | 'both';
/** How much of a date is known. `live`: the page has no date, and was up on that day. */
export type Exactness = 'day' | 'month' | 'year' | 'live';

export interface Product {
  id: string;
  name: string;
  shortName: string;
  company: string | null;
  kind: ProductKind;
  /** 5 is the closest rival, 0 is not ranked yet. */
  closeness: number;
  price: string | null;
  inLatest: boolean;
}

/** One school and one product. `word` is `no` when Nick said they never used it. */
export interface SchoolUse {
  schoolKey: string;
  school: string;
  productId: string;
  word: UseWord;
  /** What research alone says. Null when only an answer is known. */
  foundWord: FoundWord | null;
  answer: AnswerWord | null;
  answeredAt: string | null;
  answerProgram: Team | null;
  /** Which teams the proof is about, as research wrote it. */
  programs: string[];
  /** The teams whose own proof is good enough to call it confirmed. */
  surePrograms: string[];
  proofs: number;
  newestOn: string | null;
  newestExact: Exactness;
  newestFoundAt: string | null;
  inLatest: boolean;
}

/** A spelling from research: one of his schools, a school of its own (the same name again), or left out (null). */
export interface SchoolName {
  foundKey: string;
  foundName: string;
  school: string | null;
}

export interface Competitors {
  products: Product[];
  uses: SchoolUse[];
  names: SchoolName[];
}

export interface Proof {
  id: string;
  productId: string;
  schoolKey: string;
  program: string;
  summary: string;
  type: string | null;
  on: string | null;
  exact: Exactness | null;
  url: string;
  pageOpened: boolean;
  inLatest: boolean;
}

export interface SchoolAnswer {
  productId: string;
  schoolKey: string;
  answer: AnswerWord;
  program: Team | null;
  said: string | null;
  cameFrom: 'coach' | 'check' | 'deal';
  answeredAt: string;
}

/** A use with its product, for the browser. Never one that Nick said no to. */
export interface Use extends SchoolUse {
  word: FoundWord;
  product: Product;
}

export type UsesBySchool = ReadonlyMap<string, readonly Use[]>;

/** The products, and every school's uses in the order they are read: surest first, then the closest rival. */
export interface CompetitorIndex {
  products: ReadonlyMap<string, Product>;
  bySchool: UsesBySchool;
  /** The key a school's proof is under. Two spellings he said are one school have the same key. */
  keyOf: (school: string | null | undefined) => string;
}

const WORD_ORDER: Record<UseWord, number> = { confirmed: 0, likely: 1, unsure: 2, past: 3, no: 4 };

export function indexCompetitors({ products, uses, names }: Competitors): CompetitorIndex {
  const byId = new Map(products.map((p) => [p.id, p]));
  const joined = new Map(names.flatMap((n) => (n.school ? [[n.foundKey, schoolKey(n.school)] as const] : [])));
  const bySchool = new Map<string, Use[]>();
  for (const use of uses) {
    const product = byId.get(use.productId);
    if (!product || use.word === 'no') continue;
    const row = { ...use, word: use.word, product };
    const at = bySchool.get(use.schoolKey);
    if (at) at.push(row);
    else bySchool.set(use.schoolKey, [row]);
  }
  for (const rows of bySchool.values()) {
    rows.sort((a, b) => WORD_ORDER[a.word] - WORD_ORDER[b.word] || b.product.closeness - a.product.closeness || a.product.shortName.localeCompare(b.product.shortName));
  }
  return {
    products: byId,
    bySchool,
    keyOf: (school) => {
      const key = schoolKey(school);
      return joined.get(key) ?? key;
    },
  };
}

/** The `uses` filter for any golf app, beside the product ids. */
export const ANY_APP = 'app';

/** Whether one use is what the Coaches filter asks for. Past never counts, nor a golf app only another sport or a club has; unsure only when asked. */
export const usePicked = (use: Use, wanted: string, unsure: boolean): boolean =>
  (wanted === ANY_APP ? use.product.kind === 'app' : use.productId === wanted)
  && (use.product.kind !== 'app' || isGolf(use.programs) || use.answer !== null)
  && (use.word === 'confirmed' || use.word === 'likely' || (unsure && use.word === 'unsure'));

/** What decides whether a use is a coach's own team's. */
export type TeamUse = Pick<SchoolUse, 'word' | 'foundWord' | 'programs' | 'surePrograms' | 'answer' | 'answerProgram'>;

/** Whether a confirmed use is this coach's own team's. Proof that names no team counts only while no proof names one. */
function confirmedFor(use: TeamUse, team: string | null | undefined): boolean {
  if (use.word !== 'confirmed') return false;
  const covers = (whose: string) => whose === team || whose === 'both' || (team !== 'mens' && team !== 'womens');
  if (use.answer === 'uses' && (use.answerProgram === null || covers(use.answerProgram))) return true;
  if (use.foundWord !== 'confirmed') return false;
  const named = (p: string) => p === 'mens' || p === 'womens';
  return use.programs.some(named) ? use.surePrograms.some((p) => named(p) && covers(p)) : use.surePrograms.includes('unknown');
}

/**
 * The rival an email may name to a coach: a golf app their own team is confirmed to use, and the only one confirmed at the
 * school. The word is confirmed too when a coach said so.
 */
export function competitorToName(uses: readonly (TeamUse & { kind: ProductKind; shortName: string })[], team: string | null | undefined): string | null {
  const sure = uses.filter((u) => u.kind === 'app' && confirmedFor(u, team));
  return sure.length === 1 ? sure[0]!.shortName : null;
}

// ── Words on screen ──

export const WORD_LABEL: Record<FoundWord, string> = { confirmed: 'Confirmed', likely: 'Likely', unsure: 'Unsure', past: 'Past' };
export const KIND_LABEL: Record<ProductKind, string> = { app: 'Golf apps', office: 'Office', gear: 'Gear', board: 'Scoreboards' };
const CLOSENESS = ['Not ranked yet', 'Little overlap', 'Little overlap', 'Some overlap', 'Close', 'Closest rival'];
export const closenessWords = (closeness: number): string => CLOSENESS[closeness] ?? CLOSENESS[0]!;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A date as exact as it is known, and never more: a month stays a month. */
export function shortDate(on: string | null, exact: Exactness | null): string | null {
  const [, year, month, day] = /^(\d{4})-(\d\d)-(\d\d)/.exec(on ?? '') ?? [];
  if (!year) return null;
  if (exact === 'year') return year;
  const words = MONTHS[Number(month) - 1];
  return exact === 'month' ? `${words} ${year}` : `${words} ${Number(day)}, ${year}`;
}

export function proofDate(on: string | null, exact: Exactness | null): string {
  const date = shortDate(on, exact);
  if (!date) return 'No date';
  return exact === 'live' ? `Seen live ${date}` : date;
}

/** The day an undated page was up, when research wrote it down. The view reads the same words. */
export const liveOn = (text: string | null): string | null => /live (\d{4}-\d\d-\d\d)/.exec(text ?? '')?.[1] ?? null;

/** Proof about a golf team, or about a team it doesn't name. The rest is the whole department, a club or another sport. */
export const isGolf = (programs: readonly string[]): boolean => programs.some((p) => p === 'mens' || p === 'womens' || p === 'unknown');

/** Whose it is: "Women's", "Men's and women's", "Team not named", "Athletics department". */
export function teamWords(programs: readonly string[], answered: Team | null = null): string {
  const mens = programs.includes('mens') || answered === 'mens' || answered === 'both';
  const womens = programs.includes('womens') || answered === 'womens' || answered === 'both';
  if (mens && womens) return 'Men’s and women’s';
  if (mens) return 'Men’s';
  if (womens) return 'Women’s';
  if (programs.length === 0 || programs.includes('unknown')) return 'Team not named';
  if (programs.includes('department')) return 'Athletics department';
  return programs.includes('club golf') ? 'Club golf' : 'Another sport';
}

/** What research calls a kind of source, as the start of a line. */
export const typeWords = (type: string | null): string | null => (type ? type.charAt(0).toUpperCase() + type.slice(1) : null);

/** The site a proof is on. Null when the address isn't one to open: it came from the open web. */
export function siteOf(url: string): { href: string; name: string } | null {
  try {
    const at = new URL(url);
    if (at.protocol !== 'https:' && at.protocol !== 'http:') return null;
    return { href: at.href, name: at.hostname.replace(/^www\./, '') };
  } catch {
    return null;
  }
}

const ANSWERED: Partial<Record<FoundWord, Record<SchoolAnswer['cameFrom'], string>>> = {
  confirmed: { coach: 'a coach told you.', check: 'you said they use it.', deal: 'you lost a coach here to it.' },
  past: { coach: 'a coach told you they stopped.', check: 'you said they stopped.', deal: 'a coach here switched from it to GolfHelm.' },
};

/** One sentence for why the word is what it is. */
export function wordReason(use: Pick<Use, 'word' | 'newestOn' | 'newestExact'>, answer: Pick<SchoolAnswer, 'cameFrom'> | null, now = new Date()): string {
  const word = WORD_LABEL[use.word];
  const his = answer && ANSWERED[use.word]?.[answer.cameFrom];
  if (his) return `${word}: ${his}`;
  if (use.word === 'confirmed') return `${word}: we opened a page that says it, dated in the last 18 months or live today.`;
  if (use.word === 'unsure') return `${word}: this points at the product but doesn’t say the team uses it.`;
  if (use.word === 'past') return `${word}: the proof is about something that ended.`;
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 18, 1)).toISOString().slice(0, 10);
  if (use.newestOn && use.newestOn < cutoff) {
    return `${word}: the newest proof is from ${shortDate(use.newestOn, use.newestExact === 'year' ? 'year' : 'month')}, more than 18 months ago.`;
  }
  return `${word}: good proof, but not enough to call it settled.`;
}
