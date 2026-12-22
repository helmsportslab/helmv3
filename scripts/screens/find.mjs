// Find a picture of a screen in ~/helm-audit-runs/gallery, with what it shows: who sees it, live or not, day and commit.
//
//   node scripts/screens/find.mjs calendar player phone dark
//   node scripts/screens/find.mjs roster coach --branch ask-maximize      a branch's pictures, not the live ones
//   node scripts/screens/find.mjs roster --all                            every set, newest first
//
// Words match the screen, coach / player / signed out / preview, phone / desk, and light / dark. It looks at the live
// pictures first. If there are none it uses the newest set and says so. Take new ones: scripts/screens/gallery.mjs.
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { GALLERY, readLive, readSets, said, statusOf } from './gallery.mjs';

const EXACT = new Set(['coach', 'player', 'preview', 'phone', 'desk', 'light', 'dark']);

export function matches(picture, words) {
  const labels = [picture.who, picture.size, picture.theme];
  const text = `${picture.name} ${picture.route}`.toLowerCase();
  return words.every((w) => (EXACT.has(w) ? labels.includes(w) : text.includes(w) || picture.who.includes(w)));
}

/** The sets to look in, best first, and a warning when what is found is not what people see today. */
export function choose(sets, live, { branch, all }) {
  if (all) return { sets, note: null };
  if (branch) return { sets: sets.filter((s) => (s.manifest.branch ?? '').endsWith(branch)).slice(0, 1), note: null };
  const now = sets.filter((s) => statusOf(s.manifest, live).live === true);
  if (now.length) return { sets: now, note: null };
  return { sets: sets.slice(0, 1), note: sets.length ? 'No pictures of the live version. These are the newest ones:' : null };
}

export function main(argv = process.argv.slice(2)) {
  const at = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
  const taken = new Set([at('--branch'), at('--gallery')].filter(Boolean));
  const words = argv.filter((a) => !a.startsWith('--') && !taken.has(a)).map((w) => w.toLowerCase());
  if (!words.length || argv.includes('--help')) {
    console.log(readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(0, 8).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
    return words.length ? 0 : 1;
  }
  const root = resolve(at('--gallery') ?? GALLERY);
  const live = readLive(root);
  const { sets, note } = choose(readSets(root), live, { branch: at('--branch'), all: argv.includes('--all') });
  if (!sets.length) { console.error(`No pictures ${at('--branch') ? `of the branch ${at('--branch')} ` : ''}in ${root}.`); return 1; }
  const hits = sets.flatMap((s) => s.manifest.pictures.filter((p) => matches(p, words)).map((p) => ({ s, p })));
  if (!hits.length) {
    const missing = sets.flatMap((s) => s.manifest.missing).filter((m) => words.some((w) => !EXACT.has(w) && m.route.includes(w)));
    console.error(`No picture matches "${words.join(' ')}".${missing.length ? ` Not taken:\n${missing.map((m) => `  ${m.route}, ${m.who}: ${m.why}`).join('\n')}` : ''}`);
    return 1;
  }
  if (note) console.log(note);
  for (const { s, p } of hits) {
    const st = statusOf(s.manifest, live);
    console.log(`${p.name} · ${p.who} · ${p.size} · ${p.theme} · ${st.label}, ${st.detail} · taken ${said(s.manifest.takenAt)} · commit ${s.manifest.commit.slice(0, 9)}\n  ${join(root, s.dir, p.file)}`);
  }
  return 0;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) process.exit(main());
