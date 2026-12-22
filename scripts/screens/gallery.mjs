// Pictures of every screen in one place, each saying who sees it, whether it is live, the day and the commit:
// ~/helm-audit-runs/gallery/index.html. It exists because on 2026-12-22 an unlabelled November screenshot passed for
// today's app.
//
//   node scripts/screens/gallery.mjs --base http://localhost:3000 --commit <sha> [--branch <name>]
//        opens every GolfHelm screen as the demo coach and the demo player on staging, phone and desk, light and dark
//        [--limit 5] a few screens only   [--viewports phone] [--themes light]   [--products golf,public]
//        [--signed-out] no sign-in: public pages and preview fixtures only
//   node scripts/screens/gallery.mjs --from <sweep folder> [--commit <sha>]    keep a sweep that is already done
//   node scripts/screens/gallery.mjs --index                                   ask production what is live, relabel
//   node scripts/screens/gallery.mjs --prune [--yes]                           list old sets; --yes deletes them
//
// Find one picture: node scripts/screens/find.mjs calendar player phone dark
//
// Each set is a folder, <day>-<commit> for main or <day>-<branch>-<commit>, with a manifest.json. More screens of the same
// version on the same day go into the same folder. Whether it is live is never typed or put in a name: it is worked out from the commit production serves (scripts/release-status.mjs), and
// live.json remembers the days a commit was seen live. A set with no commit is refused.
//
// The pictures show the staging demo team, or made-up data. A screen that did not open, or sent the person somewhere
// else, gets no picture and is listed with why.
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { ROOT } from './list.mjs';

export const GALLERY = join(homedir(), 'helm-audit-runs', 'gallery');
const SIZE = { phone: 'phone', desktop: 'desk' };
const day = (iso) => new Date(iso).toLocaleDateString('en-CA');
/** A day as people here read it: Dec 22, 2026. Folder names keep 2026-12-22, which sorts. */
export const said = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const git = (args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();

/** Who a picture is for, in the words the page and `find` use. */
export const roleOf = (r) => (r.access === 'fixture' ? 'preview' : r.session === 'signed-out' ? 'signed out' : r.session.split(':')[1]);

/** `/golf/dashboard/roster/[id]` → `golf/roster/id`; a preview's `?state=x` is a folder inside its screen. */
export function folderOf(route) {
  const parts = route.split(/[/?&]/).filter((p) => p && p !== 'dashboard').map(slug);
  return (parts.length > 1 ? parts : [...parts, 'home']).join('/');
}

/** `/golf/dashboard/roster/[id]` → `Roster, one`. A person reads this, so no path and no brackets. */
export function nameOf(route) {
  const [path, query] = route.split('?');
  const parts = path.split('/').filter(Boolean).filter((p, i) => !(i < 2 && ['golf', 'baseball', 'lifting', 'dashboard', 'clubhouse-preview'].includes(p)));
  const words = parts.map((p) => (p.startsWith('[') ? 'one' : p.replace(/-/g, ' ')));
  const name = words.join(', ') || 'home';
  return `${name[0].toUpperCase()}${name.slice(1)}${query ? ` (${decodeURIComponent(query).replace(/[=&]/g, ' ')})` : ''}`;
}

/** A finished sweep as a gallery set: its good pictures under readable names, and why each other one is missing. */
export function toSet(report) {
  if (!report.commit) throw new Error('this sweep does not say which commit it shows; give --commit <sha>');
  const pictures = [];
  const missing = report.skipped.map((s) => ({ route: s.route, who: 'anyone', why: s.why }));
  for (const r of report.results) {
    const who = roleOf(r);
    const path = r.url.split('?')[0];
    const why = r.error ? `did not open: ${r.error}`
      : r.status !== 200 ? `answered ${r.status ?? 'nothing'}`
        : r.signInWall ? 'asked to sign in'
          : r.finalPath && r.finalPath !== path ? `went to ${r.finalPath}`
            : null;
    if (why) {
      if (!missing.some((m) => m.route === r.route && m.who === who && m.why === why)) missing.push({ route: r.route, who, why });
      continue;
    }
    if (r.scroll && r.scroll !== '0') continue;
    const file = `${folderOf(r.route)}/${slug(who)}-${SIZE[r.viewport]}-${r.theme}${extname(r.shot)}`;
    pictures.push({ file, from: r.shot, route: r.route, name: nameOf(r.route), product: r.product, who, size: SIZE[r.viewport], theme: r.theme });
  }
  const { commit, branch, edited, database, at } = report;
  return { manifest: { commit, branch: branch === 'main' ? null : branch, edited: Boolean(edited), database: database ?? 'not recorded', takenAt: at, pictures, missing } };
}

export const setName = (m) => [day(m.takenAt), m.branch && slug(m.branch.replace(/^agent\//, '')), m.commit.slice(0, 9), m.edited && 'edited', m.database !== 'staging' && slug(m.database)].filter(Boolean).join('-');

/** `live` is live.json: { checkedAt, commit, seen: [{ commit, first, last }] }. */
export function statusOf(manifest, live) {
  const where = manifest.branch ? `branch ${manifest.branch}` : 'main';
  if (manifest.edited) return { live: false, label: 'NOT LIVE', detail: `${where}, with unsaved changes` };
  if (live?.commit === manifest.commit) return { live: true, label: 'LIVE', detail: `as of ${said(live.checkedAt)}` };
  const seen = live?.seen?.find((s) => s.commit === manifest.commit);
  if (seen) return { live: false, label: 'NOT LIVE', detail: `was live ${said(seen.first)}${said(seen.first) === said(seen.last) ? '' : ` to ${said(seen.last)}`}` };
  if (!live?.commit) return { live: null, label: 'LIVE OR NOT: UNKNOWN', detail: 'production has not been asked yet' };
  return { live: false, label: 'NOT LIVE', detail: where };
}

/** live.json after production answered `commit` at `now`. */
export function sawLive(live, commit, now) {
  const seen = (live?.seen ?? []).map((s) => ({ ...s }));
  const had = seen.find((s) => s.commit === commit);
  if (had) had.last = now;
  else seen.push({ commit, first: now, last: now });
  return { checkedAt: now, commit, seen };
}

/**
 * Old sets that may go, looked at separately for staging and for made-up data. Stays: the newest set of the live commit, the newest set of main or of anything once live, one of
 * those a month for a year, and the newest set of each branch that still exists. Nothing goes while the live commit is unknown.
 */
export function toRemove(sets, { live, branches, now }) {
  if (!live?.commit || !branches) return [];
  const newest = [...sets].sort((a, b) => b.manifest.takenAt.localeCompare(a.manifest.takenAt));
  const kinds = new Set(sets.map((s) => s.manifest.database));
  if (kinds.size > 1) return [...kinds].flatMap((k) => toRemove(newest.filter((s) => s.manifest.database === k), { live, branches, now }));
  const keep = new Set();
  const first = (list) => { if (list[0]) keep.add(list[0].dir); };
  const once = (s) => !s.manifest.edited && (!s.manifest.branch || s.manifest.commit === live.commit || live.seen.some((x) => x.commit === s.manifest.commit));
  first(newest.filter((s) => s.manifest.commit === live.commit && !s.manifest.edited));
  first(newest.filter(once));
  const yearAgo = new Date(now);
  yearAgo.setFullYear(yearAgo.getFullYear() - 1);
  const months = new Set();
  for (const s of newest.filter(once)) {
    const month = s.manifest.takenAt.slice(0, 7);
    if (new Date(s.manifest.takenAt) < yearAgo || months.has(month)) continue;
    months.add(month);
    keep.add(s.dir);
  }
  for (const b of branches) first(newest.filter((s) => s.manifest.branch === b));
  return newest.filter((s) => !keep.has(s.dir));
}

export function readSets(root = GALLERY) {
  if (!existsSync(root)) return [];
  return readdirSync(root)
    .filter((d) => existsSync(join(root, d, 'manifest.json')))
    .map((dir) => ({ dir, manifest: JSON.parse(readFileSync(join(root, dir, 'manifest.json'), 'utf8')) }))
    .sort((a, b) => b.manifest.takenAt.localeCompare(a.manifest.takenAt));
}

export function readLive(root = GALLERY) {
  const f = join(root, 'live.json');
  return existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null;
}

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The page: one set at a time, the live one first, with every label on every picture. */
export function page(sets, live) {
  const data = sets.map((s) => {
    const st = statusOf(s.manifest, live);
    return {
      dir: s.dir, live: st.live, label: st.label, detail: st.detail, day: said(s.manifest.takenAt), commit: s.manifest.commit.slice(0, 9),
      database: s.manifest.database, missing: s.manifest.missing,
      pictures: s.manifest.pictures.map((p) => [p.file, p.name, p.who, p.size, p.theme]),
    };
  }).sort((a, b) => Number(b.live === true) - Number(a.live === true));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Helm screens</title><style>
:root{--bg:#f5f4ef;--card:#fff;--ink:#191d1a;--soft:#4d554f;--line:#dcdad2;--live:#0f6b3c;--not:#8f2d14}
@media (prefers-color-scheme:dark){:root{--bg:#111412;--card:#1a1e1b;--ink:#f0efea;--soft:#b9c0ba;--line:#323833;--live:#6fd39b;--not:#ffab8f}}
*{box-sizing:border-box}[hidden]{display:none!important}body{margin:0;font:17px/1.55 -apple-system,system-ui,sans-serif;background:var(--bg);color:var(--ink)}
header{padding:28px 24px 0;max-width:1500px;margin:auto}h1{font-size:28px;line-height:1.2;margin:0 0 6px}h2{font-size:20px;margin:0 0 12px}
#about{margin:0 0 20px;color:var(--soft)}.bar{position:sticky;top:0;z-index:1;background:var(--bg);border-bottom:1px solid var(--line)}
form{display:flex;flex-wrap:wrap;gap:12px;padding:12px 24px;max-width:1500px;margin:auto}select,input{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:0 12px;height:44px;max-width:100%}
main{max-width:1500px;margin:auto;padding:24px;display:grid;gap:28px 24px;align-items:start;grid-template-columns:repeat(auto-fill,minmax(270px,1fr))}
figure{margin:0}a{display:block}img{display:block;max-width:100%;height:auto;max-height:480px;border:1px solid var(--line);border-radius:12px}
figcaption{padding-top:10px}strong{display:block;font-size:18px;line-height:1.3}figcaption span{display:block;color:var(--soft);font-size:15px}
.live{color:var(--live)!important;font-weight:650}.not{color:var(--not)!important;font-weight:650}
@media (max-width:700px){.bar{position:static}select,input{width:100%}}
section{max-width:1500px;margin:auto;padding:0 24px 48px}li{margin:4px 0;color:var(--soft)}
</style></head><body><header><h1>Helm screens</h1><p id="about"></p></header>
<div class="bar"><form onsubmit="return false"><select id="set" aria-label="Version"></select><input id="q" type="search" placeholder="Screen, such as calendar" aria-label="Screen">
<select id="who" aria-label="Who sees it"></select><select id="size" aria-label="Size"><option value="">Phone and desk</option><option>phone</option><option>desk</option></select>
<select id="theme" aria-label="Theme"><option value="">Light and dark</option><option>light</option><option>dark</option></select></form></div>
<main></main><section id="missing"></section>
<script type="application/json" id="data">${JSON.stringify(data).replace(/</g, '\\u003c')}</script><script>
const sets=JSON.parse(document.getElementById('data').textContent),$=(i)=>document.getElementById(i),up=(s)=>s[0].toUpperCase()+s.slice(1);
const add=(p,t,text,c)=>{const e=document.createElement(t);if(text)e.textContent=text;if(c)e.className=c;p.append(e);return e};
sets.forEach((s,i)=>{const o=add($('set'),'option',s.label+(s.live?'':', '+s.detail)+' · '+s.day+' · '+s.commit);o.value=i});
function pick(){const s=sets[$('set').value]||sets[0];if(!s){$('about').textContent='No pictures yet.';return}
const was=$('who').value;$('who').replaceChildren();add($('who'),'option','Everyone').value='';[...new Set(s.pictures.map(p=>p[2]))].sort().forEach(w=>add($('who'),'option',up(w)).value=w);$('who').value=was;if($('who').selectedIndex<0)$('who').value='';
const m=$('missing');m.replaceChildren();if(s.missing.length){add(m,'h2','No picture ('+s.missing.length+')');const u=add(m,'ul');s.missing.forEach(x=>add(u,'li',x.route+', '+x.who+': '+x.why))}show()}
function show(){const s=sets[$('set').value]||sets[0],main=document.querySelector('main');if(!s)return;main.replaceChildren();const q=$('q').value.trim().toLowerCase();let n=0;
for(const [file,name,who,size,theme] of s.pictures){if(q&&!(name+' '+file).toLowerCase().includes(q)||$('who').value&&$('who').value!==who||$('size').value&&$('size').value!==size||$('theme').value&&$('theme').value!==theme)continue;n++;
const f=add(main,'figure'),a=add(f,'a');a.href=s.dir+'/'+file;const i=add(a,'img');i.loading='lazy';i.src=a.href;i.alt=name+', '+who+', '+size+', '+theme;
const c=add(f,'figcaption');add(c,'strong',name);add(c,'span',up(who)+' · '+size+' · '+theme);add(c,'span',s.label+', '+s.detail,s.live?'live':'not');add(c,'span','Taken '+s.day+' · commit '+s.commit)}
$('about').textContent=n+' of '+s.pictures.length+' pictures. Data: '+s.database+'.'}
$('set').onchange=pick;['who','size','theme'].forEach(i=>$(i).onchange=show);$('q').oninput=show;pick();
</script><noscript>${esc(sets.length)} sets of pictures. This page needs JavaScript; the folders beside it do not.</noscript></body></html>
`;
}

/** Copy a sweep's pictures into the gallery under their names, next to that day's others of the same version. */
export function keep(sweepDir, report, root = GALLERY) {
  const { manifest } = toSet(report);
  if (!manifest.pictures.length) throw new Error('no screen opened, so there is nothing to keep');
  const dir = join(root, setName(manifest));
  for (const p of manifest.pictures) {
    mkdirSync(dirname(join(dir, p.file)), { recursive: true });
    copyFileSync(join(sweepDir, p.from), join(dir, p.file));
    delete p.from;
  }
  const f = join(dir, 'manifest.json');
  const before = existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : { pictures: [], missing: [] };
  const files = new Set(manifest.pictures.map((p) => p.file));
  const tried = new Set([...manifest.pictures, ...manifest.missing].map((x) => x.route));
  const all = {
    ...manifest,
    pictures: [...before.pictures.filter((p) => !files.has(p.file)), ...manifest.pictures].sort((a, b) => a.file.localeCompare(b.file)),
    missing: [...before.missing.filter((m) => !tried.has(m.route)), ...manifest.missing],
  };
  writeFileSync(f, `${JSON.stringify(all, null, 2)}\n`);
  return { dir, manifest: all };
}

function askLive(root) {
  let said;
  try {
    said = JSON.parse(execFileSync(process.execPath, [join(ROOT, 'scripts/release-status.mjs'), '--json', '--timeout-ms', '20000'], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }));
  } catch { said = {}; }
  const before = readLive(root);
  if (!said.deployed) {
    console.error(`Production did not say which commit it serves. ${before ? `The labels are from ${before.checkedAt}.` : 'Pictures are labelled unknown.'}`);
    return before;
  }
  const live = sawLive(before, said.deployed, new Date().toISOString());
  writeFileSync(join(root, 'live.json'), `${JSON.stringify(live, null, 2)}\n`);
  return live;
}

function writeIndex(root) {
  mkdirSync(root, { recursive: true });
  const live = askLive(root);
  const sets = readSets(root);
  writeFileSync(join(root, 'index.html'), page(sets, live));
  return { live, sets };
}

function prune(root, yes) {
  const { live, sets } = writeIndex(root);
  let branches = null;
  try { branches = git(['ls-remote', '--heads', 'origin']).split('\n').map((l) => l.split('refs/heads/')[1]).filter(Boolean); } catch { /* offline: nothing goes */ }
  if (!live?.commit || !branches) { console.error('Nothing removed: production or GitHub did not answer, so what is old is unknown.'); return 1; }
  const old = toRemove(sets, { live, branches, now: new Date().toISOString() });
  for (const s of old) console.log(`${yes ? 'removed' : 'would remove'}  ${s.dir}  (${s.manifest.pictures.length} pictures, ${statusOf(s.manifest, live).detail})`);
  if (yes) { for (const s of old) rmSync(join(root, s.dir), { recursive: true, force: true }); writeIndex(root); }
  console.log(`${old.length} of ${sets.length} sets ${yes ? 'removed' : 'are old. Add --yes to delete them'}.`);
  return 0;
}

async function shoot(argv, get, root) {
  const base = get('--base');
  const commit = get('--commit');
  if (!commit) throw new Error('say which commit that server runs: --commit <sha>. A picture without one cannot be told apart from an old one');
  const { main: sweep } = await import('./sweep.mjs');
  const signedOut = argv.includes('--signed-out');
  mkdirSync(root, { recursive: true });
  const work = mkdtempSync(join(root, '.sweep-'));
  const files = [];
  try {
    const sessions = [];
    if (!signedOut) {
      // One at a time, on staging, for the demo coach and a demo player; the files are owner-only and deleted below.
      const { mintState } = await import('../clubhouse/audit/session.mjs');
      mkdirSync(join(ROOT, '.auth'), { recursive: true });
      for (const role of ['coach', 'player']) {
        const file = join(ROOT, '.auth', `gallery-${role}.json`);
        files.push(file);
        writeFileSync(file, JSON.stringify((await mintState({ role, base })).state), { mode: 0o600 });
        sessions.push('--session', `golf:${role}=${file}`);
      }
    }
    const pass = ['--viewports', '--themes', '--limit', '--branch'].flatMap((f) => (get(f) ? [f, get(f)] : []));
    await sweep(['--base', base, '--commit', commit, '--database', get('--database') ?? (signedOut ? 'made-up data' : 'staging'),
      '--products', get('--products') ?? (signedOut ? 'public,fixtures' : 'golf'), ...sessions, ...pass, '--webp', '--out', work]);
    return keep(work, JSON.parse(readFileSync(join(work, 'results.json'), 'utf8')), root);
  } finally {
    for (const f of [...files, work]) rmSync(f, { recursive: true, force: true });
  }
}

export async function main(argv = process.argv.slice(2)) {
  const get = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const root = resolve(get('--gallery') ?? GALLERY);
  if (argv.includes('--prune')) return prune(root, argv.includes('--yes'));
  let made;
  if (get('--from')) {
    const from = resolve(get('--from'));
    const report = JSON.parse(readFileSync(join(from, 'results.json'), 'utf8'));
    const said = get('--commit');
    made = keep(from, { ...report, commit: said ? git(['rev-parse', '--verify', `${said}^{commit}`]) : report.commit, branch: get('--branch') ?? report.branch, database: get('--database') ?? report.database }, root);
  } else if (get('--base')) made = await shoot(argv, get, root);
  else if (!argv.includes('--index')) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').filter((l, i) => i < 22 && l.startsWith('//')).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return argv.includes('--help') || argv.includes('-h') ? 0 : 1;
  }
  const { live, sets } = writeIndex(root);
  if (made) {
    const st = statusOf(made.manifest, live);
    console.log(`${made.manifest.pictures.length} pictures kept, ${made.manifest.missing.length} without one (listed on the page).\n${st.label}, ${st.detail}\n${made.dir}`);
  }
  console.log(`${sets.length} set(s): ${join(root, 'index.html')}`);
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main().then((c) => process.exit(c), (e) => { console.error(`gallery: ${e.message}`); process.exit(2); });
}
