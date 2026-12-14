import { act, cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react';
import { Bandage, MessageSquare, Plane } from 'lucide-react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const haptic = vi.fn();
const claimTouch = vi.fn();
vi.mock('../../lib/haptics', () => ({ haptic: (...a: unknown[]) => haptic(...a) }));
vi.mock('../../lib/touch-claim', async (orig) => ({ ...(await orig<object>()), claimTouch: (...a: unknown[]) => claimTouch(...a) }));

import { SWIPE_CLAIM_EVENT } from '../../lib/swipe-row';
import { PeekTarget } from '../Peek';
import { SwipeRow } from '../SwipeRow';

/**
 * ROS-2: SwipeRow's opt-in row that only opens (Roster's rows): several actions a side, 84 px each, no full-swipe commit
 * (letting go never runs one), the light `press` once at the threshold, a list item with its own id. And what a claimed swipe
 * tells the things under the finger: a peek's hold gives up (it no longer sees the moves once the row captures the pointer),
 * and the shell's pull to refresh stays off. A pull already under way keeps the finger. jsdom has no layout: 390 px wide.
 */
const touch = { pointerId: 1, pointerType: 'touch', isPrimary: true };
const at = (el: Element, kind: 'pointerDown' | 'pointerMove' | 'pointerUp', t: number, x: number, y = 20) => {
  const ev = createEvent[kind](el, { ...touch, clientX: x, clientY: y });
  Object.defineProperty(ev, 'timeStamp', { value: t });
  fireEvent(el, ev);
};

function mount(peek = false) {
  const message = vi.fn();
  const injured = vi.fn();
  const away = vi.fn();
  const open = vi.fn();
  const button = (
    <button type="button" onClick={open}>
      Ava Thompson
    </button>
  );
  render(
    <ul>
      <SwipeRow
        as="li"
        data-ctl="CTL-TEST-001"
        full={false}
        actionWidth={84}
        leading={{ label: 'Message', icon: MessageSquare, tone: 'accent', run: message }}
        trailing={[
          { label: 'Injured', icon: Bandage, tone: 'warn', run: injured },
          { label: 'Away', icon: Plane, tone: 'plain', run: away },
        ]}
      >
        {peek ? (
          <PeekTarget label="Ava Thompson" card={() => <p>Peek card</p>}>
            {button}
          </PeekTarget>
        ) : (
          button
        )}
      </SwipeRow>
    </ul>,
  );
  const row = screen.getByText('Ava Thompson');
  const root = row.closest('.ch-swipe') as HTMLElement;
  const drag = (dx: number, release = true) => {
    at(row, 'pointerDown', 1000, 200);
    at(row, 'pointerMove', 1100, 200 + Math.sign(dx) * 10);
    at(root, 'pointerMove', 1300, 200 + dx / 2);
    at(root, 'pointerMove', 1500, 200 + dx);
    if (release) at(root, 'pointerUp', 1700, 200 + dx);
  };
  return { message, injured, away, open, row, root, drag };
}

beforeEach(() => {
  haptic.mockClear();
  claimTouch.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  document.body.innerHTML = '';
});

describe('30191 SwipeRow · a row that only opens (ROS-2)', () => {
  it('is the list item, with the caller’s id, and lays the trailing actions side by side in order, 84 each', () => {
    const { root } = mount();
    expect(root.tagName).toBe('LI');
    expect(root.getAttribute('data-ctl')).toBe('CTL-TEST-001');
    const acts = root.querySelector('.ch-swipe__acts.is-trailing')!;
    const keys = [...acts.querySelectorAll<HTMLButtonElement>('.ch-swipe__act')];
    expect(keys.map((k) => k.textContent)).toEqual(['Injured', 'Away']);
    expect(keys.map((k) => k.style.width)).toEqual(['84px', '84px']);
    expect(acts.classList.contains('is-plate-warn')).toBe(true);
    expect(acts.hasAttribute('inert')).toBe(true);
  });

  it('a long left swipe rests open on both actions and runs neither; a tap on one runs it', () => {
    const { root, injured, away, drag } = mount();
    drag(-300);
    expect(injured).not.toHaveBeenCalled();
    expect(away).not.toHaveBeenCalled();
    const acts = root.querySelector('.ch-swipe__acts.is-trailing')!;
    expect(acts.hasAttribute('inert')).toBe(false);
    // A tap is a fresh press on the action (the drag's swallowed click is not this one).
    const key = screen.getByRole('button', { name: 'Away' });
    at(key, 'pointerDown', 2000, 380);
    fireEvent.click(key);
    expect(away).toHaveBeenCalledTimes(1);
    expect(injured).not.toHaveBeenCalled();
  });

  it('31790 marks the threshold once with the threshold haptic, never the selection tick', () => {
    const { drag } = mount();
    drag(-300);
    expect(haptic).toHaveBeenCalledWith('threshold');
    expect(haptic).toHaveBeenCalledTimes(1);
    expect(haptic).not.toHaveBeenCalledWith('select');
  });

  it('claiming the row keeps a pull to refresh from starting under the same finger', () => {
    const { drag } = mount();
    drag(-120);
    expect(claimTouch).toHaveBeenCalledWith('lifted');
  });

  it('yields to a pull to refresh already under way: the row stays put and the tap still lands', () => {
    const band = document.createElement('div');
    band.className = 'ch-ptr';
    band.dataset.state = 'pull';
    document.body.appendChild(band);
    const { root, row, open, drag } = mount();
    drag(-120);
    expect(root.hasAttribute('data-side')).toBe(false);
    expect(claimTouch).not.toHaveBeenCalled();
    fireEvent.click(row);
    expect(open).toHaveBeenCalledTimes(1);
  });

  it('a vertical drag stays the list’s scroll', () => {
    const { root, row } = mount();
    at(row, 'pointerDown', 1000, 200, 20);
    at(row, 'pointerMove', 1100, 202, 60);
    expect(root.hasAttribute('data-side')).toBe(false);
  });

  it('a touch from the screen’s left edge is the back swipe’s, not the row’s', () => {
    const { root, row } = mount();
    at(row, 'pointerDown', 1000, 10);
    at(row, 'pointerMove', 1100, 60);
    at(root, 'pointerMove', 1200, 120);
    expect(root.hasAttribute('data-side')).toBe(false);
  });
});

describe('a peek inside a swipe row (ROS-2)', () => {
  it('a sideways drag of 40 px gives the hold up: half a second later no peek has opened', () => {
    vi.useFakeTimers();
    const { row, root } = mount(true);
    // Exactly the 10 px the row claims at: inside the peek's own slop, so only the claim can cancel the hold.
    at(row, 'pointerDown', 1000, 200);
    at(row, 'pointerMove', 1100, 190);
    at(root, 'pointerMove', 1200, 175);
    at(root, 'pointerMove', 1300, 160);
    act(() => {
      vi.advanceTimersByTime(500);
    });
    expect(document.querySelector('[data-peek-open]')).toBeNull();
    expect(screen.queryByText('Peek card')).toBeNull();
    expect(haptic).not.toHaveBeenCalledWith('press');
  });

  it('the claim reaches the peek as a bubbling event from where the finger is', () => {
    const { row } = mount(true);
    const heard = vi.fn();
    row.closest('.ch-peek-target')!.addEventListener(SWIPE_CLAIM_EVENT, heard);
    at(row, 'pointerDown', 1000, 200);
    at(row, 'pointerMove', 1100, 188);
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
