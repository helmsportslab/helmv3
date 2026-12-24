import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * Day and time (RD-001, p_time, I-30): one sheet, one Save, no second ask. Save moves the calendar event once and puts the arrival time into the
 * plan; Cancel throws the draft away; a failed move leaves the sheet open under its own message.
 */
const room = vi.hoisted(() => ({ phone: true }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/practice-schedule', () => ({ setPracticePlanTime: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }) }));
const haptic = vi.hoisted(() => vi.fn());
vi.mock('../../../../lib/haptics', () => ({ haptic }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => room.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));

import { clockWords, fitsLine, TimeSheet, type ArriveMin, type SaveEvent, type SavePlanTime, type TimeSheetProps } from '../TimeSheet';

// 2:00 to 5:00 PM on Thu 5 Nov 2026 in New York (UTC-5 once the clocks went back on 1 Nov).
const START = '2026-11-05T19:00:00Z';
const END = '2026-11-05T22:00:00Z';

const plain = (s: string | null | undefined) => (s ?? '').replace(/\u00a0/g, ' ');
const win = (el: HTMLElement) => plain(el.textContent);

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  room.phone = true;
  haptic.mockReset();
});
afterEach(() => cleanup());

/** The sheet in a page that keeps the plan's arrival time, as the builder does: only onArrive changes it. */
function Harness({ saveEvent, onClose, refresh, ...over }: Partial<TimeSheetProps> & { saveEvent: SaveEvent; onClose?: () => void; refresh?: () => void }) {
  const [open, setOpen] = useState(true);
  const [arrive, setArrive] = useState<ArriveMin>(over.arrivalBufferMin ?? 15);
  return (
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <output data-testid="arrive">{arrive}</output>
        <TimeSheet
          eventId="event-1"
          start={START}
          end={END}
          zone="America/New_York"
          inSeries={false}
          plannedMin={180}
          onArrive={setArrive}
          refresh={refresh ?? vi.fn()}
          {...over}
          arrivalBufferMin={arrive}
          saveEvent={saveEvent}
          open={open}
          onClose={() => {
            onClose?.();
            setOpen(false);
          }}
        />
      </div>
    </LazyMotion>
  );
}

const sheet = () => document.querySelector('dialog[open].ch-fsheet-dlg') as HTMLElement;
const bar = (label: string) => within(sheet()).getByRole('button', { name: label, hidden: true }) as HTMLButtonElement;
const field = (label: string, shown: string) => within(sheet()).getByRole('button', { name: `${label}, ${shown}`, hidden: true });
const chip = (name: RegExp) => within(sheet()).getByRole('button', { name, hidden: true });
/** Opens a time field's list and picks a slot. */
const pickTime = (label: string, shown: string, slot: string) => {
  fireEvent.click(field(label, shown));
  fireEvent.click(document.querySelector(`[role="option"][data-time="${slot}"]`) as HTMLElement);
};
const ok: SaveEvent = async () => ({ success: true });

describe('the pure lines', () => {
  it('says whether the plan fits the window', () => {
    expect(plain(fitsLine(180, '14:00', '17:00'))).toBe('Your plan takes 3 h, so 5:00 PM fits.');
    expect(plain(fitsLine(200, '14:00', '17:00'))).toBe('Your plan takes 3 h 20 min, 20 min past 5:00 PM.');
    expect(plain(fitsLine(60, '09:00', '09:30'))).toBe('Your plan takes 1 h, 30 min past 9:30 AM.');
    expect(clockWords('00:05')).toBe('12:05\u00a0AM');
  });

  it('has no fits line without an end, or while the end is not after the start', () => {
    expect(fitsLine(180, '14:00', '')).toBeNull();
    expect(fitsLine(180, '14:00', '14:00')).toBeNull();
    expect(fitsLine(180, '17:00', '14:00')).toBeNull();
  });
});

describe('Day and time', () => {
  it('opens on the practice as the calendar has it, with the fits line, Move the calendar event too on, and the series line', () => {
    render(<Harness saveEvent={ok} inSeries />);
    expect(field('Starts', '2:00 PM')).toBeTruthy();
    expect(field('Ends', '5:00 PM')).toBeTruthy();
    expect(win(sheet())).toContain('Your plan takes 3 h, so 5:00 PM fits.');
    const move = within(sheet()).getByRole('switch', { name: 'Move the calendar event too', hidden: true });
    expect(move).toBeChecked();
    expect(win(sheet())).toContain('Players see the new time on their calendar.');
    expect(win(sheet())).toContain('Only this practice moves, not the rest of the series.');
    // The old sentence is gone: the switch row says what Save does.
    expect(win(sheet())).not.toContain('Saving moves this practice');
    expect(win(sheet())).not.toContain('can only change with the calendar');
  });

  it('leaves the series sentence out of a practice that is on its own', () => {
    render(<Harness saveEvent={ok} inSeries={false} />);
    expect(win(sheet())).toContain('Players see the new time on their calendar.');
    expect(win(sheet())).not.toContain('not the rest of the series');
  });

  it('before the database can hold a plan’s own time, Move the calendar event too off holds Save and one line says why; on again, it saves', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    render(<Harness saveEvent={saveEvent} />);
    pickTime('Ends', '5:00 PM', '18:00');
    expect(bar('Save').disabled).toBe(false);
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Move the calendar event too', hidden: true }));
    expect(bar('Save').disabled).toBe(true);
    expect(win(sheet())).toContain('For now the time can only change with the calendar event. Turn this on to save a new time.');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(saveEvent).not.toHaveBeenCalled();
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Move the calendar event too', hidden: true }));
    expect(bar('Save').disabled).toBe(false);
    expect(win(sheet())).not.toContain('can only change with the calendar');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(saveEvent).toHaveBeenCalledTimes(1);
  });

  it('with the switch off, Save gives the plan its own time and leaves the calendar event (O-2)', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    const savePlanTime = vi.fn<SavePlanTime>(async () => ({ success: true }));
    const refresh = vi.fn();
    const onClose = vi.fn();
    render(<Harness saveEvent={saveEvent} savePlanTime={savePlanTime} planId="plan-1" planTimeReady refresh={refresh} onClose={onClose} />);
    pickTime('Ends', '5:00 PM', '18:00');
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Move the calendar event too', hidden: true }));
    expect(bar('Save').disabled).toBe(false);
    expect(win(sheet())).not.toContain('can only change with the calendar');
    expect(win(sheet())).toContain('The calendar event keeps its time. Players see the new time on the plan, and get an alert if it’s published.');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(savePlanTime).toHaveBeenCalledWith({ planId: 'plan-1', date: '2026-11-05', start: '14:00', end: '18:00' });
    expect(saveEvent).not.toHaveBeenCalled();
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('with the switch off, a plan-time write that fails keeps the sheet open under its message', async () => {
    const savePlanTime = vi.fn<SavePlanTime>(async () => ({ success: false, error: 'Couldn’t save the plan’s time. Nothing changed.' }));
    const onClose = vi.fn();
    render(<Harness saveEvent={ok} savePlanTime={savePlanTime} planId="plan-1" planTimeReady onClose={onClose} />);
    pickTime('Ends', '5:00 PM', '18:00');
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Move the calendar event too', hidden: true }));
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(win(sheet())).toContain('Couldn’t save the plan’s time. Nothing changed.');
    expect(onClose).not.toHaveBeenCalled();
    expect(haptic).toHaveBeenCalledWith('error');
  });

  it('with the switch on, a plan that had its own time moves the event and then follows it again', async () => {
    const calls: string[] = [];
    const saveEvent = vi.fn<SaveEvent>(async () => {
      calls.push('event');
      return { success: true };
    });
    const savePlanTime = vi.fn<SavePlanTime>(async () => {
      calls.push('plan');
      return { success: true };
    });
    const onClose = vi.fn();
    render(<Harness saveEvent={saveEvent} savePlanTime={savePlanTime} planId="plan-1" planTimeReady ownTime onClose={onClose} />);
    pickTime('Ends', '5:00 PM', '18:00');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(calls).toEqual(['event', 'plan']);
    expect(savePlanTime).toHaveBeenCalledWith({ planId: 'plan-1', clear: true });
  });

  it('with the switch on, a plan that follows its event writes only the event', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    const savePlanTime = vi.fn<SavePlanTime>(async () => ({ success: true }));
    render(<Harness saveEvent={saveEvent} savePlanTime={savePlanTime} planId="plan-1" planTimeReady />);
    pickTime('Ends', '5:00 PM', '18:00');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(savePlanTime).not.toHaveBeenCalled();
  });

  it('with the switch off, the arrival time alone still saves (it is the plan’s own)', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    render(<Harness saveEvent={saveEvent} />);
    fireEvent.click(within(sheet()).getByRole('switch', { name: 'Move the calendar event too', hidden: true }));
    fireEvent.click(chip(/^10\s+min$/));
    expect(bar('Save').disabled).toBe(false);
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(screen.getByTestId('arrive').textContent).toBe('10');
    expect(saveEvent).not.toHaveBeenCalled();
  });

  it('says how far the plan runs past the end when it does not fit', () => {
    render(<Harness saveEvent={ok} plannedMin={200} />);
    expect(win(sheet())).toContain('Your plan takes 3 h 20 min, 20 min past 5:00 PM.');
  });

  it('saves once, with the zone’s offset for that day, then refreshes, with no second ask', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    const refresh = vi.fn();
    const onClose = vi.fn();
    render(<Harness saveEvent={saveEvent} refresh={refresh} onClose={onClose} />);
    pickTime('Ends', '5:00 PM', '18:00');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(saveEvent).toHaveBeenCalledTimes(1);
    // The offset is minutes west of UTC, as the calendar's update reads it: New York is 300 on 5 Nov (EST), not 240.
    expect(saveEvent).toHaveBeenCalledWith('event-1', { startDate: '2026-11-05', startTime: '14:00', endTime: '18:00', timezoneOffset: 300 });
    expect(refresh).toHaveBeenCalledTimes(1);
    // No "Also move the practice?" question stands between Save and the write.
    expect(document.body.textContent).not.toMatch(/Also move/i);
    expect(haptic).toHaveBeenCalledWith('success');
  });

  it('writes the arrival time into the plan on Save, and does not touch the calendar when only it changed', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    const refresh = vi.fn();
    render(<Harness saveEvent={saveEvent} refresh={refresh} />);
    expect(screen.getByTestId('arrive').textContent).toBe('15');
    fireEvent.click(chip(/^10\s+min$/));
    // The draft only: the plan has not heard of it yet.
    expect(screen.getByTestId('arrive').textContent).toBe('15');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(screen.getByTestId('arrive').textContent).toBe('10');
    expect(saveEvent).not.toHaveBeenCalled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('Cancel after changing the arrival time leaves the plan as it was', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    render(<Harness saveEvent={saveEvent} />);
    fireEvent.click(chip(/^5\s+min$/));
    expect(chip(/^5\s+min$/).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(bar('Cancel'));
    expect(screen.getByTestId('arrive').textContent).toBe('15');
    expect(saveEvent).not.toHaveBeenCalled();
  });

  it('a failed move keeps the sheet open under the calendar’s own message, and the arrival time unsaved', async () => {
    const saveEvent = vi.fn<SaveEvent>(async () => ({ success: false, error: 'An all-day event has no start time.' }));
    const onClose = vi.fn();
    render(<Harness saveEvent={saveEvent} onClose={onClose} />);
    fireEvent.click(chip(/^5\s+min$/));
    pickTime('Ends', '5:00 PM', '18:00');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    const alert = await within(sheet()).findByText('An all-day event has no start time.', undefined, { timeout: 2000 });
    expect(alert.getAttribute('role')).toBe('alert');
    expect(onClose).not.toHaveBeenCalled();
    expect(haptic).toHaveBeenCalledWith('error');
    expect(screen.getByTestId('arrive').textContent).toBe('15');
    // Still there to try again.
    expect(bar('Save').disabled).toBe(false);
  });

  it('a write that throws says so in our words', async () => {
    const saveEvent = vi.fn<SaveEvent>(async () => {
      throw new Error('network');
    });
    render(<Harness saveEvent={saveEvent} />);
    pickTime('Ends', '5:00 PM', '18:00');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(await within(sheet()).findByText('Couldn’t move the practice. Try again.')).toBeTruthy();
  });

  it('turns Save off while Ends is not after Starts, and says why', () => {
    render(<Harness saveEvent={ok} />);
    pickTime('Starts', '2:00 PM', '18:00');
    expect(bar('Save').disabled).toBe(true);
    expect(win(sheet())).toContain('Ends must be after it starts.');
    // The fits line steps aside rather than say something untrue.
    expect(win(sheet())).not.toContain('Your plan takes');
    pickTime('Ends', '5:00 PM', '19:00');
    expect(bar('Save').disabled).toBe(false);
    expect(win(sheet())).not.toContain('Ends must be after it starts.');
  });

  it('with no end time, Ends reads “Add an end time” and there is no fits line', () => {
    render(<Harness saveEvent={ok} end={null} />);
    expect(field('Ends', 'Add an end time')).toBeTruthy();
    expect(win(sheet())).not.toContain('Your plan takes');
    expect(bar('Save').disabled).toBe(false);
  });

  it('Extend opens with Ends already set as an unsaved change, and writes it once on Save', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    render(<Harness saveEvent={saveEvent} endPreset="17:20" plannedMin={200} />);
    expect(field('Ends', '5:20 PM')).toBeTruthy();
    expect(win(sheet())).toContain('Your plan takes 3 h 20 min, so 5:20 PM fits.');
    expect(saveEvent).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(saveEvent).toHaveBeenCalledTimes(1);
    expect(saveEvent).toHaveBeenCalledWith('event-1', expect.objectContaining({ startTime: '14:00', endTime: '17:20' }));
  });

  it('Players arrive early offers On time, 5 to 20 min, and a stored 25 or 30 as the chosen chip', () => {
    const { unmount } = render(<Harness saveEvent={ok} arrivalBufferMin={10} />);
    for (const name of [/^On time$/, /^5\s+min$/, /^10\s+min$/, /^15\s+min$/, /^20\s+min$/]) expect(chip(name)).toBeTruthy();
    expect(within(sheet()).queryByRole('button', { name: /^25\s+min$/, hidden: true })).toBeNull();
    expect(chip(/^10\s+min$/).getAttribute('aria-pressed')).toBe('true');
    unmount();
    cleanup();
    render(<Harness saveEvent={ok} arrivalBufferMin={25} />);
    expect(chip(/^25\s+min$/).getAttribute('aria-pressed')).toBe('true');
    expect(within(sheet()).queryByRole('button', { name: /^30\s+min$/, hidden: true })).toBeNull();
  });

  it('a preview writes no event and only closes', async () => {
    const saveEvent = vi.fn<SaveEvent>(ok);
    const onClose = vi.fn();
    render(<Harness saveEvent={saveEvent} previewing onClose={onClose} />);
    pickTime('Ends', '5:00 PM', '18:00');
    await act(async () => {
      fireEvent.click(bar('Save'));
    });
    expect(saveEvent).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
