import { categorizeCalendarNotificationRow, categorizeNotificationRow, type NotificationCategoryId } from '@/app/golf/actions/unified-notifications-model';
import { REMINDER_WINDOW_MARGIN_MS } from '@/lib/golf/event-reminder-settings';
import { formatWith } from '../../lib/dates';
import { isAssistantCoach, type ChReminders, type ChSettingsData } from './model';

/**
 * What the lead cards of Settings are drawn from: facts the app already stores that say what the settings are doing. Each
 * is read on its own (data/settings-facts.ts), so one that fails shows a notice in its card and nowhere else. Nothing here
 * is a setting, so nothing here is ever saved back.
 */
export type ChFact<T> = { value: T; error: false } | { value: null; error: true };

export interface ChRosterFact {
  players: number;
  /** Who came on last, when the roster knows the day. */
  latest: { name: string; at: string } | null;
}
export interface ChEventFact {
  id: string;
  title: string;
  /** ISO start. */
  start: string;
  allDay: boolean;
}
/** The next event the reminder job will act on, and who it would reach (the route's own rule: everyone invited who hasn't declined). */
export interface ChReminderEventFact extends ChEventFact {
  reminded: number;
  /** Of those, the ones who have not replied yet. */
  waiting: number;
}
export interface ChPlayerRoundsFact {
  id: string;
  name: string;
  /** How many days ago each countable round was played, newest first, a year at most. */
  days: number[];
}
export interface ChRunsOn {
  name: string | null;
  minRounds: number;
  lookbackDays: number;
}
export interface ChRoundsFact {
  players: ChPlayerRoundsFact[];
  /** The engine's own minimum for patterns: a lower Minimum rounds still waits for this many. */
  engineMin: number;
  /** Whose numbers CoachHelm uses for this team. Null when they are this coach's own; otherwise the coach whose they are. */
  runsOn: ChRunsOn | null;
}
export interface ChInboxFact {
  kinds: Array<{ id: NotificationCategoryId; /** Oldest week first, the last one ending today. */ weeks: number[] }>;
  total: number;
}
export interface ChPhoneFact {
  id: string;
  name: string;
  lastPushAt: string | null;
}
export interface ChAccountFact {
  since: string | null;
  confirmed: boolean;
  lastSignIn: string | null;
}
export interface ChSetUpFact {
  /** A term under way or still to come. */
  term: boolean;
  course: boolean;
}

export interface ChSettingsFacts {
  /** When these were read (ms): every "3 days ago" on the page is counted from it, on the server and in the browser alike. */
  at: number;
  account: ChAccountFact | null;
  phones: ChFact<ChPhoneFact[]>;
  inbox: ChFact<ChInboxFact>;
  /** The team's next event of any kind, for Preferences. Null with no team. */
  next: ChFact<ChEventFact | null> | null;
  // ── Coach, with a team ──
  roster?: ChFact<ChRosterFact>;
  reminder?: ChFact<ChReminderEventFact | null>;
  rounds?: ChFact<ChRoundsFact>;
  setUp?: ChFact<ChSetUpFact>;
}

// ── CoachHelm: whose rounds it can find patterns in ──

/** The rounds the engine waits for: its own minimum is never undercut (`resolveMinerWindows`). */
export const roundsNeeded = (minRounds: number, engineMin: number) => Math.max(engineMin, minRounds);
/** A player's rounds inside the lookback, counted as the engine counts them (from the day `days` ago, that day included). */
export const roundsInside = (p: ChPlayerRoundsFact, lookbackDays: number) => p.days.filter((d) => d <= lookbackDays).length;

export function coverage(f: ChRoundsFact, own: number, ownLookback: number) {
  // The engine reads one coach's numbers for the whole team, so another coach's sliders change nothing here either.
  const minRounds = f.runsOn?.minRounds ?? own;
  const lookbackDays = f.runsOn?.lookbackDays ?? ownLookback;
  const need = roundsNeeded(minRounds, f.engineMin);
  const players = f.players.map((p) => ({ id: p.id, name: p.name, rounds: roundsInside(p, lookbackDays) })).sort((a, b) => b.rounds - a.rounds || a.name.localeCompare(b.name));
  const ready = players.filter((p) => p.rounds >= need).length;
  // Who is one good week away: the closest player still short.
  const closest = players.find((p) => p.rounds < need) ?? null;
  return { need, minRounds, lookbackDays, players, ready, closest: closest ? { ...closest, more: need - closest.rounds } : null };
}

// ── Reminders ──

const HOUR = 3_600_000;
/** When each reminder for an event really goes: the job runs on the hour and sends at its first run inside the lead, with its own margin (`dispatchReminders`). */
export function reminderTimes(start: string, r: Pick<ChReminders, 'earlyHours' | 'lateMinutes'>) {
  const at = Date.parse(start);
  const goes = (lead: number) => Math.ceil((at - lead - REMINDER_WINDOW_MARGIN_MS) / HOUR) * HOUR;
  return { first: goes(r.earlyHours * HOUR), final: goes(r.lateMinutes * 60_000), start: at };
}

// ── Team set-up ──

export type ChSetUpId = 'players' | 'school' | 'reminders' | 'term' | 'course' | 'coachhelm';
export interface ChSetUpItem {
  id: ChSetUpId;
  label: string;
  done: boolean;
  /** What is set, or what is missing, in a few words. */
  state: string;
  /** The card it is changed in (its element id), or a page. */
  to: { card: string } | { section: 'coachhelm' } | { href: string };
}

/** What a new team needs before GolfHelm works for it. Null while any part of it is not known: a guess would send a coach to fix what is fine. */
export function setUpItems(data: ChSettingsData): ChSetUpItem[] | null {
  const f = data.facts;
  if (!f?.roster || f.roster.error || !f.setUp || f.setUp.error) return null;
  if (!data.team || data.team.error || !data.reminders || data.reminders.error || !data.coachhelm || data.coachhelm.error) return null;
  if (data.coachhelm.value.teamFailed) return null;
  const org = data.team.value.org;
  const missing = org ? ([['city', org.city], ['state', org.state], ['division', org.division], ['conference', org.conference]] as const).filter(([, v]) => !v.trim()).map(([k]) => k) : [];
  const players = f.roster.value.players;
  const ch = data.coachhelm.value.team;
  const items: ChSetUpItem[] = [
    { id: 'players', label: 'Players on the team', done: players > 0, state: players > 0 ? `${players} joined` : 'Share the code', to: players > 0 ? { href: '/golf/dashboard/roster' } : { card: 'set-invite' } },
    { id: 'school', label: 'School details', done: missing.length === 0, state: missing.length === 0 ? 'Complete' : `Add ${missing.length > 2 ? `${missing.length} details` : missing.join(' and ')}`, to: { card: 'set-team' } },
    { id: 'reminders', label: 'Event reminders', done: data.reminders.value.enabled, state: data.reminders.value.enabled ? 'On' : 'Off', to: { card: 'set-reminders' } },
    { id: 'term', label: 'Term dates', done: f.setUp.value.term, state: f.setUp.value.term ? 'Set' : 'Add a term', to: { card: 'set-school' } },
    { id: 'course', label: 'Home course', done: f.setUp.value.course, state: f.setUp.value.course ? 'Set' : 'Not set', to: { card: 'set-course' } },
    { id: 'coachhelm', label: 'CoachHelm', done: !!ch?.enabled, state: ch?.enabled ? 'On' : 'Paused', to: { section: 'coachhelm' } },
  ];
  // Only what this person can settle is left for them: a team with no school on record has no school to fill in, and an
  // assistant can't change the school or the team's CoachHelm switch.
  const assistant = isAssistantCoach(data);
  return items.filter((i) => (i.id === 'school' ? !!org && (i.done || !assistant) : i.id !== 'coachhelm' || i.done || !assistant));
}

// ── What reached you ──

export const INBOX_WEEKS = 4;
const WEEK = 7 * 86_400_000;
type InboxRow = { created_at: string | null } & ({ type: string; data: Parameters<typeof categorizeNotificationRow>[0]['data'] } | { notification_type: string });

/** The bell's own rows, by kind and by week, counted with the bell's own sorting of kinds. */
export function inboxFrom(rows: readonly InboxRow[], now: number): ChInboxFact {
  const by = new Map<NotificationCategoryId, number[]>();
  let total = 0;
  for (const r of rows) {
    const at = r.created_at ? Date.parse(r.created_at) : Number.NaN;
    const back = Math.floor((now - at) / WEEK);
    if (!Number.isFinite(back) || back >= INBOX_WEEKS) continue;
    const id = 'notification_type' in r ? categorizeCalendarNotificationRow(r) : categorizeNotificationRow(r);
    const weeks = by.get(id) ?? Array.from({ length: INBOX_WEEKS }, () => 0);
    weeks[INBOX_WEEKS - 1 - Math.max(0, back)]! += 1;
    by.set(id, weeks);
    total += 1;
  }
  const sum = (w: number[]) => w.reduce((a, b) => a + b, 0);
  return { total, kinds: [...by].map(([id, weeks]) => ({ id, weeks })).sort((a, b) => sum(b.weeks) - sum(a.weeks)) };
}

// ── The school year, August to July ──

const DAY = 86_400_000;
const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);

/** The golf year holding `today`, and where a day falls in it (0 to 1). */
export function schoolYear(today: string) {
  const [y = 2000, m = 1] = today.split('-').map(Number);
  const from = m >= 8 ? y : y - 1;
  const start = utc(`${from}-08-01`);
  const end = utc(`${from + 1}-08-01`);
  const at = (iso: string, endOfDay = false) => Math.min(1, Math.max(0, (utc(iso) + (endOfDay ? DAY : 0) - start) / (end - start)));
  const inside = (a: string, b: string) => utc(b) >= start && utc(a) < end;
  const months = Array.from({ length: 12 }, (_, i) => {
    const d = new Date(Date.UTC(from, 7 + i, 1));
    return { at: (d.getTime() - start) / (end - start), label: formatWith(d, { month: 'short', timeZone: 'UTC' }) };
  });
  return { from, label: `${from}–${String((from + 1) % 100).padStart(2, '0')}`, at, inside, months };
}
