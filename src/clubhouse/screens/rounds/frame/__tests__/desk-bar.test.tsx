// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DeskBar, useDeskKeys } from '../DeskBar';

let phone = false;
beforeEach(() => {
  phone = false;
  vi.spyOn(window, 'matchMedia').mockImplementation((q: string) => ({ matches: phone && /max-width: 820px/.test(q), media: q, addEventListener: () => {}, removeEventListener: () => {} }) as unknown as MediaQueryList);
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((f) => (f(0), 0));
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

let foot = 300;
function Bar() {
  const head = useRef<HTMLElement>(null);
  return (
    <div className="ch-root">
      <div id="ch-canvas">
        <div className="ch-topbar" />
        <header ref={(el) => {
          head.current = el;
          if (el) el.getBoundingClientRect = () => ({ bottom: foot, left: 0, right: 0 }) as DOMRect;
        }}><button>Print</button></header>
        <DeskBar head={head} title="Finley GC" sub="Oct 14" figure="74" action={<button>Share card</button>} />
      </div>
    </div>
  );
}

describe('DeskBar', () => {
  it('is out of reach until the masthead’s foot passes 140px, and again on the way back', () => {
    foot = 300;
    render(<Bar />);
    const bar = document.querySelector('.ch-topbar .ch-rf-desk')!;
    const scroll = (to: number) => {
      foot = to;
      act(() => void document.getElementById('ch-canvas')!.dispatchEvent(new Event('scroll')));
    };
    expect(bar.hasAttribute('inert')).toBe(true);
    expect(bar.getAttribute('aria-hidden')).toBe('true');
    expect(screen.queryByRole('button', { name: 'Share card' })).toBeNull();
    scroll(139);
    expect(bar.hasAttribute('inert')).toBe(false);
    expect(screen.getByRole('button', { name: 'Share card' })).toBeTruthy();
    scroll(140);
    expect(bar.hasAttribute('inert')).toBe(true);
  });
  it('hands the focus to the masthead’s first control when it leaves with it', () => {
    foot = 100;
    render(<Bar />);
    screen.getByRole('button', { name: 'Share card' }).focus();
    foot = 300;
    act(() => void document.getElementById('ch-canvas')!.dispatchEvent(new Event('scroll')));
    expect(document.activeElement?.textContent).toBe('Print');
  });
  it('does not exist on the phone layout', () => {
    phone = true;
    render(<Bar />);
    expect(document.querySelector('.ch-rf-desk')).toBeNull();
  });
});

const picked = vi.fn();
function Page({ start = 7 as number | null, menu = false, dialog = false }) {
  const root = useRef<HTMLDivElement>(null);
  const [hole, setHole] = useState(start);
  useDeskKeys({ root, holes: 9, chosen: hole, onHole: (n) => (picked(n), setHole(n)) });
  return (
    <div ref={root}>
      <section data-rf-card="">
        <button data-rf-row="">One</button>
        <div inert><button data-rf-row="">Folded</button></div>
        <div data-rf-row=""><a href="/two">Two</a></div>
      </section>
      <section data-rf-card=""><button data-rf-row="">Other card</button></section>
      {Array.from({ length: 9 }, (_, i) => <button key={i} data-rf-hole={i + 1}>Hole {i + 1}</button>)}
      <input aria-label="Search" />
      <div role="radiogroup"><button role="radio" aria-checked>To par</button></div>
      {menu && <div role="menu" tabIndex={-1} onKeyDown={(e) => { menuKey(e.key); e.preventDefault(); }} />}
      {dialog && <div role="dialog" />}
    </div>
  );
}
const menuKey = vi.fn();
const press = (el: Element, key: string, more = {}) => fireEvent.keyDown(el, { key, ...more });

describe('useDeskKeys', () => {
  beforeEach(() => {
    picked.mockClear();
    menuKey.mockClear();
  });
  it('up and down move between the rows of one card, past anything inert', () => {
    render(<Page />);
    const one = screen.getByText('One');
    one.focus();
    press(one, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Two');
    press(document.activeElement!, 'ArrowDown');
    expect(document.activeElement?.textContent).toBe('Two');
    press(document.activeElement!, 'ArrowUp');
    expect(document.activeElement).toBe(one);
  });
  it('left and right change the hole, take the focus along, and stop at the first and the last', () => {
    render(<Page />);
    const seven = screen.getByText('Hole 7');
    seven.focus();
    press(seven, 'ArrowRight');
    expect(document.activeElement?.textContent).toBe('Hole 8');
    press(document.activeElement!, 'ArrowRight');
    press(document.activeElement!, 'ArrowRight');
    expect(picked.mock.calls.flat()).toEqual([8, 9]);
    expect(document.activeElement?.textContent).toBe('Hole 9');
    cleanup();
    picked.mockClear();
    render(<Page start={1} />);
    press(document.body, 'ArrowLeft');
    expect(picked).not.toHaveBeenCalled();
  });
  it('leaves typing, a set of options, a modifier and an answered key alone', () => {
    render(<Page />);
    press(screen.getByLabelText('Search'), 'ArrowRight');
    press(screen.getByRole('radio'), 'ArrowRight');
    for (const mod of ['metaKey', 'ctrlKey', 'altKey', 'shiftKey']) press(document.body, 'ArrowRight', { [mod]: true });
    const answered = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    answered.preventDefault();
    document.body.dispatchEvent(answered);
    expect(picked).not.toHaveBeenCalled();
  });
  it('gives an open menu Escape and the arrows, and a pop-up everything', () => {
    render(<Page menu />);
    press(document.body, 'ArrowDown');
    press(document.body, 'Escape');
    press(document.body, 'ArrowRight');
    expect(menuKey.mock.calls.flat()).toEqual(['ArrowDown', 'Escape']);
    expect(picked).not.toHaveBeenCalled();
    cleanup();
    render(<Page dialog />);
    press(document.body, 'ArrowRight');
    expect(picked).not.toHaveBeenCalled();
  });
  it('is not stopped by the closed panels the shell keeps in the page', () => {
    render(<><div inert aria-hidden="true"><div role="dialog" /><div role="menu" /></div><dialog role="alertdialog" /><div role="dialog" hidden /><Page /></>);
    press(document.body, 'ArrowRight');
    expect(picked).toHaveBeenCalledWith(8);
  });
  it('does nothing on the phone layout', () => {
    phone = true;
    render(<Page />);
    press(document.body, 'ArrowRight');
    expect(picked).not.toHaveBeenCalled();
  });
});
