import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadManifests, pagesTouched } from '../../../../scripts/clubhouse/changelog-gate.mjs';

/**
 * Clubhouse Home on iPhone (2 Dec 2026): a player waited about 10 s for the first paint, and Sentry put the app's
 * median first paint at 4.2 s against 1.3 s on desktop Chrome. Every page under src/app/golf/(dashboard) waits on that
 * layout's stylesheets: Next puts the CSS its static imports reach into the layout's entry CSS, and WebKit paints
 * nothing, and runs no script, until each sheet has loaded, a few at a time. NotRebuilt's alias skeletons and the
 * Dock's discard question imported Stats', Settings', Qualifiers', CoachHelm's and round entry's sheets (about 485 KB),
 * so Home waited on pages it never shows. They now load through next/dynamic (AliasSkeleton.tsx,
 * DiscardRoundModal.tsx), which keeps a module's CSS out of the layout until it renders.
 *
 * This holds that: the layout's static imports reach only the shell's (P001), Home's (P002) and shared sheets. A page
 * owns a sheet as the changelog gate says (its manifest's styles, its implementation.also, its `<stem>-*.css`).
 */
const REPO = join(__dirname, '../../../..');
const LAYOUT = 'src/app/golf/(dashboard)/layout.tsx';
const FIRST_LOAD_PAGES = new Set(['P001', 'P002']);
const HOME_SHEET = 'src/clubhouse/styles/home.css';
const EXTENSIONS = ['', '.tsx', '.ts', '.jsx', '.js', '/index.tsx', '/index.ts'];
// `import … from 'x'`, `import 'x'` and `export … from 'x'`. A type-only import is erased, and import() is a separate
// chunk whose CSS loads when it renders, so neither is followed.
const STATIC_IMPORT = /^\s*(?:import|export)\s+(type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]/gm;

function resolveImport(from: string, specifier: string): string | null {
  const base = specifier.startsWith('@/') ? join(REPO, 'src', specifier.slice(2)) : specifier.startsWith('.') ? resolve(dirname(from), specifier) : null;
  if (!base) return null;
  for (const ext of EXTENSIONS) {
    const file = base + ext;
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

/** Every stylesheet the entry's static imports reach, repo-relative and sorted. */
function sheetsReached(entry: string): string[] {
  const start = join(REPO, entry);
  const seen = new Set([start]);
  const queue = [start];
  const sheets: string[] = [];
  while (queue.length) {
    const file = queue.shift()!;
    if (file.endsWith('.css')) {
      sheets.push(relative(REPO, file));
      continue;
    }
    for (const [, typeOnly, specifier] of readFileSync(file, 'utf8').matchAll(STATIC_IMPORT)) {
      if (typeOnly || !specifier) continue;
      const dep = resolveImport(file, specifier);
      if (dep && !seen.has(dep)) {
        seen.add(dep);
        queue.push(dep);
      }
    }
  }
  return sheets.sort();
}

const manifests = loadManifests(REPO);

/** The sheets that belong to a page other than the shell and Home, each with its owners. */
function otherPagesSheets(sheets: string[]): string[] {
  return sheets.flatMap((sheet) => {
    const owners = [...pagesTouched(manifests, [sheet]).keys()] as string[];
    return owners.length && !owners.some((id) => FIRST_LOAD_PAGES.has(id)) ? [`${sheet} (${owners.join(', ')})`] : [];
  });
}

describe('Home’s first load waits only on the shell’s and Home’s stylesheets (iPhone, 2 Dec 2026)', () => {
  it('the dashboard layout, which every first load waits on, reaches no other page’s stylesheet', () => {
    const sheets = sheetsReached(LAYOUT);
    expect(sheets).toContain('src/clubhouse/styles/shell.css');
    // A sheet here makes every first load wait for it. Load the component that needs it through next/dynamic
    // (NotRebuilt's AliasSkeleton, the Dock's DiscardRoundModal), so its CSS comes when it renders.
    expect(otherPagesSheets(sheets)).toEqual([]);
  });

  // ALL-C28: Home's sheet is the largest there is, and every page's first paint waited for it. Home's own page brings it.
  it.each([LAYOUT, 'src/app/golf/loading.tsx', 'src/app/golf/(dashboard)/dashboard/loading.tsx'])('%s, drawn over every page, does not reach Home’s stylesheet', (entry) => {
    expect(sheetsReached(entry)).not.toContain(HOME_SHEET);
  });

  it('Home’s page still brings its own stylesheet', () => {
    expect(sheetsReached('src/app/golf/(dashboard)/dashboard/page.tsx')).toContain(HOME_SHEET);
  });

  it('would catch the imports it moved: the alias skeletons and the discard question carry other pages’ sheets', () => {
    expect(otherPagesSheets(sheetsReached('src/clubhouse/shell/AliasSkeleton.tsx'))).toEqual(
      expect.arrayContaining([
        'src/clubhouse/styles/stats.css (P004, P005)',
        'src/clubhouse/styles/settings.css (P008)',
        'src/clubhouse/styles/qualifiers.css (P009)',
        'src/clubhouse/styles/coachhelm.css (P013)',
      ]),
    );
    expect(otherPagesSheets(sheetsReached('src/clubhouse/shell/DiscardRoundModal.tsx'))).toContain('src/clubhouse/styles/rounds-track.css (P011)');
  });
});
