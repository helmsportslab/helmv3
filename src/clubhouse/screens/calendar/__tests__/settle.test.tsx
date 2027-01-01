import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Settle } from '../settle';

/** jsdom has no layout: each part is 20 tall at its own index, and `animate` keeps what it was asked for. */
type Ran = { el: Element; frames: Keyframe[]; id?: string; composite?: string; cancel: () => void };
let ran: Ran[] = [];
const row = (el: Element) => [...(el.parentElement?.children ?? [])].filter((c) => !(c as HTMLElement).hidden).indexOf(el);
beforeEach(() => {
  ran = [];
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    return new DOMRect(0, this.classList.contains('part') ? row(this) * 20 : 0, 100, 20);
  });
  HTMLElement.prototype.animate = function (this: HTMLElement, frames: Keyframe[], o: KeyframeAnimationOptions) {
    const a: Ran = { el: this, frames, id: o.id, composite: o.composite, cancel: () => (ran = ran.filter((x) => x !== a)) };
    ran.push(a);
    return a as unknown as Animation;
  } as never;
  HTMLElement.prototype.getAnimations = function (this: HTMLElement) {
    return ran.filter((a) => a.el === this) as unknown as Animation[];
  };
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
  delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
  document.documentElement.removeAttribute('data-motion');
});

function Form() {
  const [days, setDays] = useState(false);
  const [typed, setTyped] = useState('');
  return (
    <div>
      <input aria-label="Name" className="part" value={typed} onChange={(e) => setTyped(e.target.value)} />
      {(days || typed === 'x') && <p className="part">Days</p>}
      <button type="button" className="part" onClick={() => setDays(!days)}>
        Weekly
      </button>
      <Settle on={String(days)} of=".part" />
    </div>
  );
}
const press = () => fireEvent.click(screen.getByRole('button'));

describe('Settle', () => {
  it('glides what moved from where it stood, and fades in what is new', () => {
    render(<Form />);
    expect(ran).toEqual([]);
    press();
    const key = ran.find((a) => a.el === screen.getByRole('button'))!;
    expect(key.frames[0]!.transform).toBe('translate(0px, -20px)');
    // On top of a part's own transform, never instead of it.
    expect(key.composite).toBe('add');
    expect(ran.find((a) => a.el === screen.getByText('Days'))!.frames).toEqual([{ opacity: 0 }, { opacity: 1 }]);
    expect(ran).toHaveLength(2);
  });

  it('starts a second press again rather than stacking on the first', () => {
    render(<Form />);
    press();
    press();
    expect(ran.filter((a) => a.el === screen.getByRole('button'))).toHaveLength(1);
  });

  it('moves nothing for anything but the press it was given', () => {
    render(<Form />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'x' } });
    expect(screen.getByText('Days')).toBeTruthy();
    expect(ran).toEqual([]);
  });

  it('only fades under Reduce Motion, and does nothing with Animations off', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(<Form />);
    press();
    expect(ran.map((a) => a.frames[0])).toEqual([{ opacity: 0 }]);
    press();
    ran = [];
    document.documentElement.setAttribute('data-motion', 'off');
    press();
    expect(ran).toEqual([]);
  });

  it('lets a row that leaves fade where it stood, and hands the keyboard on', () => {
    function List() {
      const [rows, setRows] = useState(['One', 'Two']);
      return (
        <div>
          <button type="button">Add</button>
          {rows.map((r) => (
            <div key={r} className="part">
              <button type="button" onClick={() => setRows(rows.filter((x) => x !== r))}>
                {r}
              </button>
            </div>
          ))}
          <Settle on={rows.join()} of=".part" out=".part" next="button" />
        </div>
      );
    }
    render(<List />);
    screen.getByRole('button', { name: 'One' }).focus();
    fireEvent.click(screen.getByRole('button', { name: 'One' }));
    const gone = document.querySelector<HTMLElement>('[data-ghost]')!;
    expect(gone.textContent).toBe('One');
    expect(gone.getAttribute('aria-hidden')).toBe('true');
    expect(gone.style.top).toBe('20px');
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Add' }));
  });
});
