#!/usr/bin/env node
/**
 * scripts/handoffs.mjs — what each task folder on this Mac is, and which tasks are not finished.
 *
 * Every task keeps its evidence in ~/helm-audit-runs/<YYYY-MM-DD>-<task>/ and, while it runs, a HANDOFF.md there
 * (docs/agents/README.md "Handoffs"). By 2026-12-22 there were 200 such folders and no list, so a new session could
 * not find earlier work unless Nick pasted it. This writes the list. It reads folder names, the first line of a few
 * files and how many pictures there are; it changes nothing except INDEX.md.
 *
 *   node scripts/handoffs.mjs              # writes ~/helm-audit-runs/INDEX.md
 *   node scripts/handoffs.mjs --open       # prints the five newest unfinished tasks, writes nothing
 */
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { helpOnly } from './lib/cli-guard.mjs';

const TASK_FOLDER = /^(\d{4}-\d{2}-\d{2})-(.+)$/;
const PICTURE = /\.(png|jpe?g|webp|gif|heic)$/i;
const SKIP = new Set(['node_modules', '.git', '.next']);
/** Files whose first line says what a task was, best first. */
const TITLES = ['handoff.md', 'report.md', 'summary.md', 'readme.md', 'plan.md', 'brief.md'];

/** The first heading or line of text, without Markdown marks, cut to one table cell. */
export function firstLine(markdown) {
  const line = markdown.split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('<!--') && l !== '---') ?? '';
  const text = line.replace(/^#+\s*/, '').replace(/[*_`]/g, '').replaceAll('|', '/').trim();
  return text.length > 110 ? `${text.slice(0, 107)}...` : text;
}

/** A HANDOFF.md says it is finished with a line such as "State: done". */
export function saysDone(markdown) {
  return /^[\s>*|-]*(state|status)\W{1,6}(done|finished|complete|landed|merged)\b/im.test(markdown);
}

/**
 * open      a handoff nobody has closed: no report, or the handoff was changed after the report
 * finished  a report, or a handoff that says done
 * evidence  neither: pictures or logs from a task that wrote no summary
 */
export function stateOf({ handoff, handoffAt = 0, hasReport = false, reportAt = 0 }) {
  if (handoff !== null && !saysDone(handoff) && (!hasReport || handoffAt > reportAt)) return 'open';
  return hasReport || handoff !== null ? 'finished' : 'evidence';
}

function countPictures(dir) {
  let n = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) n += SKIP.has(entry.name) ? 0 : countPictures(join(dir, entry.name));
    else if (PICTURE.test(entry.name)) n += 1;
  }
  return n;
}

export function readTasks(root) {
  const tasks = [];
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const match = TASK_FOLDER.exec(entry.name);
    if (!entry.isDirectory() || !match) continue;
    const dir = join(root, entry.name);
    const files = new Map(readdirSync(dir).map((name) => [name.toLowerCase(), join(dir, name)]));
    const handoff = files.has('handoff.md') ? readFileSync(files.get('handoff.md'), 'utf8') : null;
    const titled = TITLES.find((name) => files.has(name));
    tasks.push({
      folder: entry.name,
      date: match[1],
      what: (titled && firstLine(readFileSync(files.get(titled), 'utf8'))) || match[2].replaceAll('-', ' '),
      state: stateOf({
        handoff,
        handoffAt: handoff === null ? 0 : statSync(files.get('handoff.md')).mtimeMs,
        hasReport: files.has('report.md'),
        reportAt: files.has('report.md') ? statSync(files.get('report.md')).mtimeMs : 0,
      }),
      pictures: countPictures(dir),
    });
  }
  return tasks.sort((a, b) => b.folder.localeCompare(a.folder));
}

export function renderIndex(tasks) {
  const open = tasks.filter((t) => t.state === 'open');
  const row = (t) => `| ${t.date} | [${t.folder.slice(11)}](${encodeURI(t.folder)}/) | ${t.what} | ${t.state} | ${t.pictures || ''} |`;
  const head = '| Date | Folder | What it is | State | Pictures |\n| --- | --- | --- | --- | --- |';
  return `# Task folders

Written by \`node scripts/handoffs.mjs\` in the Helm repo. Don't edit it: run that again.
Newest first. **open** has a handoff nobody closed, **finished** has a report, **evidence** has files but no summary.

## Open (${open.length})

${open.length ? `${head}\n${open.map(row).join('\n')}` : 'None.'}

## All ${tasks.length} folders

${head}
${tasks.map(row).join('\n')}
`;
}

function main() {
  helpOnly({
    name: 'scripts/handoffs.mjs',
    summary: 'Writes ~/helm-audit-runs/INDEX.md: every task folder, what it is and whether it is finished. --open prints the newest unfinished ones instead.',
  });
  const root = process.env.HELM_AUDIT_RUNS ?? join(homedir(), 'helm-audit-runs');
  if (!existsSync(root)) {
    console.log(`handoffs: ${root} does not exist on this machine, nothing to list.`);
    return;
  }
  const tasks = readTasks(root);
  if (process.argv.includes('--open')) {
    const open = tasks.filter((t) => t.state === 'open').slice(0, 5);
    if (!open.length) console.log('handoffs: no unfinished task.');
    for (const t of open) console.log(`${join(root, t.folder, 'HANDOFF.md')}\n  ${t.what}`);
    return;
  }
  writeFileSync(join(root, 'INDEX.md'), renderIndex(tasks));
  console.log(`handoffs: ${tasks.length} task folders, ${tasks.filter((t) => t.state === 'open').length} open -> ${join(root, 'INDEX.md')}`);
}

if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
