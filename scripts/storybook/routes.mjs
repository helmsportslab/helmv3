// Every route in the app, read from the code: who it is for, the screen it draws, its popups, and where a redirect goes.
//
//   node scripts/storybook/routes.mjs            counts, as text
//   node scripts/storybook/routes.mjs --json     the whole list on stdout
//
// Sources, and nothing typed in by hand: every src/app/**/page.tsx and its layouts, the Clubhouse page manifests
// (config/clubhouse), and next.config.mjs redirects(). Popups are the sheet, modal, menu and drawer call sites a page
// reaches through its own imports; shared parts and the app frame are left out, so the list is per screen.
import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import ts from 'typescript';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const APP = 'src/app';
const EXTENSIONS = ['.tsx', '.ts', '/index.tsx', '/index.ts'];
const POPUP = /(Sheet|Modal|Dialog|Drawer|Popover|Menu|Palette|Popup)$/;
/** Shared parts: a popup drawn inside one of these belongs to the part, not to the screen that uses it. */
const SHARED = /^src\/(clubhouse\/(ui|shell|motion|preview|lib)|components\/(ui|fairway|icons|layout|shared)|lib|hooks|contexts|stores|types)\//;

const cache = new Map();

function resolveImport(from, spec) {
  const base = spec.startsWith('@/') ? join('src', spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  if (!base) return null;
  if (/\.tsx?$/.test(base) && existsSync(join(ROOT, base))) return base;
  for (const ext of EXTENSIONS) if (existsSync(join(ROOT, base + ext))) return base + ext;
  return null;
}

function literal(attr) {
  const init = attr?.initializer;
  if (!init) return undefined;
  if (ts.isStringLiteral(init)) return init.text;
  if (ts.isJsxExpression(init) && init.expression && ts.isStringLiteralLike(init.expression)) return init.expression.text;
  return undefined;
}

const isClient = (source) => {
  const first = source.statements[0];
  return Boolean(first && ts.isExpressionStatement(first) && ts.isStringLiteral(first.expression) && first.expression.text === 'use client');
};

/** One file's imports, the components it draws, and its redirect and not-found calls. */
export function readModule(file) {
  if (cache.has(file)) return cache.get(file);
  const text = readFileSync(join(ROOT, file), 'utf8');
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const out = { file, client: isClient(source), imports: new Map(), tags: new Map(), popups: [], redirects: [], notFound: false, jsx: false, calls: new Set() };
  const visit = (node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier) && !node.importClause?.isTypeOnly) {
      const target = resolveImport(file, node.moduleSpecifier.text);
      const clause = node.importClause;
      if (target && clause) {
        if (clause.name) out.imports.set(clause.name.text, target);
        if (clause.namedBindings && ts.isNamedImports(clause.namedBindings)) for (const el of clause.namedBindings.elements) if (!el.isTypeOnly) out.imports.set(el.name.text, target);
      }
    }
    // const Panel = dynamic(() => import('./Panel')...) and lazy(() => import(...))
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const lazy = /\b(?:dynamic|lazy)\b[\s\S]*?import\(\s*['"]([^'"]+)['"]\s*\)/.exec(node.initializer.getText(source).slice(0, 400));
      const target = lazy && resolveImport(file, lazy[1]);
      if (target) out.imports.set(node.name.text, target);
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      out.jsx = true;
      const tag = node.tagName.getText(source);
      if (/^[A-Z]/.test(tag)) out.tags.set(tag, (out.tags.get(tag) ?? 0) + 1);
      if (/^[A-Z]/.test(tag) && POPUP.test(tag)) {
        const attrs = new Map(node.attributes.properties.filter(ts.isJsxAttribute).map((a) => [a.name.getText(source), a]));
        const title = ['title', 'label', 'heading', 'aria-label', 'ariaLabel'].map((k) => literal(attrs.get(k))).find(Boolean);
        out.popups.push({ component: tag, ...(title ? { title } : {}), at: `${file}:${source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1}` });
      }
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      const name = node.expression.text;
      out.calls.add(name);
      if ((name === 'redirect' || name === 'permanentRedirect') && node.arguments[0]) out.redirects.push(node.arguments[0].getText(source).replace(/^['"`]|['"`]$/g, ''));
      if (name === 'notFound') out.notFound = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  cache.set(file, out);
  return out;
}

/** Every popup a screen can open, following imports from `files` and stopping at shared parts. */
function popupsOf(files) {
  const seen = new Set();
  const found = new Map();
  const queue = [...files];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || SHARED.test(file) || /\.(test|spec)\./.test(file) || !existsSync(join(ROOT, file))) continue;
    seen.add(file);
    const mod = readModule(file);
    for (const p of mod.popups) if (!found.has(p.at)) found.set(p.at, p);
    for (const [name, target] of mod.imports) if (/^[A-Z]/.test(name)) queue.push(target);
  }
  return [...found.values()].sort((a, b) => a.at.localeCompare(b.at));
}

const toRoute = (file) => file.slice(APP.length).replace(/\/page\.tsx$/, '').replace(/\/\([^/]+\)/g, '') || '/';

function layoutsOf(file) {
  const out = [];
  for (let dir = dirname(file); dir.startsWith(APP); dir = dirname(dir)) {
    if (dir === APP) continue;
    // Next draws a folder's layout around its template, and the template around everything below.
    for (const name of ['template', 'layout']) if (existsSync(join(ROOT, `${dir}/${name}.tsx`))) out.unshift(`${dir}/${name}.tsx`);
  }
  return out;
}

const nearest = (file, name) => {
  for (let dir = dirname(file); dir.startsWith(APP); dir = dirname(dir)) if (existsSync(join(ROOT, dir, `${name}.tsx`))) return `${dir}/${name}.tsx`;
  return undefined;
};

export function sectionOf(route) {
  if (route.startsWith('/clubhouse-preview')) return 'Dev only';
  if (/^\/golf\/admin\/crm/.test(route)) return 'Admin CRM';
  if (/^\/admin|^\/(golf|baseball)\/admin/.test(route)) return 'Admin Bridge';
  if (/^\/(golf|baseball|lifting)\/(login|signup|forgot-password|reset-password|complete-signup|demo|welcome|join|staff|coach|coach-onboarding|player$)/.test(route)) return 'Sign in and sign up';
  if (route.startsWith('/golf')) return 'Clubhouse';
  if (route.startsWith('/baseball')) return 'BaseballHelm';
  if (route.startsWith('/lifting')) return 'Lift Lab';
  return 'Public';
}

/** Who a page outside Clubhouse is for, from its guard and its address. `why` says which. */
function audienceOf(route, mod, layouts) {
  const calls = new Set([...mod.calls, ...layouts.flatMap((l) => [...readModule(l).calls])]);
  const has = (re) => [...calls].find((c) => re.test(c));
  if (/^\/admin|^\/(golf|baseball)\/admin/.test(route)) return { audience: ['admin'], why: has(/SuperAdmin/) ?? 'admin address' };
  const coach = [...mod.calls].find((c) => /^require\w*Coach\w*$|^requireShowcaseOrgRoute$/.test(c));
  if (coach) return { audience: ['coach'], why: coach };
  const player = [...mod.calls].find((c) => /^require\w*Player\w*$/.test(c));
  if (player || route.startsWith('/baseball/player/')) return { audience: ['player'], why: player ?? 'player address' };
  if (/^\/(golf|baseball|lifting)\/dashboard/.test(route)) return { audience: ['coach', 'player'], why: 'no page guard by role; the screen or its data decides' };
  if (/\/(coach|coach-onboarding)$/.test(route)) return { audience: ['coach'], why: 'coach address' };
  if (/\/player$/.test(route)) return { audience: ['player'], why: 'player address' };
  return { audience: ['public'], why: 'no sign in needed' };
}

const WRAPPERS = /^(Suspense|Link|Metadata|Fragment|.*Boundary|.*Skeleton|.*Provider|Icon.*|AutoRefresh|SmoothScroll)$/;
const SCREEN_LIKE = /(Client|Screen|View|Page|Dashboard|Workspace|Flow|Fairway)$/;

/** The page's own components, by the tag it writes: what it draws, wrappers and shared parts left out. */
const partsOf = (mod) =>
  [...mod.tags.keys()]
    .filter((t) => mod.imports.has(t) && !WRAPPERS.test(t) && !SHARED.test(mod.imports.get(t)))
    .map((name) => ({ name, source: mod.imports.get(name) }));

/**
 * The screen a page draws. A component only this page uses, or one named like a screen, is the screen; a page that
 * writes its own markup around parts other pages share is itself the screen.
 */
function screenOf(mod, uses) {
  const parts = partsOf(mod);
  const main = parts.find((p) => SCREEN_LIKE.test(p.name)) ?? (parts.length === 1 && uses.get(parts[0].source + parts[0].name) === 1 ? parts[0] : null);
  return { main: main ?? (mod.jsx || parts.length ? { name: 'page.tsx itself', source: mod.file } : null), parts: parts.slice(0, 12) };
}

export async function collectRoutes() {
  const pages = globSync(`${APP}/**/page.tsx`, { cwd: ROOT }).sort();
  const manifests = globSync('config/clubhouse/pages/*.json', { cwd: ROOT }).sort().map((f) => JSON.parse(readFileSync(join(ROOT, f), 'utf8')));
  const others = JSON.parse(readFileSync(join(ROOT, 'config/clubhouse/other-routes.json'), 'utf8'));
  const screens = manifests.flatMap((m) => m.screens.map((s) => ({ ...s, page: m.id, pageName: m.name })));
  const routes = [];
  const uses = new Map();
  for (const file of pages) for (const p of partsOf(readModule(file))) uses.set(p.source + p.name, (uses.get(p.source + p.name) ?? 0) + 1);

  for (const file of pages) {
    const route = toRoute(file);
    const mod = readModule(file);
    const layouts = layoutsOf(file);
    const section = sectionOf(route);
    const base = { route, file, section, layouts, loading: nearest(file, 'loading'), error: nearest(file, 'error'), notFound: nearest(file, 'not-found') };
    const other = others.find((o) => o.route === route);
    const mine = screens.filter((s) => s.route === route);
    if (section === 'Dev only') {
      routes.push({ ...base, kind: 'dev-only', audience: ['developer'], note: 'Answers 404 in production.', screens: [] });
    } else if (other) {
      routes.push({ ...base, kind: other.kind, audience: [other.audience].flat(), to: { coach: other.coach, player: other.player, visitor: other.visitor }, note: other.note, decidedIn: other.source, screens: [] });
    } else if (mine.length) {
      const audience = new Set();
      for (const s of mine) for (const who of ['coach', 'player', 'visitor']) if (s[who]) audience.add(who === 'visitor' ? 'public' : who);
      routes.push({
        ...base, kind: 'screen', audience: [...audience],
        screens: mine.map((s) => ({
          name: s.name, ...(s.view ? { view: s.view } : {}), page: s.page,
          components: Object.fromEntries(['coach', 'player', 'visitor'].filter((w) => s[w]).map((w) => [w === 'visitor' ? 'public' : w, s[w]])),
          popups: popupsOf([...new Set(['coach', 'player', 'visitor'].filter((w) => s[w]).map((w) => s[w].split('#')[0]))]),
        })),
      });
    } else {
      const { audience, why } = audienceOf(route, mod, layouts);
      const { main, parts } = screenOf(mod, uses);
      const kind = mod.jsx ? 'screen' : mod.redirects.length ? 'redirect' : mod.notFound ? 'not-found' : main ? 'screen' : 'no-screen';
      routes.push({
        ...base, kind, audience, audienceFrom: why,
        ...(mod.redirects.length ? { [kind === 'redirect' ? 'to' : 'sendsAwayTo']: [...new Set(mod.redirects)] } : {}),
        screens: kind === 'screen' && main ? [{ name: main.name, component: `${main.source}#${main.name}`, draws: parts.map((p) => `${p.source}#${p.name}`), popups: popupsOf([file]) }] : [],
      });
    }
  }

  const config = (await import(pathToFileURL(join(ROOT, 'next.config.mjs')).href)).default;
  const settled = typeof config === 'function' ? await config('phase-production-build', {}) : config;
  const configRedirects = (await settled.redirects()).map((r) => ({ from: r.source, to: r.destination, permanent: Boolean(r.permanent), ...(r.has ? { has: r.has } : {}) }));

  // Oddities worth a look, each found by comparison and not by opinion.
  const pageAt = new Map(routes.map((r) => [r.route, r]));
  const byComponent = new Map();
  for (const r of routes) for (const s of r.screens) for (const c of new Set(s.components ? Object.values(s.components) : [s.component])) {
    if (/#page\.tsx itself$/.test(c)) continue;
    byComponent.set(c, [...(byComponent.get(c) ?? []), r.route + (s.view ?? '')]);
  }
  const oddities = {
    shadowedPages: configRedirects.filter((r) => pageAt.has(r.from.replace(/:(\w+)/g, '[$1]'))).map((r) => ({ route: r.from, to: r.to, note: 'A page file exists, and next.config.mjs sends the address elsewhere before it is reached.' })),
    oneComponentManyRoutes: [...byComponent].filter(([, at]) => new Set(at).size > 1).map(([component, at]) => ({ component, routes: [...new Set(at)] })),
  };
  return { routes, configRedirects, oddities };
}

export const storyRoutes = (list) => list.routes.filter((r) => r.kind === 'screen');

export function summary({ routes, configRedirects }) {
  const by = {};
  for (const r of routes) {
    by[r.section] ??= {};
    by[r.section][r.kind] = (by[r.section][r.kind] ?? 0) + 1;
  }
  return { pageFiles: routes.length, bySection: by, configRedirects: configRedirects.length, popups: new Set(routes.flatMap((r) => r.screens.flatMap((s) => s.popups.map((p) => p.at)))).size };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const list = await collectRoutes();
  if (process.argv.includes('--json')) process.stdout.write(`${JSON.stringify({ counts: summary(list), ...list }, null, 2)}\n`);
  else console.log(JSON.stringify(summary(list), null, 2));
}
