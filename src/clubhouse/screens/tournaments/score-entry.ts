/**
 * The Enter score sheet's rules, pure. The form holds text; `validateScore` turns it into the `enterTournamentScore`
 * input or says what is wrong, field by field, with the same limits the action enforces (a total of 20 to 200, a nine
 * of 10 to 100, a hole of 0 to 18, a note of 280). `fillNines` finishes the third of total, front and back from the two
 * the coach typed (KB-2). No React.
 */
import type { TourScoreInput } from '@/app/golf/actions/tournaments';
import type { ChTourScoreSheet, ScoreStatus } from './types';

export interface ScoreForm {
  total: string;
  front: string;
  back: string;
  status: ScoreStatus;
  wdAfterHole: string;
  note: string;
}

export type ScoreErrors = Partial<Record<'total' | 'front' | 'back' | 'wdAfterHole' | 'note', string>>;

export const STATUS_OPTIONS: ReadonlyArray<{ value: ScoreStatus; label: string }> = [
  { value: 'ok', label: 'Played' },
  { value: 'wd', label: 'Withdrew' },
  { value: 'dq_pending', label: 'Disqualification under review' },
  { value: 'dq', label: 'Disqualified' },
];

export const STATUS_WORDS: Record<ScoreStatus, string> = { ok: 'Played', wd: 'Withdrew', dq: 'Disqualified', dq_pending: 'DQ under review' };

export function emptyForm(): ScoreForm {
  return { total: '', front: '', back: '', status: 'ok', wdAfterHole: '', note: '' };
}

/** The form for a player’s saved score, all of it (an empty one for a player with none). */
export function formOf(p: ChTourScoreSheet | null | undefined): ScoreForm {
  const text = (n: number | null | undefined) => (n != null ? String(n) : '');
  return { total: text(p?.total), front: text(p?.front), back: text(p?.back), status: p?.status ?? 'ok', wdAfterHole: text(p?.wdAfterHole), note: p?.note ?? '' };
}

/** The fields the coach changed, as `enterTournamentScore` takes them: the rest of the saved score is left alone. */
export function changedScore(opening: ScoreForm, form: ScoreForm): TourScoreInput {
  const was = inputOf(opening);
  const now = inputOf(form);
  return Object.fromEntries(Object.entries(now).filter(([k, v]) => v !== was[k as keyof TourScoreInput])) as TourScoreInput;
}

function inputOf(f: ScoreForm): Required<TourScoreInput> {
  return { total: whole(f.total), front: whole(f.front), back: whole(f.back), status: f.status, wdAfterHole: f.status === 'wd' ? whole(f.wdAfterHole) : null, note: f.note.trim() || null };
}

const whole = (s: string): number | null => {
  const t = s.trim();
  return /^\d{1,3}$/.test(t) ? Number(t) : null;
};

export function validateScore(f: ScoreForm): { ok: true; input: TourScoreInput } | { ok: false; errors: ScoreErrors } {
  const errors: ScoreErrors = {};
  const total = f.total.trim() ? whole(f.total) : null;
  const front = f.front.trim() ? whole(f.front) : null;
  const back = f.back.trim() ? whole(f.back) : null;
  if (f.total.trim() && (total == null || total < 20 || total > 200)) errors.total = 'Enter the round total, from 20 to 200.';
  if (f.status === 'ok' && !f.total.trim() && (f.front.trim() || f.back.trim())) errors.total = 'Enter the round total as well.';
  if (f.front.trim() && (front == null || front < 10 || front > 100)) errors.front = 'The front nine is from 10 to 100.';
  if (f.back.trim() && (back == null || back < 10 || back > 100)) errors.back = 'The back nine is from 10 to 100.';
  if (!errors.total && !errors.front && !errors.back && total != null && front != null && back != null && front + back !== total) errors.total = `The nines add to ${front + back}, not ${total}.`;
  const hole = f.wdAfterHole.trim() ? whole(f.wdAfterHole) : null;
  if (f.status === 'wd' && f.wdAfterHole.trim() && (hole == null || hole > 18)) errors.wdAfterHole = 'Use a hole from 0 to 18.';
  if (f.note.length > 280) errors.note = 'Keep the note to 280 characters.';
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, input: inputOf(f) };
}

/** Totals past these are rare enough to ask about once before saving: 18 holes, and half of that for nine. */
const UNUSUAL = { 18: [55, 130], 9: [28, 65] } as const;

/** True for a played round whose total is so low or so high it may be a slip of the keys. */
export function unusualTotal(input: TourScoreInput, holes: 9 | 18): boolean {
  if (input.status !== 'ok' || input.total == null) return false;
  const [low, high] = UNUSUAL[holes];
  return input.total < low || input.total > high;
}

/** The three numbers on a card that decide each other: the round total and its two nines. */
export type NineKey = 'total' | 'front' | 'back';

/** What the sheet shows after a keystroke: the form, the field it filled (null when none), and the sum it used. */
export interface NinesFill {
  form: ScoreForm;
  filled: NineKey | null;
  /** How the filled number was made, for the field's quiet label: "74 − 36", "36 + 38". Null when nothing was filled. */
  from: string | null;
}

const MINUS_SIGN = '\u2212';
const NINE_RANGE = [10, 100] as const;
const TOTAL_RANGE = [20, 200] as const;
const inRange = (n: number, [lo, hi]: readonly [number, number]) => n >= lo && n <= hi;

/**
 * KB-2: two of the round total and its nines decide the third, so the sheet fills it. `filled` is the field the sheet
 * filled last time (null for none); `typed` is the field the coach just typed in and `value` what it holds now.
 *
 * - A field the coach typed is never written here. Typing in a filled field makes it the coach's, and so does emptying
 *   it: the field being typed in is never the one filled.
 * - The third is filled only when it is empty or was filled by the sheet, the two others are whole numbers in range,
 *   the result is in range too (a nine 10 to 100, a total 20 to 200), the round was played (status Played) and the
 *   card has two nines (`nines`, an 18-hole round).
 * - When its sources stop deciding it (one is cleared or no longer a number), a filled field is emptied again.
 * - With all three typed and disagreeing, nothing changes: `validateScore` still refuses ("The nines add to 72, not
 *   74."), so a typed total is never silently overwritten.
 */
export function fillNines(form: ScoreForm, filled: NineKey | null, typed: NineKey | 'other', value: string, nines: boolean): NinesFill {
  const next: ScoreForm = typed === 'other' ? { ...form } : { ...form, [typed]: value };
  // The coach's keystroke in a filled field makes it theirs.
  let open: NineKey | null = filled != null && filled !== typed ? filled : null;
  if (open) next[open] = '';
  if (!nines || next.status !== 'ok') return { form: next, filled: null, from: null };
  const empty = (['total', 'front', 'back'] as const).filter((k) => !next[k].trim());
  // The field the coach is typing in is theirs, emptied too: backspacing a filled 38 leaves room for their own number.
  if (empty.length !== 1 || empty[0] === typed) return { form: next, filled: null, from: null };
  open = empty[0]!;
  const t = whole(next.total);
  const f = whole(next.front);
  const b = whole(next.back);
  if (open === 'total') {
    if (f == null || b == null || !inRange(f, NINE_RANGE) || !inRange(b, NINE_RANGE) || !inRange(f + b, TOTAL_RANGE)) return { form: next, filled: null, from: null };
    return { form: { ...next, total: String(f + b) }, filled: 'total', from: `${f} + ${b}` };
  }
  const other = open === 'front' ? b : f;
  if (t == null || other == null || !inRange(t, TOTAL_RANGE) || !inRange(other, NINE_RANGE) || !inRange(t - other, NINE_RANGE)) return { form: next, filled: null, from: null };
  return { form: { ...next, [open]: String(t - other) }, filled: open, from: `${t} ${MINUS_SIGN} ${other}` };
}
