import { resolveMimeType } from '@/lib/storage/mime';
import { validatePassword } from '@/lib/auth/password-validation';
import { zoneForTeam } from '@/lib/golf/team-zone-options';
import { AUTH_FAILURE_COPY } from '../../ui/auth-copy';

/**
 * Sign-up and onboarding, the pure half: which questions each path asks, and
 * the rules behind every field. Nothing here talks to the server; the screens
 * call the same actions today's sign-up calls (validateAccessCode, signupAction,
 * completePlayerOnboarding, submitDemoRequest), so the rules below mirror the
 * server's and never replace them.
 *
 * Paths follow the owner's decisions of 2026-09-30 (Q-96): a roster code signs
 * up players only, a staff code signs up assistant coaches (instantly, no role
 * picker), there is no head-coach path (the owner creates head coaches), and
 * Request access reaches the owner.
 */

export type OnboardStep =
  | 'intro'
  | 'code'
  | 'name'
  | 'grad'
  | 'account'
  | 'game'
  | 'photo'
  | 'done'
  | 'staffdone'
  | 'rwho'
  | 'rdetails'
  | 'sent'
  | 'cprogram'
  | 'cprofile'
  | 'cdone';

export type OnboardPath = 'pre' | 'player' | 'staff' | 'request' | 'coach';

export const PLAN: Record<OnboardPath, readonly OnboardStep[]> = {
  pre: ['intro', 'code'],
  player: ['intro', 'code', 'name', 'grad', 'account', 'game', 'photo', 'done'],
  staff: ['intro', 'code', 'name', 'account', 'staffdone'],
  request: ['intro', 'rwho', 'rdetails', 'sent'],
  // A new head coach, signed in already, makes the program and the team (/golf/coach): the account came first.
  coach: ['cprogram', 'cprofile', 'cdone'],
};

/** The rail's section for each question (full-screen moments have none). */
export const SECTION: Partial<Record<OnboardStep, string>> = {
  code: 'Team',
  name: 'You',
  grad: 'You',
  account: 'Account',
  game: 'Your game',
  photo: 'Photo',
  rwho: 'You',
  rdetails: 'Details',
  cprogram: 'Program',
  cprofile: 'Profile',
};

/** Screens where the question pane gives way to the whole scene. */
export const FULL_STEPS: ReadonlySet<OnboardStep> = new Set(['intro', 'done', 'staffdone', 'sent', 'cdone']);

/** Steps the account exists by: Back never returns across the account. */
export const AFTER_ACCOUNT: ReadonlySet<OnboardStep> = new Set(['game', 'photo', 'done', 'staffdone', 'cprogram', 'cprofile', 'cdone']);

export type CodeKind = 'roster' | 'staff';

export function pathOf(intent: 'code' | 'request' | 'program' | null, kind: CodeKind | null): OnboardPath {
  if (intent === 'request') return 'request';
  if (intent === 'program') return 'coach';
  if (kind === 'staff') return 'staff';
  if (kind === 'roster') return 'player';
  return 'pre';
}

/** The rail: its sections in order, the current one, and "n of m". */
export function railOf(path: OnboardPath, step: OnboardStep): { sections: string[]; current: number } {
  const sections: string[] = [];
  for (const s of PLAN[path]) {
    const x = SECTION[s];
    if (x && !sections.includes(x)) sections.push(x);
  }
  // Before the code is known the rail shows the player's path (the usual one), so the count doesn't jump from "1 of 3"
  // to "2 of 5" once a roster code is in; a staff code shortens it.
  if (path === 'pre') sections.push('You', 'Account', 'Your game', 'Photo');
  const cur = SECTION[step];
  return { sections, current: cur ? sections.indexOf(cur) : -1 };
}

/** The camera's push toward the pin as the questions advance (design: 1 + progress × .38). */
export function zoomOf(path: OnboardPath, step: OnboardStep): number {
  const plan = PLAN[path];
  const i = Math.max(0, plan.indexOf(step));
  return 1 + (plan.length > 1 ? i / (plan.length - 1) : 0) * 0.38;
}

// ── Team code ────────────────────────────────────────────────────────────────

/**
 * Team codes are 8 characters today (generateJoinCode, and staff codes share
 * it), but three older teams in production carry 6- and 9-character codes and
 * the join screen accepts 4 to 10, so the field takes up to 10 and draws a slot
 * for every character past eight.
 */
export const CODE_MIN = 4;
export const CODE_MAX = 10;
export const CODE_SLOTS = 8;

export const cleanCode = (v: string): string => v.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_MAX);

/** Checked on its own only at eight characters and after a pause; any other length is checked on Continue. */
export const codeAutoChecks = (code: string): boolean => code.length === CODE_SLOTS;
export const codeCanSubmit = (code: string): boolean => code.length >= CODE_MIN;

export function slotCount(code: string): number {
  return Math.max(CODE_SLOTS, Math.min(CODE_MAX, code.length));
}

/** The prefill an invite link carries (/golf/join/<CODE> → ?returnTo=, or ?joinCode= / ?code=), as today's sign-up reads it. */
export function codeFromSearch(search: string): string | null {
  const params = new URLSearchParams(search);
  let linkCode = params.get('joinCode') || params.get('code');
  if (!linkCode) {
    const returnTo = params.get('returnTo');
    const match = returnTo?.match(/\/golf\/join\/([^/?#]+)/i);
    if (match?.[1]) {
      try {
        linkCode = decodeURIComponent(match[1]);
      } catch {
        // A malformed escape in the address: the code as written.
        linkCode = match[1];
      }
    }
  }
  const c = linkCode ? cleanCode(linkCode.trim()) : '';
  return c.length >= CODE_MIN ? c : null;
}

// ── Graduation year ──────────────────────────────────────────────────────────

/**
 * The first class still to graduate: from July the season's seniors graduate
 * next spring.
 */
export function firstGradYear(now: Date): number {
  return now.getMonth() >= 6 ? now.getFullYear() + 1 : now.getFullYear();
}

/** Today's sign-up estimates age from the graduation year; under 13 cannot sign up (COPPA). */
export const approxAge = (grad: number, now: Date): number => now.getFullYear() - (grad - 18);
export const needsGuardianConsent = (grad: number, now: Date): boolean => {
  const a = approxAge(grad, now);
  return a >= 13 && a <= 17;
};

const CLASS_WORD = ['Senior', 'Junior', 'Sophomore', 'Freshman'] as const;

/** Class on the roster, from how many seasons are left, never from a fixed table. */
export function classOf(grad: number, now: Date): string {
  const left = grad - firstGradYear(now);
  return left >= 0 && left < CLASS_WORD.length ? CLASS_WORD[left]! : 'Recruit';
}

/** "Graduates this year", "2 years left": a count to the year chosen, which is true of a fifth-year too; never seasons of eligibility. */
export function yearsToGo(grad: number, now: Date): string {
  const years = grad - firstGradYear(now) + 1;
  return years <= 1 ? 'Final year' : `${years} years left`;
}

/** Six tiles from the first class still to graduate; a year that would put the player under 13 is not offered. */
export function gradYears(now: Date): number[] {
  const first = firstGradYear(now);
  return Array.from({ length: 6 }, (_, i) => first + i).filter((y) => approxAge(y, now) >= 13);
}

// ── Account ──────────────────────────────────────────────────────────────────

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * The rules drawn under the password are the server's (validatePassword), so
 * a password that ticks every line is never refused for a rule the screen did
 * not show. A breached password can still be refused by the auth server, and
 * its own sentence is shown as it arrives.
 */
export function passwordRules(p: string): Array<{ label: string; ok: boolean }> {
  const r = validatePassword(p).requirements;
  return [
    { label: '8+ characters', ok: r.minLength },
    { label: 'Upper and lower case', ok: r.hasUppercase && r.hasLowercase },
    { label: 'A number', ok: r.hasNumber },
    { label: 'A symbol', ok: r.hasSpecialChar },
  ];
}

/** The meter's four bars: one per rule met. */
export const passwordScore = (p: string): number => (p ? passwordRules(p).filter((r) => r.ok).length : 0);

/** The first thing wrong, in the design's words; null when the server's rules pass. */
export function passwordProblem(p: string): string | null {
  const v = validatePassword(p);
  if (!v.requirements.minLength) return 'Use at least 8 characters.';
  if (!v.requirements.hasUppercase || !v.requirements.hasLowercase) return 'Add upper and lower case letters.';
  if (!v.requirements.hasNumber) return 'Add a number.';
  if (!v.requirements.hasSpecialChar) return 'Add a symbol, like ! or #.';
  if (!v.requirements.notCommon) return 'That password is too common. Choose another.';
  return null;
}

/**
 * The server's sign-up errors, in the words the design gives each. Anything
 * the server already wrote for people (a breached password, a lockout) passes
 * through, as today's form does.
 */
export type AccountError = {
  field: 'email' | 'pw' | null;
  message: string;
  /** The way forward is the sign-in page (the account exists), carrying the team code. */
  signIn?: boolean;
  /** What the sign-in notice says when it is not the "already has an account" one. */
  notice?: string;
  /** The team code has to be checked again (the gate's grant is gone): the way forward is the code question. */
  recheckCode?: boolean;
};

export const SESSION_NOT_ESTABLISHED = /session could not be established/i;
const STALE_BUNDLE = /unexpected response was received from the server|failed to find server action/i;

export function accountErrorFor(raw: string): AccountError {
  const lower = raw.toLowerCase();
  if (SESSION_NOT_ESTABLISHED.test(raw)) {
    // The account exists; only the session did not start. Signing in finishes the job, and the team code rides along.
    const notice = 'Your account is ready. If we emailed you a link, open it first. Then sign in to finish joining your team.';
    return { field: null, message: notice, signIn: true, notice };
  }
  if (lower.includes('already registered') || lower.includes('already exists') || lower.includes('user_already_exists')) {
    return { field: 'email', message: AUTH_FAILURE_COPY.emailTaken, signIn: true };
  }
  if (lower.includes('invalid email') || lower.includes('validate email')) {
    return { field: 'email', message: AUTH_FAILURE_COPY.email };
  }
  if (lower.includes('weak password') || lower.includes('weak_password') || lower.includes('password must') || lower.includes('stronger password')) {
    return {
      field: 'pw',
      message: /[a-z]{4,}\s+[a-z]{4,}/i.test(raw) ? raw : 'That password was rejected. Try a longer one with a mix of letters, numbers and symbols that you have not used elsewhere.',
    };
  }
  if (lower.includes('access code could not be verified')) {
    return { field: null, message: 'We need to check your team code again. Your answers are saved.', recheckCode: true };
  }
  // The server's own waits say how long ("Please wait 57 seconds…", "…try again in 12 minutes"): keep the number.
  if (/please wait \d+ seconds?|try again in/i.test(raw)) {
    return { field: null, message: raw };
  }
  if (STALE_BUNDLE.test(raw)) {
    return { field: null, message: 'GolfHelm just updated. Reload this page and your answers will still be here.' };
  }
  if (lower.includes('network') || lower.includes('fetch') || lower.includes('load failed')) {
    return { field: null, message: AUTH_FAILURE_COPY.network };
  }
  if (lower.includes('rate limit') || lower.includes('too many')) {
    return { field: null, message: AUTH_FAILURE_COPY.rateLimit };
  }
  return { field: null, message: raw };
}

/**
 * The sign-in address that keeps the invitation: an invite link's own returnTo wins, else the team code typed here
 * returns to /golf/join/<code>, so signing in on another phone (or after "account ready, sign in") still lands on the team.
 */
export function signInHrefFor(code: string, base: string): string {
  if (/[?&]returnTo=/.test(base)) return base;
  const c = cleanCode(code);
  if (c.length < CODE_MIN) return base;
  return `/golf/login?returnTo=${encodeURIComponent(`/golf/join/${c}`)}`;
}

/**
 * A hint for a code that matched NOTHING (shown only after the lookup has said so, never before it and never on a match).
 * Codes made today are eight characters from an alphabet with no O, I, 0 or 1, but a few older codes were not made that
 * way and are valid as typed, so this only suggests a second look: nothing is rewritten, refused or checked differently.
 * Older six- and nine-character codes get no hint.
 */
export function lookalikeHint(code: string): string | null {
  if (code.length !== CODE_SLOTS || !/[OI01]/.test(code)) return null;
  return 'Newer codes don’t use the letters O or I, or the numbers 0 or 1, so check those characters.';
}

// ── Picking up after the account ─────────────────────────────────────────────

/**
 * Whether a question has nothing left to ask once the account exists. Someone who signs in on another phone, or after
 * "account ready, sign in", resumes without the draft the first phone held: the name and class are asked only if the
 * account does not already hold them, and the account question is never asked again.
 */
export function stepSatisfied(step: OnboardStep, d: { accountMade: boolean; first: string; last: string; grad: number | null }): boolean {
  if (!d.accountMade) return false;
  if (step === 'account') return true;
  if (step === 'name') return !!d.first.trim() && !!d.last.trim();
  if (step === 'grad') return d.grad != null;
  return false;
}

/** Where a signed-in new player picks up: the first of name, class, game that the account does not already answer. */
export function resumeStep(d: { first?: string; last?: string; grad?: number | null }): OnboardStep {
  if (!d.first?.trim() || !d.last?.trim()) return 'name';
  if (d.grad == null) return 'grad';
  return 'game';
}

// ── Your game ────────────────────────────────────────────────────────────────

export const HCP_MIN = -6;
export const HCP_MAX = 36;

export const clampHcp = (v: number): number => Math.round(Math.max(HCP_MIN, Math.min(HCP_MAX, v)) * 10) / 10;

export function hcpWords(n: number | null): string {
  if (n == null) return 'No handicap yet. That’s fine, your coach can add one later.';
  if (n < 0) return 'Plus handicap. Better than scratch.';
  if (n === 0) return 'Scratch.';
  if (n <= 5) return 'Low single digits.';
  if (n <= 12) return 'Single to low double digits.';
  return 'Still building. Rounds you post here help.';
}

export const cleanState = (v: string): string => v.replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase();
export const cleanCity = (v: string): string => v.slice(0, 40);

export function hometownProblem(city: string, state: string): string | null {
  if (state && state.length !== 2) return 'Use the two-letter code, like TX.';
  if (city.trim() && !state) return 'Add the state.';
  return null;
}

// ── Photo ────────────────────────────────────────────────────────────────────

/** Only a photo is taken. The bucket holds JPEG, PNG, GIF and WebP up to 2 MB; `uploadPhoto` makes any other photo fit (I-6). iOS gives some photos no type, so the name answers then. */
export function photoProblem(file: { name: string; type: string }): string | null {
  return resolveMimeType(file).startsWith('image/') ? null : 'Choose a JPG, PNG or WebP image.';
}

// ── Request access ───────────────────────────────────────────────────────────

export type RequestWho = 'coach' | 'ad' | 'player';
export const REQUEST_TITLE: Record<RequestWho, string> = { coach: 'Coach', ad: 'Athletic director', player: 'Player' };

/** demo_requests.interest_type allows golf_coach, golf_player and organization. */
export const REQUEST_INTEREST: Record<RequestWho, 'golf_coach' | 'golf_player' | 'organization'> = {
  coach: 'golf_coach',
  ad: 'organization',
  player: 'golf_player',
};

export interface RequestDetails {
  who: RequestWho | null;
  first: string;
  last: string;
  school: string;
  coach: string;
  email: string;
  note: string;
}

export function requestProblem(d: RequestDetails): { field: 'first' | 'last' | 'school' | 'email'; message: string } | null {
  if (!d.first.trim()) return { field: 'first', message: 'Enter your first name.' };
  if (!d.last.trim()) return { field: 'last', message: 'Enter your last name.' };
  if (!d.school.trim()) return { field: 'school', message: 'Enter your school.' };
  if (!d.email.trim()) return { field: 'email', message: 'Enter your email.' };
  if (!EMAIL_RE.test(d.email.trim())) return { field: 'email', message: AUTH_FAILURE_COPY.email };
  return null;
}

/** The message that reaches the owner's inbound list: who they are, and their coach when a player asks. */
export function requestMessage(d: RequestDetails): string {
  return [
    d.who ? `Requested access as: ${REQUEST_TITLE[d.who]}` : null,
    d.who === 'player' && d.coach.trim() ? `Coach: ${d.coach.trim()}` : null,
    d.note.trim() || null,
  ]
    .filter(Boolean)
    .join('\n');
}

// ── New program (a head coach) ───────────────────────────────────────────────

/** The divisions today's /golf/coach offers, in its order. */
export const DIVISIONS = ['D1', 'D2', 'D3', 'NAIA', 'NJCAA', 'Club'] as const;

export interface ProgramDetails {
  org: string;
  division: string;
  conference: string;
  city: string;
  state: string;
  /** Left blank, the server names it "<school> Golf". */
  team: string;
  gender: 'mens' | 'womens';
  /** The team's timezone. Blank until the coach picks one: the device's own is used (`deviceTeamZone`). */
  timezone: string;
}

export const EMPTY_PROGRAM: ProgramDetails = { org: '', division: '', conference: '', city: '', state: '', team: '', gender: 'mens', timezone: '' };

/** The zone this device keeps, as a team zone: where the program starts unless the coach picks another. */
export const deviceTeamZone = (): string => zoneForTeam(Intl.DateTimeFormat().resolvedOptions().timeZone);

/** Today's one required answer about the program, and the two location rules sign up already has. */
export function programProblem(p: ProgramDetails): { field: 'org' | 'state'; message: string } | null {
  if (!p.org.trim()) return { field: 'org', message: 'Enter your school or organization.' };
  const where = hometownProblem(p.city, p.state);
  if (where) return { field: 'state', message: where };
  return null;
}

export function coachNameProblem(first: string, last: string): { field: 'first' | 'last'; message: string } | null {
  if (!first.trim()) return { field: 'first', message: 'Enter your first name.' };
  if (!last.trim()) return { field: 'last', message: 'Enter your last name.' };
  return null;
}

/** What the program is called when no team name is typed: the server's own default, shown so it is no surprise. */
export const teamNameFor = (p: ProgramDetails): string => p.team.trim() || (p.org.trim() ? `${p.org.trim()} Golf` : '');

export const COACH_INVITE_PATH = (code: string): string => `/golf/join/${code}`;
