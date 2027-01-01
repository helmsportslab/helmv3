import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { addDays } from '../screens/calendar/model';
import type { ChCsvFile } from '../lib/csv';
import './dialog-polyfill';

const toast = vi.fn();
const replace = vi.fn();
const push = vi.fn();
const saved: ChCsvFile[] = [];
const saveSettings = vi.fn();
const saveAdjustment = vi.fn();
vi.mock('../lib/csv', async (orig) => ({
  ...(await orig<typeof import('../lib/csv')>()),
  saveCsv: async (f: ChCsvFile) => {
    saved.push(f);
    return 'downloaded' as const;
  },
}));
vi.mock('../ui/Toast', async (orig) => ({
  ...(await orig<typeof import('../ui/Toast')>()),
  useToast: () => toast,
  useDelayedToast: () => () => () => {},
}));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn(), refreshing: false }) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, refresh: vi.fn(), replace, back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/golf/dashboard/calendar/hours',
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
vi.mock('@/app/golf/actions/hours', () => ({ saveHoursSettings: (i: unknown) => saveSettings(i), saveHoursAdjustment: (i: unknown) => saveAdjustment(i) }));

const { PracticeHours } = await import('../screens/calendar/hours/PracticeHours');
const { PREVIEW_HOURS, PREVIEW_HOURS_PLAYER } = await import('../preview/fixtures-hours');
const { CrumbProvider } = await import('../shell/crumbs');
const { PhoneChromeProvider } = await import('../shell/phone-chrome');
type Data = typeof PREVIEW_HOURS;

/**
 * Practice hours (launch readiness F-03, P006): the week drafted for each player and read against the limits, the
 * warnings in words with their bylaws, every event with why it counts, the coach's limits and changes, a player's own
 * week, and each state the page can be in.
 */
beforeEach(() => {
  toast.mockReset();
  replace.mockReset();
  push.mockReset();
  saveSettings.mockReset().mockResolvedValue({ success: true });
  saveAdjustment.mockReset().mockResolvedValue({ success: true });
  saved.length = 0;
});
afterEach(cleanup);

const page = (data: Data = PREVIEW_HOURS) =>
  render(
    <LazyMotion features={domAnimation}>
      <CrumbProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <PracticeHours data={data} />
          </div>
        </PhoneChromeProvider>
      </CrumbProvider>
    </LazyMotion>,
  );

const IN_SEASON = { ...PREVIEW_HOURS.settings, fall: { from: '2026-09-07', to: '2026-11-22' } };

const table = () => screen.getByRole('table', { name: 'Practice hours, Week of Mon Nov 9 to Sun Nov 15' });
const rowOf = (name: string) =>
  within(table())
    .getByRole('rowheader', { name: new RegExp(name) })
    .closest('[role="row"]') as HTMLElement;
const cells = (name: string) =>
  within(rowOf(name))
    .getAllByRole('cell')
    .map((c) => c.textContent);
const lineOf = (title: string, day: RegExp) =>
  within(screen.getByRole('region', { name: day }))
    .getByText(title)
    .closest('li') as HTMLElement;


/**
 * The page's warning line. The Export key on the page has a status of its own, empty until it works (component behaviour
 * audit 2026-12-03, B6), so the line is the status that says something.
 */
const warningLine = () => screen.getAllByRole('status').find((s) => s.textContent !== '')!;

describe('Practice hours · the coach’s week', () => {
  it('60180 drafts each player’s week from the calendar and attendance: a day a column, the week against its limit, the days off', () => {
    page();
    expect(screen.getByRole('heading', { level: 1, name: 'Practice hours' })).toBeTruthy();
    expect(screen.getByText('Demo University Golf · NCAA Division I · Playing season')).toBeTruthy();
    expect(screen.getByText('4 a day · 20 a week · 1 day off')).toBeTruthy();
    expect(screen.getByText(/No season dates set, so every week counts as in season\. Limits from your division in Settings > Team\./) /* L-070 */).toBeTruthy();
    // Ava travels: practice Mon to Wed, the practice round the day before counts 3, the two tournament days 3 each.
    expect(cells('Ava Lindqvist')).toEqual(['4', '3.5', '4', '3', '3', '3', 'Off', '20.5 of 20 7.5 done, 13 planned', '1']);
    // Theo's evening session takes Monday to 6.
    expect(cells('Theo Marchetti')).toEqual(['6', '3.5', '4', '3', '3', '3', 'Off', '22.5 of 20 9.5 done, 13 planned', '1']);
    // Mila missed Wednesday's practice (no-show): only the briefing counts that day.
    expect(cells('Mila Okafor')).toEqual(['4', '3.5', '1', '3', '3', '3', 'Off', '17.5 of 20 7.5 done, 10 planned', '1']);
    // Jonah stays home: Saturday's practice has no times, so the day and the week say they may be short.
    expect(cells('Jonah Reyes')).toEqual(['4', '3.5', '4', 'Off', 'Off', '0+', 'Off', '11.5+ of 20 7.5 done, 4 planned', '3']);
  });

  it('CH-6881 60181 says who has a warning, each in words with the bylaw behind it, and marks the cell it is about', () => {
    page();
    expect(warningLine().textContent).toBe('2 players with a warning');
    expect(warningLine().getAttribute('data-ch-code')).toBe('CH-6881');
    const theo = rowOf('Theo Marchetti').parentElement!;
    expect(within(theo).getByText('Mon, Nov 9: 6 hours, over the 4-hour day')).toBeTruthy();
    expect(within(theo).getByText('9.5 hours done and 13 planned will reach 22.5 this week, over 20')).toBeTruthy();
    expect(within(theo).getAllByText('Bylaw 17.1.7.1')).toHaveLength(2);
    const [mon] = within(rowOf('Theo Marchetti')).getAllByRole('cell');
    expect(mon!.className).toContain('is-warn');
    expect(
      within(rowOf('Mila Okafor'))
        .getAllByRole('cell')
        .some((c) => c.className.includes('is-warn')),
    ).toBe(false);
  });

  it('60182 lists every event of the week by day with whether it counted, how much and why', () => {
    page();
    expect(lineOf('Practice round', /Thu, Nov 12/).textContent).toContain('Practice round at the tournament site the day before: counts 3');
    expect(lineOf('Travel to Pinehurst', /Thu, Nov 12/).textContent).toContain('Travel isn’t countable');
    expect(lineOf('Travel to Pinehurst', /Thu, Nov 12/).className).toContain('is-out');
    expect(lineOf('Pinehurst Invitational', /Fri, Nov 13/).textContent).toContain('Competition day: counts 3');
    expect(lineOf('Team practice', /Tue, Nov 10/).textContent).toMatch(/2:00 – 5:30 PM · 5 players.*Counts what it ran.*3\.5/);
    // The rules it is read against, with their bylaws, and what the page is for.
    const rules = screen.getByRole('region', { name: 'The rules this week is read against' });
    expect(within(rules).getByText('NCAA Division I Manual 2026-27')).toBeTruthy();
    expect(within(rules).getByText(/for your compliance office, which keeps the official record/)).toBeTruthy();
  });

  it('CH-6381 says which counted events have no times, and what the coach can do about it', () => {
    page();
    const note = document.querySelector('[data-ch-code="CH-6381"]')!;
    expect(note.textContent).toContain('Practice at home has no times, so its hours aren’t counted');
    expect(note.textContent).toContain('or count each as a standard');
  });

  it('CH-6381 asks once to count each as a standard, and after yes both all day practices count as it (CAL-C18)', async () => {
    const user = userEvent.setup();
    const allDay = (id: string, date: string) => ({ ...PREVIEW_HOURS.events.find((e) => e.type === 'practice')!, id, title: 'Practice', date, start: null, end: null, allDay: true, invitedList: false, people: [], rsvp: {} });
    const data: Data = { ...PREVIEW_HOURS, untimedHours: null, events: [allDay('a', '2026-11-09'), allDay('b', '2026-11-10')], marks: {}, adjustments: {} };
    const { unmount } = page(data);
    const note = document.querySelector<HTMLElement>('[data-ch-code="CH-6381"]')!;
    expect(note.textContent).toContain('2 events have no times');
    // No practice this week had times, so the page makes no figure up: the coach writes it.
    const field = within(note).getByLabelText('Count each as') as HTMLInputElement;
    expect(field.value).toBe('');
    await user.type(field, '30');
    await user.click(within(note).getByRole('button', { name: 'Count them' }));
    expect((await within(note).findByRole('alert')).textContent).toMatch(/hours/i);
    expect(saveSettings).not.toHaveBeenCalled();
    await user.clear(field);
    await user.type(field, '2.5');
    await user.click(within(note).getByRole('button', { name: 'Count them' }));
    await waitFor(() => expect(saveSettings).toHaveBeenCalledWith({ teamId: data.teamId, settings: data.settings, untimedHours: 2.5 }));
    unmount();
    page({ ...data, untimedHours: 2.5 });
    expect(document.querySelector('[data-ch-code="CH-6381"]')).toBeNull();
    expect(cells('Ava Lindqvist')[7]).toBe('5 of 20');
    expect(screen.getAllByText(/No times: counts your 2\.5-hour standard/)).toHaveLength(2);
  });

  it('CH-6381 starts the question from what this week’s other practices ran, and never asks a player', () => {
    const { unmount } = page({ ...PREVIEW_HOURS, untimedHours: null });
    expect((screen.getByLabelText('Count it as') as HTMLInputElement).value).toBe('3.5');
    unmount();
    page({ ...PREVIEW_HOURS_PLAYER, untimedHours: null });
    expect(screen.queryByRole('button', { name: /^Count (it|them)$/ })).toBeNull();
  });

  it('CH-6082 60982 exports the week: a row a player a day and a row for the week, as the page drafts it', async () => {
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole('button', { name: /Export/ }));
    await waitFor(() => expect(saved).toHaveLength(1));
    const f = saved[0]!;
    expect(f.name).toMatch(/practice-hours/);
    expect(f.rows).toHaveLength(5 * 8);
    expect(f.rows.find((r) => r[1] === 'Theo Marchetti' && r[4] === 'Week')).toEqual([
      '2026-11-09',
      'Theo Marchetti',
      'So',
      null,
      'Week',
      22.5,
      '9.5 done, 13 planned',
      1,
      '9.5 hours done and 13 planned will reach 22.5 this week, over 20',
    ]);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Practice hours exported · 5 players' }));
  });

  it('60183 steps a week at a time through the address, and back to this week', async () => {
    const user = userEvent.setup();
    page();
    expect(screen.queryByRole('button', { name: 'This week' })).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Next week' }));
    expect(replace).toHaveBeenCalledWith('/golf/dashboard/calendar/hours?date=2026-11-16', { scroll: false });
    await user.click(screen.getByRole('button', { name: 'Previous week' }));
    expect(replace).toHaveBeenLastCalledWith('/golf/dashboard/calendar/hours?date=2026-11-02', { scroll: false });
    cleanup();
    page({ ...PREVIEW_HOURS, today: '2026-11-20' });
    await user.click(screen.getByRole('button', { name: 'This week' }));
    expect(replace).toHaveBeenLastCalledWith('/golf/dashboard/calendar/hours', { scroll: false });
  });
});

describe('Practice hours · the coach’s changes', () => {
  it('CH-6180 60980 the limits sheet checks what the save checks, then saves Custom limits', async () => {
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole('button', { name: 'Limits' }));
    const sheet = await screen.findByRole('dialog', { name: 'Practice hour limits' });
    await user.selectOptions(within(sheet).getByLabelText('Association'), 'custom');
    await user.type(within(sheet).getByLabelText('Hours a day'), '25');
    await user.click(within(sheet).getByRole('button', { name: 'Save limits' }));
    const problem = await within(sheet).findByRole('alert');
    expect(problem.textContent).toBe('A day’s limit is more than 0 and up to 24 hours.');
    expect(problem.getAttribute('data-ch-code')).toBe('CH-6180');
    expect(saveSettings).not.toHaveBeenCalled();
    await user.clear(within(sheet).getByLabelText('Hours a day'));
    await user.type(within(sheet).getByLabelText('Hours a day'), '5');
    await user.type(within(sheet).getByLabelText('Hours a week'), '24');
    await user.click(within(sheet).getByRole('button', { name: 'Save limits' }));
    await waitFor(() => expect(saveSettings).toHaveBeenCalledTimes(1));
    expect(saveSettings.mock.calls[0]![0]).toEqual({
      teamId: PREVIEW_HOURS.teamId,
      settings: { division: 'custom', autonomy: false, weekStartsOn: 1, fall: null, spring: null, custom: { day: 5, week: 24, daysOff: 1 } },
      untimedHours: null,
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Limits saved' }));
  });

  it('CH-6080 a refused save says so and keeps the sheet open', async () => {
    saveSettings.mockResolvedValue({ success: false, error: 'Only a coach of the team can change its limits.', code: 'CH-6080' });
    const user = userEvent.setup();
    page();
    await user.click(screen.getByRole('button', { name: 'Limits' }));
    const sheet = await screen.findByRole('dialog', { name: 'Practice hour limits' });
    await user.type(within(sheet).getByLabelText('Hours an untimed practice counts'), '3');
    await user.click(within(sheet).getByRole('button', { name: 'Save limits' }));
    // Said in the sheet, above its buttons, as every Calendar form does (approved design, 30 Dec 2026), with the server's reason.
    const said = await within(sheet).findByRole('alert');
    expect(said.getAttribute('data-ch-code')).toBe('CH-6080');
    expect(said.textContent).toMatch(/Couldn’t save your limits.*Only a coach of the team can change its limits\./);
    expect(toast).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'Practice hour limits' })).toBeTruthy();
  });

  it('CH-6081 a refused change says so and keeps the sheet open', async () => {
    saveAdjustment.mockResolvedValue({ success: false, error: 'Only a coach of the team can change how an event counts.', code: 'CH-6081' });
    const user = userEvent.setup();
    page();
    await user.click(within(lineOf('Travel briefing', /Wed, Nov 11/)).getByRole('button', { name: 'Change how Travel briefing counts' }));
    const sheet = await screen.findByRole('dialog', { name: 'How Travel briefing counts' });
    await user.click(within(sheet).getByRole('radio', { name: 'Doesn’t count' }));
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    const said = await within(sheet).findByRole('alert');
    expect(said.getAttribute('data-ch-code')).toBe('CH-6081');
    expect(said.textContent).toMatch(/Couldn’t save the change to Travel briefing.*Only a coach of the team can change how an event counts\./);
    expect(toast).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog', { name: 'How Travel briefing counts' })).toBeTruthy();
  });

  it('CH-6181 60981 changes how one event counts: not countable with a note, or a figure of its own', async () => {
    const user = userEvent.setup();
    page();
    await user.click(within(lineOf('Travel briefing', /Wed, Nov 11/)).getByRole('button', { name: 'Change how Travel briefing counts' }));
    let sheet = await screen.findByRole('dialog', { name: 'How Travel briefing counts' });
    await user.click(within(sheet).getByRole('radio', { name: 'Doesn’t count' }));
    await user.type(within(sheet).getByLabelText('Note'), 'Academic meeting');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveAdjustment).toHaveBeenCalledTimes(1));
    expect(saveAdjustment.mock.calls[0]![0]).toEqual({
      teamId: PREVIEW_HOURS.teamId,
      eventId: 'h-meet',
      adjustment: { counted: false, hours: null, note: 'Academic meeting' },
    });
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: 'Travel briefing doesn’t count' }));
    cleanup();
    page();
    await user.click(within(lineOf('Team practice', /Mon, Nov 9/)).getByRole('button', { name: 'Change how Team practice counts' }));
    sheet = await screen.findByRole('dialog', { name: 'How Team practice counts' });
    await user.click(within(sheet).getByRole('radio', { name: 'Set hours' }));
    const hours = within(sheet).getByLabelText('Hours for each player on it');
    expect((hours as HTMLInputElement).value).toBe('4');
    await user.clear(hours);
    await user.type(hours, '30');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect((await within(sheet).findByRole('alert')).getAttribute('data-ch-code')).toBe('CH-6181');
    await user.clear(hours);
    await user.type(hours, '3.5');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveAdjustment).toHaveBeenCalledTimes(2));
    expect(saveAdjustment.mock.calls[1]![0]).toEqual({ teamId: PREVIEW_HOURS.teamId, eventId: 'h-mon', adjustment: { counted: true, hours: 3.5, note: null } });
  });

  it('a changed event reads as the coach’s change, to the coach and to a player, and the figures follow it', () => {
    page({
      ...PREVIEW_HOURS,
      adjustments: { 'h-theo': { counted: false, hours: null, note: 'Academic meeting' }, 'h-tue': { counted: true, hours: 3, note: null } },
    });
    expect(lineOf('Short game with Theo', /Mon, Nov 9/).textContent).toContain('Doesn’t count: Academic meeting');
    expect(lineOf('Team practice', /Tue, Nov 10/).textContent).toContain('Counts 3 (your change)');
    expect(cells('Theo Marchetti').slice(0, 2)).toEqual(['4', '3']);
    cleanup();
    page({ ...PREVIEW_HOURS_PLAYER, adjustments: { 'h-tue': { counted: true, hours: 3, note: null } } });
    expect(lineOf('Team practice', /Tue, Nov 10/).textContent).toContain('Counts 3 (your coach’s change)');
  });

  it('CH-6283 with the hours tables not there yet, the week still drafts on the defaults and the page says saving waits', () => {
    page({ ...PREVIEW_HOURS, storeMissing: true, settingsFrom: 'default' });
    expect(document.querySelector('[data-ch-code="CH-6283"]')!.textContent).toContain('Your own limits and changes can’t be saved yet');
    expect(screen.queryByRole('button', { name: 'Limits' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Change how/ })).toHaveLength(0);
    expect(cells('Ava Lindqvist')).toHaveLength(9);
  });
});

describe('Practice hours · a player’s own week', () => {
  it('60184 a player sees their own week and why each event counts, with no limits or changes', () => {
    page(PREVIEW_HOURS_PLAYER);
    expect(screen.getByRole('heading', { level: 1, name: 'Your practice hours' })).toBeTruthy();
    // Their one week is the first card, not a table of one row (1 Jan 2027): the same seven days, total and days off.
    expect(screen.queryByRole('table')).toBeNull();
    const week = screen.getByRole('region', { name: 'Your week' });
    const days = within(week).getByRole('list', { name: 'Hours each day, against a limit of 4' });
    expect(within(days).getAllByRole('listitem').map((d) => d.querySelector('.ch-hrs-day__v')!.textContent)).toEqual(['4', '3.5', '4', 'Off', 'Off', '0+', 'Off']);
    expect(week.textContent).toContain('11.5+ of 20 7.5 done, 4 planned');
    expect(screen.getByRole('region', { name: 'Your day off' }).textContent).toContain('3 days off this week');
    expect(document.querySelectorAll('[data-hrs-who]')).toHaveLength(0);
    expect(document.body.textContent).not.toMatch(/Ava|Theo|Mila|Nora/);
    expect(screen.queryByRole('button', { name: 'Limits' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Change how/ })).toHaveLength(0);
    expect(screen.queryByText('Practice round')).toBeNull();
    expect(screen.getByText(/Your coach and compliance office keep the official record/)).toBeTruthy();
  });
});

describe('Practice hours · at a glance (1 Jan 2027)', () => {
  const tile = (name: string) => screen.getByRole('region', { name });
  it('the head leads with the player closest to the limit, and opens what their week is made of', () => {
    page();
    const lead = screen.getByRole('button', { name: /Over the limit.*Theo Marchetti.*22\.5.*of 20 hours.*2\.5 over · 9\.5 done, 13 planned/ });
    const who = within(rowOf('Theo Marchetti')).getByRole('button');
    expect(who.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(lead);
    expect(who.getAttribute('aria-expanded')).toBe('true');
    expect(document.activeElement).toBe(who);
    const made = document.querySelector('.ch-hrs-pw')!;
    expect(made.textContent).toContain('Short game with Theo');
    expect(made.querySelector('a')!.getAttribute('href')).toMatch(/^\/golf\/dashboard\/calendar\?date=2026-11-09&event=/);
    fireEvent.click(who);
    expect(who.getAttribute('aria-expanded')).toBe('false');
  });

  it('a day opens on its events in What counted, and a day with none is not a button', () => {
    page();
    fireEvent.click(within(tile('Day by day')).getByRole('button', { name: /Mon, Nov 9: 6 hours at most, with a warning/ }));
    expect((document.activeElement as HTMLElement).dataset.hrsDay).toBe('2026-11-09');
    expect(within(tile('Day by day')).queryByRole('button', { name: /Nov 15/ })).toBeNull();
  });

  it('a week turns the page to it, and the week on the page goes nowhere', () => {
    page({ ...PREVIEW_HOURS, settings: IN_SEASON });
    const weeks = within(tile('Week by week'));
    fireEvent.click(weeks.getByRole('button', { name: /^This week/ }));
    expect(replace).not.toHaveBeenCalled();
    fireEvent.click(weeks.getByRole('button', { name: /^Last week, Nov 2 to Nov 8: 9 hours of 20/ }));
    expect(replace.mock.calls.at(-1)![0]).toContain('2026-11-02');
    expect(tile('Week by week').textContent).toContain('Next week has 14 planned, 6 left');
  });

  it('a short player is named and opens on their row', () => {
    page({ ...PREVIEW_HOURS, settings: { ...PREVIEW_HOURS.settings, division: 'custom', custom: { day: 4, week: 20, daysOff: 2 } } });
    fireEvent.click(within(tile('Days off')).getByRole('button', { name: 'Ava and 2 more need 2' }));
    expect(within(rowOf('Ava Lindqvist')).getByRole('button').getAttribute('aria-expanded')).toBe('true');
  });

  it('says the other weeks didn’t load, and leaves them out of a week that is itself partial', () => {
    page({ ...PREVIEW_HOURS, weeks: null });
    expect(within(tile('Week by week')).getByRole('button', { name: 'Try again' })).toBeTruthy();
    cleanup();
    page({ ...PREVIEW_HOURS, weeks: null, partial: true });
    expect(screen.queryByRole('region', { name: 'Week by week' })).toBeNull();
  });

  it('with nothing countable there are no day or days-off cards, and the head says so', () => {
    page({ ...PREVIEW_HOURS, events: [] });
    expect(screen.queryByRole('region', { name: 'Day by day' })).toBeNull();
    expect(screen.queryByRole('region', { name: 'Days off' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Closest to the limit' }).textContent).toContain('Nothing countable is on the calendar');
  });

  it('a player’s head is the hours they have left', () => {
    page({ ...PREVIEW_HOURS_PLAYER, settings: IN_SEASON });
    const lead = screen.getByRole('group', { name: 'Hours left this week' });
    expect(lead.textContent).toBe('Hours left this week8.5of 207.5 done, 4 planned · leaves out an event with no times');
  });

  it('another week is “that week”, and one that is over reads what it came to, not hours left', () => {
    page({ ...PREVIEW_HOURS_PLAYER, settings: IN_SEASON, today: '2026-11-20' });
    expect(screen.queryByRole('group', { name: /Hours left/ })).toBeNull();
    expect(screen.getByRole('group', { name: 'Your hours that week' }).textContent).toContain('11.5+of 20 hours');
    cleanup();
    page({ ...PREVIEW_HOURS_PLAYER, settings: IN_SEASON, today: '2026-11-04' });
    expect(screen.getByRole('group', { name: 'Hours left that week' }).textContent).toContain('8.5of 20');
  });

  const turned = (data: Data) => (
    <LazyMotion features={domAnimation}>
      <CrumbProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            <PracticeHours data={data} />
          </div>
        </PhoneChromeProvider>
      </CrumbProvider>
    </LazyMotion>
  );
  it('after the page turns to another week, a day still goes to its events', async () => {
    const next = PREVIEW_HOURS.days.map((d) => addDays(d, 7));
    const { rerender, container } = render(turned(PREVIEW_HOURS));
    rerender(turned({ ...PREVIEW_HOURS, days: next, events: PREVIEW_HOURS.events.map((e) => ({ ...e, date: addDays(e.date, 7) })) }));
    await waitFor(() => expect(container.querySelectorAll('[data-hrs-body]')).toHaveLength(1));
    const day = within(tile('Day by day')).getAllByRole('button')[0]!;
    fireEvent.click(day);
    expect((document.activeElement as HTMLElement).dataset.hrsDay).toMatch(/^2026-11-(1[6-9]|2[0-2])$/);
  });

  it('a Division III team with no day off together is not told that everyone has theirs', () => {
    const one = PREVIEW_HOURS.people[0]!.id;
    const two = PREVIEW_HOURS.people[1]!.id;
    const base = PREVIEW_HOURS.events.find((e) => e.type === 'practice' && e.start != null)!;
    const events = PREVIEW_HOURS.days.map((date, i) => ({ ...base, id: `d${i}`, date, people: i === 0 ? [one] : i === 1 ? [two] : [one, two], invitedList: true }));
    page({ ...PREVIEW_HOURS, people: PREVIEW_HOURS.people.slice(0, 2), marks: {}, adjustments: {}, settings: { ...PREVIEW_HOURS.settings, division: 'd3' }, events });
    const off = tile('Days off').textContent;
    expect(off).toMatch(/0\s*days with the whole team off/);
    expect(off).toContain('One is needed');
    expect(off).not.toContain('have their');
  });

  it('with no season dates nothing says how much is left or that the days off are enough', () => {
    page();
    expect(tile('Week by week').textContent).toContain('Next week has 14 planned');
    expect(tile('Week by week').textContent).not.toContain('left');
    expect(tile('Days off').textContent).toContain('players have a day off');
  });

  it('with no season dates a player is not told hours left: the limit may be the lower one', () => {
    page(PREVIEW_HOURS_PLAYER);
    expect(screen.queryByRole('group', { name: 'Hours left this week' })).toBeNull();
    expect(screen.getByRole('group', { name: 'Your hours this week' }).textContent).toContain('11.5+hours');
  });
});

describe('Practice hours · Division III', () => {
  it('CH-6383 says once, above the players, that the whole team had no day off, with the bylaw', () => {
    const days = PREVIEW_HOURS.days.map((date, i) => ({ ...PREVIEW_HOURS.events[0]!, id: `d${i}`, date }));
    page({ ...PREVIEW_HOURS, settings: { ...PREVIEW_HOURS.settings, division: 'd3' }, events: days });
    const note = document.querySelector('[data-ch-code="CH-6383"]')!;
    expect(note.textContent).toContain('No day off for the whole team this week');
    expect(note.textContent).toContain('Bylaw 17.1.4.1');
    expect(warningLine().textContent).toBe('A team warning');
    expect(screen.queryByText('No day off this week')).toBeNull();
  });
});

describe('Practice hours · states', () => {
  it('CH-6280 the week’s events didn’t load: no figures at all, never zeros', () => {
    page({ ...PREVIEW_HOURS, eventsError: true, events: [] });
    expect(document.querySelector('[data-ch-code="CH-6280"]')).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('CH-6282 the roster didn’t load (coach)', () => {
    page({ ...PREVIEW_HOURS, membersError: true, people: [] });
    expect(document.querySelector('[data-ch-code="CH-6282"]')).not.toBeNull();
    expect(screen.queryByRole('table')).toBeNull();
  });

  it('CH-6286 a player’s own row didn’t load (the roster read failed): never an empty week or "No warnings this week"', () => {
    page({ ...PREVIEW_HOURS_PLAYER, membersError: true, people: [] });
    expect(document.querySelector('[data-ch-code="CH-6286"]')!.textContent).toMatch(/Your hours didn’t load.*Nothing was changed/);
    expect(within(document.querySelector<HTMLElement>('[data-ch-code="CH-6286"]')!).getByRole('button', { name: 'Try again' })).toBeTruthy();
    expect(screen.queryByRole('table')).toBeNull();
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.queryByText('No warnings this week')).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-6382"]')).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-6282"]')).toBeNull();
  });

  it('CH-6286 a player’s week that read in full with nothing on it is still the honest empty week', () => {
    page({ ...PREVIEW_HOURS_PLAYER, events: [] });
    expect(document.querySelector('[data-ch-code="CH-6286"]')).toBeNull();
    expect(document.querySelector('[data-ch-code="CH-6382"]')!.textContent).toContain('No events this week');
    expect(warningLine().textContent).toBe('No warnings this week');
  });

  it('60688 CH-6285 the saved limits didn’t load: the week reads the defaults and nothing can be saved over them', () => {
    page({ ...PREVIEW_HOURS, settingsError: true, settingsFrom: 'default' });
    expect(document.querySelector('[data-ch-code="CH-6285"]')!.textContent).toContain('Your saved limits didn’t load');
    expect(screen.queryByRole('button', { name: 'Limits' })).toBeNull();
    expect(screen.queryAllByRole('button', { name: /^Change how/ })).toHaveLength(0);
    expect(cells('Ava Lindqvist')).toHaveLength(9);
  });

  it('CH-6281 attendance didn’t load: the week is drafted from invitations and says so', () => {
    page({ ...PREVIEW_HOURS, partial: true, marks: {} });
    expect(document.querySelector('[data-ch-code="CH-6281"]')!.textContent).toContain('drafted from invitations alone');
    expect(cells('Mila Okafor')[2]).toBe('4');
  });

  it('CH-6380 no players on the team yet', () => {
    page({ ...PREVIEW_HOURS, people: [] });
    expect(document.querySelector('[data-ch-code="CH-6380"]')!.textContent).toContain('No players on the team yet');
  });

  it('PRAC-C29 no player is flagged but some events have no times: never an all clear', () => {
    const untimed = PREVIEW_HOURS.events.filter((e) => e.type === 'practice').slice(0, 2).map((e) => ({ ...e, allDay: true, start: null, end: null }));
    page({ ...PREVIEW_HOURS, settings: IN_SEASON, events: untimed });
    expect(warningLine().textContent).toBe('Can’t check this week');
    expect(warningLine().className).toContain('is-warn');
    expect(document.querySelector('[data-ch-code="CH-6381"]')!.textContent).toContain('2 events have no times, so their hours aren’t counted');
  });

  it('PRAC-C29 an event of 12 hours or more says so, never that it has no times', () => {
    const [first] = PREVIEW_HOURS.events.filter((e) => e.type === 'practice');
    page({ ...PREVIEW_HOURS, settings: IN_SEASON, events: [{ ...first!, title: 'Range day', allDay: false, start: 7, end: 21 }] });
    expect(warningLine().textContent).toBe('Can’t check this week');
    const note = document.querySelector('[data-ch-code="CH-6381"]')!.textContent!;
    expect(note).toContain('Range day runs 12 hours or more, so its hours aren’t counted');
    expect(note).toContain('Fix the times on the calendar');
    expect(screen.getByText('Runs 12 hours or more on the calendar, so no hours counted')).toBeTruthy();
  });

  it('CH-6382 nothing on the calendar this week', () => {
    page({ ...PREVIEW_HOURS, events: [] });
    expect(document.querySelector('[data-ch-code="CH-6382"]')!.textContent).toContain('No events this week');
    expect(warningLine().textContent).toBe('No warnings this week');
  });
});

describe('Practice hours · no season dates (CAL-C53, CH-6384)', () => {
  const DEC = ['2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26', '2026-12-27'];
  const quiet: Data = { ...PREVIEW_HOURS, today: '2026-12-23', days: DEC, events: [{ ...PREVIEW_HOURS.events[0]!, id: 'dec', date: DEC[0]!, start: 14, end: 17 }], marks: {} };

  it('never says a week passes until the season is set, and asks the coach for the dates', async () => {
    page(quiet);
    expect(screen.queryByText('No warnings this week')).toBeNull();
    expect(warningLine().textContent).toBe('Can’t check this week until your season dates are set');
    expect(screen.getByText('When does your season run?')).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Set season dates' }));
    expect(await screen.findByRole('dialog', { name: 'Practice hour limits' })).toBeTruthy();
  });

  it('offers the dates of the tournaments, and saves them on one press', async () => {
    page({ ...quiet, seasonIdea: { fall: { from: '2026-09-07', to: '2026-10-27' }, spring: { from: '2027-02-15', to: '2027-04-12' } } });
    expect(screen.getByText(/Fall Sep 7 to Oct 27, spring Feb 15 to Apr 12/)).toBeTruthy();
    await userEvent.click(screen.getByRole('button', { name: 'Use these dates' }));
    await waitFor(() =>
      expect(saveSettings).toHaveBeenCalledWith({
        teamId: quiet.teamId,
        settings: { ...quiet.settings, fall: { from: '2026-09-07', to: '2026-10-27' }, spring: { from: '2027-02-15', to: '2027-04-12' } },
        untimedHours: null,
      }),
    );
  });

  it('tells a player the week can’t be checked, and asks them nothing', () => {
    page({ ...PREVIEW_HOURS_PLAYER, today: quiet.today, days: DEC, events: quiet.events, marks: {} });
    expect(warningLine().textContent).toBe('Can’t check this week until your coach sets the season dates');
    expect(screen.queryByText('When does your season run?')).toBeNull();
  });

  it('asks nothing where the season changes no hour limit', () => {
    page({ ...quiet, settings: { ...quiet.settings, division: 'd3' } });
    expect(warningLine().textContent).toBe('No warnings this week');
    expect(screen.queryByText('When does your season run?')).toBeNull();
  });
});
