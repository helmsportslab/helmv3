// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { phonePushedTop } from '../../shell/nav';
import { PhoneBar } from '../PhoneBar';
import { SkelLine } from '../States';
import { Tile, TileLoading } from '../Tile';

/** Shared parts at 200% text and 320 px (the faults the refreshed screens found, 30 Dec 2026). */
const css = (f: string) => readFileSync(join(process.cwd(), 'src/clubhouse/styles', f), 'utf8');
/** Every block whose own selector is exactly `selector`. */
const rules = (sheet: string, selector: string) => [...css(sheet).matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => m[1]!.replace(/\/\*[\s\S]*?\*\//g, '').trim() === selector).map((m) => m[2]!);

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('sizes follow Text Size', () => {
  it.each(['.ch-score', '.ch-score--sm'])('%s: the number and its mark', (selector) => {
    const [rule] = rules('ui.css', selector);
    expect(rule).toMatch(/width: calc\(\d+ \* var\(--ch-type-k\)\)/);
    expect(rule).toMatch(/height: calc\(\d+ \* var\(--ch-type-k\)\)/);
    expect(rule).toMatch(/font(-size)?:[^;]*calc\(\d+ \* var\(--ch-type-k\)\)/);
    expect(css('ui.css')).not.toMatch(/\.ch-score--sm,\s*\.ch-nine thead th \{\s*font-size: 12px/);
  });

  it('a line in waiting: its box, its bar and a fixed width', () => {
    const { container } = render(<SkelLine line={26} bar={16} width={168} />);
    const line = container.querySelector<HTMLElement>('.ch-skel-ln')!;
    const bar = line.querySelector<HTMLElement>('.ch-skel')!;
    for (const [value, px] of [[line.style.height, 26], [bar.style.height, 16], [bar.style.width, 168]] as const) {
      expect(value).toContain(`${px} * var(--ch-type-k`);
    }
    // It stands for type, so it is a bar at any size, never the ruled block.
    expect(bar.className).toBe('ch-skel');
  });

  it('a switch folds onto a second row, except in a row made to scroll', () => {
    expect(rules('controls.css', '.ch-seg')[0]).toMatch(/flex-wrap: wrap;\s*max-width: 100%/);
    expect(rules('controls.css', '.ch-hscroll > .ch-seg')[0]).toContain('flex-wrap: nowrap');
  });

  it('a form sheet’s two keys keep their words beside the title', () => {
    expect(rules('controls.css', '.ch-fsheet-bar')[0]).toContain('grid-template-columns: minmax(max-content, 1fr) minmax(0, auto) minmax(max-content, 1fr)');
  });
});

/** A bar of `bar` px: the back key ends at `backRight` (its label drawn `label` wide from 78) and the title's words are `title` wide. */
function bar(size: { bar: number; backRight: number; label?: number; title: number; em?: number; right?: number }, props: Parameters<typeof PhoneBar>[0]) {
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(size.bar);
  vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(size.title);
  vi.stubGlobal('getComputedStyle', () => ({ fontSize: `${size.em ?? 16}px` }));
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    const [l, r] = this.matches('.ch-pbar') ? [0, size.bar] : this.matches('.ch-pbar__back') ? [52, size.backRight] : this.matches('.ch-pbar__right') ? [size.right ?? size.bar - 8, size.right ? size.bar - 8 : size.bar - 8] : [78, 78 + (size.label ?? 0)];
    return new DOMRect(l, 0, r! - l!, 44);
  });
  return render(<PhoneBar {...props} />).container;
}

describe('the phone bar at large text', () => {
  it('drops the parent’s name when the name as drawn would touch the title', () => {
    // "Home" at 200%: 89 wide, though four average letters are 70. The title starts at 168.
    const at = bar({ bar: 402, backRight: 171, label: 89, title: 65, em: 32 }, { back: { label: 'Home', onBack: () => {} }, title: 'Live' });
    expect(at.querySelector('.ch-pbar__back > span[aria-hidden="true"]')?.textContent).not.toBe('Home');
  });

  it('keeps the name where it fits', () => {
    const at = bar({ bar: 402, backRight: 126, label: 45, title: 33 }, { back: { label: 'Home', onBack: () => {} }, title: 'Live' });
    expect(at.querySelector('.ch-pbar__back > span[aria-hidden="true"]')?.textContent).toBe('Home');
    expect(at.querySelector<HTMLElement>('.ch-pbar__title')!.style.getPropertyValue('--ch-pbar-title-shift')).toBe('');
  });

  it('moves the title clear of a key that keeps its words', () => {
    const at = bar({ bar: 320, backRight: 124, title: 120 }, { back: { label: 'Cancel', chevron: false, onBack: () => {} }, title: 'Prospect' });
    const title = at.querySelector<HTMLElement>('.ch-pbar__title')!;
    const shift = parseFloat(title.style.getPropertyValue('--ch-pbar-title-shift'));
    expect(160 + shift - 60).toBeGreaterThanOrEqual(124 + 8);
  });

  it('Live loads under its own bar, with its title centred', () => {
    expect(phonePushedTop('/golf/dashboard/live', 'coach')).toEqual({ back: 'Home', title: 'Live', parent: '/golf/dashboard' });
    expect(phonePushedTop('/golf/dashboard/live', 'player')).toBeNull();
  });
});

describe('cards', () => {
  it('a list card’s first row starts right under its head, loading and loaded', () => {
    const { container } = render(<><Tile title="Reads" list /><TileLoading title="Reads" list /><Tile title="Trend" /></>);
    expect([...container.querySelectorAll('.ch-tile')].map((t) => t.classList.contains('ch-tile--list'))).toEqual([true, true, false]);
    expect(rules('tile.css', '.ch-tile--list > .ch-tile__head')[0]).toContain('margin-bottom: 0');
  });

  it('a failed page is one card for both roles, and never a second one inside it', () => {
    expect(css('ui.css')).not.toContain('.ch-empty-page__in');
    expect(css('shell.css')).toMatch(/\.ch-empty-page:not\(\.ch-notyet \*, \.ch-surface \*, \.ch-sheet \*, \.ch-tile \*, \.ch-modal \*, main\[data-ch='practice'\] \*, \.ch-ask-state \*\) \{\s*border-radius: var\(--ch-radius-card\)/);
  });

  it('a section inside a card adds no outline of its own in forced colours', () => {
    expect(rules('base.css', '.ch-tile .ch-hg-sec')[0]).toContain('outline: none');
  });
});

describe('a card head whose words wrap (31 Dec 2026)', () => {
  it('keeps the card’s own distance from the top edge; a head with an action keeps its size', () => {
    const [rule] = rules('tile.css', '.ch-tile__head:not(:has(.ch-tile__act))');
    expect(rule).toMatch(/padding-block: var\(--ch-space-3\)/);
  });
});

describe('menu rows (31 Dec 2026)', () => {
  it('grow with their words, except in shot entry, which keeps its fixed rows', () => {
    expect(rules('controls.css', '.ch-menu__item')[0]).toMatch(/height: auto;\s*min-height: 34px;/);
    expect(rules('controls.css', ':where(.ch-root[data-ch-entry]) .ch-menu__item').map((r) => r.trim())).toEqual(['height: 34px;', 'height: 44px;']);
  });
});

describe('shot entry’s names, labels and row figures (31 Dec 2026)', () => {
  it.each([['subhead', 15], ['detail', 14]])('--ch-type-%s stops at Text Size’s capped step wherever shot entry can read it', (role, px) => {
    // Growing these further on other pages is a look change shot entry stays out of: scope it with .ch-root:not([data-ch-entry]).
    const blocks = [...css('tokens.css').replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => !m[1]!.includes(':not([data-ch-entry])'));
    const values = blocks.flatMap((m) => [...m[2]!.matchAll(new RegExp(`--ch-type-${role}:\\s*([^;]+);`, 'g'))].map((v) => v[1]!));
    // The base step, and the two heavier ones (a 1x screen, bold text).
    expect(values).toHaveLength(3);
    for (const value of values) expect(value).toMatch(new RegExp(`^\\d{3} calc\\(${px} \\* var\\(--ch-type-k\\)\\)/calc\\(20 \\* var\\(--ch-type-k\\)\\) `));
  });
});
