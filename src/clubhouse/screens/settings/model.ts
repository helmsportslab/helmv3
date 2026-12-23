import type { SoleCoachTeam } from '@/lib/golf/sole-coach';
import type { CoachPhilosophy } from '@/lib/coachhelm/types';
import { channelsFor, DEFAULT_CHANNELS, type ChannelPref, type NotificationCategory, type PrefsByCategory } from '@/lib/coachhelm/v3/notifications/router';
import type { ChClock } from '../../lib/clock-cookie';
import { zoneLabel } from '@/lib/golf/team-zone-options';
import { formatClock } from '../../lib/dates';
import { formatHcp } from '../../lib/format';
import { plural } from '../../lib/plural';
import { passwordProblem as newPasswordProblem } from '../onboard/logic';

/**
 * Settings (Clubhouse): one page with a section rail. Every section carries
 * its own `error`: a failed read renders a notice in that section, and its
 * Save stays disabled so a blank form can never be written back over real
 * data (the old page's hazard).
 */

export type ChSettingsSection = 'account' | 'notifications' | 'preferences' | 'team' | 'golf' | 'coachhelm';

export const SECTIONS: Record<'coach' | 'player', ReadonlyArray<{ id: ChSettingsSection; label: string; hint: string }>> = {
  coach: [
    { id: 'account', label: 'Account', hint: 'Profile, email, password' },
    { id: 'notifications', label: 'Notifications', hint: 'Email, push' },
    { id: 'team', label: 'Team', hint: 'Default tees, reminders, invites' },
    { id: 'coachhelm', label: 'CoachHelm', hint: 'On or off, confidence' },
    { id: 'preferences', label: 'Preferences', hint: 'Motion, haptics, units' },
  ],
  player: [
    { id: 'account', label: 'Account', hint: 'Profile, email, password' },
    { id: 'golf', label: 'Golf profile', hint: 'Handicap, team' },
    { id: 'notifications', label: 'Notifications', hint: 'Email, push, CoachHelm' },
    { id: 'preferences', label: 'Preferences', hint: 'Motion, haptics, units' },
  ],
};

export function parseSection(v: string | undefined | null, role: 'coach' | 'player'): ChSettingsSection {
  const list = SECTIONS[role];
  return list.find((s) => s.id === v)?.id ?? 'account';
}

export type ChDeliveryPrefs = Record<string, boolean>;

export interface ChScoring {
  defaultTees: 'black' | 'blue' | 'white' | 'gold';
  timezone: string;
}

export interface ChReminders {
  enabled: boolean;
  earlyHours: number;
  lateMinutes: number;
}

export interface ChTeamInfo {
  id: string;
  name: string;
  season: string;
  org: { id: string; name: string; city: string; state: string; division: string; conference: string } | null;
}

export interface ChGolfDetails {
  handicap: string;
  handicapIndex: string;
  graduationYear: string;
  hometown: string;
  state: string;
  phone: string;
}

export interface ChJoinRequest {
  id: string;
  teamName: string;
  createdAt: string;
}

export interface ChCoachHelmSettings {
  /** golf_coachhelm_settings: this coach's own dashboards. */
  coach: { enabled: boolean };
  /** golf_team_coachhelm_settings: the team master switch (head coach only). Null with no team, or when it didn't load. */
  team: { enabled: boolean; disabledAt: string | null; isHeadCoach: boolean } | null;
  /**
   * The team switch's checks or read failed: the row says it didn't load (CH-8217) instead of disappearing, and nobody
   * is shown as an assistant on a check that could not run.
   */
  teamFailed?: boolean;
  /** golf_coach_philosophy; null id means no row yet (the first save creates it). */
  philosophy: CoachPhilosophy & { id: string | null };
}

type Section<T> = { value: T; error: false } | { value: null; error: true };

/** One team's code, for a coach who runs more than one team. */
export interface ChProgramCode {
  teamId: string;
  name: string;
  gender: string | null;
  code: string;
}

/** What a team's code is called where a coach has two: "Men’s team" and "Women’s team", or the team's own name. */
export function programCodeLabel(t: Pick<ChProgramCode, 'gender' | 'name'>): string {
  if (t.gender === 'mens') return 'Men’s team';
  if (t.gender === 'womens') return 'Women’s team';
  return t.name;
}

/** The same label inside a sentence: "the men’s team", or a team's own name as written. */
export function programCodePhrase(t: Pick<ChProgramCode, 'gender' | 'name'>): string {
  return t.gender === 'mens' || t.gender === 'womens' ? `the ${programCodeLabel(t).toLowerCase()}` : t.name;
}

/**
 * The active team's code entry and the coach's other teams, or null when there is only one team to show. The active
 * team comes first; the others follow in men's, women's, then name order.
 */
export function splitProgramCodes(codes: ChProgramCode[] | null | undefined, teamId: string | null): { active: ChProgramCode | null; others: ChProgramCode[] } | null {
  if (!codes || codes.length < 2 || !teamId) return null;
  const rank = (g: string | null) => (g === 'mens' ? 0 : g === 'womens' ? 1 : 2);
  const others = codes.filter((c) => c.teamId !== teamId).sort((a, b) => rank(a.gender) - rank(b.gender) || a.name.localeCompare(b.name));
  if (others.length === 0) return null;
  // Two teams of one gender (a varsity and a JV) would both read "Men’s team": they go by their own names (settings-82).
  const shared = (c: ChProgramCode) => codes.some((x) => x.teamId !== c.teamId && x.gender === c.gender);
  const named = (c: ChProgramCode) => (shared(c) ? { ...c, gender: null } : c);
  const active = codes.find((c) => c.teamId === teamId);
  return { active: active ? named(active) : null, others: others.map(named) };
}

export interface ChSettingsData {
  role: 'coach' | 'player';
  userId: string;
  email: string | null;
  /** A new address asked for in the last day and not confirmed yet (`waitingEmail`); null or absent when there is none. */
  newEmail?: string | null;
  coachId: string | null;
  playerId: string | null;
  teamId: string | null;
  teamName: string | null;
  /** The season in the head ("2026–27"), computed from 1 August in the team's zone like every other tab; never the free-text
   *  `golf_teams.season`, which a coach typed once and which never turns over (audit 10 Dec 2026: Settings read "2025-26"). */
  seasonLabel: string;
  profile: Section<ChProfileInput>;
  delivery: Section<ChDeliveryPrefs>;
  /** Whether any phone is signed in to the app for push. Null or absent when that could not be read, and then nothing is said. */
  phoneSetUp?: boolean | null;
  /** Players only: the CoachHelm updates matrix (golf_player_notification_state). */
  playerRouting: Section<{ prefs: PrefsByCategory; quiet: boolean }> | null;
  /** Coaches only: the weekly team email. */
  digest: Section<boolean> | null;
  /**
   * Customer email is switched off for everyone (`HELM_CUSTOMER_EMAIL_ENABLED`, src/lib/email/outbound-gate.ts):
   * the email switches still show what was chosen but can't be changed, and say why (CH-8901).
   */
  emailPaused: boolean;
  scoring: Section<ChScoring> | null;
  reminders: Section<ChReminders> | null;
  team: Section<ChTeamInfo> | null;
  joinCode: Section<string> | null;
  /**
   * Coaches staffed on more than one team (a men's and a women's program): every team's code, so Team shows each one
   * named, and a coach never hands the women's code to the men's team. Absent or null for a one-team coach.
   */
  programCodes?: ChProgramCode[] | null;
  golf: Section<ChGolfDetails> | null;
  /** `team.rounds`: how many finished rounds the player keeps if they leave, null when the count wasn't read.
   *  `inactiveOn`: with no active team, the one that still holds the player's place, marked inactive (login-04). */
  membership: Section<{ team: { id: string; name: string; orgName: string | null; rounds?: number | null } | null; inactiveOn?: { name: string | null } | null; requests: ChJoinRequest[] }> | null;
  coachhelm: Section<ChCoachHelmSettings> | null;
}

/** A player's team and pending join requests (a read that worked). */
export type ChMembership = Extract<NonNullable<ChSettingsData['membership']>, { error: false }>['value'];

// ── Notification labels (the current app's, verbatim) ──

export const ROUTING_LABEL: Record<NotificationCategory, string> = {
  round_review_ready: 'Your coach made a round review',
  coach_assigned_goal: 'Your coach assigned a goal',
  goal_achieved: 'Goal achieved',
  goal_missed: 'Goal missed',
  new_insight: 'New insight',
  composite_insight: 'Pattern across several rounds',
  weekly_digest: 'Weekly digest',
  coach_commented: 'Your coach commented',
  engine_suggested_goal: 'Suggested goal',
  standing_percentile_changed: 'Team standing changed',
};

export const ROUTING_GROUPS: ReadonlyArray<{ label: string; categories: NotificationCategory[] }> = [
  { label: 'Rounds and reviews', categories: ['round_review_ready', 'standing_percentile_changed'] },
  { label: 'Goals', categories: ['coach_assigned_goal', 'goal_achieved', 'goal_missed', 'engine_suggested_goal'] },
  { label: 'Insights', categories: ['new_insight', 'composite_insight', 'weekly_digest', 'coach_commented'] },
];

export const ROUTING_QUIET_EXEMPT: ReadonlySet<NotificationCategory> = new Set(['round_review_ready', 'coach_assigned_goal']);

/** What each kind does until the player chooses: the sender's own table, so these switches show what is sent. */
export { channelsFor, DEFAULT_CHANNELS };

/** Every update with one channel off, the rest as they are (Mute push, Mute email). */
export function mutedPrefs(prefs: PrefsByCategory, all: readonly NotificationCategory[], ch: 'push' | 'email'): PrefsByCategory {
  return Object.fromEntries(all.map((c) => [c, { ...channelsFor(prefs, c), [ch]: false }])) as PrefsByCategory;
}

/** Every update back to its own default (Reset, CH-8504). */
export function resetPrefs(all: readonly NotificationCategory[]): PrefsByCategory {
  return Object.fromEntries(all.map((c) => [c, { ...DEFAULT_CHANNELS[c] }])) as PrefsByCategory;
}

export const RESET_UPDATES = { title: 'Reset CoachHelm updates?', body: 'Every update goes back to how it started: push on for the main ones, email off.', action: 'Reset to defaults' };

// ── Team settings choices ──

/** The distance a shot or a hole shows in. Display only: shots are stored in yards and feet either way. */
/** Appearance (the GolfHelm theme, `golf_theme`): System follows the phone or computer. */
export const THEME_OPTIONS = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] as const;

export const DISTANCE_OPTIONS = [
  { value: 'yards', label: 'Yards' },
  { value: 'meters', label: 'Meters' },
] as const;

/** How every time reads (the `ch_clock` cookie, lib/use-clock.tsx). Display only: times are stored in 24 hours, in the team's zone. */
export const CLOCK_OPTIONS = [
  { value: '12', label: '12-hour' },
  { value: '24', label: '24-hour' },
] as const satisfies ReadonlyArray<{ value: ChClock; label: string }>;

export { TIMEZONE_OPTIONS } from '@/lib/golf/team-zone-options';

/** Reminder ranges mirror the DB CHECKs (migration 20260725150000). */
export const REMINDER_RANGES = { earlyHours: { min: 2, max: 168, step: 1 }, lateMinutes: { min: 60, max: 720, step: 15 } };

export function remindersValid(r: ChReminders): boolean {
  return !r.enabled || r.earlyHours * 60 > r.lateMinutes;
}

export function hoursLabel(h: number): string {
  if (h % 24 === 0) return `${h / 24} ${h === 24 ? 'day' : 'days'} before`;
  return `${plural(h, 'hour')} before`;
}

export function minutesLabel(m: number): string {
  if (m % 60 === 0) return `${m / 60} ${m === 60 ? 'hour' : 'hours'} before`;
  return `${Math.floor(m / 60)} h ${m % 60} min before`;
}

// ── Validation (each message has its catalog number: docs/clubhouse/catalog/settings.md) ──

export interface ChProblem {
  code: string;
  text: string;
  /** The id of the field it is about, so that field can say it too (aria-invalid and its help line). */
  field?: string;
}
const problem = (code: string, text: string, field?: string): ChProblem => (field ? { code, text, field } : { code, text });

export function profileProblem(role: 'coach' | 'player', p: { fullName: string; firstName: string; lastName: string }): ChProblem | null {
  if (role === 'coach') return p.fullName.trim() ? null : problem('CH-8101', 'Add your name.', 'set-fullname');
  return p.firstName.trim() && p.lastName.trim() ? null : problem('CH-8102', 'Add your first and last name.', p.firstName.trim() ? 'set-last' : 'set-first');
}

export function passwordProblem(current: string, next: string, confirm: string): ChProblem | null {
  if (!current) return problem('CH-8105', 'Enter your current password.', 'set-pw-cur');
  // The same rules sign up and the reset link hold a password to, so Settings cannot set one they would refuse.
  const rule = newPasswordProblem(next);
  if (rule) return problem('CH-8106', rule, 'set-pw-new');
  if (next === current) return problem('CH-8106', 'Choose a password you don’t already use.', 'set-pw-new');
  if (next !== confirm) return problem('CH-8107', "The new passwords don’t match.", 'set-pw-confirm');
  return null;
}

/**
 * The new address an email change is still waiting on, from the account's own record, so it shows after a reload and on
 * every device (settings-80). The sign-in service keeps the address after its link has stopped working; no link lasts
 * longer than a day, so an older request says nothing.
 */
export function waitingEmail(user: { email?: string; new_email?: string; email_change_sent_at?: string } | null | undefined, now: number): string | null {
  const next = user?.new_email?.trim();
  const sent = Date.parse(user?.email_change_sent_at ?? '');
  if (!next || Number.isNaN(sent) || next.toLowerCase() === user?.email?.toLowerCase()) return null;
  return now - sent < 24 * 60 * 60 * 1000 ? next : null;
}

/** What to do while a new email waits, on the desk and the phone. */
export const EMAIL_WAITING = 'Open the link in that inbox to finish the change. If a link also arrives at your current address, open that one too. Your current email works until then. If you changed your mind, leave the link alone and nothing changes.';

export function emailProblem(next: string, current: string | null): ChProblem | null {
  const v = next.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return problem('CH-8103', 'Enter a valid email address.', 'set-newemail');
  if (current && v.toLowerCase() === current.toLowerCase()) return problem('CH-8104', 'That is already your email.', 'set-newemail');
  return null;
}

export function teamProblem(t: ChTeamInfo): ChProblem | null {
  if (!t.name.trim()) return problem('CH-8108', 'The team needs a name.', 'set-team-name');
  if (t.org && !t.org.name.trim()) return problem('CH-8109', 'The school needs a name.', 'set-org-name');
  if (t.org && t.org.state.trim() && !/^[A-Za-z]{2}$/.test(t.org.state.trim())) return problem('CH-8110', 'Use the two-letter state code.', 'set-org-state');
  return null;
}

export function remindersProblem(r: ChReminders): ChProblem | null {
  return remindersValid(r) ? null : problem('CH-8111', 'The first reminder has to come before the final one.');
}

/**
 * A handicap as the player types it: blank is null, and "+1.2" is a plus
 * handicap, stored negative (as onboarding stores it and formatHcp shows it).
 * NaN when it doesn't parse, for the range checks to catch.
 */
export function parseHcp(s: string): number | null {
  const t = s.trim();
  if (t === '') return null;
  const plus = t.startsWith('+');
  const rest = plus ? t.slice(1).trim() : t;
  const v = rest === '' ? Number.NaN : Number(rest);
  return plus ? -Math.abs(v) : v;
}

/**
 * The one handicap Settings shows, labelled "Handicap index": the same number
 * Home shows (data/player-home.ts reads handicap_index ?? handicap), in Home's
 * formatHcp ("4.3", "+1.2"). Blank when neither is set.
 */
export function shownHandicapIndex(d: Pick<ChGolfDetails, 'handicap' | 'handicapIndex'>): string {
  const index = parseHcp(d.handicapIndex);
  // The rule every other screen follows (`displayHandicap`): a 0 with no index is nobody's known handicap. An index of 0 is.
  const n = index ?? (parseHcp(d.handicap) || null);
  return n == null || !Number.isFinite(n) ? '' : formatHcp(n);
}

/** Golf details as the form edits them: the one handicap field holds Home's number. */
export function golfDetailsShown(d: ChGolfDetails): ChGolfDetails {
  return { ...d, handicapIndex: shownHandicapIndex(d) };
}

/**
 * What a golf-details save writes, from the form's draft and what was loaded.
 * Left as shown, both stored handicap columns go back as they were (saving the
 * phone never copies the handicap into the index). A new number goes to
 * handicap_index, which Home reads first. Cleared, both go blank, so Home
 * shows no handicap either.
 */
export function golfDetailsToSave(draft: ChGolfDetails, loaded: ChGolfDetails): ChGolfDetails {
  const typed = parseHcp(draft.handicapIndex);
  if (typed === parseHcp(shownHandicapIndex(loaded))) return { ...draft, handicap: loaded.handicap, handicapIndex: loaded.handicapIndex };
  if (typed == null) return { ...draft, handicap: '', handicapIndex: '' };
  return { ...draft, handicap: loaded.handicap };
}

/** Numeric golf fields: blank is null, anything else must parse and sit in range. */
export function golfDetailsProblem(d: ChGolfDetails): ChProblem | null {
  const num = (s: string) => (s.trim() === '' ? null : Number(s));
  const h = parseHcp(d.handicap);
  const hi = parseHcp(d.handicapIndex);
  const y = num(d.graduationYear);
  if (h != null && (!Number.isFinite(h) || h < -10 || h > 54)) return problem('CH-8112', 'Handicap must be between −10 and 54.');
  if (hi != null && (!Number.isFinite(hi) || hi < -10 || hi > 54)) return problem('CH-8113', 'Handicap index must be between −10 and 54.');
  if (y != null && (!Number.isInteger(y) || y < 2000 || y > 2100)) return problem('CH-8114', 'Graduation year looks wrong.');
  if (d.state.trim() && !/^[A-Za-z]{2}$/.test(d.state.trim())) return problem('CH-8115', 'Use the two-letter state code.');
  return null;
}

// ── Writes: the live container and the preview each supply these ──

export type ChResult<T = unknown> = { success?: boolean; ok?: boolean; data?: T; error?: string };
/** `title` is the coach's golf_coaches.title ('' when unset, and always '' for a player, who has none). */
export type ChProfileInput = { firstName: string; lastName: string; fullName: string; avatarUrl: string | null; title: string };

// ── Coaching staff (Team, coach) ──

export interface ChStaffMember {
  coachId: string;
  fullName: string | null;
  title: string | null;
  /** `head_coach` or `assistant_coach`. */
  role: string;
}

/** Someone who signed up with the program and is waiting for a head coach to approve them. */
export interface ChPendingCoach {
  coachId: string;
  fullName: string | null;
  email: string | null;
}

/** What an invite grants: coaching access to this team, or head-coach access across the program. */
export type ChStaffRole = 'coach' | 'admin';

export interface ChStaffInvite {
  token: string;
  /** The short code to type at sign-up; null when it could not be stored (the link still works). */
  code: string | null;
  role: ChStaffRole;
  /** Hours the invite lasts, from the server's own expiry. */
  hours: number | null;
}

/** An invite of this team's that still works: not used, not cancelled, not run out. */
export interface ChOpenStaffInvite {
  code: string;
  role: ChStaffRole;
  /** Whole hours it still works, rounded down. */
  hoursLeft: number;
}

/** What a head coach can do to another coach on the staff. */
export type ChStaffChange = 'head' | 'assistant' | 'remove';

/**
 * The coaching staff of the team: the same reads and writes Fairway's Team page uses. The server decides who may do
 * what (a head coach lists requests, approves and invites; an assistant only reads the staff), so a refusal comes back
 * as an error and is shown, never assumed from the role.
 */
export interface ChStaffWrites {
  list: () => Promise<ChResult<ChStaffMember[]>>;
  /** Head coach only: an assistant gets an error back. */
  pending: () => Promise<ChResult<ChPendingCoach[]>>;
  invite: (role: ChStaffRole) => Promise<ChResult<ChStaffInvite>>;
  approve: (coachId: string) => Promise<ChResult>;
  decline: (coachId: string) => Promise<ChResult>;
  /** Head coach only, and never on themselves: another coach's role, or off the team's staff. */
  change: (coachId: string, to: ChStaffChange) => Promise<ChResult>;
  /** Head coach only. */
  openInvites: () => Promise<ChResult<ChOpenStaffInvite[]>>;
  cancelInvite: (code: string) => Promise<ChResult>;
}

export const STAFF_ROLE_OPTIONS = [
  { value: 'coach', label: 'Assistant coach' },
  { value: 'admin', label: 'Program admin' },
] as const;

/** What each invite grants, under the role picker (the same words as Fairway's Team page). */
export const STAFF_ROLE_HELP: Record<ChStaffRole, string> = {
  coach: 'Coaching access to this team only.',
  admin: 'Head-coach access across every team in the program.',
};

/** What a made invite says about itself: its role, and how long it works. */
export function staffInviteNote(i: ChStaffInvite): string {
  const role = STAFF_ROLE_OPTIONS.find((o) => o.value === i.role)?.label ?? 'Staff';
  return `${role} invite${i.hours ? ` · works for ${i.hours} hours` : ''}. It already carries the role, so there is nothing for them to pick.`;
}

export function staffRoleLabel(role: string): string {
  return role === 'head_coach' ? 'Head coach' : 'Assistant coach';
}

/** An open invite's line: what it grants, and how long it still works. */
export function openInviteNote(i: ChOpenStaffInvite): string {
  const role = STAFF_ROLE_OPTIONS.find((o) => o.value === i.role)?.label ?? 'Staff';
  const left = i.hoursLeft < 1 ? 'less than an hour left' : `${i.hoursLeft} ${i.hoursLeft === 1 ? 'hour' : 'hours'} left`;
  return `${role} · ${left}`;
}

export const staffMemberName = (m: ChStaffMember): string => m.fullName?.trim() || 'This coach';

/** The choices on another coach's row, in the order they are drawn: the other role, then removing them. */
export function staffChanges(m: ChStaffMember): Array<{ to: ChStaffChange; label: string }> {
  return [m.role === 'head_coach' ? { to: 'assistant', label: 'Make assistant coach' } : { to: 'head', label: 'Make head coach' }, { to: 'remove', label: 'Remove from staff' }];
}

/** What each change is asked with (CH-8516): the question, what it does, and the key that does it. */
export function staffChangeAsk(m: ChStaffMember, to: ChStaffChange): { title: string; body: string; confirm: string } {
  const name = staffMemberName(m);
  if (to === 'remove')
    return {
      title: `Remove ${name}?`,
      body: 'They lose access to this team’s players, rounds and chats right away. Nothing they added is deleted. Invites they made stop working. If they coach another team in your program, they stay on it.',
      confirm: 'Remove from staff',
    };
  if (to === 'head')
    return {
      title: `Make ${name} a head coach?`,
      body: 'They’ll be able to change the team’s details, approve and invite coaches, and change or remove any coach, you included.',
      confirm: 'Make head coach',
    };
  return {
    title: `Make ${name} an assistant coach?`,
    body: 'They keep coaching this team. They can no longer change the team’s details, or invite, approve or remove coaches. Invites they made stop working.',
    confirm: 'Make assistant coach',
  };
}

/** The signed-in person's role on their identity line: a head coach is "Head coach", as the shell and the phone list say. */
export function viewerRoleLabel(data: Pick<ChSettingsData, 'role' | 'coachhelm'>): string {
  if (data.role !== 'coach') return 'Player';
  return data.coachhelm && !data.coachhelm.error && data.coachhelm.value.team?.isHeadCoach ? staffRoleLabel('head_coach') : 'Coach';
}

/** Said on the team's own settings to a coach who isn't the head coach, and when the database refuses their save. */
export const HEAD_COACH_ONLY = 'Only the head coach can change this.';

/**
 * Whether this coach is known to be an assistant, so the team name, school and code are drawn read only. A check that
 * failed is not "an assistant" (80804): the fields stay, and a refused save says why.
 */
export function isAssistantCoach(data: Pick<ChSettingsData, 'role' | 'coachhelm'>): boolean {
  return data.role === 'coach' && !!data.coachhelm && !data.coachhelm.error && data.coachhelm.value.team?.isHeadCoach === false;
}

const sameWords = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/** The coach's own title, or null when it is empty or only repeats the role pill ("Head Coach" beside "Head coach"). */
export function distinctStaffTitle(title: string | null | undefined, roleLabel: string): string | null {
  const t = title?.trim();
  return t && sameWords(t) !== sameWords(roleLabel) ? t : null;
}

export function pendingCoachName(c: ChPendingCoach): string {
  return c.fullName?.trim() || c.email || 'Unnamed coach';
}

/** What declining a request does, said before it is done (CH-8511): the server detaches them, it never deletes the account. */
export const DECLINE_NOTE = 'Their request comes off the list and they get no access to this team. Their account stays, so they can ask again.';

export interface ChComingEvents {
  count: number;
  /** ISO start of the next one; null when there is none. */
  next: string | null;
}

/** The question before a new team timezone (CH-8513). `coming` is null when the events could not be counted. */
export function zoneChangeWords(from: string, to: string, coming: ChComingEvents | null, clock: ChClock = '12') {
  const count = coming?.count ?? 0;
  const was = coming?.next ? formatClock(coming.next, from, clock) : '';
  const will = coming?.next ? formatClock(coming.next, to, clock) : '';
  const one = count === 1;
  // Two zones can agree today and part when the clocks change, so the example is given only when it shows a difference.
  const example = was === will ? '.' : one ? ` from ${was} to ${will}.` : `: the next one would go from ${was} to ${will}.`;
  return {
    title: `Change to ${zoneLabel(to)}?`,
    message: coming
      ? `${plural(count, 'coming event')} ${one ? 'is' : 'are'} set in ${zoneLabel(from)}. Keep ${one ? 'its clock time, or let it' : 'their clock times, or let them'} change${example}`
      : `Your coming events are set in ${zoneLabel(from)}. Keep their clock times, or let them change.`,
    keepTimes: one ? 'Keep the clock time' : 'Keep the clock times',
    change: one ? 'Let the time change' : 'Let the times change',
  };
}

export interface ChSettingsWrites {
  saveProfile: (p: ChProfileInput) => Promise<ChResult>;
  uploadAvatar: (file: File) => Promise<ChResult<{ url: string }>>;
  changeEmail: (email: string) => Promise<ChResult>;
  changePassword: (current: string, next: string) => Promise<ChResult>;
  setDelivery: (key: string, value: boolean) => Promise<ChResult>;
  setDigest: (on: boolean) => Promise<ChResult>;
  setRoutingCell: (c: NotificationCategory, channel: keyof ChannelPref, on: boolean) => Promise<ChResult>;
  setRoutingAll: (prefs: PrefsByCategory) => Promise<ChResult>;
  setRoutingQuiet: (on: boolean) => Promise<ChResult>;
  /** `was` is what the page showed: only what differs is sent, so two people saving different settings both keep theirs (settings-44). */
  saveScoring: (s: ChScoring, was?: ChScoring) => Promise<ChResult>;
  /** Saves a new team timezone and moves the coming events with it, so each keeps its clock time: all of it, or nothing. */
  changeTimezone: (timezone: string) => Promise<ChResult>;
  /** The team's timed events still to come, and when the next one starts: what a new team timezone would move. */
  comingEvents: () => Promise<ChResult<ChComingEvents>>;
  saveReminders: (r: ChReminders, was?: ChReminders) => Promise<ChResult>;
  saveTeam: (t: ChTeamInfo, was?: ChTeamInfo) => Promise<ChResult>;
  regenerateCode: () => Promise<ChResult<{ joinCode: string }>>;
  saveGolf: (d: ChGolfDetails) => Promise<ChResult>;
  /** Leaves the team, or is refused with the `openRoundId` that has to be finished first. */
  leaveTeam: () => Promise<ChResult & { openRoundId?: string }>;
  requestJoin: (code: string, message: string) => Promise<ChResult>;
  cancelRequest: (id: string) => Promise<ChResult>;
  setCoachHelmCoach: (patch: Partial<ChCoachHelmSettings['coach']>) => Promise<ChResult>;
  setCoachHelmTeam: (enabled: boolean) => Promise<ChResult>;
  /** Creates the philosophy row on first save; returns its id. */
  savePhilosophy: (id: string | null, patch: Partial<CoachPhilosophy>) => Promise<ChResult<{ id: string }>>;
  /** Deletes the account, or answers `soleCoachOf` with nothing removed when a team would be left with no coach; `anyway` is the answer to that. */
  deleteAccount: (anyway?: boolean) => Promise<ChResult & { soleCoachOf?: SoleCoachTeam[] }>;
  signOut: () => Promise<void>;
  /** After a successful delete: clear this device's session and caches, then leave. */
  cleanupAfterDelete: () => Promise<void>;
  /** After a save that changes what the server renders (names, team). */
  refresh: () => void;
  /** The coaching staff of the team (Team, coach). */
  staff: ChStaffWrites;
}

/**
 * Push in the iOS app (docs/clubhouse/phone/push-opt-in.md): Apple's push, not web push, which the app's WebView lacks.
 * `prompt` until iOS has asked; then `granted` or `denied`, which only the phone's Settings app changes.
 */
export interface ChNativePush {
  status: 'checking' | 'prompt' | 'granted' | 'denied';
  /** Whether this phone reached the server, once iOS allows push: On is only true when it did (settings-58). */
  connection: 'connecting' | 'connected' | 'failed';
  /** iOS's prompt is up. */
  pending: boolean;
  /** Shows iOS's prompt (only while `prompt`); the row follows the answer. */
  turnOn: () => Promise<void>;
  /** Connects this phone again after it failed. */
  retry: () => Promise<void>;
  /** Opens GolfHelm's page in iOS Settings; absent where it can't (not the iOS app). */
  openSettings?: () => void;
}

export interface ChDevice {
  /** Native app: shows the haptics switch. */
  native: boolean;
  /** The app's own push (P008, blocker 12); absent on the web, where `push` is the browser's. */
  nativePush?: ChNativePush;
  push: {
    status: 'checking' | 'unsupported' | 'denied' | 'subscribed' | 'unsubscribed';
    pending: boolean;
    subscribe: () => Promise<{ ok: boolean; error?: string }>;
    unsubscribe: () => Promise<{ ok: boolean; error?: string }>;
    /** P008-C3: one test push to the viewer's own devices (D1-6); absent where it can't be sent. */
    test?: () => Promise<{ ok: boolean; sent?: number; error?: string }>;
  };
}
