/**
 * The App Review team's database side: accounts, team, and the generator's rows, written with plain service-role
 * writes (never the golf_demo_* functions, which refuse every team but the demo one), and removed again.
 *
 * Completed rounds are the one thing a service-role write cannot make or remove directly. guard_golf_round_lifecycle
 * refuses a row inserted as 'completed' and the deletion of a completed round from every role but a postgres session
 * that sets helm.golf_lifecycle_write = 'atomic'. So each round is written the way the app writes one: inserted as
 * 'in_progress', then submitted by its own player through public.submit_round_atomic (which needs auth.uid(), hence a
 * login for every roster player). Removing them needs the SQL that --remove prints for the SQL editor.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { DEMO_TABLE_KEYS, type DemoRow, type DemoTable } from '../../../src/lib/golf/demo/generate';
import {
  COACH_NAME,
  ORG_NAME,
  REVIEW_MARKER,
  TEAM_NAME,
  TIME_ZONE,
  ids,
  playerIdFor,
  shotGroups,
  type ReviewAccount,
  type ReviewPlan,
} from './plan';
import { DEMO_ROSTER } from '../../../src/lib/golf/demo/story';

// Loosely typed on purpose: the script writes rows the generator built as plain JSON.
type Db = SupabaseClient;
type Log = (line: string) => void;

const PAGE = 1000;
const CHUNK = 400;

function fail(what: string, error: { message: string; code?: string; details?: string | null } | null): never {
  throw new Error(`${what}: ${error?.message ?? 'unknown error'}${error?.code ? ` (${error.code})` : ''}${error?.details ? ` ${error.details}` : ''}`);
}

/** Every row of a filtered read, past PostgREST's 1,000-row cap. */
async function readAll<T = Record<string, unknown>>(build: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>, what: string): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build(from, from + PAGE - 1);
    if (error) fail(`Reading ${what}`, error);
    out.push(...(data ?? []));
    if (!data || data.length < PAGE) return out;
  }
}

function chunks<T>(xs: T[], n = CHUNK): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < xs.length; i += n) out.push(xs.slice(i, i + n));
  return out;
}

/** Upsert rows, grouped by their column set (a missing column must stay missing, not become NULL). */
async function upsert(db: Db, table: string, rows: DemoRow[], onConflict: string, opts: { ignoreDuplicates?: boolean } = {}): Promise<number> {
  if (!rows.length) return 0;
  const groups = new Map<string, DemoRow[]>();
  for (const r of rows) {
    const sig = Object.keys(r).sort().join(',');
    groups.set(sig, [...(groups.get(sig) ?? []), r]);
  }
  for (const group of groups.values()) {
    for (const part of chunks(group)) {
      const { error } = await db.from(table).upsert(part as never, { onConflict, ignoreDuplicates: opts.ignoreDuplicates ?? false });
      if (error) fail(`Writing ${table}`, error);
    }
  }
  return rows.length;
}

const keyOf = (table: DemoTable, row: DemoRow) => DEMO_TABLE_KEYS[table].map((k) => String(row[k])).join('|');

// ---------------------------------------------------------------- accounts

export interface AccountState {
  account: ReviewAccount;
  userId: string | null;
  appMetadata: Record<string, unknown>;
  userMetadata: Record<string, unknown>;
}

async function findUserId(db: Db, email: string): Promise<string | null> {
  const { data, error } = await db.from('users').select('id').eq('email', email).maybeSingle();
  if (error) fail(`Looking up ${email}`, error);
  if (data?.id) return String(data.id);
  // public.users is filled from auth.users by handle_new_user for every login, so it answers for the auth list
  // (whose admin listing fails on some projects). A login without that row makes createUser fail loudly instead.
  return null;
}

export async function readAccounts(db: Db, accounts: ReviewAccount[]): Promise<AccountState[]> {
  const out: AccountState[] = [];
  for (const account of accounts) {
    const userId = await findUserId(db, account.email);
    if (!userId) {
      out.push({ account, userId: null, appMetadata: {}, userMetadata: {} });
      continue;
    }
    const { data, error } = await db.auth.admin.getUserById(userId);
    if (error) fail(`Reading ${account.email}`, error);
    out.push({ account, userId, appMetadata: { ...(data.user.app_metadata ?? {}) }, userMetadata: { ...(data.user.user_metadata ?? {}) } });
  }
  return out;
}

/** Refuse to touch an existing account this script did not create. */
export function assertOurs(states: AccountState[]): void {
  const foreign = states.filter((s) => s.userId && s.appMetadata.helm_seed !== REVIEW_MARKER).map((s) => s.account.email);
  if (foreign.length) {
    throw new Error(`These accounts exist but were not made by this script (no app_metadata.helm_seed = ${REVIEW_MARKER}); refusing to change them: ${foreign.join(', ')}`);
  }
}

/**
 * Create or update each login: email confirmed (no email is sent), password set, the CoachHelm AI consent cleared so
 * App Review sees the consent sheet, and the coach account carries the recorded time shift.
 */
export async function ensureAccounts(db: Db, states: AccountState[], passwords: Map<string, string>, shiftDays: number, log: Log): Promise<Map<string, string>> {
  const userIds = new Map<string, string>();
  for (const s of states) {
    const a = s.account;
    const password = passwords.get(a.email);
    if (!password) throw new Error(`No password for ${a.email}`);
    const userMetadata = {
      ...s.userMetadata,
      role: a.role,
      sport: 'golf',
      first_name: a.firstName,
      last_name: a.lastName,
      full_name: `${a.firstName} ${a.lastName}`,
      coachhelm_ai_consent: null,
    };
    const appMetadata = {
      ...s.appMetadata,
      helm_seed: REVIEW_MARKER,
      ...(a.key === 'coach' ? { helm_review_shift_days: shiftDays } : {}),
    };
    if (s.userId) {
      const { error } = await db.auth.admin.updateUserById(s.userId, { password, email_confirm: true, user_metadata: userMetadata, app_metadata: appMetadata });
      if (error) fail(`Updating ${a.email}`, error);
      userIds.set(a.email, s.userId);
      log(`account ${a.email}: updated`);
    } else {
      const { data, error } = await db.auth.admin.createUser({ email: a.email, password, email_confirm: true, user_metadata: userMetadata, app_metadata: appMetadata });
      if (error) fail(`Creating ${a.email}`, error);
      userIds.set(a.email, data.user.id);
      log(`account ${a.email}: created`);
    }
    // Every new account starts as a player (20261223050300_users_role_server_only.sql); only the service key makes a coach.
    if (a.role === 'coach') {
      const { error } = await db.from('users').update({ role: 'coach' }).eq('id', userIds.get(a.email)!);
      if (error) fail(`Making ${a.email} a coach`, error);
    }
  }
  return userIds;
}

// ---------------------------------------------------------------- the team

export async function ensureTeam(db: Db, opts: { coachUserId: string; coachEmail: string; season: string; joinCode: string }): Promise<string> {
  const org = { id: ids.org, name: ORG_NAME, type: 'college', division: 'D1', location_city: 'Millbrook', location_state: 'NC', primary_color: '#1E3A8A', secondary_color: '#FFFFFF' };
  const { error: orgError } = await db.from('organizations').upsert(org, { onConflict: 'id' });
  if (orgError) fail('Writing organizations', orgError);

  const existing = await db.from('golf_teams').select('id, join_code').eq('id', ids.team).maybeSingle();
  if (existing.error) fail('Reading golf_teams', existing.error);
  const team = {
    id: ids.team,
    name: TEAM_NAME,
    gender: 'mens',
    organization_id: ids.org,
    timezone: TIME_ZONE,
    season: opts.season,
    season_active: true,
    is_test: false,
    primary_color: '#1E3A8A',
    secondary_color: '#FFFFFF',
    join_code: existing.data?.join_code ?? opts.joinCode,
  };
  const { error: teamError } = await db.from('golf_teams').upsert(team, { onConflict: 'id' });
  if (teamError) fail('Writing golf_teams', teamError);

  const settings = { team_id: ids.team, timezone: TIME_ZONE, default_tees: 'blue', scoring_format: 'stroke_play', handicap_system: 'usga' };
  const { error: settingsError } = await db.from('golf_team_settings').upsert(settings, { onConflict: 'team_id' });
  if (settingsError) fail('Writing golf_team_settings', settingsError);

  const coach = { id: ids.coach, user_id: opts.coachUserId, organization_id: ids.org, full_name: COACH_NAME, email: opts.coachEmail, title: 'Head Coach', onboarding_completed: true };
  const { error: coachError } = await db.from('golf_coaches').upsert(coach, { onConflict: 'id' });
  if (coachError) fail('Writing golf_coaches', coachError);

  const staff = { id: ids.staff, team_id: ids.team, coach_id: ids.coach, role: 'head_coach', is_primary: true };
  const { error: staffError } = await db.from('golf_team_coach_staff').upsert(staff, { onConflict: 'team_id,coach_id' });
  if (staffError) fail('Writing golf_team_coach_staff', staffError);

  // The staff insert makes the team channel (golf_team_coach_staff_join_team_channel).
  const channel = await db.from('golf_conversations').select('id').eq('team_id', ids.team).eq('is_team_channel', true).maybeSingle();
  if (channel.error) fail('Reading the team channel', channel.error);
  if (!channel.data?.id) throw new Error('The team channel was not created by the staff trigger');
  return String(channel.data.id);
}

// ---------------------------------------------------------------- rows

interface Existing {
  rounds: Map<string, string>;
  events: Set<string>;
  tournaments: Map<string, { locked: boolean; official: boolean }>;
  tournamentRounds: Map<string, string>;
  entries: Set<string>;
  lineups: Set<string>;
  playerRounds: Set<string>;
  usField: Map<string, string>;
}

async function readExisting(db: Db): Promise<Existing> {
  const team = ids.team;
  const rounds = await readAll<{ id: string; status: string }>((f, t) => db.from('golf_rounds').select('id, status').eq('team_id', team).order('id').range(f, t), 'golf_rounds');
  const events = await readAll<{ id: string }>((f, t) => db.from('golf_events').select('id').eq('team_id', team).order('id').range(f, t), 'golf_events');
  const tournaments = await readAll<{ id: string; lineup_locked_at: string | null; official_at: string | null }>((f, t) => db.from('golf_tournaments').select('id, lineup_locked_at, official_at').eq('team_id', team).order('id').range(f, t), 'golf_tournaments');
  const tRounds = await readAll<{ round_event_id: string; status: string }>((f, t) => db.from('golf_tournament_rounds').select('round_event_id, status').eq('team_id', team).order('round_event_id').range(f, t), 'golf_tournament_rounds');
  const entries = await readAll<{ tournament_id: string; player_id: string }>((f, t) => db.from('golf_tournament_entries').select('tournament_id, player_id').eq('team_id', team).order('tournament_id').order('player_id').range(f, t), 'golf_tournament_entries');
  const lineups = await readAll<{ round_event_id: string; player_id: string }>((f, t) => db.from('golf_tournament_round_lineups').select('round_event_id, player_id').eq('team_id', team).order('round_event_id').order('player_id').range(f, t), 'golf_tournament_round_lineups');
  const pr = await readAll<{ round_event_id: string; player_id: string }>((f, t) => db.from('golf_tournament_player_rounds').select('round_event_id, player_id').eq('team_id', team).order('round_event_id').order('player_id').range(f, t), 'golf_tournament_player_rounds');
  const us = await readAll<{ id: string; tournament_id: string }>((f, t) => db.from('golf_tournament_field_teams').select('id, tournament_id').eq('team_id', team).eq('is_us', true).order('id').range(f, t), 'golf_tournament_field_teams');
  return {
    rounds: new Map(rounds.map((r) => [r.id, r.status])),
    events: new Set(events.map((e) => e.id)),
    tournaments: new Map(tournaments.map((t) => [t.id, { locked: !!t.lineup_locked_at, official: !!t.official_at }])),
    tournamentRounds: new Map(tRounds.map((r) => [r.round_event_id, r.status])),
    entries: new Set(entries.map((e) => `${e.tournament_id}|${e.player_id}`)),
    lineups: new Set(lineups.map((e) => `${e.round_event_id}|${e.player_id}`)),
    playerRounds: new Set(pr.map((e) => `${e.round_event_id}|${e.player_id}`)),
    usField: new Map(us.map((u) => [u.tournament_id, u.id])),
  };
}

/** Rows there now for this team, per table (the dry run's right-hand column). */
export async function countExisting(db: Db): Promise<Record<string, number>> {
  const team = ids.team;
  const out: Record<string, number> = {};
  const count = async (table: string, build: (q: ReturnType<Db['from']>) => PromiseLike<{ count: number | null; error: { message: string } | null }>) => {
    const { count: n, error } = await build(db.from(table));
    if (error) fail(`Counting ${table}`, error);
    out[table] = n ?? 0;
  };
  const head = { count: 'exact' as const, head: true };
  const playerIds = DEMO_ROSTER.map((s) => playerIdFor(s.key));
  await count('organizations', (q) => q.select('id', head).eq('id', ids.org));
  await count('golf_teams', (q) => q.select('id', head).eq('id', ids.team));
  await count('golf_team_settings', (q) => q.select('id', head).eq('team_id', team));
  await count('golf_coaches', (q) => q.select('id', head).eq('id', ids.coach));
  await count('golf_team_coach_staff', (q) => q.select('id', head).eq('team_id', team));
  await count('golf_players', (q) => q.select('id', head).in('id', playerIds));
  for (const table of ['golf_team_members', 'golf_events', 'golf_tournaments', 'golf_tournament_rounds', 'golf_tournament_entries', 'golf_tournament_round_lineups', 'golf_tournament_field_teams', 'golf_tournament_field_scores', 'golf_qualifiers', 'golf_rounds', 'golf_tournament_player_rounds', 'golf_practice_plans', 'golf_practice_plan_versions', 'golf_tasks', 'golf_announcements', 'golf_travel_itineraries', 'golf_team_seasons', 'golf_conversations']) {
    await count(table, (q) => q.select('*', head).eq('team_id', team));
  }
  return out;
}

export interface WriteResult {
  written: Record<string, number>;
  roundsSubmitted: number;
  skipped: string[];
}

/**
 * Write the plan. Order follows the foreign keys and the tournament guards: a tournament is written open (no lineup
 * lock, not official) until its entries, lineups, rounds and scores are in, then closed as the generator has it.
 */
export async function writePlan(
  db: Db,
  plan: ReviewPlan,
  opts: { teamChannelId: string; userIdByStory: Record<string, string>; signIn: (story: string) => Promise<Db>; log: Log },
): Promise<WriteResult> {
  const t = plan.tables;
  const written: Record<string, number> = {};
  const skipped: string[] = [];
  const ex = await readExisting(db);
  const put = async (table: string, rows: DemoRow[], onConflict: string, o?: { ignoreDuplicates?: boolean }) => {
    written[table] = (written[table] ?? 0) + (await upsert(db, table, rows, onConflict, o));
  };

  await put('golf_players', t.golf_players, 'id');
  await put('golf_team_members', t.golf_team_members, 'id');
  await put('golf_team_seasons', t.golf_team_seasons, 'team_id,season');

  // Events never change once written (titles of tournament rounds are guarded); only new ones go in.
  await put('golf_events', t.golf_events.filter((e) => !ex.events.has(String(e.id))), 'id');
  await put('golf_event_attendance', t.golf_event_attendance, 'id');
  await put('golf_qualifiers', t.golf_qualifiers, 'id');
  await put('golf_qualifier_round_courses', t.golf_qualifier_round_courses, 'id');

  // Tournaments, open.
  const newTournaments = t.golf_tournaments.filter((x) => !ex.tournaments.has(String(x.id)));
  await put('golf_tournaments', newTournaments.map((x) => ({ ...x, lineup_locked_at: null, official_at: null, lineup_published_at: null })), 'id');
  const locked = (tid: unknown) => {
    const e = ex.tournaments.get(String(tid));
    return !!e && (e.locked || e.official);
  };
  await put('golf_tournament_rounds', t.golf_tournament_rounds.filter((r) => !ex.tournamentRounds.has(String(r.round_event_id))).map((r) => ({ ...r, status: 'upcoming' })), 'round_event_id');
  const roundTournament = new Map(t.golf_tournament_rounds.map((r) => [String(r.round_event_id), String(r.tournament_id)]));
  const entries = t.golf_tournament_entries.filter((e) => !ex.entries.has(keyOf('golf_tournament_entries', e)));
  for (const e of entries.filter((x) => locked(x.tournament_id))) skipped.push(`entry ${keyOf('golf_tournament_entries', e)} (lineup locked)`);
  await put('golf_tournament_entries', entries.filter((x) => !locked(x.tournament_id)), 'tournament_id,player_id');
  const lineups = t.golf_tournament_round_lineups.filter((e) => !ex.lineups.has(keyOf('golf_tournament_round_lineups', e)));
  for (const e of lineups.filter((x) => locked(roundTournament.get(String(x.round_event_id))))) skipped.push(`lineup ${keyOf('golf_tournament_round_lineups', e)} (lineup locked)`);
  await put('golf_tournament_round_lineups', lineups.filter((x) => !locked(roundTournament.get(String(x.round_event_id)))), 'round_event_id,player_id');

  // Rounds: each new one through its player's own submit.
  const roundsSubmitted = await submitRounds(db, plan, ex, opts);
  written.golf_rounds = roundsSubmitted;

  await put('golf_qualifier_entries', t.golf_qualifier_entries, 'id');
  await put('golf_qualifier_selections', t.golf_qualifier_selections, 'qualifier_id,player_id');

  // Scores against tournament rounds that are still open in the database.
  const closedRound = (eventId: unknown) => {
    const status = ex.tournamentRounds.get(String(eventId));
    const tournament = ex.tournaments.get(roundTournament.get(String(eventId)) ?? '');
    return (!!status && status !== 'upcoming') || !!tournament?.official;
  };
  const playerRounds = t.golf_tournament_player_rounds.filter((r) => !ex.playerRounds.has(keyOf('golf_tournament_player_rounds', r)));
  for (const r of playerRounds.filter((x) => closedRound(x.round_event_id))) skipped.push(`score ${keyOf('golf_tournament_player_rounds', r)} (round closed)`);
  await put('golf_tournament_player_rounds', playerRounds.filter((x) => !closedRound(x.round_event_id)), 'round_event_id,player_id');

  // The field: our row is the one the database made with the tournament (ensure_tournament_us_row).
  const usNow = new Map((await readAll<{ id: string; tournament_id: string }>((f, to) => db.from('golf_tournament_field_teams').select('id, tournament_id').eq('team_id', ids.team).eq('is_us', true).order('id').range(f, to), 'golf_tournament_field_teams')).map((u) => [u.tournament_id, u.id]));
  const fieldId = new Map<string, string>();
  const fieldTeams = t.golf_tournament_field_teams.map((f) => {
    const existingUs = f.is_us === true ? usNow.get(String(f.tournament_id)) : undefined;
    if (existingUs) fieldId.set(String(f.id), existingUs);
    return existingUs ? { ...f, id: existingUs } : f;
  });
  await put('golf_tournament_field_teams', fieldTeams, 'id');
  await put('golf_tournament_field_scores', t.golf_tournament_field_scores.map((s) => ({ ...s, field_team_id: fieldId.get(String(s.field_team_id)) ?? s.field_team_id })), 'field_team_id,round_number');

  // Close what the generator has closed.
  await put('golf_tournament_rounds', t.golf_tournament_rounds, 'round_event_id');
  await put('golf_tournaments', t.golf_tournaments, 'id');

  await put('golf_practice_plans', t.golf_practice_plans, 'id');
  await put('golf_practice_plan_versions', t.golf_practice_plan_versions, 'id');
  await put('golf_tasks', t.golf_tasks, 'id');
  await put('golf_task_assignments', t.golf_task_assignments, 'id');
  await put('golf_announcements', t.golf_announcements, 'id');
  await put('golf_travel_itineraries', t.golf_travel_itineraries, 'id');

  // Conversations: the team channel (every login on it, as the roster triggers do on first join), a DM and a group.
  const channelPeople = [...new Set(Object.values(opts.userIdByStory))].map((u) => ({ conversation_id: opts.teamChannelId, user_id: u }));
  await put('golf_conversations', plan.conversations, 'id');
  await put('golf_conversation_participants', [...channelPeople, ...plan.participants.map(({ id: _id, ...p }) => p)], 'conversation_id,user_id', { ignoreDuplicates: true });
  await put('golf_messages', t.golf_messages, 'id');
  // The channel sorts by its own updated_at.
  const lastChannel = t.golf_messages.filter((m) => m.conversation_id === opts.teamChannelId).map((m) => String(m.created_at)).sort().pop();
  if (lastChannel) {
    const { error } = await db.from('golf_conversations').update({ updated_at: lastChannel }).eq('id', opts.teamChannelId);
    if (error) fail('Writing the team channel time', error);
  }

  return { written, roundsSubmitted, skipped };
}

async function submitRounds(db: Db, plan: ReviewPlan, ex: Existing, opts: { signIn: (story: string) => Promise<Db>; log: Log }): Promise<number> {
  const t = plan.tables;
  const storyByPlayer = new Map(DEMO_ROSTER.map((s) => [playerIdFor(s.key), s.key]));
  const pending = t.golf_rounds.filter((r) => !ex.rounds.has(String(r.id)));
  for (const r of t.golf_rounds) {
    const s = ex.rounds.get(String(r.id));
    if (s && s !== 'completed') throw new Error(`Round ${String(r.id)} is ${s} in the database; finish or discard it first`);
  }
  if (!pending.length) return 0;
  const holesByRound = new Map<string, DemoRow[]>();
  for (const h of t.golf_holes) holesByRound.set(String(h.round_id), [...(holesByRound.get(String(h.round_id)) ?? []), h]);
  const shotsByRound = new Map<string, DemoRow[]>();
  for (const s of t.golf_shots) shotsByRound.set(String(s.round_id), [...(shotsByRound.get(String(s.round_id)) ?? []), s]);

  const sessions = new Map<string, Db>();
  const sessionFor = async (story: string) => {
    let c = sessions.get(story);
    if (!c) {
      c = await opts.signIn(story);
      sessions.set(story, c);
    }
    return c;
  };

  let done = 0;
  const players = new Set<string>();
  const queue = [...pending].sort((a, b) => String(a.round_date).localeCompare(String(b.round_date)));
  const worker = async () => {
    for (;;) {
      const r = queue.shift();
      if (!r) return;
      const story = storyByPlayer.get(String(r.player_id));
      if (!story) throw new Error(`Round ${String(r.id)} belongs to no roster player`);
      const client = await sessionFor(story);
      const { error: insertError } = await db.from('golf_rounds').insert({ ...r, status: 'in_progress' } as never);
      if (insertError) fail(`Starting round ${String(r.id)}`, insertError);
      const holes = (holesByRound.get(String(r.id)) ?? []).sort((a, b) => Number(a.hole_number) - Number(b.hole_number));
      const shots = shotsByRound.get(String(r.id)) ?? [];
      const { data, error } = await client.rpc('submit_round_atomic', {
        p_round_id: r.id,
        p_round_data: r,
        p_holes: holes,
        p_shots: shotGroups(shots),
        p_putt_details: [],
        p_approach_details: [],
      });
      const result = data as { success?: boolean; error?: string } | null;
      if (error || !result?.success) {
        // An unsubmitted round is not history yet: take it back out.
        await db.from('golf_rounds').delete().eq('id', String(r.id)).neq('status', 'completed');
        fail(`Submitting round ${String(r.id)} (${String(r.round_date)})`, error ?? { message: result?.error ?? 'no result' });
      }
      players.add(String(r.player_id));
      done++;
      if (done % 50 === 0) opts.log(`rounds submitted: ${done} of ${pending.length}`);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);

  // Season figures, as golf_demo_finish_rounds and the app's own submit do after a round.
  for (const p of players) {
    const sg = await db.rpc('update_player_stats_strokes_gained', { p_player_id: p });
    if (sg.error) fail(`Strokes gained for player ${p}`, sg.error);
    const cache = await db.rpc('refresh_player_stats_cache', { p_player_id: p });
    if (cache.error) fail(`Stats cache for player ${p}`, cache.error);
  }
  for (const c of sessions.values()) await c.auth.signOut();
  return done;
}

/** A signed-in client for one login (password used in memory only). */
export async function signInAs(url: string, anonKey: string, email: string, password: string): Promise<Db> {
  const client = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) fail(`Signing in as ${email}`, error);
  return client;
}

// ---------------------------------------------------------------- remove

export interface RemoveResult {
  roundsLeft: number;
  removed: Record<string, number>;
  sql: string | null;
}

/**
 * Delete everything this script made. Completed rounds stay unless a postgres session removes them first (see the
 * header); in that case the SQL is returned and nothing round-dependent (qualifiers, players, team, organization) is
 * deleted yet: run the SQL, then --remove again.
 */
export async function removeAll(db: Db, accounts: AccountState[], log: Log): Promise<RemoveResult> {
  const team = ids.team;
  const removed: Record<string, number> = {};
  const del = async (table: string, build: (q: ReturnType<ReturnType<Db['from']>['delete']>) => PromiseLike<{ error: { message: string } | null; count: number | null }>) => {
    const { error, count } = await build(db.from(table).delete({ count: 'exact' }));
    if (error) fail(`Deleting ${table}`, error);
    removed[table] = (removed[table] ?? 0) + (count ?? 0);
  };
  const convs = await readAll<{ id: string }>((f, t) => db.from('golf_conversations').select('id').eq('team_id', team).order('id').range(f, t), 'golf_conversations');
  for (const part of chunks(convs.map((c) => c.id), 200)) {
    await del('golf_messages', (q) => q.in('conversation_id', part));
    await del('golf_conversation_participants', (q) => q.in('conversation_id', part));
  }
  await del('golf_conversations', (q) => q.eq('team_id', team));
  await del('golf_announcements', (q) => q.eq('team_id', team));
  await del('golf_tasks', (q) => q.eq('team_id', team));
  await del('golf_travel_itineraries', (q) => q.eq('team_id', team));
  await del('golf_practice_plan_versions', (q) => q.eq('team_id', team));
  await del('golf_practice_plans', (q) => q.eq('team_id', team));
  await del('golf_tournaments', (q) => q.eq('team_id', team));
  // A qualifier points at its tournament's round-1 event (no cascade); let go of it before the events go.
  const unlink = await db.from('golf_qualifiers').update({ target_tournament_id: null }).eq('team_id', team);
  if (unlink.error) fail('Unlinking qualifiers from events', unlink.error);
  await del('golf_events', (q) => q.eq('team_id', team));
  await del('golf_team_seasons', (q) => q.eq('team_id', team));

  const rounds = await db.from('golf_rounds').select('id', { count: 'exact', head: true }).eq('team_id', team);
  if (rounds.error) fail('Counting golf_rounds', rounds.error);
  const roundsLeft = rounds.count ?? 0;

  // Logins go now: nobody can sign in to a half-removed team.
  for (const s of accounts) {
    if (!s.userId) continue;
    const { error } = await db.auth.admin.deleteUser(s.userId);
    if (error) fail(`Deleting ${s.account.email}`, error);
    removed['auth.users'] = (removed['auth.users'] ?? 0) + 1;
    log(`account ${s.account.email}: deleted`);
  }

  const playerIds = DEMO_ROSTER.map((s) => playerIdFor(s.key));
  if (roundsLeft > 0) {
    const sql = [
      '-- Run as postgres (the Supabase SQL editor), in one transaction. The round lifecycle guard lets only a postgres',
      "-- session with helm.golf_lifecycle_write = 'atomic' change a completed round; a round set aside as 'abandoned'",
      '-- can then be deleted without the mark (the same two steps golf_demo_remove takes for the demo team).',
      'begin;',
      "select set_config('helm.golf_lifecycle_write', 'atomic', true);",
      `update public.golf_rounds set status = 'abandoned' where team_id = '${team}' and status = 'completed';`,
      "select set_config('helm.golf_lifecycle_write', '', true);",
      `delete from public.golf_rounds where team_id = '${team}';`,
      `delete from public.golf_round_discards where player_id in (${playerIds.map((p) => `'${p}'`).join(', ')});`,
      'commit;',
    ].join('\n');
    return { roundsLeft, removed, sql };
  }

  await del('golf_qualifiers', (q) => q.eq('team_id', team));
  await del('golf_team_members', (q) => q.eq('team_id', team));
  await del('golf_players', (q) => q.in('id', playerIds));
  await del('golf_team_coach_staff', (q) => q.eq('team_id', team));
  await del('golf_coaches', (q) => q.eq('id', ids.coach));
  await del('golf_team_settings', (q) => q.eq('team_id', team));
  await del('golf_teams', (q) => q.eq('id', team));
  await del('organizations', (q) => q.eq('id', ids.org));
  return { roundsLeft: 0, removed, sql: null };
}
