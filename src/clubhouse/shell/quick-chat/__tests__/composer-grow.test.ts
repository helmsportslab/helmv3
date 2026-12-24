// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ROOT } from '../../../__tests__/_scan';
import { COMPOSER_MAX_LINES, fieldHeight, growField } from '../composer-grow';

/**
 * RD-006 I-10 (A-11): the field grows with its words to five lines, eased on the keyboard's beat; the sixth line scrolls inside it.
 * jsdom has no layout, so the field's metrics are stood in: 24 px lines, 8 px of padding above and below.
 */
const LINE = 24;
const PAD = 16;

// The motion tokens are defined on `[data-ui='clubhouse']`, not on <html>, as in the real shell: the field must read them from there.
let clubhouse: HTMLElement;

function field(lines: number) {
  const el = document.createElement('textarea');
  clubhouse.appendChild(el);
  Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => lines * LINE + PAD });
  Object.defineProperty(el, 'clientHeight', { configurable: true, get: () => parseFloat(el.style.height) || LINE + PAD });
  return el;
}

beforeEach(() => {
  clubhouse = document.createElement('div');
  clubhouse.setAttribute('data-ui', 'clubhouse');
  clubhouse.style.setProperty('--ch-dur-keyboard-ios', '250ms');
  clubhouse.style.setProperty('--ch-ease-keyboard', 'cubic-bezier(0.2, 0, 0, 1)');
  document.body.appendChild(clubhouse);
  const real = window.getComputedStyle.bind(window);
  vi.spyOn(window, 'getComputedStyle').mockImplementation(((el: Element, pseudo?: string | null) => {
    const cs = real(el, pseudo);
    if (!(el instanceof HTMLTextAreaElement)) return cs;
    return new Proxy(cs, {
      get(target, key) {
        const own: Record<string, string> = { lineHeight: `${LINE}px`, paddingTop: '8px', paddingBottom: '8px', borderTopWidth: '0px', borderBottomWidth: '0px', boxSizing: 'border-box' };
        return typeof key === 'string' && key in own ? own[key] : Reflect.get(target, key);
      },
    });
  }) as never);
});
afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('composer growth', () => {
  it('is one line high for no words, and grows a line at a time', () => {
    expect(fieldHeight(field(1))).toBe(LINE + PAD);
    expect(fieldHeight(field(3))).toBe(3 * LINE + PAD);
  });

  it('stops at five lines; the sixth scrolls inside the field', () => {
    expect(COMPOSER_MAX_LINES).toBe(5);
    const el = field(9);
    growField(el, true);
    expect(el.style.height).toBe(`${5 * LINE + PAD}px`);
    expect(el.style.overflowY).toBe('auto');
    const short = field(2);
    growField(short, true);
    expect(short.style.overflowY).toBe('hidden');
  });

  it('eases a change of height on the keyboard token, as a Web Animation from the old height to the new', () => {
    const el = field(1);
    const animate = vi.fn();
    (el as unknown as { animate: typeof animate }).animate = animate;
    growField(el, false);
    expect(animate).not.toHaveBeenCalled();
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 3 * LINE + PAD });
    growField(el, false);
    expect(animate).toHaveBeenCalledWith([{ height: `${LINE + PAD}px` }, { height: `${3 * LINE + PAD}px` }], { duration: 250, easing: 'cubic-bezier(0.2, 0, 0, 1)' });
  });

  it('says when it holds more than a line, for its box’s corners, and stops saying so', () => {
    const el = field(1);
    growField(el, true);
    expect(el.hasAttribute('data-tall')).toBe(false);
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 2 * LINE + PAD });
    growField(el, true);
    expect(el.hasAttribute('data-tall')).toBe(true);
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => LINE + PAD });
    growField(el, true);
    expect(el.hasAttribute('data-tall')).toBe(false);
  });

  it('measures the words and not the ease under way: a key pressed while it shrinks leaves it at one line, from where it was drawn', () => {
    const el = field(3);
    growField(el, false);
    // The words are down to one line, and the ease from three has it drawn at 60 px: until that ends, it is what the browser measures.
    let easing = true;
    Object.defineProperty(el, 'offsetHeight', { configurable: true, get: () => 60 });
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => (easing ? 60 : LINE + PAD) });
    (el as unknown as { getAnimations: () => Array<{ cancel: () => void }> }).getAnimations = () => (easing ? [{ cancel: () => { easing = false; } }] : []);
    const animate = vi.fn();
    (el as unknown as { animate: typeof animate }).animate = animate;
    growField(el, false);
    expect(el.style.height).toBe(`${LINE + PAD}px`);
    expect(el.hasAttribute('data-tall')).toBe(false);
    expect(animate.mock.calls[0]![0]).toEqual([{ height: '60px' }, { height: `${LINE + PAD}px` }]);
  });

  it('jumps to place under Reduce Motion and with Animations off', () => {
    const el = field(1);
    const animate = vi.fn();
    (el as unknown as { animate: typeof animate }).animate = animate;
    growField(el, true);
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 4 * LINE + PAD });
    growField(el, true);
    expect(animate).not.toHaveBeenCalled();
    expect(el.style.height).toBe(`${4 * LINE + PAD}px`);
    clubhouse.style.setProperty('--ch-dur-keyboard-ios', '0ms');
    Object.defineProperty(el, 'scrollHeight', { configurable: true, get: () => 2 * LINE + PAD });
    growField(el, false);
    expect(animate).not.toHaveBeenCalled();
  });
});

describe('the composer’s type', () => {
  const css = readFileSync(join(ROOT, 'styles/quick-chat.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  it('is option A’s body type, which scales with Text Size and is never under 16 px', () => {
    const tokens = readFileSync(join(ROOT, 'styles/tokens.css'), 'utf8');
    expect(tokens).toMatch(/--ch-type-ask-body: 400 calc\(17 \* var\(--ch-type-k-read\)\)/);
    // coachhelm-ask-a.css is the only reader of option A's tokens, so the sheet's field takes it there.
    expect(readFileSync(join(ROOT, 'styles/coachhelm-ask-a.css'), 'utf8')).toMatch(/\.ch-ask\.ch-ask-a\.qc \.cmp__t \{\s*font: var\(--ch-type-ask-body\)/);
  });
  it('is a capsule at one line; taller, it has a corner and its keys stay at the foot', () => {
    expect(css).toMatch(/\.qc \.cmp \{[^}]*border-radius: var\(--ch-radius-full\)/);
    expect(css).toMatch(/\.qc \.cmp:has\(\.cmp__t\[data-tall\]\) \{ align-items: flex-end; border-radius: var\(--ch-radius-xl\); \}/);
  });
  it('has a 56 high field and a plain 44 by 44 plus', () => {
    expect(css).toMatch(/\.qc \.cmp \{[^}]*min-height: 56px/);
    expect(css).toMatch(/\.qc \.cmp__plus \{[^}]*width: 44px; height: 44px/);
  });
});
