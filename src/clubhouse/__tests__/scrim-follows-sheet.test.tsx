import { act, render, screen } from '@testing-library/react';
import { shotEntry } from '../shell/nav';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { useRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * A9: a dialog's dim fades with its panel and follows a drag. Every `::backdrop` fades by `opacity: var(--ch-scrim-a)` with a
 * transition, never a keyframe a close could only jump to the end of; the sheet drag sets it from how far the sheet is out.
 */

vi.mock('../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));

import { chScrimAt, useSheetDrag } from '../lib/sheet-drag';

const STYLES = join(process.cwd(), 'src/clubhouse/styles');
/** Every `::backdrop` rule in the Clubhouse styles: its file, selector and body. */
const backdrops = readdirSync(STYLES)
  .filter((f) => f.endsWith('.css'))
  .flatMap((f) =>
    [...readFileSync(join(STYLES, f), 'utf8').matchAll(/([^{}]*::backdrop[^{}]*)\{([^{}]*)\}/g)].map((m) => ({ file: f, selector: m[1]!.trim(), body: m[2]! })),
  );

describe('the dim is driven, not a keyframe (A9)', () => {
  it('no ::backdrop rule runs an animation or a reversed one', () => {
    expect(backdrops.length).toBeGreaterThan(5);
    for (const b of backdrops) {
      expect(b.body, `${b.file} ${b.selector}`).not.toMatch(/\banimation\s*:/);
      expect(b.body, `${b.file} ${b.selector}`).not.toMatch(/reverse/);
    }
  });

  it('every ::backdrop that fades does it on var(--ch-scrim-a)', () => {
    const fading = backdrops.filter((b) => /transition\s*:/.test(b.body) && !b.selector.includes('*::backdrop'));
    // Named, not counted: Settings' and Recruiting's sheets share one rule since CONS-23 (ui/FormSheet.tsx).
    const named = new Set(fading.flatMap((b) => b.selector.match(/\.ch-[\w-]+(?=::backdrop)/g) ?? []));
    for (const d of ['.ch-modal', '.ch-fsheet-dlg', '.ch-fsheet-act', '.ch-peek']) expect(named.has(d), d).toBe(true);
    // Five since the retired Ask sheet's dialog and its dim were deleted (OVL-19).
    expect(fading.length).toBeGreaterThanOrEqual(5);
    for (const b of fading) expect(b.body, `${b.file} ${b.selector}`).toMatch(/opacity:\s*var\(--ch-scrim-a/);
  });

  it('each dialog with a dim has its fade (the dark and phone overrides only change its colour)', () => {
    const dims = new Set(backdrops.filter((b) => /background:\s*(?!\s|transparent)/.test(b.body)).flatMap((b) => b.selector.match(/\.ch-[\w-]+(?=::backdrop)/g) ?? []));
    const fades = new Set(backdrops.filter((b) => /var\(--ch-scrim-a/.test(b.body)).flatMap((b) => b.selector.match(/\.ch-[\w-]+(?=::backdrop)/g) ?? []));
    for (const d of dims) expect(fades.has(d), d).toBe(true);
  });
});

function pointer(type: string, y: number, time: number) {
  const e = new MouseEvent(type, { bubbles: true, cancelable: true, clientX: 0, clientY: y, button: 0 });
  Object.defineProperties(e, { pointerId: { value: 1 }, timeStamp: { value: time }, isPrimary: { value: true } });
  return e;
}

function Sheet() {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useSheetDrag(ref, () => {});
  return (
    <dialog data-testid="dialog" open>
      <div ref={ref} data-testid="sheet">
        <header data-testid="head" onPointerDown={drag.onPointerDown} />
      </div>
    </dialog>
  );
}

afterEach(() => vi.useRealTimers());

describe('the dim follows the drag (A9)', () => {
  it('a 400px sheet dragged 100px down leaves the dim at 0.75, at once; let go, it goes back to full with the panel', () => {
    expect(chScrimAt(100, 400)).toBe(0.75);
    expect(chScrimAt(-30, 400)).toBe(1);
    expect(chScrimAt(500, 400)).toBe(0);
    vi.useFakeTimers();
    render(<Sheet />);
    const sheet = screen.getByTestId('sheet');
    Object.defineProperty(sheet, 'offsetHeight', { value: 400, configurable: true });
    const dialog = screen.getByTestId('dialog');
    act(() => {
      screen.getByTestId('head').dispatchEvent(pointer('pointerdown', 100, 1000));
      window.dispatchEvent(pointer('pointermove', 200, 1100));
    });
    expect(dialog.style.getPropertyValue('--ch-scrim-a')).toBe('0.75');
    expect(dialog.style.getPropertyValue('--ch-scrim-dur')).toBe('0ms');
    act(() => {
      window.dispatchEvent(pointer('pointermove', 140, 1400));
      window.dispatchEvent(pointer('pointerup', 140, 1500));
    });
    expect(dialog.style.getPropertyValue('--ch-scrim-a')).toBe('1');
    expect(dialog.style.getPropertyValue('--ch-scrim-dur')).not.toBe('0ms');
  });
});

describe('pop-ups blur the page behind (Nick, 22 Dec 2026)', () => {
  const css = readFileSync(join(STYLES, 'controls.css'), 'utf8');
  const blurred = [...css.matchAll(/([^{}]*::backdrop[^{}]*)\{([^{}]*)\}/g)].filter((m) => /backdrop-filter:\s*var\(--ch-glass-filter\)/.test(m[2]!)).map((m) => m[1]!);

  it('phone sheets, dialogs, the hold-to-preview and a dialog opened over another, none of them behind a media query for a wide screen', () => {
    expect(blurred).toHaveLength(1);
    for (const d of ['.ch-modal:not(', '.ch-fsheet-dlg', '.ch-fsheet-act', '.ch-peek']) expect(blurred[0]).toContain(d);
    expect(blurred[0]).not.toContain('.ch-modal--over');
  });

  it('over another sheet the blur is at full strength and the tint halves', () => {
    // 0.5 unless the dialog says otherwise: a browser whose ::backdrop inherits no custom properties keeps the half.
    expect(css).toMatch(/\.ch-modal\.ch-modal--over::backdrop \{\s*opacity: calc\(var\(--ch-scrim-a, 1\) \* var\(--ch-over-a, 0\.5\)\);/);
    expect(css).toMatch(/\.ch-modal\.ch-modal--over \{\s*--ch-over-a: 1;\s*--ch-scrim: var\(--ch-scrim-over\);\s*--ch-scrim-deep: var\(--ch-scrim-over\);/);
  });

  it('no gray over the blurred page ("just the screen and then blur behind it"): the tint is clear, the panel takes the firmer edge', () => {
    const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map((m) => ({ on: m[1]!, does: m[2]! }));
    const clear = rules.filter((r) => /--ch-scrim: transparent;\s*--ch-scrim-deep: transparent;\s*--ch-scrim-msg: transparent;/.test(r.does));
    expect(clear).toHaveLength(1);
    for (const d of ['.ch-modal:not(', '.ch-fsheet-dlg', '.ch-fsheet-act', '.ch-peek', '.ch-ask-drawer', '.ch-qcs', '.ch-bf-x', '.ch-mso-lift', '.ch-sl-ws', '.ch-cpv-full']) expect(clear[0]!.on).toContain(d);
    expect(rules.filter((r) => /--ch-elevation-overlay: var\(--ch-elevation-popup\)/.test(r.does))).toHaveLength(1);
    // Nothing is blurred under Reduce Transparency or forced colors, so the solid tint comes back.
    expect(clear[0]!.on).toContain('html:not([data-reduce-transparency])');
    expect(css).toMatch(/@media \(forced-colors: active\), \(prefers-reduced-transparency: reduce\) \{[^@]*--ch-scrim: revert;\s*--ch-scrim-deep: revert;\s*--ch-scrim-msg: revert;/);
  });

  it('shot entry keeps its tint: every rule of the clear tint leaves out a frame marked data-ch-entry', () => {
    const marked = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => /--ch-scrim: (transparent|revert);\s*--ch-scrim-deep|--ch-elevation-popup/.test(m[2]!) && !m[1]!.includes('.ch-modal--over')).map((m) => m[1]!);
    expect(marked).toHaveLength(4);
    for (const on of marked) expect(on).toContain('.ch-root:not([data-ch-entry])');
    for (const path of ['new', 'recover', 'continue/0b1c', 'continue/0b1c/']) expect(shotEntry(`/golf/dashboard/rounds/${path}`)).toBe(true);
    for (const path of ['/golf/dashboard/rounds', '/golf/dashboard/rounds/0b1c', '/golf/dashboard/rounds/course/new', '/golf/dashboard']) expect(shotEntry(path)).toBe(false);
  });
});
