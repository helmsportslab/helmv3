/**
 * GolfHelm document titles carry exactly one brand suffix, added by the
 * `title.template` in src/app/golf/layout.tsx ('%s · GolfHelm').
 *
 * Before 2026-09-23 golf routes shipped five brand spellings (Helm Golf, Helm
 * Sports, GolfHelm, CoachHelm, Helm Sports Labs) and double suffixes such as
 * "Dashboard | GolfHelm | Helm Sports Labs". A golf page or layout now
 * declares a bare title ("Rounds"); this scan fails on any title that ends in
 * a brand suffix of its own.
 */
import { describe, it, expect } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';

const GOLF_DIR = join(process.cwd(), 'src/app/golf');

/**
 * Files other in-flight work still owns. Each still carries a suffix that the
 * owning change strips; remove the entry when it does. Do not add new ones.
 */
const PENDING = new Set<string>([]);

/** A `title` whose string literal ends with a separator + brand. */
const SUFFIXED_TITLE =
  /title:[^\n]*?(?:\||·)\s*(?:Helm Golf|Helm Sports Labs|Helm Sports|GolfHelm|CoachHelm)\s*['"`]/g;

function routeFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name !== '__tests__') routeFiles(full, acc);
    } else if (entry.name === 'page.tsx' || entry.name === 'layout.tsx') {
      acc.push(full);
    }
  }
  return acc;
}

describe('golf document titles', () => {
  it('the golf layout owns the single GolfHelm suffix', () => {
    const layout = readFileSync(join(GOLF_DIR, 'layout.tsx'), 'utf8');
    expect(layout).toMatch(/template:\s*'%s · GolfHelm'/);
  });

  it('no golf page or layout adds its own brand suffix', () => {
    const files = routeFiles(GOLF_DIR);
    expect(files.length).toBeGreaterThan(30);
    const offenders: string[] = [];
    for (const file of files) {
      const rel = relative(process.cwd(), file);
      if (PENDING.has(rel)) continue;
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(SUFFIXED_TITLE)) {
        if (/openGraph|twitter/.test(m[0])) continue;
        offenders.push(`${rel}: ${m[0].trim()}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  /*
   * EAR-C70: every page a coach or player lands on names its own tab, in sentence case. A title comes from the page or
   * from a layout above it. The dashboard's own 'Dashboard' is the fallback and names nothing, so it does not count.
   */
  const FALLBACK = join(GOLF_DIR, '(dashboard)/dashboard/layout.tsx');
  const hasTitle = (file: string) => existsSync(file) && file !== FALLBACK && file !== join(GOLF_DIR, 'layout.tsx') && /export (?:const metadata|(?:async )?function generateMetadata)/.test(readFileSync(file, 'utf8')) && /title/.test(readFileSync(file, 'utf8'));
  /** An address that draws nothing of its own: it only sends the person on, or to the not-found page. */
  const sendsOn = (src: string) => !/<[A-Z]/.test(src);

  it('every golf page has its own title', () => {
    const untitled = routeFiles(GOLF_DIR)
      .filter((f) => f.endsWith('page.tsx') && !f.includes('/admin/'))
      .filter((f) => {
        if (sendsOn(readFileSync(f, 'utf8')) || hasTitle(f)) return false;
        for (let dir = dirname(f); dir !== GOLF_DIR; dir = dirname(dir)) if (hasTitle(join(dir, 'layout.tsx'))) return false;
        return true;
      })
      .map((f) => relative(process.cwd(), f));
    expect(untitled).toEqual([]);
  });

  it('titles are in sentence case', () => {
    /** Names keep their capitals. */
    const NAMES = /CoachHelm|GolfHelm|Team Hub|CRM/g;
    const offenders = routeFiles(GOLF_DIR).flatMap((f) =>
      [...readFileSync(f, 'utf8').matchAll(/\btitle:\s*(['"])([^'"]+)\1/g)]
        .map((m) => m[2] ?? '')
        .filter((t) => t.replace(NAMES, '').trim().split(/\s+/).slice(1).some((w) => /^[A-Z][a-z]/.test(w)))
        .map((t) => `${relative(process.cwd(), f)}: ${t}`),
    );
    expect(offenders).toEqual([]);
  });
});
