// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QcSeam } from '../../../../../shell/quick-chat/qc-seam';
import '../../../../../__tests__/dialog-polyfill';
import { TimeSheetA } from '../TimeSheetA';

vi.mock('../../../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-ask', () => ({ readQuickChatWeek: vi.fn(() => Promise.resolve(null)) }));

const WEEK = {
  days: [{ date: '2026-11-05', hasEvent: true }],
  items: [{ title: 'Film', start: '2026-11-05T17:30:00Z', end: '2026-11-05T18:30:00Z' }],
  timeZone: 'UTC',
};
const sheet = (onDone = vi.fn(), week: typeof WEEK | null = WEEK) =>
  render(
    <QcSeam.Provider value={{ week: week ?? undefined }}>
      <TimeSheetA open onClose={vi.fn()} initial={{ date: '2026-11-05', start: '14:00', end: '17:00' }} name="Thursday practice" busy={false} error={null} onDone={onDone} />
    </QcSeam.Provider>,
  );
const type = (label: string, text: string) => {
  const box = screen.getByLabelText(label);
  fireEvent.change(box, { target: { value: text } });
  fireEvent.blur(box);
};

afterEach(cleanup);

describe('the time sheet (option A, BUILD step 9)', () => {
  it('says the day fits before anything is changed, and keeps Done off', () => {
    sheet();
    expect(screen.getByText('Fits. Ends before Film at 5:30 PM.')).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Done' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('moves the end with the start, names the clash, and fixes it in one tap', () => {
    const done = vi.fn();
    sheet(done);
    type('Starts', '3:00 PM');
    expect(screen.getByText(/Runs into Film at 5:30 PM\./)).toBeTruthy();
    expect(screen.getByText(/would end at 6 PM, so players are booked twice for 30 minutes/)).toBeTruthy();
    expect(screen.getByText('Kept when you move the start')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'End at 5:30 PM' }));
    expect(screen.getByText('Fits. Ends before Film at 5:30 PM.')).toBeTruthy();
    expect(screen.getByText('2 hours 30 min')).toBeTruthy();
    expect(screen.getByText('You changed the end')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(done).toHaveBeenCalledWith({ start: '15:00', end: '17:30' });
  });

  it('lets a clash stand when the coach keeps it', () => {
    sheet();
    type('Starts', '3:00 PM');
    fireEvent.click(screen.getByRole('button', { name: 'Keep 3 to 6 PM' }));
    expect(screen.queryByText(/Runs into Film/)).toBeNull();
    expect(screen.getByText(/Kept 3 to 6 PM, running into Film/)).toBeTruthy();
  });

  it('does not claim the day was checked when the read failed', () => {
    sheet(vi.fn(), null);
    expect(screen.getByText(/could not be read, so it is not checked for clashes/)).toBeTruthy();
    expect(screen.queryByText(/^Fits/)).toBeNull();
  });
});
