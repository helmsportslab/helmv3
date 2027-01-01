// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));

import { RoundMoveConfirm, SeriesScopeMenu } from '../drag-popovers';

/** Calendar stage 2, Part 6 (approved design, 30 Dec 2026): a drop's questions stand by the event they are about. */
const box = (left: number, top: number, w: number, h: number) => ({ left, top, right: left + w, bottom: top + h, width: w, height: h, x: left, y: top }) as DOMRect;
function at(rect: DOMRect) {
  vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
    return this.getAttribute('data-ev-id') === 'e' ? rect : box(0, 0, 0, 0);
  });
  vi.stubGlobal('innerWidth', 1440);
  vi.stubGlobal('innerHeight', 900);
}
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const series = (onCancel = vi.fn()) => {
  render(<><i data-ev-id="e" /><SeriesScopeMenu anchorId="e" dayChanged={false} onPick={vi.fn()} onCancel={onCancel} /></>);
  return screen.getByRole('menu').style;
};

describe('a drop’s question', () => {
  it('is 300 wide, under the event and level with its left edge', () => {
    at(box(500, 200, 150, 90));
    expect(series()).toMatchObject({ width: '300px', left: '500px', top: '298px' });
  });

  it('goes above the event where there is no room under it, and never past the screen’s edge', () => {
    at(box(1300, 700, 130, 90));
    expect(series()).toMatchObject({ left: `${1440 - 300 - 8}px`, top: '512px' });
  });

  it('its safe answer says Keep it, and puts the event back', () => {
    at(box(500, 200, 150, 90));
    const keep = vi.fn();
    series(keep);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Keep it' }));
    expect(keep).toHaveBeenCalledTimes(1);
    cleanup();
    act(() => void render(<RoundMoveConfirm anchorId="e" question="Move R1?" teeSheet={false} onMove={vi.fn()} onCancel={keep} />));
    fireEvent.click(screen.getByRole('button', { name: 'Keep it' }));
    expect(keep).toHaveBeenCalledTimes(2);
  });
});

it('its rows grow with the text, so a second line never lies on the next row', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/calendar.css'), 'utf8');
  expect([...css.matchAll(/^\.ch-dd-scope \.ch-menu__item \{([^}]*)\}/gm)].at(-1)![1]).toMatch(/height: auto; min-height: 44px; padding-block: var\(--ch-space-2\);/);
  // The round's two answers stand one above the other when they no longer fit side by side.
  expect(css.match(/^\.ch-dd-scope\[role='dialog'\] > \.ch-menu__item \{([^}]*)\}/m)![1]).toMatch(/flex: 1 1 0; min-width: max-content;/);
});
