import sample from '../.generated/sample-data.json';
import schema from '../.generated/schema.json';
import { createFakeDb } from './fake-db.mjs';
import { answers } from './rpc';

/** Who is looking at the screen. Every person here is made up; see scripts/storybook/sample-data.mjs. */
export const VIEWERS = {
  'signed-out': null,
  'golf-coach': 'coach@example.test',
  'golf-player': 'player@example.test',
  admin: 'admin@example.test',
  'baseball-coach': 'demo-coach@baseballhelmdemo.com',
  'baseball-player': 'demo-player@baseballhelmdemo.com',
  'new-player': 'new-player@example.test',
  newcomer: 'newcomer@example.test',
  'strength-coach': 'demo-lift-coach@baseballhelmdemo.com',
} as const;
export type Viewer = keyof typeof VIEWERS;

/** Rows a signed-in person needs before any page opens: who they are and which team they belong to. */
const IDENTITY = /^(users|admin_allowlist|(golf|baseball)_(coaches|players|teams|organizations|team_members|team_coach_staff|coach_staff|program_settings)|organizations|helm_lifting_(coaches|orgs|organizations|org_viewers|athletes)|.*(capabilit|membership|staff).*)$/;

type Row = Record<string, unknown>;
const fake = createFakeDb({ tables: sample as Record<string, Row[]>, schema, rpc: answers, users: sample.users as never[] });
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const client: any = fake.client;
export const db = fake.db as { user: Row | null; users: Row[]; tables: Record<string, Row[]>; misses: Set<string> };

export type Program = 'college' | 'juco' | 'high_school' | 'showcase';
interface Options { onlyIdentity?: boolean; program?: Program; lets?: Record<string, boolean> }

export function signIn(viewer: Viewer, { onlyIdentity, program, lets }: Options = {}) {
  const email = VIEWERS[viewer];
  const user = email ? db.users.find((u) => u.email === email) : null;
  if (email && !user) throw new Error(`No sample person for "${viewer}"`);
  db.user = user ?? null;
  if (onlyIdentity) for (const table of Object.keys(db.tables)) if (!IDENTITY.test(table)) db.tables[table] = [];
  if (program) {
    for (const team of db.tables.baseball_teams ?? []) Object.assign(team, { team_type: program, program_type: program });
    for (const coach of db.tables.baseball_coaches ?? []) coach.coach_type = program;
    for (const player of db.tables.baseball_players ?? []) player.player_type = program;
  }
  const coach = lets && db.tables.baseball_coaches?.find((c) => c.user_id === user?.id);
  if (coach) for (const staff of db.tables.baseball_team_coach_staff ?? []) if (staff.coach_id === coach.id) Object.assign(staff, lets);
}
