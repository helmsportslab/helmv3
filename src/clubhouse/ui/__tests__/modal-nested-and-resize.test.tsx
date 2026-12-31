import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('../../lib/use-phone', () => ({ useChPhone: () => phone.on }));
vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import '../../__tests__/dialog-polyfill';
import { CH_DUR_MS } from '../../lib/motion';
import { FormSheet } from '../FormSheet';
import { Modal } from '../Modal';

afterEach(cleanup);

const nested = (outer: () => void, inner: () => void, entry = false) => (
  <div className="ch-root" data-ch-entry={entry ? '' : undefined}>
    <Modal open onClose={outer} title="Chat settings">
      <Modal open onClose={inner} title="What it can see" />
    </Modal>
  </div>
);
const escape = (name: string) => fireEvent(screen.getByRole('dialog', { name }), new Event('cancel', { bubbles: false, cancelable: true }));

describe('a pop-up opened from a pop-up', () => {
  it('Escape closes the one on top only, then the one under it', () => {
    const outer = vi.fn();
    const inner = vi.fn();
    render(nested(outer, inner));
    escape('What it can see');
    expect(inner).toHaveBeenCalledTimes(1);
    expect(outer).not.toHaveBeenCalled();
    escape('Chat settings');
    expect(outer).toHaveBeenCalledTimes(1);
  });
  it('in shot entry Escape answers as it does today', () => {
    const outer = vi.fn();
    render(nested(outer, vi.fn(), true));
    escape('What it can see');
    expect(outer).toHaveBeenCalledTimes(1);
  });
  it('a file picker that is cancelled closes neither a dialog nor a form sheet', () => {
    const close = vi.fn();
    render(
      <div className="ch-root">
        <Modal open onClose={close} title="Format">
          <input type="file" aria-label="Sheet" />
        </Modal>
        <FormSheet open onClose={close} title="Photo" onAction={() => {}}>
          <input type="file" aria-label="Picture" />
        </FormSheet>
      </div>,
    );
    for (const name of ['Sheet', 'Picture']) fireEvent(screen.getByLabelText(name), new Event('cancel', { bubbles: true }));
    expect(close).not.toHaveBeenCalled();
  });
});

describe('a pop-up whose form grows', () => {
  let resized: () => void = () => {};
  let top = 300;
  const animate = vi.fn((_frames: Keyframe[], _options: KeyframeAnimationOptions) => ({ cancel: vi.fn() }));
  beforeEach(() => {
    top = 300;
    animate.mockClear();
    vi.stubGlobal('ResizeObserver', class {
      constructor(run: () => void) {
        resized = run;
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(() => ({ top, left: 0, right: 0, bottom: 0, width: 0, height: 0, x: 0, y: top, toJSON: () => '' }));
    Object.assign(HTMLElement.prototype, { animate, getAnimations: () => [] });
  });
  afterEach(() => {
    phone.on = false;
    resized = () => {};
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    delete (HTMLElement.prototype as Partial<HTMLElement>).animate;
    delete (HTMLElement.prototype as Partial<HTMLElement>).getAnimations;
  });
  const open = (entry = false) => {
    top = 300;
    render(
      <div className="ch-root" data-ch-entry={entry ? '' : undefined}>
        <Modal open onClose={vi.fn()} title="How an event counts" />
      </div>,
    );
    act(() => resized());
    animate.mockClear();
  };
  const move = (to: number) => {
    top = to;
    act(() => resized());
  };

  it('starts from where it was and travels by transform alone', () => {
    open();
    move(182);
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.calls[0]![0]).toEqual([{ transform: 'translateY(118px)' }, { transform: 'none' }]);
    expect(animate.mock.calls[0]![1]).toMatchObject({ duration: CH_DUR_MS.quick });
  });
  it('a line more in a text box lands at once; a phone sheet that gets shorter comes down over a floor of its own', () => {
    open();
    move(290);
    expect(animate).not.toHaveBeenCalled();
    cleanup();
    phone.on = true;
    open();
    move(500);
    expect(animate.mock.calls[0]![0]).toEqual([{ transform: 'translateY(-200px)' }, { transform: 'none' }]);
    expect((document.querySelector('.ch-modal__panel') as HTMLElement).style.boxShadow).toMatch(/0px 200px/);
  });
  it('shot entry’s pop-ups are left as they are', () => {
    open(true);
    move(182);
    expect(animate).not.toHaveBeenCalled();
  });
});
