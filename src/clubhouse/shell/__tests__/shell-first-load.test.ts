import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * ALL-C10: every page downloads the shell first, so what opens on a tap (the search, the shortcuts, the bell's cards) is
 * fetched apart from it (lib/later.ts). This walks the shell's plain imports, as the bundler does: one plain import of any
 * of them, from anywhere the shell reaches, puts it back in every page's first download.
 */
const SRC = join(__dirname, '..', '..', '..');
const APART = ['clubhouse/shell/BellSheet.tsx', 'clubhouse/shell/BellBriefing.tsx', 'clubhouse/shell/command/GlassSearch.tsx', 'clubhouse/shell/command/ShortcutsSheet.tsx'];
const IMPORT = /^(?:import|export)\s+(?!type\b)(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;

function find(from: string, spec: string): string | null {
  const base = spec.startsWith('@/') ? join(SRC, spec.slice(2)) : spec.startsWith('.') ? join(dirname(from), spec) : null;
  if (!base) return null;
  return [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')].find((f) => existsSync(f)) ?? null;
}

function reach(entry: string): { files: Set<string>; packages: Set<string> } {
  const files = new Set<string>();
  const packages = new Set<string>();
  const next = [entry];
  while (next.length) {
    const file = next.pop()!;
    if (files.has(file)) continue;
    files.add(file);
    const code = readFileSync(file, 'utf8');
    // A server action is a call to the server in the browser's copy, so what it imports never reaches the phone.
    if (/^\s*(?:\/\*[\s\S]*?\*\/\s*)?['"]use server['"]/.test(code)) continue;
    for (const [, spec] of code.matchAll(IMPORT)) {
      const hit = find(file, spec!);
      if (hit) next.push(hit);
      else if (!spec!.startsWith('.') && !spec!.startsWith('@/')) packages.add(spec!);
    }
  }
  return { files, packages };
}

describe('what every page downloads first', () => {
  const { files, packages } = reach(join(SRC, 'clubhouse/shell/ClubhouseFrame.tsx'));

  it('reaches the bell and the search’s keys', () => {
    const names = [...files].map((f) => relative(SRC, f));
    expect(names).toContain('clubhouse/shell/Bell.tsx');
    expect(names).toContain('clubhouse/shell/command/CommandLayer.tsx');
  });

  it('holds none of the parts that open on a tap', () => {
    const names = [...files].map((f) => relative(SRC, f));
    expect(APART.filter((f) => !existsSync(join(SRC, f)))).toEqual([]);
    expect(APART.filter((f) => names.includes(f))).toEqual([]);
    expect([...packages].filter((p) => p === 'cmdk')).toEqual([]);
  });
});
