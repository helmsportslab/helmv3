import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/live.css'), 'utf8');

/** NA-9: figures and scorecards stop growing at XXL, so nine holes and their total still fit a phone. */
describe('Live at the Larger Accessibility Sizes', () => {
  const rule = /:is\(([^)]*)\) \{\s*--ch-type-footnote: [^;]*13 \* var\(--ch-type-k\)\)[^;]*;\s*--ch-type-caption: [^;]*12 \* var\(--ch-type-k\)\)/.exec(css);
  it.each(['.ch-lv-lane', '.ch-lv-ribbon', '.ch-lv-scgrid', '.ch-lv-figure', '.ch-lv-chip', '.ch-lv-tools', '.ch-lv-card__head'])('%s keeps the capped steps', (sel) => {
    expect(rule?.[1]?.split(', ')).toContain(sel);
  });
});

it('the panel’s change of view stays a fade under Reduce Motion', () => {
  expect(/\.ch-lv-panel__round \{([^}]*)\}/.exec(css)?.[1]).toContain('--ch-rm-animation: var(--ch-dur-fade)');
});

it('on a page, Live’s small lines are as large as every other page’s', () => {
  const ui = readFileSync(join(process.cwd(), 'src/clubhouse/styles/ui.css'), 'utf8');
  const page = /Small lines are 14px at least[^{]*\{([^}]*)\}/.exec(ui)?.[1] ?? '';
  const live = /main :is\(\.ch-lv-lane[^{]*\{([^}]*)\}/.exec(css)?.[1] ?? '';
  // The same sizes, on the capped scale.
  const read = (block: string, role: string) => new RegExp(`--ch-type-${role}: ([^;]+);`).exec(block)?.[1]?.replaceAll('--ch-type-k-read', '--ch-type-k').replaceAll(' / ', '/');
  for (const role of ['footnote', 'caption']) {
    expect(read(live, role)).toBeTruthy();
    expect(read(live, role)).toBe(read(page, role));
  }
});

describe('the "Live now" card on a phone', () => {
  it('a card up to 479 wide puts the marks under the words and "thru" under the figure', () => {
    const at = /@container chlv \(max-width: (\d+)px\) \{\s*\.ch-lv-lane\[data-density='compact'\] \{[^}]*\}\s*\.ch-lv-lane\[data-density='compact'\] \.ch-lv-hit \{([^}]*)\}/.exec(css);
    // 440 is the widest iPhone, 408 the card on it.
    expect(Number(at?.[1])).toBeGreaterThanOrEqual(408);
    expect(at?.[2]?.replace(/\s+/g, ' ')).toContain("'disc id par' 'disc beads thru'");
  });
  it('one line on a wide card: the portrait, the figure and "thru" grow with the text', () => {
    const row = /\n\.ch-lv-hit \{([^}]*)\}/.exec(css)?.[1];
    expect(row).toContain('var(--ch-lv-disc) minmax(0, 1fr) auto minmax(44px, max-content) minmax(52px, max-content)');
    expect(/\n\.ch-lv-disc \{([^}]*)\}/.exec(css)?.[1]).toContain('width: var(--ch-lv-disc)');
  });
  it('no line of a lane, or of the card’s head, is cut', () => {
    expect(/\.ch-lv-lane :is\(\.ch-lv-name, \.ch-lv-sub\) \{([^}]*)\}/.exec(css)?.[1]).toContain('white-space: normal');
    expect(/\.ch-lv-card__head \.ch-lv-sub \{([^}]*)\}/.exec(css)?.[1]).toContain('white-space: normal');
  });
});
