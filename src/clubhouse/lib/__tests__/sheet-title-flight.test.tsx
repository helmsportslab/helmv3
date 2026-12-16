/**
 * @vitest-environment jsdom
 *
 * Option C (owner pick, 2026-12-16): a calendar event's sheet still rises from the bottom as before, and the tapped
 * card's title flies into the sheet's title over the rise's own length and curve; it flies back as the sheet drops.
 * Transform and opacity only; both titles always show again, however the flight ends; nothing flies under Reduce Motion,
 * with Animations off, on the desk, or for a sheet a finger moved.
 */
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: true }));
const motion = vi.hoisted(() => ({ mode: 'full' as 'full' | 'fade' | 'off' }));
vi.mock('../use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../haptics', () => ({ haptic: vi.fn(), hapticPrepare: vi.fn() }));
vi.mock('../reduced-motion', async (orig) => ({
  ...(await orig<typeof import('../reduced-motion')>()),
  useChMotionMode: () => motion.mode,
  useChReducedMotion: () => motion.mode !== 'full',
}));

import '../../__tests__/dialog-polyfill';
import { Modal } from '../../ui/Modal';
import { CH_SHEET_LEAVE } from '../dialog-lifetime';
import { CH_EASE_IOS_CSS, CH_PUSH_MS } from '../motion';
import { flyFigure, shareScale, shareTransforms } from '../share-morph';
import { chRiseTiming, sheetTitleSource } from '../sheet-title-flight';

const nativeShowModal = HTMLDialogElement.prototype.showModal;

const rect = (left: number, top: number, width: number, height: number) => () =>
  ({ left, top, width, height, right: left + width, bottom: top + height, x: left, y: top, toJSON: () => ({}) }) as DOMRect;

type Fake = { cancel: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; play: ReturnType<typeof vi.fn>; finished: Promise<void>; land: () => void; keyframes: Keyframe[]; options: KeyframeAnimationOptions; el: Element; onfinish: unknown };
let anims: Fake[] = [];
let frames: FrameRequestCallback[] = [];
const flushFrames = () => {
  for (let i = 0; i < 4 && frames.length; i++) {
    const now = frames;
    frames = [];
    for (const f of now) f(0);
  }
};
/** The ghosts' animations (a sheet's own rise or drop is on its panel). */
const ghosts = () => anims.filter((a) => a.el.closest('.ch-share-host'));
const host = () => document.querySelectorAll('.ch-share-host');

beforeEach(() => {
  anims = [];
  frames = [];
  phone.on = true;
  motion.mode = 'full';
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => (frames.push(cb), frames.length));
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
  HTMLElement.prototype.animate = vi.fn(function (this: HTMLElement, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
    let land = () => {};
    const finished = new Promise<void>((r) => (land = r));
    const a: Fake = { cancel: vi.fn(), pause: vi.fn(), play: vi.fn(), finished, land, keyframes, options, el: this, onfinish: null };
    anims.push(a);
    return a as unknown as Animation;
  }) as unknown as HTMLElement['animate'];
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('the paths (share-morph)', () => {
  it('scales a title by its type, else by its height', () => {
    expect(shareScale({ width: 120, height: 20 }, { width: 300, height: 56 }, 16, 22)).toBe(1.375);
    expect(shareScale({ width: 120, height: 20 }, { width: 300, height: 50 })).toBe(2.5);
    expect(shareScale({ width: 0, height: 0 }, { width: 0, height: 0 })).toBe(1);
  });

  it('the leaving ghost goes from the card to the title; the arriving one starts on the card', () => {
    expect(shareTransforms({ left: 72, top: 300 }, { left: 20, top: 150 }, 1.375)).toEqual({
      go: 'translate(-52px, -150px) scale(1.375)',
      back: 'translate(52px, 150px) scale(0.7273)',
    });
  });
});

describe('flyFigure', () => {
  function ends() {
    document.body.innerHTML = `<b id="from" style="font-size: 16px">Range session</b><section id="into"><h2 id="to" style="font-size: 22px">Range session</h2></section>`;
    const from = document.getElementById('from')!;
    const to = document.getElementById('to')!;
    from.getBoundingClientRect = rect(72, 300, 120, 20);
    // The sheet's title this frame: its resting place (20, 150) a sheet's height (600) down.
    to.getBoundingClientRect = rect(20, 750, 300, 28);
    return { from, to, into: document.getElementById('into')! };
  }

  it('flies to the target’s resting place, less the rise, on the given timing, in transform and opacity only', () => {
    const { from, to, into } = ends();
    flyFigure(from, to, { timing: { duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' }, into, rise: 600 });
    expect(anims).toHaveLength(2);
    for (const a of anims) expect(a.options).toMatchObject({ duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' });
    // 22 / 16: by its type, the sheet's title being a heading the card's is not.
    expect(anims[0]!.keyframes.at(-1)!.transform).toBe('translate(-52px, -150px) scale(1.375)');
    expect(anims[1]!.keyframes[0]!.transform).toBe('translate(52px, 150px) scale(0.7273)');
    const arrive = into.querySelectorAll<HTMLElement>('.ch-share-host span')[1]!;
    expect([arrive.style.left, arrive.style.top]).toEqual(['20px', '150px']);
    expect(new Set(anims.flatMap((a) => a.keyframes.flatMap((k) => Object.keys(k))))).toEqual(new Set(['transform', 'opacity']));
    // Both ends clear while it flies (by opacity: the sheet's title holds focus as it opens), the ghosts in `into`.
    expect([from.style.opacity, to.style.opacity]).toEqual(['0', '0']);
    expect(into.querySelector('.ch-share-host')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('measures from the layer’s own corner where a box round it holds fixed boxes (a translated sheet)', () => {
    const { from, to, into } = ends();
    const real = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      return this.classList.contains('ch-share-host') ? rect(0, 200, 0, 0)() : real.call(this);
    });
    flyFigure(from, to, { timing: { duration: 280 }, into });
    const [leave, arrive] = into.querySelectorAll<HTMLElement>('.ch-share-host span');
    expect(leave!.style.top).toBe('100px');
    expect(arrive!.style.top).toBe('550px');
  });

  it('lands: the ghosts go and both ends show as they were', async () => {
    const { from, to, into } = ends();
    from.style.opacity = '0.9';
    flyFigure(from, to, { timing: { duration: 520 }, into, rise: 600 });
    anims[1]!.land();
    await Promise.resolve();
    expect(host()).toHaveLength(0);
    expect([from.style.opacity, to.style.opacity]).toEqual(['0.9', '']);
  });

  it('held: paused until played; ended early, every animation cancels and a second end does nothing', () => {
    const { from, to, into } = ends();
    const f = flyFigure(from, to, { timing: { duration: 520 }, into, held: true })!;
    expect(anims.every((a) => a.pause.mock.calls.length === 1)).toBe(true);
    f.play();
    expect(anims.every((a) => a.play.mock.calls.length === 1)).toBe(true);
    f.end();
    f.end();
    expect(f.ended).toBe(true);
    expect(anims.every((a) => a.cancel.mock.calls.length === 1)).toBe(true);
    expect(host()).toHaveLength(0);
    expect([from.style.opacity, to.style.opacity]).toEqual(['', '']);
  });

  it('no box at either end (gone, not laid out): nothing flies and nothing hides', () => {
    const { from, to, into } = ends();
    to.getBoundingClientRect = rect(0, 0, 0, 0);
    expect(flyFigure(from, to, { timing: { duration: 520 }, into })).toBeNull();
    expect(host()).toHaveLength(0);
    expect(from.style.opacity).toBe('');
  });
});

describe('the rise’s timing and the source', () => {
  it('reads the sheet’s own CSS rise, and the motion tokens where there is none to read', () => {
    const panel = document.createElement('div');
    document.body.append(panel);
    expect(chRiseTiming(panel)).toEqual({ duration: CH_PUSH_MS, easing: CH_EASE_IOS_CSS });
    panel.style.animationName = 'ch-rise';
    panel.style.animationDuration = '0.52s';
    panel.style.animationTimingFunction = 'cubic-bezier(0.32, 0.72, 0, 1)';
    expect(chRiseTiming(panel)).toEqual({ duration: 520, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' });
  });

  it('takes the marked title inside what was pressed, by its key only', () => {
    document.body.innerHTML = `<button id="card"><b data-ch-sheet-title="e1">Range</b></button><button id="other">x</button>`;
    const card = document.getElementById('card')!;
    expect(sheetTitleSource('e1', card)).toBe(card.querySelector('b'));
    expect(sheetTitleSource('e2', card)).toBeNull();
    expect(sheetTitleSource('e1', document.getElementById('other'))).toBeNull();
    expect(sheetTitleSource('e1', null)).toBeNull();
  });
});

function Calendarish({ titleFrom = 'e1' }: { titleFrom?: string }) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'event' | 'attendance'>('event');
  return (
    <>
      <button id="card" type="button" onClick={() => setOpen(true)}>
        <b data-ch-sheet-title="e1">Range session</b>
      </button>
      <button id="plain" type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {/* As Calendar: the key is the open event's, gone as the sheet closes. */}
      <Modal open={open} onClose={() => setOpen(false)} title={kind === 'event' ? 'Range session' : 'Attendance'} titleFrom={open && kind === 'event' ? titleFrom : undefined}>
        <p>Detail</p>
        {/* As Calendar's onAttend: the open sheet swaps to the event's attendance. */}
        <button id="attend" type="button" onClick={() => setKind('attendance')}>
          Attendance
        </button>
      </Modal>
    </>
  );
}

describe('a calendar event’s sheet (Modal titleFrom)', () => {
  beforeEach(() => {
    // The sheet's title lays out at rest at (20, 150); its panel stands a sheet's height (600) down on the rise's first
    // frame. Elements are rendered fresh by each test, so the rects go on the prototype by what they are.
    const real = HTMLElement.prototype.getBoundingClientRect;
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
      if (this.matches('[data-ch-sheet-title]')) return rect(72, 300, 120, 20)();
      if (this.matches('.ch-modal__titles h2')) {
        const panel = this.closest<HTMLElement>('.ch-modal__panel');
        return rect(20, panel?.style.transform ? 750 : 150, 300, 28)();
      }
      return real.call(this);
    });
  });
  const open = (id = 'card') => {
    fireEvent.pointerDown(document.getElementById(id)!);
    act(() => {
      fireEvent.click(document.getElementById(id)!);
    });
  };
  const panel = () => document.querySelector<HTMLElement>('.ch-modal__panel')!;
  const titles = () => [document.querySelector<HTMLElement>('[data-ch-sheet-title]')!, document.querySelector<HTMLElement>('.ch-modal__titles h2')!];
  const close = () =>
    act(() => {
      fireEvent.click(document.querySelector('.ch-modal__close')!);
    });

  /** Opens, with the panel held at the rise's first frame (its CSS, which jsdom does not load). */
  function openHeld(id = 'card') {
    vi.spyOn(HTMLDialogElement.prototype, 'showModal').mockImplementation(function (this: HTMLDialogElement) {
      nativeShowModal.call(this);
      const p = this.querySelector<HTMLElement>('.ch-modal__panel');
      if (p) p.style.transform = 'translateY(600px)';
    });
    open(id);
    // The rise's first frame is measured; from then on the panel is where the CSS puts it.
    panel().style.transform = '';
  }

  it('the title flies from the card into the sheet’s, over the rise, starting on the frame the rise does', () => {
    render(<Calendarish />);
    openHeld();
    const g = ghosts();
    expect(g).toHaveLength(2);
    for (const a of g) expect(a.options).toMatchObject({ duration: CH_PUSH_MS, easing: CH_EASE_IOS_CSS });
    // To where the title rests once the sheet is up: (20, 150), not this frame's (20, 750).
    expect(g[0]!.keyframes.at(-1)!.transform).toMatch(/^translate\(-52px, -150px\)/);
    expect(titles().map((t) => t.style.opacity)).toEqual(['0', '0']);
    // The ghosts are in the dialog, on the top layer with the sheet.
    expect(document.querySelector('dialog .ch-share-host')).not.toBeNull();
    expect(g.every((a) => a.pause.mock.calls.length === 1 && a.play.mock.calls.length === 0)).toBe(true);
    flushFrames();
    expect(g.every((a) => a.play.mock.calls.length === 1)).toBe(true);
  });

  it('lands: no ghost, both titles show', async () => {
    render(<Calendarish />);
    openHeld();
    flushFrames();
    await act(async () => {
      ghosts().at(-1)!.land();
      await Promise.resolve();
    });
    expect(host()).toHaveLength(0);
    expect(titles().map((t) => t.style.opacity)).toEqual(['', '']);
  });

  it('closing flies it back into the card over the drop’s beat; unmounted mid-flight, it all goes', () => {
    const { unmount } = render(<Calendarish />);
    openHeld();
    flushFrames();
    ghosts().forEach((a) => a.cancel.mockClear());
    const before = anims.length;
    close();
    const back = anims.slice(before).filter((a) => a.el.closest('.ch-share-host'));
    expect(back).toHaveLength(2);
    for (const a of back) expect(a.options).toMatchObject({ duration: CH_SHEET_LEAVE.ms, easing: CH_SHEET_LEAVE.easing });
    // From the sheet's title at rest (20, 150) to the card (72, 300): 16 / 22 by type, but jsdom has no type here.
    expect(back[0]!.keyframes.at(-1)!.transform).toMatch(/^translate\(52px, 150px\)/);
    expect(host()).toHaveLength(1);
    expect(titles().map((t) => t.style.opacity)).toEqual(['0', '0']);
    const card = titles()[0]!;
    unmount();
    expect(host()).toHaveLength(0);
    expect(card.style.opacity).toBe('');
  });

  it('a finger on the sheet mid-flight ends it; dragged shut, the sheet drops alone', () => {
    render(<Calendarish />);
    openHeld();
    flushFrames();
    fireEvent.pointerDown(document.querySelector('.ch-grab')!);
    expect(host()).toHaveLength(0);
    expect(titles().map((t) => t.style.opacity)).toEqual(['', '']);
    // The drag carried the sheet 220px down before it let go past the threshold.
    document.querySelector<HTMLElement>('dialog')!.style.translate = '0 220px';
    close();
    expect(host()).toHaveLength(0);
    expect(titles().map((t) => t.style.opacity)).toEqual(['', '']);
  });

  it('a sheet that swapped its title (Attendance over the event) drops alone: no wrong word flies into the card', async () => {
    render(<Calendarish />);
    openHeld();
    flushFrames();
    await act(async () => {
      ghosts().at(-1)!.land();
      await Promise.resolve();
    });
    act(() => {
      fireEvent.click(document.getElementById('attend')!);
    });
    expect(document.querySelector('.ch-modal__titles h2')!.textContent).toBe('Attendance');
    close();
    expect(host()).toHaveLength(0);
    expect(titles().map((t) => t.style.opacity)).toEqual(['', '']);
  });

  it('a fast second tap (shut mid-rise): one flight back, never two layers', () => {
    render(<Calendarish />);
    openHeld();
    close();
    expect(host()).toHaveLength(1);
    expect(document.querySelectorAll('.ch-share-host span')).toHaveLength(2);
  });

  it('Reduce Motion or Animations off: no flight, the sheet as before', () => {
    for (const mode of ['fade', 'off'] as const) {
      motion.mode = mode;
      const { unmount } = render(<Calendarish />);
      openHeld();
      flushFrames();
      expect(host()).toHaveLength(0);
      expect(titles().map((t) => t.style.opacity)).toEqual(['', '']);
      close();
      expect(host()).toHaveLength(0);
      unmount();
    }
  });

  it('on the desk nothing flies', () => {
    phone.on = false;
    render(<Calendarish />);
    openHeld();
    flushFrames();
    expect(host()).toHaveLength(0);
    expect(document.querySelector<HTMLElement>('[data-ch-sheet-title]')!.style.opacity).toBe('');
  });

  it('opened by anything but its card, or for another event, the sheet rises alone', () => {
    const { unmount } = render(<Calendarish />);
    openHeld('plain');
    expect(host()).toHaveLength(0);
    unmount();
    render(<Calendarish titleFrom="e2" />);
    openHeld();
    expect(host()).toHaveLength(0);
  });
});
