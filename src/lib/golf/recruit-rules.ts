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
export const STATE_NAMES: Readonly<Record<string, string>> = {
  AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut',
  DE: 'Delaware', DC: 'District of Columbia', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois',
  IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland',
  MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana',
  NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York',
  NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania',
  RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah',
  VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming',
  AS: 'American Samoa', GU: 'Guam', MP: 'Northern Mariana Islands', PR: 'Puerto Rico', VI: 'Virgin Islands',
  AB: 'Alberta', BC: 'British Columbia', MB: 'Manitoba', NB: 'New Brunswick', NL: 'Newfoundland and Labrador',
  NS: 'Nova Scotia', NT: 'Northwest Territories', NU: 'Nunavut', ON: 'Ontario', PE: 'Prince Edward Island',
  QC: 'Quebec', SK: 'Saskatchewan', YT: 'Yukon',
};
const STATES = new Set(Object.keys(STATE_NAMES));
export const isStateCode = (v: string): boolean => STATES.has(v.trim().toUpperCase());

/** A state as people write it, for comparing: capitals, no accents, periods or commas, one space between words. */
const stateKey = (v: string): string => v.normalize('NFD').replace(/[\u0300-\u036f.,]/g, '').trim().replace(/\s+/g, ' ').toUpperCase();
const CODE_BY_NAME = new Map([...Object.entries(STATE_NAMES).map(([code, name]) => [stateKey(name), code] as const), ['WASHINGTON DC', 'DC'] as const]);
/** The two-letter code for a state typed as its code or its full name ("nv" and "Nevada" are both NV); null when it is neither. */
export const stateCodeFrom = (v: string): string | null => {
  const key = stateKey(v);
  return STATES.has(key) ? key : (CODE_BY_NAME.get(key) ?? null);
};

export const looksLikeEmail = (v: string): boolean => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

export const phoneDigits = (v: string | null | undefined): string => (v ?? '').replace(/\D/g, '');
/** Seven digits is the shortest number that can be dialed. How it is written, and any words beside it, are the coach's. */
export const looksLikePhone = (v: string): boolean => phoneDigits(v).length >= 7;

export const STATE_PROBLEM = 'Use the two-letter state code, like NC.';
export const EMAIL_PROBLEM = 'That isn’t a full email address. It should read like name@school.com.';
export const PHONE_PROBLEM = 'That phone number is too short. Include the area code.';
