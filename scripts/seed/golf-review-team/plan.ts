/**
 * The App Review team: what `scripts/seed/golf-review-team.ts` writes, as pure functions (no database, no network).
 *
 * WHY. App Review needs GolfHelm logins that can save, and one it can delete (guidelines 2.1 and 5.1.1(v)). The shared
 * demo login cannot: Demo University Golf is write-locked for every account (helm_private.golf_demo_write_guard,
 * migration 20261115211100). This builds a separate, ordinary team, "Review University Golf", that behaves like a
 * real customer's.
 *
 * HOW. The demo generator (src/lib/golf/demo/generate.ts) is a pure function of (seed, team, today, coach): it is run
 * here with this team's ids and its own seed, then every row is moved through time. The generator's calendar follows
 * an academic year (fall golf, a winter break, spring golf), so "today" in December would show a team on holiday. The
 * team is generated as of a day in the middle of the spring season (VIRTUAL_ANCHOR) and every date is shifted by a
 * whole number of weeks onto the real calendar (weekdays stay right; wall-clock times stay right across daylight
 * saving). The shift is chosen on the first --apply and recorded on the coach account; later runs reuse it, so a
 * round already written never moves (a completed round is permanent history for every client:
 * guard_golf_round_lifecycle) and a re-run only adds what has newly happened and the next weeks' events.
 */
import { createHash, randomInt } from 'node:crypto';
import { addDays, dayLabel, daysBetween, instantAt, weekday, academicYearFor } from '../../../src/lib/golf/demo/calendar';
import { stableUuid } from '../../../src/lib/golf/demo/rng';
import { DEMO_ROSTER, DEMO_US_FIELD_NAME, type StoryKey } from '../../../src/lib/golf/demo/story';
import { DEMO_TABLES, type DemoDataset, type DemoRow, type DemoTable } from '../../../src/lib/golf/demo/generate';

/** Every id this script writes derives from this seed, so --remove can find what --apply made. */
export const REVIEW_SEED = 'appreview-golf-1';
/** The marker on every auth account this script creates (app_metadata, which only the service role can write). */
export const REVIEW_MARKER = 'golf-review-team';
/** The generator's "today" that the real first-apply day maps onto: a Wednesday mid-spring, before spring break. */
export const VIRTUAL_ANCHOR = '2027-03-10';
export const TIME_ZONE = 'America/New_York';
export const EMAIL_DOMAIN = 'golfhelmdemo.com';

export const TEAM_NAME = 'Review University Golf';
export const ORG_NAME = 'Review University';
export const US_FIELD_NAME = 'Review University';
export const CONFERENCE_NAME = 'Blue Ridge Collegiate Conference';
export const COACH_NAME = 'Dana Whitfield';

export const ids = {
  org: stableUuid(REVIEW_SEED, 'organization'),
  team: stableUuid(REVIEW_SEED, 'team'),
  coach: stableUuid(REVIEW_SEED, 'coach'),
  staff: stableUuid(REVIEW_SEED, 'coach-staff'),
};

export type AccountKey = 'coach' | 'player' | 'delete' | 'roster';

export interface ReviewAccount {
  key: AccountKey;
  email: string;
  role: 'coach' | 'player';
  firstName: string;
  lastName: string;
  /** The roster story this login plays (players only). */
  story: StoryKey | null;
  /** The three App Review logins have a password written to the credentials file; roster logins never do. */
  handedToReview: boolean;
}

/** The player App Review signs in as: a lineup regular, so trips, lineups and qualifiers all include them. */
export const REVIEW_PLAYER_STORY: StoryKey = 'steady_senior';
/** The player meant to be deleted in Settings > Account. */
export const DELETE_PLAYER_STORY: StoryKey = 'walk_on';

export function reviewAccounts(): ReviewAccount[] {
  const out: ReviewAccount[] = [
    { key: 'coach', email: `appreview.coach@${EMAIL_DOMAIN}`, role: 'coach', firstName: 'Dana', lastName: 'Whitfield', story: null, handedToReview: true },
  ];
  for (const s of DEMO_ROSTER) {
    if (s.key === REVIEW_PLAYER_STORY) {
      out.push({ key: 'player', email: `appreview.player@${EMAIL_DOMAIN}`, role: 'player', firstName: s.firstName, lastName: s.lastName, story: s.key, handedToReview: true });
    } else if (s.key === DELETE_PLAYER_STORY) {
      out.push({ key: 'delete', email: `appreview.delete@${EMAIL_DOMAIN}`, role: 'player', firstName: s.firstName, lastName: s.lastName, story: s.key, handedToReview: true });
    } else {
      // Every roster player needs a login of their own: a completed round can only be written through
      // submit_round_atomic, which reads the player from auth.uid(). These passwords are random, used in memory for
      // that one call, and never written anywhere.
      const local = `appreview.${s.firstName}.${s.lastName}`.toLowerCase().replace(/[^a-z.]/g, '');
      out.push({ key: 'roster', email: `${local}@${EMAIL_DOMAIN}`, role: 'player', firstName: s.firstName, lastName: s.lastName, story: s.key, handedToReview: false });
    }
  }
  return out;
}

/** golf_players.id of a roster story: the generator's own id for it under this seed. */
export function playerIdFor(story: StoryKey): string {
  return stableUuid(REVIEW_SEED, `player:${story}`);
}

// ---------------------------------------------------------------- passwords

const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGIT = '23456789';
const SYMBOL = '!#%+-=?@^_';

/** Supabase's strongest password rule: lower case, upper case, a digit and a symbol, and long enough. */
export function satisfiesPasswordRule(pw: string, minLength = 12): boolean {
  return pw.length >= minLength && /[a-z]/.test(pw) && /[A-Z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw);
}

/** A random password from the OS CSPRNG with one character of each class at a random place. */
export function generatePassword(length = 24, pick: (max: number) => number = randomInt): string {
  if (length < 8) throw new Error('A password needs at least 8 characters');
  const all = LOWER + UPPER + DIGIT + SYMBOL;
  const chars = [LOWER, UPPER, DIGIT, SYMBOL].map((set) => set[pick(set.length)]!);
  while (chars.length < length) chars.push(all[pick(all.length)]!);
  // Fisher-Yates, so the class characters are not always first.
  for (let i = chars.length - 1; i > 0; i--) {
    const j = pick(i + 1);
    [chars[i], chars[j]] = [chars[j]!, chars[i]!];
  }
  return chars.join('');
}

// ---------------------------------------------------------------- time

/** Whole weeks from the virtual anchor to `realToday`: the shift a first apply records. */
export function initialShiftDays(realToday: string): number {
  return 7 * Math.round(daysBetween(VIRTUAL_ANCHOR, realToday) / 7) || 0;
}

/** The generator's "today" for a real day under a shift. */
export function virtualTodayFor(realToday: string, shiftDays: number): string {
  return addDays(realToday, -shiftDays);
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const INSTANT_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/;

function wallClock(iso: string, timeZone: string): { date: string; hhmm: string; restMs: number } {
  const d = new Date(iso);
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '00';
  return {
    date: `${get('year')}-${get('month')}-${get('day')}`,
    hhmm: `${get('hour')}:${get('minute')}`,
    restMs: Number(get('second')) * 1000 + d.getUTCMilliseconds(),
  };
}

/** Move an instant by whole days, keeping its wall-clock time in the team's zone. */
export function shiftInstant(iso: string, days: number, timeZone = TIME_ZONE): string {
  const w = wallClock(iso, timeZone);
  return new Date(Date.parse(instantAt(addDays(w.date, days), w.hhmm, timeZone)) + w.restMs).toISOString();
}

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY_LABEL_RE = /\b(Sunday|Monday|Tuesday|Wednesday|Thursday|Friday|Saturday), (Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) (\d{1,2})\b/g;

/**
 * Rewrite "Monday, Mar 29" style labels (calendar.ts dayLabel) for the shifted calendar. The year is the one, near the
 * virtual today, on which that day falls on that weekday.
 */
export function relabelDays(text: string, days: number, virtualToday: string): string {
  const y = Number(virtualToday.slice(0, 4));
  return text.replace(DAY_LABEL_RE, (whole, wd: string, mon: string, dd: string) => {
    const candidates = [y - 1, y, y + 1]
      .map((yy) => `${yy}-${String(MONTHS.indexOf(mon) + 1).padStart(2, '0')}-${dd.padStart(2, '0')}`)
      .filter((iso) => WEEKDAYS[weekday(iso)] === wd)
      .sort((a, b) => Math.abs(daysBetween(virtualToday, a)) - Math.abs(daysBetween(virtualToday, b)));
    return candidates[0] ? dayLabel(addDays(candidates[0], days)) : whole;
  });
}

/**
 * Names the generator gives that read wrong on a shifted calendar ("Spring Opener" in December) or name the demo
 * team. Longest first, so a name is never half-replaced by a shorter one.
 */
export const RENAMES: ReadonlyArray<readonly [string, string]> = [
  ['Whispering Pines Spring Invitational', 'Whispering Pines Intercollegiate'],
  ['Harbor Lakes Spring Opener', 'Harbor Lakes Invitational'],
  ['Twin Oaks Spring Classic', 'Twin Oaks Classic'],
  ['Stonegate Fall Classic', 'Stonegate Invitational'],
  ['Twin Oaks Fall Finale', 'Twin Oaks Collegiate'],
  ['Spring opener qualifier', 'Team qualifier 5'],
  ['Fall qualifier 1', 'Team qualifier 1'],
  ['Fall qualifier 2', 'Team qualifier 2'],
  ['Fall qualifier 3', 'Team qualifier 3'],
  ['Fall qualifier 4', 'Team qualifier 4'],
  ['Spring qualifier 2', 'Team qualifier 6'],
  ['Spring qualifier 3', 'Team qualifier 7'],
  ['Spring qualifier 4', 'Team qualifier 8'],
  ['Demo Conference', CONFERENCE_NAME],
  [DEMO_US_FIELD_NAME, US_FIELD_NAME],
];

export function renameText(text: string): string {
  let out = text;
  for (const [from, to] of RENAMES) out = out.split(from).join(to);
  return out;
}

/** Shift every date and instant in a value (rows and nested JSON bodies), and rename and relabel its text. */
export function transformValue(value: unknown, days: number, virtualToday: string): unknown {
  if (typeof value === 'string') {
    if (DATE_RE.test(value)) return addDays(value, days);
    if (INSTANT_RE.test(value)) return shiftInstant(value, days);
    return relabelDays(renameText(value), days, virtualToday);
  }
  if (Array.isArray(value)) return value.map((v) => transformValue(v, days, virtualToday));
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, transformValue(v, days, virtualToday)]));
  }
  return value;
}

// ---------------------------------------------------------------- the plan

/** Tables this script writes beyond the generator's: the people, the team, and the conversations. */
export const EXTRA_TABLES = [
  'organizations',
  'golf_teams',
  'golf_team_settings',
  'golf_coaches',
  'golf_team_coach_staff',
  'golf_conversations',
  'golf_conversation_participants',
] as const;

export interface PlanInput {
  dataset: DemoDataset;
  realToday: string;
  shiftDays: number;
  /** Real "now", for clamping creation times that would otherwise sit in the future. */
  now: Date;
  coachUserId: string;
  teamChannelId: string;
  /** auth user id per roster story (placeholders in a dry run before the accounts exist). */
  userIdByStory: Partial<Record<StoryKey, string>>;
  accounts: ReviewAccount[];
}

export interface ReviewPlan {
  realToday: string;
  virtualToday: string;
  shiftDays: number;
  season: string;
  tables: Record<DemoTable, DemoRow[]>;
  conversations: DemoRow[];
  participants: DemoRow[];
  /** The generator's highlights (live qualifier, next tournament), on the real calendar. */
  notes: string[];
}

const TIMESTAMP_COLUMNS_TO_CLAMP = new Set(['created_at', 'updated_at']);

function hashId(key: string): string {
  return stableUuid(REVIEW_SEED, key);
}

function ordinal(n: number): string {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] ?? s[v] ?? s[0]}`;
}

/** The generator's rows for this team, moved onto the real calendar, plus the conversations and the policy note. */
export function buildReviewPlan(input: PlanInput): ReviewPlan {
  const { dataset, shiftDays, now, coachUserId, teamChannelId } = input;
  const virtualToday = dataset.today;
  const nowIso = now.toISOString();
  const tables = Object.fromEntries(DEMO_TABLES.map((t) => [t, [] as DemoRow[]])) as Record<DemoTable, DemoRow[]>;

  for (const table of DEMO_TABLES) {
    for (const raw of dataset.tables[table]) {
      const row = transformValue(raw, shiftDays, virtualToday) as DemoRow;
      for (const col of TIMESTAMP_COLUMNS_TO_CLAMP) {
        const v = row[col];
        if (typeof v === 'string' && v > nowIso) row[col] = nowIso;
      }
      tables[table].push(row);
    }
  }

  // The season label follows the real calendar, not the virtual one.
  const season = academicYearFor(input.realToday).label;
  for (const s of tables.golf_team_seasons) {
    s.season = season;
    s.conference = CONFERENCE_NAME;
  }

  // Every player has a login (see reviewAccounts); the two review players carry their App Review address.
  const emailByStory = new Map(input.accounts.filter((a) => a.story).map((a) => [a.story!, a.email]));
  const storyByPlayerId = new Map(DEMO_ROSTER.map((s) => [playerIdFor(s.key), s.key]));
  for (const p of tables.golf_players) {
    const story = storyByPlayerId.get(String(p.id));
    if (!story) continue;
    p.user_id = input.userIdByStory[story] ?? null;
    p.email = emailByStory.get(story) ?? null;
    p.anonymized_at = null;
  }

  // Two announcements: the latest lineup, and a policy the players acknowledge.
  const lineups = [...tables.golf_announcements].sort((a, b) => String(b.published_at).localeCompare(String(a.published_at)));
  tables.golf_announcements = lineups.slice(0, 1);
  const policyAt = shiftInstant(instantAt(addDays(virtualToday, -3), '08:15', TIME_ZONE), shiftDays);
  tables.golf_announcements.push({
    id: hashId('announcement:travel-policy'),
    team_id: dataset.teamId,
    title: 'Travel and class attendance policy',
    body:
      'Before the next trip, read the updated travel policy. Tell your professors about any class you will miss at ' +
      'least a week ahead, and turn in your travel form by the Wednesday before we leave. Tap Acknowledge once you ' +
      'have read it.',
    urgency: 'normal',
    requires_acknowledgement: true,
    send_email: false,
    send_push: false,
    publish_at: policyAt,
    published_at: policyAt,
    is_test: false,
    created_by: ids.coach,
    created_at: policyAt,
    updated_at: policyAt,
  });

  // ------------------------------------------------------------ conversations
  const userOf = (story: StoryKey) => input.userIdByStory[story] ?? null;
  const reviewPlayerUser = userOf(REVIEW_PLAYER_STORY);
  const at = (dayOffset: number, hhmm: string) => shiftInstant(instantAt(addDays(virtualToday, dayOffset), hhmm, TIME_ZONE), shiftDays);
  const conversations: DemoRow[] = [];
  const participants: DemoRow[] = [];
  const messages = tables.golf_messages;
  const say = (key: string, conversationId: string, sender: string | null, content: string, createdAt: string) => {
    if (!sender) return;
    messages.push({
      id: hashId(`message:${key}`),
      conversation_id: conversationId,
      sender_id: sender,
      content,
      kind: 'text',
      payload: null,
      has_attachments: false,
      is_deleted: false,
      notify_anyway: false,
      created_at: createdAt,
    });
  };

  // The latest finished tournament and the next one, for the words people use.
  const tournaments = tables.golf_tournaments.slice().sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)));
  const realToday = input.realToday;
  const lastDone = [...tournaments].reverse().find((t) => String(t.end_date) < realToday);
  const next = tournaments.find((t) => String(t.start_date) >= realToday);
  const ourField = (tid: unknown) => tables.golf_tournament_field_teams.find((f) => f.tournament_id === tid && f.is_us === true);
  const place = lastDone ? ourField(lastDone.id) : undefined;
  const fieldSize = lastDone ? tables.golf_tournament_field_teams.filter((f) => f.tournament_id === lastDone.id).length : 0;
  const nextQualifier = tables.golf_qualifiers
    .filter((q) => String(q.start_date) >= realToday)
    .sort((a, b) => String(a.start_date).localeCompare(String(b.start_date)))[0];
  const trip = next ? tables.golf_travel_itineraries.find((t) => String(t.event_name) === String(next.name)) : undefined;

  // Team channel: players answer the coach's practice notes.
  if (lastDone && typeof place?.final_place === 'number') {
    say('channel:result', teamChannelId, coachUserId,
      `${String(lastDone.name)} is in the books: ${ordinal(place.final_place)} of ${fieldSize}. Proud of how everyone closed on the back nine. Rest up, lift on Thursday as planned.`,
      at(-7, '20:10'));
    say('channel:result-reply-1', teamChannelId, userOf('strong_putter'), 'Thanks coach. Putter finally showed up on the last six holes.', at(-7, '20:24'));
    say('channel:result-reply-2', teamChannelId, userOf('improving_freshman'), 'Learned a ton this week. Ready to get back to work.', at(-7, '20:41'));
  }
  say('channel:range', teamChannelId, userOf('bubble'), 'Is the range open Saturday morning? A few of us want to get work in.', at(-5, '17:05'));
  say('channel:range-reply', teamChannelId, coachUserId, 'Range opens at 8. I will have the short game area roped off for us until 11.', at(-5, '17:32'));
  if (nextQualifier) {
    say('channel:qualifier', teamChannelId, coachUserId,
      `${String(nextQualifier.name)} starts ${dayLabel(String(nextQualifier.start_date))} at Cedar Ridge. ${String(nextQualifier.description ?? '')}`.trim(),
      at(-2, '18:45'));
  }
  const nextShort = next ? String(next.name).split(' ')[0] : null;
  say('channel:yardage', teamChannelId, userOf('boom_or_bust'), `Who has the ${nextShort ?? 'away course'} yardage book from last year?`, at(-1, '21:02'));
  say('channel:yardage-reply', teamChannelId, reviewPlayerUser, 'I do. I will bring it to practice tomorrow.', at(-1, '21:15'));

  // Direct messages: the coach and the review player.
  const dmId = hashId('conversation:dm:coach-review-player');
  conversations.push({ id: dmId, team_id: dataset.teamId, created_by: coachUserId, is_team_channel: false, is_team_chat: false, title: null, created_at: at(-9, '09:00'), updated_at: at(-3, '15:02') });
  for (const u of [coachUserId, reviewPlayerUser]) if (u) participants.push({ id: hashId(`participant:${dmId}:${u}`), conversation_id: dmId, user_id: u, joined_at: at(-9, '09:00') });
  say('dm:1', dmId, coachUserId, 'Nice work closing it out last week. Let us look at your approach numbers from 150 to 175 before the next qualifier.', at(-6, '10:12'));
  say('dm:2', dmId, reviewPlayerUser, 'Thanks coach. I left a few of those short. Free Thursday after class?', at(-6, '12:40'));
  say('dm:3', dmId, coachUserId, 'Thursday at 3:30 works. Bring your yardage book and we will go through the misses.', at(-6, '13:05'));
  say('dm:4', dmId, reviewPlayerUser, 'Still good for 3:30 today?', at(-3, '14:48'));
  say('dm:5', dmId, coachUserId, 'See you on the range.', at(-3, '15:02'));

  // A group thread for the next trip.
  if (next) {
    const groupId = hashId('conversation:group:next-trip');
    const travellers = tables.golf_tournament_entries
      .filter((e) => e.tournament_id === next.id && e.role !== 'alternate')
      .map((e) => input.userIdByStory[storyByPlayerId.get(String(e.player_id))!] ?? null)
      .filter((u): u is string => !!u);
    // A coach-made group, as createGolfTeamBroadcast writes it: the inbox reads a group from is_team_chat, and with it
    // false this five-person thread was drawn as a one-to-one named for its first member (2026-12-16).
    const members = [...new Set([coachUserId, ...(reviewPlayerUser ? [reviewPlayerUser] : []), ...travellers])];
    conversations.push({ id: groupId, team_id: dataset.teamId, created_by: coachUserId, is_team_channel: false, is_team_chat: true, title: `${nextShort} travel group`, created_at: at(-2, '16:00'), updated_at: at(-1, '19:20') });
    for (const u of members) participants.push({ id: hashId(`participant:${groupId}:${u}`), conversation_id: groupId, user_id: u, joined_at: at(-2, '16:00') });
    const leave = trip ? `${dayLabel(String(trip.departure_date))} at ${String(trip.departure_time ?? '11:00')}` : 'the day before at 11:00';
    say('group:1', groupId, coachUserId,
      `Travel for ${String(next.name)}: vans leave ${leave} from the athletics center west lot.${trip?.hotel_name ? ` We are at the ${String(trip.hotel_name)}.` : ''} Room list is on the trip.`,
      at(-2, '16:05'));
    say('group:2', groupId, reviewPlayerUser, 'Got it, thanks coach.', at(-2, '16:20'));
    say('group:3', groupId, userOf('boom_or_bust'), 'Can we stop for lunch on the way? Last trip we did not eat until 4.', at(-1, '19:02'));
    say('group:4', groupId, coachUserId, 'We will stop at the halfway point around 1.', at(-1, '19:20'));
  }

  return {
    realToday,
    virtualToday,
    shiftDays,
    season,
    tables,
    conversations,
    participants,
    notes: dataset.highlights.map((h) => relabelDays(renameText(h), shiftDays, virtualToday)),
  };
}

// ---------------------------------------------------------------- the report

export interface ExistingCounts {
  [table: string]: number;
}

function range(values: unknown[]): string {
  const xs = values.filter((v): v is string => typeof v === 'string').map((v) => v.slice(0, 10)).sort();
  return xs.length ? `${xs[0]} to ${xs[xs.length - 1]}` : 'none';
}

/** The dry-run report: who, what, how many, and when. Never a password. */
export function formatPlan(plan: ReviewPlan, accounts: ReviewAccount[], opts: { projectRef: string; credentialsPath: string; existing?: ExistingCounts; shiftRecorded: boolean }): string {
  const t = plan.tables;
  const lines: string[] = [];
  lines.push(`App Review team plan for project ${opts.projectRef}`);
  lines.push(`Today ${plan.realToday} (${TIME_ZONE}); generated as of ${plan.virtualToday}, shifted ${plan.shiftDays} days (${opts.shiftRecorded ? 'recorded on the coach account' : 'new: recorded on --apply'}).`);
  lines.push(`Organization: ${ORG_NAME} (${ids.org})`);
  lines.push(`Team: ${TEAM_NAME} (${ids.team}), season ${plan.season}, ${TIME_ZONE}`);
  lines.push('');
  lines.push('Accounts (email confirmed through the admin API; no email is sent):');
  for (const a of accounts) {
    const what = a.key === 'coach' ? 'head coach' : a.key === 'player' ? 'player, App Review login' : a.key === 'delete' ? 'player, App Review login to delete' : 'roster player, no password kept';
    lines.push(`  ${a.email.padEnd(44)} ${what}${a.story ? ` (${a.firstName} ${a.lastName})` : ` (${a.firstName} ${a.lastName})`}`);
  }
  lines.push(`Passwords of the three App Review logins go only to ${opts.credentialsPath} (mode 600).`);
  lines.push('');
  const today = plan.realToday;
  const rounds = t.golf_rounds;
  const recent = rounds.filter((r) => String(r.round_date) >= addDays(today, -84));
  const events = t.golf_events;
  const upcoming = events.filter((e) => String(e.start_time).slice(0, 10) >= today);
  const soon = upcoming.filter((e) => String(e.start_time).slice(0, 10) <= addDays(today, 56));
  const byType = (es: DemoRow[]) => Object.entries(es.reduce<Record<string, number>>((acc, e) => ((acc[String(e.event_type)] = (acc[String(e.event_type)] ?? 0) + 1), acc), {})).map(([k, n]) => `${n} ${k}`).join(', ');
  lines.push(`Rounds: ${rounds.length} (${range(rounds.map((r) => r.round_date))}); ${recent.length} in the last 12 weeks; ${t.golf_shots.length} shots on ${new Set(t.golf_shots.map((s) => s.round_id)).size} of them.`);
  lines.push(`Events: ${events.length} (${range(events.map((e) => e.start_time))}); next 8 weeks: ${soon.length} (${byType(soon) || 'none'}).`);
  const trips = t.golf_travel_itineraries.filter((x) => String(x.departure_date) >= today);
  lines.push(`Upcoming tournaments: ${t.golf_tournaments.filter((x) => String(x.start_date) >= today).map((x) => `${String(x.name)} ${String(x.start_date)}`).join('; ') || 'none'}; trips: ${trips.length}.`);
  lines.push(`Qualifiers: ${t.golf_qualifiers.map((q) => `${String(q.name)} ${String(q.status)}`).join('; ')}.`);
  for (const n of plan.notes) lines.push(n);
  lines.push('');
  lines.push('| Table | Rows planned | Rows there now |');
  lines.push('|---|---|---|');
  const counts: Array<[string, number]> = [
    ['organizations', 1],
    ['golf_teams', 1],
    ['golf_team_settings', 1],
    ['golf_coaches', 1],
    ['golf_team_coach_staff', 1],
    ...DEMO_TABLES.map((x) => [x, t[x].length] as [string, number]),
    ['golf_conversations (DM and group; the team channel is made by the database)', plan.conversations.length],
    ['golf_conversation_participants (DM and group)', plan.participants.length],
  ];
  for (const [name, n] of counts) {
    const table = name.split(' ')[0]!;
    lines.push(`| ${name} | ${n} | ${opts.existing ? (opts.existing[table] ?? 'not counted (child rows)') : 'not read'} |`);
  }
  return lines.join('\n');
}

/** A short fingerprint of the plan, for the log: two runs on the same day plan the same rows. */
export function planFingerprint(plan: ReviewPlan): string {
  const h = createHash('sha256');
  for (const table of DEMO_TABLES) h.update(`${table}:${plan.tables[table].length};`);
  h.update(`${plan.shiftDays}:${plan.virtualToday}`);
  return h.digest('hex').slice(0, 12);
}

/** Group a round's shots by hole, as submit_round_atomic takes them. */
export function shotGroups(shots: DemoRow[]): Array<{ hole_number: number; shots: DemoRow[] }> {
  const byHole = new Map<number, DemoRow[]>();
  for (const s of shots) {
    const n = Number(s.hole_number);
    const list = byHole.get(n) ?? [];
    list.push(s);
    byHole.set(n, list);
  }
  return [...byHole.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([hole_number, list]) => ({ hole_number, shots: list.sort((a, b) => Number(a.shot_number) - Number(b.shot_number)) }));
}
