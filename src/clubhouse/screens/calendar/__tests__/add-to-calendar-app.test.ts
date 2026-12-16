import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * NA-6 in the app (native premium pass, 2026-12-16): Add to Calendar reads the event as the calendar file gives it
 * (`?format=json`, the same access) and fills in iOS's New Event sheet. Saved is the person's write landing (`success`);
 * cancelled is silent; a failed read or a failed sheet says so (error haptic and the peek's toast).
 */
const shell = vi.hoisted(() => ({ addEventToCalendar: vi.fn(), hasShellCapability: vi.fn(() => true) }));
vi.mock('@/lib/native/helm-shell', () => shell);
const hapticSpy = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic: hapticSpy }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn() }));
vi.mock('@/lib/utils/capacitor', () => ({ isNativeApp: () => true }));
vi.mock('@/app/golf/actions/calendar-feeds', () => ({ getCalendarFeeds: vi.fn() }));

import { addToCalendarInApp } from '../add-to-calendar';

const ID = '6f1c2a90-aaaa-4bbb-8ccc-000000000001';
const DRAFT = { title: 'Qualifier, round 1', location: 'Stonewall Links', allDay: false, start: '2026-12-05T15:00:00.000Z', end: null };
let fetchSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  hapticSpy.mockClear();
  shell.addEventToCalendar.mockReset();
  fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(DRAFT), { status: 200 }));
});
afterEach(() => vi.restoreAllMocks());

describe('addToCalendarInApp', () => {
  it('reads the event’s JSON form, uncached, and hands it to the sheet; saved plays success', async () => {
    shell.addEventToCalendar.mockResolvedValue('saved');
    const failed = vi.fn();
    await addToCalendarInApp(ID, failed);
    expect(fetchSpy).toHaveBeenCalledWith(`/api/calendar/events/${ID}/ics?format=json`, expect.objectContaining({ credentials: 'same-origin', cache: 'no-store' }));
    expect(shell.addEventToCalendar).toHaveBeenCalledWith(DRAFT);
    expect(hapticSpy).toHaveBeenCalledWith('success');
    expect(failed).not.toHaveBeenCalled();
  });

  it('cancelled is the person’s choice: silent, no toast', async () => {
    shell.addEventToCalendar.mockResolvedValue('cancelled');
    const failed = vi.fn();
    await addToCalendarInApp(ID, failed);
    expect(hapticSpy).not.toHaveBeenCalled();
    expect(failed).not.toHaveBeenCalled();
  });

  it('a read that fails (404, offline) never opens the sheet and says so', async () => {
    fetchSpy.mockResolvedValueOnce(new Response('Not found', { status: 404 }));
    const failed = vi.fn();
    await addToCalendarInApp(ID, failed);
    expect(shell.addEventToCalendar).not.toHaveBeenCalled();
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(failed).toHaveBeenCalledTimes(1);
    fetchSpy.mockRejectedValueOnce(new TypeError('offline'));
    await addToCalendarInApp(ID, failed);
    expect(failed).toHaveBeenCalledTimes(2);
  });

  it('a sheet that fails to open says so', async () => {
    shell.addEventToCalendar.mockResolvedValue('failed');
    const failed = vi.fn();
    await addToCalendarInApp(ID, failed);
    expect(hapticSpy).toHaveBeenCalledWith('error');
    expect(failed).toHaveBeenCalledTimes(1);
  });
});
