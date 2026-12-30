import { existsSync, globSync, readFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Every page carries its error files in its first download, so what an `error.tsx` imports, every page pays for. They used
 * to bring the whole sign-in room and the shell's own menus (ALL-C12). This follows the files each one loads up front; a
 * file fetched later with `import()` doesn't count.
 */

const ROOT = process.cwd();
const STATIC_IMPORT = /^\s*(?:import|export)\s+(?!type\b)(?:[^'";]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

function resolveImport(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(ROOT, 'src', spec.slice(2)) : spec.startsWith('.') ? resolve(dirname(from), spec) : null;
  if (!base) return null;
  return [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')].find((f) => /\.tsx?$/.test(f) && existsSync(f)) ?? null;
}

function firstFiles(entry: string): Set<string> {
  const seen = new Set<string>();
  const queue = [entry];
  while (queue.length) {
    const file = queue.pop()!;
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, spec] of readFileSync(file, 'utf8').matchAll(STATIC_IMPORT)) {
      const next = resolveImport(file, spec!);
      if (next) queue.push(next);
    }
  }
  return seen;
}

const heavy = (file: string) => {
  const f = relative(ROOT, file);
  if (f === 'src/clubhouse/screens/auth/GateError.tsx' || f === 'src/clubhouse/shell/context.tsx') return false;
  return /^src\/clubhouse\/(screens|shell)\//.test(f) || f === 'src/clubhouse/ui/Notices.tsx' || f === 'src/clubhouse/ui/Button.tsx';
};

const errorFiles = globSync('src/app/{error.tsx,global-error.tsx,golf/**/error.tsx}', { cwd: ROOT }).filter((f) => !f.includes('/golf/admin/'));

describe('error files stay small', () => {
  it('finds them', () => {
    expect(errorFiles.length).toBeGreaterThan(60);
  });

  it.each(errorFiles)('%s loads no screen, no shell and no shared Clubhouse view up front', (file) => {
    expect([...firstFiles(join(ROOT, file))].filter(heavy).map((f) => relative(ROOT, f))).toEqual([]);
  });

  it('would notice the sign-in room coming back', () => {
    expect([...firstFiles(join(ROOT, 'src/clubhouse/screens/auth/GateErrorRoom.tsx'))].some(heavy)).toBe(true);
  });
});
