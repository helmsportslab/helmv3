/**
 * The new chat's home puts the question first (owner's picks, 12 Nov 2026 and RD-010): the helm, the greeting, the box on a
 * desk and one quiet line. The questions to start with rise when the box is tapped (ask-a-home.test.tsx).
 *
 * jsdom has no layout, so the box's place above the fold is held by the rules that make it: nothing but the helm and the
 * greeting comes before it.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));

import type { ChAskData } from '../../../../data/coachhelm-chat-shape';
import { PREVIEW_ASK_DATA, PREVIEW_ASK_PLAYER_SUGGESTIONS } from '../../../../preview/fixtures-ask';
import { AskSkeleton } from '../AskSkeleton';
import { AskHomeA } from '../HomeA';

afterEach(cleanup);

const BOX = <div className="ch-ask-cmp is-hero" data-testid="box" />;
const COACH: ChAskData = { ...PREVIEW_ASK_DATA, firstName: 'Maya' };
const PLAYER: ChAskData = {
  ...PREVIEW_ASK_DATA,
  role: 'player',
  firstName: 'Jonah',
  suggestions: PREVIEW_ASK_PLAYER_SUGGESTIONS,
  allowance: 'plenty',
};
const FOCUS = [
  { text: 'Approach from 125 to 150, set by Coach Reyes', ask: 'How is my approach from 125 to 150 doing?' },
  { text: 'Putting gained strokes at Hilltop', ask: 'How did my putting go at Hilltop?' },
];

/** The home's own parts, in the order the page draws (and a keyboard reaches) them. */
// The closed sheet's <dialog> draws nothing until the line opens it, so it is not a part of the page.
const parts = (home: Element) => [...home.children].filter((el) => el.tagName !== 'DIALOG').map((el) => (el.matches('.ch-aka-home__hi') ? 'greeting' : el.matches('.ch-aka-home__box') ? 'box' : el.matches('.ch-aka-line') ? 'line' : el.className));
const home = () => document.querySelector('.ch-aka-home')!;

describe('the desk: the question first', () => {
  it('a coach and a player: the greeting, then the box, then the one line', () => {
    render(<AskHomeA data={COACH} heroComposer={BOX} onAsk={() => undefined} />);
    expect(parts(home())).toEqual(['greeting', 'box', 'line']);
    cleanup();
    render(<AskHomeA data={{ ...PLAYER, focus: FOCUS }} heroComposer={BOX} onAsk={() => undefined} />);
    expect(parts(home())).toEqual(['greeting', 'box', 'line']);
  });
});

describe('the phone: the screen pins its own box', () => {
  it('the greeting and the one line, and no box in the page', () => {
    render(<AskHomeA data={COACH} onAsk={() => undefined} />);
    expect(parts(home())).toEqual(['greeting', 'line']);
  });
});

/** Every `selector { body }` in a sheet (top level and inside @media), comments dropped. */
const rules = (file: string) => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles', file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].flatMap(([, sels, body]) => sels!.split(',').map((sel) => ({ sel: sel.trim(), body: body! })));
};
const body = (file: string, sel: string) => {
  const hit = rules(file).filter((r) => r.sel === sel);
  expect(hit, sel).toHaveLength(1);
  return hit[0]!.body;
};
const px = (decl: string, b: string) => Number(b.match(new RegExp(`(?:^|[;\\s])${decl}:\\s*(\\d+)px`))?.[1] ?? NaN);

describe('the rules that hold the box above the fold', () => {
  it('the box’s text starts two lines tall and still grows', () => {
    const ta = body('coachhelm-ask.css', '.ch-ask-cmp.is-hero:not(.is-phone) .ch-ask-cmp__ta');
    expect(px('min-height', ta)).toBe(88);
    expect(ta).not.toMatch(/(^|[;\s])height:/);
  });

  it('the box’s own controls rest on a resting fill with no ring; the hover token is not a resting fill', () => {
    const quiet = body('coachhelm-ask.css', '.ch-ask-cmp.is-hero:not(.is-phone) .ch-ask-cmp__chip:not(.is-set)');
    expect(quiet).toMatch(/background-color:\s*var\(--ch-chip-flat-bg\)/);
    expect(quiet).toMatch(/box-shadow:\s*none/);
    expect(rules('coachhelm-ask.css').filter((r) => r.sel.includes('.is-hero') && !r.sel.includes(':hover') && /ledger-row-hover/.test(r.body))).toEqual([]);
  });

  it('the box now sits mid-page, so its picker opens down only while the composer measured room there (else `data-side="up"`)', () => {
    const down = rules('coachhelm-ask.css').filter((r) => /\.ch-ask-cmp\.is-hero:not\(\.is-phone\) \.ch-ask-pick/.test(r.sel) && /top:\s*calc\(100% \+ 8px\)/.test(r.body));
    expect(down.map((r) => r.sel)).toEqual([".ch-ask-cmp.is-hero:not(.is-phone) .ch-ask-pick:not([data-side='up'])"]);
  });
});

describe('the skeleton waits in the new home’s shape, so nothing jumps on landing', () => {
  it('a coach: the chats column, then the helm, the greeting, the box and the line', () => {
    const { container } = render(<AskSkeleton chained />);
    expect(container.querySelector('.ch-ask-body.has-panel > .ch-ask-hist')).not.toBeNull();
    // 21 Dec 2026: drawn in the loaded home's own box and look, so the phone's top bar wears it from the first frame.
    expect(container.querySelector('main')).toHaveClass('ch-ask', 'ch-ask-a');
    const desk = container.querySelector('.ch-ask-scroll.is-home > .ch-aka-home.is-desk')!;
    expect([...desk.children].map((el) => el.className.split(' ')[0])).toEqual(['ch-aka-home__hi', 'ch-aka-home__box', 'ch-ask-sk__line']);
    // The phone's: the same without the box, over the box's capsule.
    expect([...container.querySelector('.ch-ask-sk__ph')!.children].map((el) => el.className.split(' ')[0])).toEqual(['ch-aka-home', 'ch-skel']);
    expect(container.querySelector('.ch-ask-caps, .ch-ask-home')).toBeNull();
  });

  it('a player: no chats column (is-solo), as the loaded page draws it', () => {
    const { container } = render(<AskSkeleton chained player />);
    expect(container.querySelector('.ch-ask-body')!.className).toBe('ch-ask-body is-solo');
    expect(container.querySelector('.ch-ask-hist')).toBeNull();
    expect(container.querySelector('main')).toHaveClass('ch-ask-a');
    expect(container.querySelector('.ch-aka-home.is-desk')).not.toBeNull();
  });
});
