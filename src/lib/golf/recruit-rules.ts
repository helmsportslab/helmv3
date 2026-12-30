/**
 * What a prospect's fields may hold and where a prospect starts, in one plain module: the form
 * (`clubhouse/data/recruiting-shape.ts`), the save (`app/golf/actions/recruiting.ts`) and CoachHelm all read it, so the
 * three can't drift apart.
 */

/** A new prospect starts here, whoever adds them. */
export const RECRUIT_START_STAGE = 'watched';

/** The stages in the page's own words and order. */
export const RECRUIT_STAGE_WORD = { watched: 'Watched', recruiting: 'Recruiting', offered: 'Offered', committed: 'Committed' } as const;

// The states and DC, the territories, and Canada's provinces: a prospect's hometown can be in any of them.
const STATES = new Set(
  (
    'AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY ' +
    'AS GU MP PR VI ' +
    'AB BC MB NB NL NS NT NU ON PE QC SK YT'
  ).split(' '),
);
export const isStateCode = (v: string): boolean => STATES.has(v.trim().toUpperCase());

export const looksLikeEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export const phoneDigits = (v: string | null | undefined): string => (v ?? '').replace(/\D/g, '');
/** Seven digits is the shortest number that can be dialed. How it is written, and any words beside it, are the coach's. */
export const looksLikePhone = (v: string): boolean => phoneDigits(v).length >= 7;

export const STATE_PROBLEM = 'Use the two-letter state code, like NC.';
export const EMAIL_PROBLEM = 'That isn’t a full email address. It should read like name@school.com.';
export const PHONE_PROBLEM = 'That phone number is too short. Include the area code.';
