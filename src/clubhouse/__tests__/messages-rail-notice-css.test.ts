import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Item 51: the desktop list's "didn't load" notice sat flush against both edges of the list, whose rows keep 16px.
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/messages-inbox.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ sels: m[1]!.split(',').map((s) => s.trim()), body: m[2]! }));

describe('a notice in the desktop list keeps the list’s margin', () => {
  it.each([
    '[data-ch-ms-v2] .ch-inb--rail .ch-ms-rail__notice',
    // Announcements (CH-7206) and message search (CH-7203) say their own failure inside a section of the same list.
    '[data-ch-ms-v2] .ch-inb--rail .ch-ms-sec > .ch-notice',
  ])('%s has 16px at each side', (selector) => {
    const rule = rules.find((r) => r.sels.includes(selector));
    expect(rule?.body).toMatch(/margin-inline:\s*var\(--ch-space-4\);/);
  });
});
