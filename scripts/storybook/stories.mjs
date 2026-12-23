/**
 * Writes one Storybook story file per screen, filed under its real address, from .storybook/screens and the routes in
 * src/app. Nothing it writes is committed. `node scripts/storybook/stories.mjs --check` only checks that every screen has
 * a story, and fails naming the ones that don't.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { preview, real, signIn } from '../../.storybook/screens/clubhouse.mjs';
import { others, without } from '../../.storybook/screens/others.mjs';
import { ROOT, collectRoutes, storyRoutes } from './routes.mjs';
import { writeSampleData } from './sample-data.mjs';

const OUT = join(ROOT, '.storybook/.generated');
const PREVIEW = 'src/app/clubhouse-preview';
const VIEWER = { 'signed-out': 'Visitor', 'golf-coach': 'Coach', 'golf-player': 'Player', admin: 'Admin', 'baseball-coach': 'Coach', 'baseball-player': 'Player', 'strength-coach': 'Coach', 'new-player': 'New player', newcomer: 'New account' };

/** The preview page's own list of screens and their states, read from its doc comment. */
export function previewStates(source = readFileSync(join(ROOT, PREVIEW, '[screen]/page.tsx'), 'utf8')) {
  const lines = [];
  for (const line of source.split('\n')) {
    const m = /^ \*\s+\/clubhouse-preview\/([a-z0-9-]+(?:,\s*[a-z0-9-]+)*)\s+(.*)$/.exec(line);
    if (!m) continue;
    const names = m[1].split(/,\s*/);
    const stem = names.find((n) => n.includes('-'))?.split('-')[0];
    let text = m[2];
    while (/\([^()]*\)/.test(text)) text = text.replace(/\([^()]*\)/g, '');
    const list = /[?&]state=([^,&]*)/.exec(text)?.[1] ?? '';
    const states = list.split('|').map((s) => s.trim()).filter((s) => /^[a-z0-9-]+$/.test(s));
    lines.push({ screens: names.map((n) => (n.startsWith('-') ? stem + n : n)), text: m[2], states });
  }
  return (screen, containing = '') => lines.filter((l) => l.screens.includes(screen) && l.text.includes(containing)).flatMap((l) => l.states);
}

const words = (state) => state.replace(/-/g, ' ');

/** The preview's stories for one row of the Clubhouse table. */
function previewStories(row, statesOf) {
  const { screen, query = {}, label, drop = [] } = row;
  const who = (state) => row.viewerName ?? (row.player === true || (Array.isArray(row.player) && row.player.includes(state)) ? 'Player' : 'Coach');
  const page = row.page ? `${PREVIEW}/${row.page}/page.tsx` : `${PREVIEW}/[screen]/page.tsx`;
  const story = (state, name, more) => ({ name: [who(state), label, name].filter(Boolean).join(', '), file: page, part: 'page', layouts: [], viewer: 'signed-out', params: screen ? { screen } : {}, search: { ...query, ...more } });
  if (row.only) return row.only.map((o) => story(o.query.state ?? '', words(o.name), o.query));
  const states = (row.states ?? statesOf(screen, row.line)).filter((s) => !drop.includes(s));
  return [
    ...(states.includes('loaded') || states.includes('default') ? [] : [story('', 'loaded', {})]),
    ...states.map((s) => story(s, words(s), { state: s })),
    ...(row.views ?? []).map((v) => story(v.query.state ?? '', words(v.name), v.query)),
  ];
}

/** A route's own files: the page as each person who can open it, then its loading and error states. */
function pageStories(route, entry) {
  const inSection = {
    'Admin Bridge': ['admin'], 'Admin CRM': ['admin'], 'Lift Lab': ['strength-coach', 'baseball-player'],
  }[route.section];
  const byAudience = { coach: 'baseball-coach', player: 'baseball-player', admin: 'admin', public: 'signed-out' };
  const viewers = entry.viewers ?? inSection ?? (route.section === 'BaseballHelm' ? route.audience.map((a) => byAudience[a]) : ['signed-out']);
  const base = { file: route.file, part: 'page', layouts: route.layouts, params: entry.params, search: entry.search, storage: entry.storage, set: Object.fromEntries(['off', 'program', 'lets', 'viewingAs'].filter((k) => entry[k]).map((k) => [k, entry[k]])) };
  const notes = [entry.off && `${entry.off.toLowerCase()} is switched off in the app`, entry.says].filter(Boolean);
  const note = notes.length ? ` (${notes.join('; ')})` : '';
  const list = viewers.map((viewer) => ({ ...base, viewer, name: `${VIEWER[viewer]}, loaded${note}` }));
  if (viewers[0] !== 'signed-out' && entry.empty !== false) list.push({ ...base, viewer: viewers[0], empty: true, name: `${VIEWER[viewers[0]]}, no data yet${note}` });
  if (route.loading) list.push({ ...base, viewer: viewers[0], file: route.loading, part: 'loading', name: 'Loading' });
  if (route.error) list.push({ ...base, viewer: viewers[0], file: route.error, part: 'error', name: 'Error' });
  return list;
}

/** Every screen with its stories. `missing` names the screens that have none. */
export function planStories(routes) {
  const statesOf = previewStates();
  const rows = [...preview, ...signIn];
  const missing = [];
  const screens = [];
  for (const route of routes) {
    if (without[route.route]) continue;
    const mine = rows.filter((r) => r.route === route.route);
    const entry = real[route.route] ?? others[route.route];
    const needs = [...route.route.matchAll(/\[(\w+)\]/g)].map((m) => m[1]).filter((p) => !mine.length && !entry?.params?.[p]);
    if (route.section === 'Clubhouse' && !mine.length && !entry) missing.push(`${route.route}: no entry in .storybook/screens/clubhouse.mjs`);
    else if (needs.length) missing.push(`${route.route}: nothing says what fills [${needs.join('], [')}]; add it to .storybook/screens/others.mjs`);
    else screens.push({ ...route, stories: mine.length ? mine.flatMap((r) => previewStories(r, statesOf)) : pageStories(route, entry ?? {}) });
  }
  const known = new Set(routes.map((r) => r.route));
  const gone = [...new Set([...rows.map((r) => r.route), ...Object.keys(real), ...Object.keys(others), ...Object.keys(without)])].filter((r) => !known.has(r));
  return { screens, missing, gone };
}

/** Turns '@table.column' and friends into values from the sample data. */
function resolver(tables) {
  const graph = JSON.parse(readFileSync(join(ROOT, 'docs/clubhouse/generated/bridge-graph.json'), 'utf8'));
  return (value) => {
    if (typeof value !== 'string' || !value.startsWith('@')) return value;
    if (value === '@action') return Object.keys(graph.actions)[0];
    if (value === '@control') return Object.keys(graph.controls)[0];
    if (value === '@course') {
      const round = tables.golf_rounds.find((r) => r.player_id === tables.golf_players[0].id && r.status === 'completed');
      return round.course_id ?? `n-${encodeURIComponent(round.course_name.toLowerCase())}`;
    }
    const [, table, column = 'id', word] = /^@(\w+?)(?:\.(\w+))?(?::(\w+))?$/.exec(value);
    const row = (tables[table] ?? []).find((r) => !word || Object.values(r).includes(word));
    return row?.[column] ?? '00000000-0000-4000-8000-000000000000';
  };
}

const slug = (route) => route.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '') || 'home';
const each = (object = {}, f) => Object.fromEntries(Object.entries(object).map(([k, v]) => [k, f(v)]));

const UNSAFE = { '<': '\\u003C', '>': '\\u003E', '\u2028': '\\u2028', '\u2029': '\\u2029' };
/** A value written as source code, with the characters that could end a script or a line escaped. */
const code = (value) => JSON.stringify(value).replace(/[<>\u2028\u2029]/g, (c) => UNSAFE[c]);

function storyFile(screen, value) {
  const load = (file) => `() => import(${code(relative(OUT, join(ROOT, file)).replace(/\\/g, '/').replace(/\.tsx?$/, ''))})`;
  const stories = screen.stories.map((s, i) => {
    const params = each(s.params, value);
    const address = screen.route.replace(/\[(\w+)\]/g, (_, p) => params[p] ?? 'sample');
    const spec = [
      `route: ${code(screen.route)}`, `open: ${load(s.file)}`, `part: ${code(s.part)}`, `layouts: [${s.layouts.map(load).join(', ')}]`,
      `viewer: ${code(s.viewer)}`, `params: ${code(params)}`, `search: ${code(each(s.search, value))}`,
      ...Object.entries(s.set ?? {}).map(([k, v]) => `${k}: ${code(v)}`), ...(s.empty ? ['empty: true'] : []), ...(s.storage ? [`storage: ${code(s.storage)}`] : []),
    ];
    const navigation = { pathname: address, query: each(s.search, value), segments: Object.entries(params) };
    return `export const S${i + 1} = {\n  name: ${code(s.name)},\n  loaders: [async () => ({ element: await openScreen({ ${spec.join(', ')} }) })],\n  render,\n  parameters: { nextjs: { navigation: ${code(navigation)} } },\n};`;
  });
  return `// Written by scripts/storybook/stories.mjs. Do not edit.
import { openScreen } from '../lib/screen';
const render = (_: unknown, { loaded }: any) => loaded.element;
export default { title: ${code(title(screen))}, parameters: { screen: ${code({ route: screen.route, file: screen.screens[0]?.component ?? screen.file })} } };
${stories.join('\n')}
`;
}

/** A slash would open a folder in Storybook's list, so the address is written with the look-alike U+2215. */
export const title = (screen) => `${screen.section}/${screen.route.replaceAll('/', '\u2215')}`;

export async function writeStories() {
  if (!existsSync(join(OUT, 'sample-data.json')) || process.env.STORYBOOK_FRESH_DATA) await writeSampleData();
  const { screens, missing } = planStories(storyRoutes(await collectRoutes()));
  if (missing.length) throw new Error(`These screens have no story:\n  ${missing.join('\n  ')}`);
  const value = resolver(JSON.parse(readFileSync(join(OUT, 'sample-data.json'), 'utf8')));
  mkdirSync(OUT, { recursive: true });
  const files = new Map(screens.map((s) => [`${slug(s.route)}.stories.tsx`, storyFile(s, value)]));
  for (const old of readdirSync(OUT)) if (old.endsWith('.stories.tsx') && !files.has(old)) rmSync(join(OUT, old));
  for (const [name, text] of files) writeFileSync(join(OUT, name), text);
  writeFileSync(join(OUT, 'stories.json'), JSON.stringify(screens.map((s) => ({ section: s.section, route: s.route, file: s.file, title: title(s), stories: s.stories.map((x) => x.name) }))));
  return screens;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { screens, missing, gone } = planStories(storyRoutes(await collectRoutes()));
  const count = screens.reduce((n, s) => n + s.stories.length, 0);
  console.log(`${screens.length} screens have ${count} stories.`);
  for (const [route, why] of Object.entries(without)) console.log(`No story: ${route} (${why})`);
  for (const line of missing) console.error(`Missing: ${line}`);
  for (const route of gone) console.error(`Not a screen any more: ${route}. Take it out of .storybook/screens.`);
  const twice = screens.flatMap((s) => s.stories.map((x) => x.name).filter((n, i, all) => all.indexOf(n) !== i).map((n) => `${s.route}: "${n}" is there twice`));
  for (const line of twice) console.error(line);
  if (missing.length || gone.length || twice.length) process.exit(1);
  if (!process.argv.includes('--check')) await writeStories();
}
