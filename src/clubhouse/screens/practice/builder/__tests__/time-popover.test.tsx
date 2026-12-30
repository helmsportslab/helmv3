import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useRef, useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** The desk's Day and time and date popovers (RD-001, d_time): the sheet's draft in a box under the field, written once on Save. */
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px)' }));

import { ToastProvider } from '../../../../ui/Toast';
import { TIME_NOT_SAVED, TimePopover, TIME_POPOVER_HOST, type TimePopoverProps } from '../TimePopover';
import type { ArriveMin, SaveEvent } from '../TimeSheet';

function Harness({ mode, saveEvent, onArrive, onClose, ...over }: { mode: TimePopoverProps['mode']; saveEvent: SaveEvent; onArrive?: (n: ArriveMin) => void; onClose?: () => void } & Partial<TimePopoverProps>) {
  const [open, setOpen] = useState(true);
  const anchor = useRef<HTMLButtonElement | null>(null);
  return (
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <p>outside</p>
        <div className={TIME_POPOVER_HOST}>
          <button ref={anchor} type="button" onClick={() => setOpen(true)}>
            2:00–5:00 PM
          </button>
          <TimePopover
            mode={mode}
            open={open}
            onClose={() => {
              onClose?.();
              setOpen(false);
            }}
            anchorRef={anchor}
            eventId="event-1"
            start="2026-11-05T19:00:00Z"
            end="2026-11-05T22:00:00Z"
            zone="America/New_York"
            inSeries
            plannedMin={180}
            arrivalBufferMin={15}
            onArrive={onArrive ?? vi.fn()}
            refresh={vi.fn()}
            saveEvent={saveEvent}
            {...over}
          />
        </div>
      </div>
    </LazyMotion>
  );
}

const ok: SaveEvent = async () => ({ success: true });
const pop = () => screen.queryByRole('dialog', { name: /^Day/ });
const plain = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');

beforeEach(() => vi.clearAllMocks());
afterEach(() => cleanup());

describe('the Day and time popover', () => {
  it('has Starts, Ends, the fits line, the arrival chips, the calendar line, Cancel and Save; focus lands on Starts', () => {
    render(<Harness mode="time" saveEvent={ok} />);
    const box = pop()!;
    expect(box).toBeTruthy();
    expect(within(box).getByRole('combobox', { name: 'Starts' })).toBeTruthy();
    expect(within(box).getByRole('combobox', { name: 'Ends' })).toBeTruthy();
    expect(plain(box.textContent)).toContain('Your plan takes 3 h, so 5:00 PM fits.');
    expect(plain(box.textContent)).toContain('Only this practice moves, not the rest of the series.');
    expect(within(box).getByRole('button', { name: 'Cancel' })).toBeTruthy();
    expect(within(box).getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(document.activeElement).toBe(within(box).getByRole('combobox', { name: 'Starts' }));
  });

  it('applies nothing until Save, then writes the event once and puts the arrival time in the plan', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    const onArrive = vi.fn();
    const onClose = vi.fn();
    render(<Harness mode="time" saveEvent={saveEvent} onArrive={onArrive} onClose={onClose} />);
    const box = pop()!;
    const ends = within(box).getByRole('combobox', { name: 'Ends' });
    fireEvent.change(ends, { target: { value: '6:00 pm' } });
    fireEvent.blur(ends);
    fireEvent.click(within(box).getByRole('button', { name: /^20\s+min$/ }));
    expect(saveEvent).not.toHaveBeenCalled();
    expect(onArrive).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(box).getByRole('button', { name: 'Save' }));
    });
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledWith('event-1', { startDate: '2026-11-05', startTime: '14:00', endTime: '18:00', timezoneOffset: 300 });
    expect(onArrive).toHaveBeenCalledWith(20);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('Cancel and Esc throw the draft away, and focus goes back to the field', async () => {
    for (const how of ['cancel', 'escape'] as const) {
      const saveEvent = vi.fn<SaveEvent>(ok);
      const onArrive = vi.fn();
      const onClose = vi.fn();
      const { unmount } = render(<Harness mode="time" saveEvent={saveEvent} onArrive={onArrive} onClose={onClose} />);
      const box = pop()!;
      fireEvent.click(within(box).getByRole('button', { name: /^5\s+min$/ }));
      if (how === 'cancel') fireEvent.click(within(box).getByRole('button', { name: 'Cancel' }));
      else fireEvent.keyDown(box, { key: 'Escape' });
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(saveEvent).not.toHaveBeenCalled();
      expect(onArrive).not.toHaveBeenCalled();
      expect(document.activeElement).toBe(screen.getByRole('button', { name: '2:00–5:00 PM' }));
      unmount();
    }
  });

  it('a press outside with nothing changed closes, and one with a new arrival time puts it in the plan, with an Undo (PRAC-C41)', () => {
    const onArrive = vi.fn();
    const onClose = vi.fn();
    const first = render(<Harness mode="time" saveEvent={ok} onArrive={onArrive} onClose={onClose} />);
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onArrive).not.toHaveBeenCalled();
    first.unmount();
    render(
      <ToastProvider>
        <Harness mode="time" saveEvent={ok} onArrive={onArrive} onClose={onClose} />
      </ToastProvider>,
    );
    fireEvent.click(within(pop()!).getByRole('button', { name: /^5\s+min$/ }));
    fireEvent.mouseDown(screen.getByText('outside'));
    expect(onArrive).toHaveBeenLastCalledWith(5);
    expect(onClose).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    expect(onArrive).toHaveBeenLastCalledWith(15);
  });

  it('a press outside a time still being typed keeps the box open and the time in it, and presses nothing else; Save then writes it once (PRAC-C41)', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    const onClose = vi.fn();
    const under = vi.fn();
    render(
      <>
        <button type="button" onClick={under}>
          A block
        </button>
        <Harness mode="time" saveEvent={saveEvent} onClose={onClose} />
      </>,
    );
    const box = pop()!;
    const ends = within(box).getByRole('combobox', { name: 'Ends' }) as HTMLInputElement;
    ends.focus();
    fireEvent.change(ends, { target: { value: '6:00 pm' } });
    const block = screen.getByRole('button', { name: 'A block' });
    fireEvent.mouseDown(block);
    fireEvent.mouseUp(block);
    fireEvent.click(block);
    expect(under).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(saveEvent).not.toHaveBeenCalled();
    expect(within(box).getByText(TIME_NOT_SAVED).getAttribute('role')).toBe('status');
    expect(ends.value).toBe('6:00 PM');
    await act(async () => {
      fireEvent.click(within(box).getByRole('button', { name: 'Save' }));
    });
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledWith('event-1', expect.objectContaining({ endTime: '18:00' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a press on its own field is not a press outside', () => {
    const onClose = vi.fn();
    render(<Harness mode="time" saveEvent={ok} onClose={onClose} />);
    fireEvent.mouseDown(screen.getByRole('button', { name: '2:00–5:00 PM' }));
    expect(onClose).not.toHaveBeenCalled();
  });

  it('stays open under a failed move, in red under the buttons’ rows', async () => {
    const saveEvent = vi.fn<SaveEvent>(async () => ({ success: false, error: 'An all-day event has no start time.' }));
    const onClose = vi.fn();
    render(<Harness mode="time" saveEvent={saveEvent} onClose={onClose} />);
    const box = pop()!;
    const ends = within(box).getByRole('combobox', { name: 'Ends' });
    fireEvent.change(ends, { target: { value: '6:00 pm' } });
    fireEvent.blur(ends);
    await act(async () => {
      fireEvent.click(within(box).getByRole('button', { name: 'Save' }));
    });
    expect(within(box).getByText('An all-day event has no start time.').getAttribute('role')).toBe('alert');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('opens with Ends preset by Extend and writes it only on Save', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    render(<Harness mode="time" saveEvent={saveEvent} endPreset="17:20" plannedMin={200} />);
    const box = pop()!;
    expect((within(box).getByRole('combobox', { name: 'Ends' }) as HTMLInputElement).value).toBe('5:20 PM');
    expect(saveEvent).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(box).getByRole('button', { name: 'Save' }));
    });
    expect(saveEvent).toHaveBeenCalledWith('event-1', expect.objectContaining({ endTime: '17:20' }));
  });
});

describe('the date popover', () => {
  it('shows the month with the same buttons, and Save moves the day once', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    render(<Harness mode="date" saveEvent={saveEvent} />);
    const box = pop()!;
    expect(box.getAttribute('aria-label')).toBe('Day');
    expect(within(box).queryByRole('combobox', { name: 'Starts' })).toBeNull();
    fireEvent.click(box.querySelector('[data-date="2026-11-12"]') as HTMLElement);
    expect(saveEvent).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(within(box).getByRole('button', { name: 'Save' }));
    });
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledWith('event-1', expect.objectContaining({ startDate: '2026-11-12', startTime: '14:00', endTime: '17:00' }));
  });
});
