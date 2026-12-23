/**
 * Q2, direction A (owner's pick, 12 Nov 2026): on a desk the new chat's home puts the question first. Nick on the old home:
 * "Cramped, basic, not airy or premium"; on the box: "I hate the chat box so much". The greeting and a larger box are the
 * page's middle, above the fold at 1440x900 and 1920x990 with the chats panel open or closed; the starters are chips under
 * the box; what moved since Monday (a player's focus and meter) is a quiet list at the foot. The phone keeps its own home.
 *
 * jsdom has no layout, so the fold is held by the rules that make it: nothing but the ball, the greeting and its line comes
 * before the box, the free height is shared by auto margins above the greeting and above the foot (so on a short window the
 * box rises to sit under the greeting), and the 44 targets. The WebKit measurements, chats panel open and closed, are in
 * docs/clubhouse/pages/P013-coachhelm/changes/2026-11-12-ask-home-question-first.md.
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
const parts = (home: Element) =>
  [...home.children].map((el) => (el.matches('.ch-aka-home__hi') ? 'greeting' : el.matches('.ch-ask-cmp') ? 'box' : el.matches('.ch-aka-starters') ? 'starters' : el.matches('.is-focus') ? 'focus' : el.matches('.ch-aka-cards') ? 'findings' : el.matches('.ch-ak-meter') ? 'meter' : el.matches('.ch-aka-home__cover') ? 'coverage' : el.className));
const home = () => document.querySelector('.ch-aka-home')!;

describe('the desk: the question first', () => {
  it('a coach: the greeting, then the box, then what changed, then the starters', () => {
    render(<AskHomeA data={COACH} heroComposer={BOX} onAsk={() => undefined} />);
    expect(parts(home()).filter((p) => p !== 'coverage')).toEqual(['greeting', 'box', 'findings', 'starters']);
  });

  it('a player: the greeting, the box, their focus, their meter, then the starters', () => {
    render(<AskHomeA data={{ ...PLAYER, focus: FOCUS }} heroComposer={BOX} onAsk={() => undefined} />);
    expect(parts(home())).toEqual(['greeting', 'box', 'focus', 'meter', 'starters']);
  });

  it('a starter is a chip with the question alone: no arrow', () => {
    render(<AskHomeA data={COACH} heroComposer={BOX} onAsk={() => undefined} />);
    const chips = [...home().querySelectorAll('.ch-aka-starters button')];
    expect(chips.length).toBeGreaterThan(0);
    for (const c of chips) expect(c.querySelector('svg')).toBeNull();
  });
});

describe('the phone: the screen pins its own box', () => {
  it('a coach: what changed, then the starters with their arrow, and no box in the page', () => {
    render(<AskHomeA data={COACH} onAsk={() => undefined} />);
    expect(parts(home()).filter((p) => p !== 'coverage')).toEqual(['greeting', 'findings', 'starters']);
    expect(home().querySelector('.ch-aka-starters button svg')).not.toBeNull();
  });

  it('a player: focus, meter, then the starters', () => {
    render(<AskHomeA data={{ ...PLAYER, focus: FOCUS }} onAsk={() => undefined} />);
    expect(parts(home())).toEqual(['greeting', 'focus', 'meter', 'starters']);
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
  it('a coach: the chats column, then the home that leads with what changed: greeting, box, three cards, four 44 chips', () => {
    const { container } = render(<AskSkeleton chained />);
    expect(container.querySelector('.ch-ask-body.has-panel > .ch-ask-hist')).not.toBeNull();
    // 21 Dec 2026: drawn in the loaded home's own box and look, with each group's heading over it, so the phone's top bar is paper from
    // the first frame and the blocks stand where the home puts them. The safety line comes with the page, at the end of its home.
    expect(container.querySelector('main')).toHaveClass('ch-ask', 'ch-ask-a');
    const home = container.querySelector('.ch-ask-scroll.is-home > .ch-aka-home.is-desk')!;
    expect([...home.children].map((el) => el.className.split(' ')[0])).toEqual(['ch-ask-sk__lead', 'ch-skel', 'ch-ask-sk__group', 'ch-ask-sk__pills']);
    const box = home.children[1] as HTMLElement;
    expect(box.style.height).toBe('170px');
    const chips = [...home.querySelectorAll<HTMLElement>('.ch-ask-sk__pills > .ch-skel')];
    expect(chips).toHaveLength(4);
    for (const c of chips) expect(c.style.height).toBe('44px');
    expect(home.querySelectorAll('.ch-ask-sk__cards > .ch-skel')).toHaveLength(3);
    // The phone's shape leads the same way: the greeting's line, then one card, then the question rows.
    expect([...container.querySelector('.ch-ask-sk__ph')!.children].map((el) => el.className.split(' ')[0])).toEqual(['ch-ask-sk__lead', 'ch-ask-sk__group', 'ch-ask-sk__phrows', 'ch-skel']);
    expect(container.querySelector('.ch-ask-caps, .ch-ask-home')).toBeNull();
  });

  it('a player: no chats column (is-solo), as the loaded page draws it', () => {
    const { container } = render(<AskSkeleton chained player />);
    expect(container.querySelector('.ch-ask-body')!.className).toBe('ch-ask-body is-solo');
    expect(container.querySelector('.ch-ask-hist')).toBeNull();
    // 21 Dec 2026: the player's home wears the coach's look, so the wait does too: the line that says who reads it, their two focus
    // lines (they were a list at the foot, `.foot > .pulse`) and the one question a player is offered.
    expect(container.querySelector('main')).toHaveClass('ch-ask-a');
    const home = container.querySelector('.ch-aka-home.is-desk')!;
    expect([...home.children].map((el) => el.className.split(' ')[0])).toEqual(['ch-ask-sk__group', 'ch-skel', 'ch-ask-sk__group', 'ch-skel', 'ch-ask-sk__pills']);
    expect(home.querySelectorAll('.ch-ask-sk__cards > .ch-skel')).toHaveLength(2);
    expect(home.querySelectorAll('.ch-ask-sk__pills > .ch-skel')).toHaveLength(1);
  });
});
