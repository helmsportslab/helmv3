#!/usr/bin/env node
/**
 * Writes src/lib/crm/coach-pages/athletics-sites.json: every NCAA member with its athletics site, division and
 * conference, from the public school pages on ncaa.com (its robots.txt allows them). The coach page job looks a school
 * up here first, and finds the members with golf that the CRM doesn't have.
 *
 * Every member is listed, not the CRM's schools, so the file says nothing about who is in the CRM. Run it about once
 * a year; it takes most of an hour, because it asks for one page at a time with a pause between them. With --done <file>
 * it keeps its place there, and goes on from it when it is run again.
 *
 *   node scripts/crm/list-athletics-sites.mjs [--limit 20] [--out <file>] [--done <file>]
 */
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const HOME = 'https://www.ncaa.com';
const PAUSE_MS = 1500;
const HEADERS = { 'user-agent': 'Mozilla/5.0 (compatible; staff-page-reader/1.0)', accept: 'text/html' };
const option = (name) => {
  const at = process.argv.indexOf(name);
  return at > 0 ? process.argv[at + 1] : undefined;
};
const out = option('--out') ?? fileURLToPath(new URL('../../src/lib/crm/coach-pages/athletics-sites.json', import.meta.url));
const place = option('--done');
const limit = Number(option('--limit') ?? Infinity);

const pause = () => new Promise((done) => setTimeout(done, PAUSE_MS));
const words = (html) => html.replace(/<[^>]+>/g, ' ').replace(/&(amp|#0?39|rsquo);/g, (_, code) => (code === 'amp' ? '&' : "'")).replace(/\s+/g, ' ').trim();

async function page(path) {
  await pause();
  const answer = await fetch(HOME + path, { headers: HEADERS, signal: AbortSignal.timeout(20_000) });
  if (answer.status === 403 || answer.status === 429) throw new Error(`ncaa.com said ${answer.status}. Stopping: a site that refuses is not asked again.`);
  return answer.ok ? answer.text() : null;
}

const members = new Map();
for (let index = 0; index < 60; index += 1) {
  const html = await page(index === 0 ? '/schools-index' : `/schools-index/${index}`);
  const rows = [...(html ?? '').matchAll(/<td><a href="\/schools\/([a-z0-9-]+)">([^<]*)<\/a><\/td>\s*<td>([^<]*)<\/td>/g)];
  if (rows.length === 0) break;
  for (const [, slug, short, name] of rows) members.set(slug, [words(short), words(name)]);
}
console.log(`${members.size} members listed`);

const DIVISIONS = { I: 'D1', II: 'D2', III: 'D3' };
const done = new Map(place && existsSync(place) ? readFileSync(place, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line)) : []);
for (const [slug, names] of [...members].slice(0, limit)) {
  if (done.has(slug)) continue;
  const html = await page(`/schools/${slug}`).catch((error) => {
    if (String(error.message).startsWith('ncaa.com said')) throw error;
    return null;
  });
  const site = html?.match(/class="school-links"[\s\S]*?href="(https?:\/\/[^"]+)"[^>]*>\s*<span class="icon-web"/)?.[1];
  const longName = words(html?.match(/<h1 class="school-name">([^<]*)/)?.[1] ?? '');
  const entry = site
    ? {
        names: [...new Set([...names, longName].filter(Boolean))],
        // Some are written “http://https://…”.
        site: new URL(site.replace(/^(?:https?:?\/+)+/i, 'https://')).host,
        division: DIVISIONS[html.match(/class="division-location">\s*Division (I{1,3})\b/)?.[1]] ?? null,
        conference: words(html.match(/<dt>Conference<\/dt>\s*<dd>([^<]*)/)?.[1] ?? '') || null,
      }
    : null;
  done.set(slug, entry);
  if (place) appendFileSync(place, `${JSON.stringify([slug, entry])}\n`);
  if (done.size % 100 === 0) console.log(`${done.size} read`);
}
const sites = [...done.values()].filter(Boolean).sort((a, b) => a.names[0].localeCompare(b.names[0], 'en'));
const without = [...done].filter(([, entry]) => !entry).map(([slug]) => slug);
writeFileSync(out, `[\n${sites.map((entry) => `  ${JSON.stringify(entry)}`).join(',\n')}\n]\n`);
console.log(`${sites.length} sites written, ${without.length} without one: ${without.slice(0, 20).join(', ')}`);
