#!/usr/bin/env node
// Fills Storybook's in-memory database from the repo's own demo seeds: the made-up "Demo University" baseball team and
// the generated golf demo team. The seeds run unchanged against .storybook/lib/fake-db.mjs in place of the Supabase
// package, so nothing here can reach a database. Writes .storybook/.generated/{sample-data,schema}.json.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import esbuild from 'esbuild';
import ts from 'typescript';
import { createFakeDb } from '../../.storybook/lib/fake-db.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const OUT = join(ROOT, '.storybook/.generated');

const SEEDS = ['seed-baseball-demo', 'seed-baseball-lifting-demo', 'seed-baseball-surfaces-demo', 'seed-baseball-demo-program'];

/** Columns and foreign keys of every table, from the generated database types. */
function readSchema() {
  const source = ts.createSourceFile('database.ts', readFileSync(join(ROOT, 'src/lib/types/database.ts'), 'utf8'), ts.ScriptTarget.Latest);
  const member = (type, name) => type.members.find((m) => m.name?.text === name)?.type;
  const text = (node) => (ts.isTupleTypeNode(node) ? node.elements.map((e) => e.literal.text) : ts.isLiteralTypeNode(node) ? (node.literal.text ?? node.literal.kind === ts.SyntaxKind.TrueKeyword) : null);
  const database = source.statements.find((s) => s.name?.text === 'Database');
  const publicSchema = member(database.type ?? database, 'public');
  const schema = {};
  for (const group of ['Tables', 'Views'])
    for (const table of member(publicSchema, group).members) {
      const row = member(table.type, 'Row');
      const links = member(table.type, 'Relationships');
      schema[table.name.text] = {
        columns: (row?.members ?? []).map((m) => m.name.text),
        relationships: (links?.elements ?? []).map((link) => ({
          name: text(member(link, 'foreignKeyName')),
          columns: text(member(link, 'columns')),
          oneToOne: text(member(link, 'isOneToOne')),
          to: text(member(link, 'referencedRelation')),
          toColumns: text(member(link, 'referencedColumns')),
        })),
      };
    }
  return schema;
}

async function load(entry, contents) {
  const out = join(OUT, 'seeds', `${entry}.mjs`);
  await esbuild.build({
    ...(contents ? { stdin: { contents, resolveDir: ROOT, loader: 'ts' } } : { entryPoints: [join(ROOT, 'scripts/seed', `${entry}.ts`)] }),
    outfile: out, bundle: true, platform: 'node', format: 'esm', target: 'node22', logLevel: 'error', tsconfig: join(ROOT, 'tsconfig.json'),
    banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
    plugins: [{
      name: 'no-network',
      setup(build) {
        build.onResolve({ filter: /^(@supabase\/supabase-js|dotenv.*)$/ }, (args) => ({ path: args.path, namespace: 'sample' }));
        // Recruiting is switched off in the app, and the seed skips its board while it is. Its pages still need rows.
        build.onLoad({ filter: /baseball[\\/]product-modules\.ts$/ }, ({ path }) => ({ loader: 'ts', contents: readFileSync(path, 'utf8').replace('enabled: false,', 'enabled: true,') }));
        build.onLoad({ filter: /.*/, namespace: 'sample' }, (args) => ({ contents: args.path.startsWith('dotenv') ? 'export const config = () => ({});' : 'export const createClient = () => globalThis.__sampleClient;' }));
      },
    }],
  });
  return import(`${pathToFileURL(out)}?at=${Date.now()}`);
}

/** Rows the demo seeds leave out and a page needs before it opens. */
function fillBaseballGaps(t, created_at, day) {
  const add = (table, ...rows) => (t[table] ??= []).push(...rows);
  const roleOf = new Map([
    ...t.baseball_players.map((p) => [p.user_id, 'player']),
    ...[...t.baseball_coaches, ...t.helm_lifting_coaches].map((c) => [c.user_id, 'coach']),
  ]);
  for (const user of t.users) user.role ??= roleOf.get(user.id) ?? null;

  // Two people halfway through signing up: one is a player with no details yet, the other hasn't said who they are.
  add('users', { id: 'da000000-0000-4000-8000-000000000021', email: 'new-player@example.test', role: 'player', created_at }, { id: 'da000000-0000-4000-8000-000000000022', email: 'newcomer@example.test', role: null, created_at });

  // The database serves these three as views of the tables they copy.
  t.organizations_public_profile = t.organizations.map((o) => ({ ...o }));
  t.baseball_teams_public_profile = t.baseball_teams.map((team) => ({ ...team }));

  t.baseball_coaches_public = t.baseball_coaches.map((c) => ({ ...c }));

  const playerOf = new Map(t.baseball_players.map((p) => [p.id, p]));
  for (const athlete of t.helm_lifting_athletes) athlete.user_id ??= playerOf.get(athlete.sport_player_id)?.user_id ?? null;
  // The signed-in player's own next lift comes first, because a story opens the first one.
  const viewer = t.users.find((u) => u.email.startsWith('demo-player@'));
  const own = new Set(t.helm_lifting_athletes.filter((a) => a.user_id === viewer.id).map((a) => a.id));
  const rank = (s) => (own.has(s.athlete_id) ? 2 : 0) + (s.status === 'completed' ? 0 : 1);
  t.helm_lifting_sessions.sort((a, b) => rank(b) - rank(a));

  const coach = t.users.find((u) => u.email.startsWith('demo-coach@'));
  const [team, other] = [t.baseball_teams.find((x) => x.join_code === 'DEMOBB'), t.baseball_teams.find((x) => x.join_code === 'DEMOHS1')];
  add('helm_lifting_org_viewers', { id: 'da000000-0000-4000-8000-000000000011', organization_id: team.organization_id, user_id: coach.id, source_team_id: team.id, sport: 'baseball', can_edit: true, created_at });
  add('baseball_staff_invitations', { id: 'da000000-0000-4000-8000-000000000012', token: 'sample', team_id: other.id, email: coach.email, role: 'assistant_coach', status: 'pending', expires_at: day(30), created_at });
  add('helm_lifting_coach_invites', { id: 'da000000-0000-4000-8000-000000000013', token: 'sample', organization_id: team.organization_id, email: viewer.email, role_title: 'Strength Coach', status: 'pending', expires_at: day(30), invited_by_sport: 'baseball', created_at });

  const scouted = t.baseball_players[0];
  Object.assign(t.baseball_program_settings[0], { scout_access_enabled: true, scout_can_export: true });
  add('baseball_player_passport_settings', { id: 'da000000-0000-4000-8000-000000000014', player_id: scouted.id, team_id: team.id, visibility_state: 'scout_packet', created_at });
  add('baseball_player_passport_share_tokens', { id: 'da000000-0000-4000-8000-000000000015', token: 'sample', player_id: scouted.id, team_id: team.id, status: 'active', recipient_label: 'Sample scout', packet_kind: 'scout', view_count: 0, created_at });
}

export async function writeSampleData() {
  mkdirSync(OUT, { recursive: true });
  const schema = readSchema();
  const { client, db } = createFakeDb({ schema });
  globalThis.__sampleClient = client;
  // A loopback address that nothing listens on: the seeds check the address, and the client above never uses it.
  Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: 'http://127.0.0.1:1', SUPABASE_SECRET_KEY: 'sample', SUPABASE_SERVICE_ROLE_KEY: 'sample' });
  const { argv, exit } = process;
  const { log, warn } = console;
  const notes = [];
  console.log = () => {};
  console.warn = (...args) => notes.push(args.join(' '));
  process.exit = (code) => { throw new Error(`the seed stopped with code ${code}`); };
  const fail = (error) => notes.push(String(error));
  process.on('unhandledRejection', fail);
  try {
    for (const seed of SEEDS) {
      process.argv = [argv[0], seed, '--confirm'];
      await load(seed);
      // The seeds start themselves and export nothing to wait on, so wait until the rows stop changing.
      for (let last = -1, still = 0; still < 5; ) {
        await new Promise((r) => setTimeout(r, 20));
        const size = Object.values(db.tables).reduce((n, rows) => n + rows.length, 0);
        still = size === last ? still + 1 : 0;
        last = size;
      }
    }
    // Only the recruiting pages may show recruiting: everywhere else it is switched off.
    db.tables.baseball_coach_insights = db.tables.baseball_coach_insights.filter((r) => r.insight_type !== 'recruiting');
    const staff = db.tables.baseball_coaches[0];
    const day = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
    db.tables.baseball_camps = [{ id: 'da000000-0000-4000-8000-000000000001', coach_id: staff.id, organization_id: staff.organization_id, name: 'Sample prospect camp', description: 'A made-up camp for Storybook.', location: 'Sample Field', start_date: day(30), end_date: day(31), registration_deadline: day(21), capacity: 40, is_free: false, price_cents: 10000, status: 'published', created_at: new Date().toISOString() }];
    const GOLF = { team: 'de000000-0000-4000-8000-000000000001', coach: 'de000000-0000-4000-8000-000000000002', user: 'de000000-0000-4000-8000-000000000003', organization: 'de000000-0000-4000-8000-000000000004', admin: 'de000000-0000-4000-8000-000000000009', player: 'de000000-0000-4000-8000-000000000010' };
    const { tables } = await load('golf-demo', `
      import { generateDemoTeam } from '@/lib/golf/demo/generate';
      export const { tables } = generateDemoTeam({ teamId: '${GOLF.team}', today: '${new Date().toISOString().slice(0, 10)}', timeZone: 'America/New_York', coachUserId: '${GOLF.user}', coachId: '${GOLF.coach}' });`);
    const created_at = new Date(Date.now() - 120 * 864e5).toISOString();
    db.tables.users.push(
      { id: GOLF.user, email: 'coach@example.test', role: 'coach', created_at },
      { id: GOLF.admin, email: 'admin@example.test', role: 'admin', created_at },
      { id: GOLF.player, email: 'player@example.test', role: 'player', created_at },
    );
    Object.assign(db.tables, {
      admin_allowlist: [{ user_id: GOLF.admin, email: 'admin@example.test', created_at }],
      golf_organizations: [{ id: GOLF.organization, name: 'Demo University', created_at }],
      golf_teams: [{ id: GOLF.team, name: 'Demo University Golf', organization_id: GOLF.organization, created_at }],
      golf_coaches: [{ id: GOLF.coach, user_id: GOLF.user, full_name: 'Coach Demo', team_id: GOLF.team, organization_id: GOLF.organization, onboarding_completed: true, created_at }],
    });
    for (const [table, list] of Object.entries(tables)) {
      if (!['golf_shots', 'golf_holes'].includes(table)) db.tables[table] = list;
    }
    fillBaseballGaps(db.tables, created_at, day);
    // Hole and shot rows are most of the weight, so only one player keeps theirs: the one who signs in, halfway through a round.
    const me = tables.golf_players[0];
    me.user_id = GOLF.player;
    const mine = tables.golf_rounds.filter((r) => r.player_id === me.id).sort((a, b) => (a.round_date < b.round_date ? 1 : -1));
    const last = mine[0];
    const open = { ...last, id: GOLF.player.replace('de', 'da'), status: 'in_progress', total_score: null, current_hole: 10, round_type: 'practice', qualifier_id: null, tournament_id: null, updated_at: new Date().toISOString() };
    tables.golf_rounds.push(open);
    const ids = new Set(mine.map((r) => r.id));
    const holes = (tables.golf_holes ?? []).filter((h) => ids.has(h.round_id));
    const halfway = (list) => list.filter((h) => h.round_id === last.id && h.hole_number <= 9).map((h, i) => ({ ...h, id: `da000000-0000-4000-8000-${String(100 + i).padStart(12, '0')}`, round_id: open.id }));
    db.tables.golf_holes = [...holes, ...halfway(holes)];
    db.tables.golf_shots = halfway(tables.golf_shots ?? []);
  } finally {
    Object.assign(console, { log, warn });
    Object.assign(process, { argv, exit });
    process.off('unhandledRejection', fail);
  }
  writeFileSync(join(OUT, 'schema.json'), JSON.stringify(schema));
  writeFileSync(join(OUT, 'sample-data.json'), JSON.stringify(db.tables));
  return { db, notes };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { db, notes } = await writeSampleData();
  for (const [table, rows] of Object.entries(db.tables).sort()) if (rows.length) console.log(String(rows.length).padStart(6), table);
  if (notes.length) console.log(notes.join('\n'));
}
