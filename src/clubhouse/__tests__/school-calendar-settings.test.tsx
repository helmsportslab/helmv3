import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import './dialog-polyfill';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
const data = vi.hoisted(() => ({ terms: [] as unknown[] | null, breaks: [] as unknown[] | null }));
vi.mock('../data/class-day', async (orig) => ({
  ...(await orig<typeof import('../data/class-day')>()),
  loadTeamTerms: async () => data.terms,
  loadTeamBreaks: async () => data.breaks,
}));
vi.mock('../lib/use-class-day', () => ({ refetchTeamClassDay: vi.fn() }));
const actions = vi.hoisted(() => ({ saveTeamTerm: vi.fn(), addTeamBreak: vi.fn(), removeTeamBreak: vi.fn() }));
vi.mock('@/app/golf/actions/class-status', () => actions);

import type { ChClassTerm } from '@/lib/golf/class-day-shape';
import { coachData } from '../preview/fixtures-settings';
import { ToastProvider } from '../ui/Toast';
import { newTermLabel, SchoolCalendarCard, SchoolCalendarPhone, termsToShow } from '../screens/settings/school-calendar';

const term = (id: string, label: string, classesStart: string, classesEnd: string, examsEnd: string): ChClassTerm => ({ id, label, classesStart, classesEnd, examsEnd, timeZone: 'America/New_York', phase: 'classes' });
const FALL = term('t1', 'Fall 2026', '2026-08-24', '2026-12-11', '2026-12-18');
const SPRING = term('t2', 'Spring 2027', '2027-01-11', '2027-04-30', '2027-05-07');
const wrap = ({ children }: { children: ReactNode }) => <ToastProvider scope="t">{children}</ToastProvider>;
const forms = [
  ['desktop', SchoolCalendarCard],
  ['phone', SchoolCalendarPhone],
] as const;

beforeEach(() => {
  data.terms = [];
  data.breaks = [];
  for (const f of Object.values(actions)) f.mockReset();
  // A Sunday, 10 PM in New York: Home's class line shows nothing then.
  vi.useFakeTimers({ toFake: ['Date'], now: Date.parse('2026-10-26T02:00:00Z') });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe.each(forms)('Settings, Team: School calendar on %s (CH-8321, CAL-C30)', (_form, View) => {
  const open = () => render(<View teamId="team-1" teamTimeZone="America/New_York" />, { wrapper: wrap });
  const ready = (name: string | RegExp) => waitFor(() => expect((screen.getByRole('button', { name }) as HTMLButtonElement).disabled).toBe(false));

  it('shows for a team with no classes, on a Sunday, and opens the term sheet with the usual dates to check', async () => {
    open();
    expect(screen.getByRole('heading', { name: 'School calendar' })).toBeTruthy();
    await ready(/Add a term/);
    await userEvent.click(screen.getByRole('button', { name: /Add a term/ }));
    const dialog = await screen.findByRole('dialog');
    expect((within(dialog).getByLabelText('Term name') as HTMLInputElement).value).toBe('Fall 2026');
    expect(within(dialog).getByText(/These are typical dates\. Check them against your college’s calendar\./)).toBeTruthy();
  });

  it('lists the terms still to come, soonest first, and opens the one that was tapped', async () => {
    data.terms = [SPRING, FALL];
    open();
    await screen.findByText('Fall 2026', { ignore: 'em' });
    const text = document.body.textContent ?? '';
    expect(text.indexOf('Fall 2026')).toBeLessThan(text.indexOf('Spring 2027'));
    expect(text).toContain('Aug 24 to Dec 18');
    await userEvent.click(screen.getByRole('button', { name: /Spring 2027/ }));
    const dialog = await screen.findByRole('dialog');
    expect((within(dialog).getByLabelText('Term name') as HTMLInputElement).value).toBe('Spring 2027');
    expect((within(dialog).getByLabelText('Exams end') as HTMLInputElement).value).toBe('Fri, May 7, 2027');
  });

  it('opens the sheet for days with no classes, and reads the dates again when it closes', async () => {
    open();
    await ready(/Mark days|Days with no classes/);
    await userEvent.click(screen.getByRole('button', { name: /Mark days|Days with no classes/ }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('heading', { name: 'Mark a day with no classes' })).toBeTruthy();
    data.breaks = [{ id: 'b1', startsOn: '2026-11-25', endsOn: '2026-11-29', label: null }];
    await userEvent.click(within(dialog).getAllByRole('button', { name: 'Close' })[0]!);
    expect(await screen.findByText('Nov 25 to 29')).toBeTruthy();
  });

  it('says so when the dates didn’t load, and tries again (CH-8219)', async () => {
    data.terms = null;
    open();
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-8219"]')).not.toBeNull());
    expect(screen.queryByRole('button', { name: /Add a term/ })).toBeNull();
    data.terms = [FALL];
    await userEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(await screen.findByText('Fall 2026', { ignore: 'em' })).toBeTruthy();
  });
});

describe('which terms are listed', () => {
  it('drops a term whose exams have ended, but keeps the latest when nothing is left', () => {
    expect(termsToShow([SPRING, FALL], '2026-12-19').map((t) => t.id)).toEqual(['t2']);
    expect(termsToShow([SPRING, FALL], '2027-06-01').map((t) => t.id)).toEqual(['t2']);
    expect(termsToShow([], '2027-06-01')).toEqual([]);
  });
  it('a new term is not named after one the team already has', () => {
    expect(newTermLabel([], '2026-10-25')).toBe('Fall 2026');
    expect(newTermLabel([FALL], '2026-10-25')).toBeNull();
  });
});

describe('Settings, Team holds it', () => {
  it('on both forms, even when the team’s other reads failed', async () => {
    const { TeamSection } = await import('../screens/settings/Team');
    const { TeamPhone } = await import('../screens/settings/phone/TeamPhone');
    const writes = { refresh: vi.fn(), staff: { list: async () => ({ success: true, data: [] }), pending: async () => ({ success: true, data: [] }) } } as never;
    for (const View of [TeamSection, TeamPhone]) {
      const { unmount } = render(<View data={coachData()} writes={writes} onSection={() => {}} />, { wrapper: wrap });
      expect(screen.getByRole('heading', { name: 'School calendar' })).toBeTruthy();
      expect(document.body.textContent).not.toContain('new rounds and events');
      unmount();
    }
  });
});
