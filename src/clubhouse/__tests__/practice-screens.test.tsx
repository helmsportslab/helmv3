import { LazyMotion, domAnimation } from 'motion/react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const save = vi.fn();
const saveDraft = vi.fn();
const publish = vi.fn();
const del = vi.fn();
const copy = vi.fn();
const push = vi.fn();
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: (...a: unknown[]) => save(...a), deletePracticePlan: (...a: unknown[]) => del(...a), copyPlanBody: (...a: unknown[]) => copy(...a), recordPracticePlanOpen: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ savePracticePlanDraft: (...a: unknown[]) => saveDraft(...a), undoPracticePlanDraft: vi.fn(), listPlanFolders: async () => ({ folders: [] }) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: (...a: unknown[]) => publish(...a) }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn() }));
vi.mock('@/hooks/coachhelm/useCoachHelmChat', () => ({ useCoachHelmChat: () => ({ messages: [], busy: false, error: undefined, send: vi.fn() }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push, refresh: vi.fn(), replace: vi.fn(), back: vi.fn() }), usePathname: () => '/golf/dashboard/practice', useSearchParams: () => new URLSearchParams() }));
vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const device = vi.hoisted(() => ({ phone: false }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => device.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));

import { emptyBody, makeBlock, addBlock } from '../screens/practice/builder/builder-model';
import { Builder, type BuilderPreview } from '../screens/practice/builder/Builder';
import { NewPlanSheet } from '../screens/practice/NewPlanSheet';
import { PlayerPracticeHome } from '../screens/practice/PlayerPracticeHome';
import { PracticeHome } from '../screens/practice/PracticeHome';
import { CH_NAV_PRACTICE, isRebuilt, navFor, phonePushedTop, phoneSectionsFor } from '../shell/nav';
import type { ChBuilderData, ChPracticeHome } from '../data/practice-home-shape';
import { PT_PLAN } from '../preview/fixtures-practice-thread';
import { ToastProvider } from '../ui/Toast';
import { ChromeHost } from '../screens/practice/builder/__tests__/chrome';

const ROSTER = [{ id: '11111111-1111-4111-8111-111111111111', name: 'Ava Lind' }, { id: '22222222-2222-4222-8222-222222222222', name: 'Eli Brandt' }];
const data = (over: Partial<ChBuilderData> = {}): ChBuilderData => ({
  planId: 'plan-1',
  teamId: 'team-1',
  eventId: 'event-1',
  version: 4,
  status: 'draft',
  edited: false,
  title: 'Thursday practice',
  meta: 'Thu, Nov 5 · 2:00 to 5:00 PM',
  dayWord: 'Thursday',
  start: '2026-11-05T19:00:00Z',
  end: '2026-11-05T22:00:00Z',
  zone: 'America/New_York',
  team: 'Demo',
  coaches: ['Coach Lin'],
  roster: ROSTER,
  body: emptyBody('Lakeside', ROSTER.map((r) => r.id), false),
  why: {},
  step: 'blocks',
  activeVariant: 'main',
  repeatFrom: null,
  drills: [{ ref: 'lib:d1', name: 'Gate drill', area: 'Putting', kind: 'skill', minutes: 45, source: 'GolfHelm' }],
  helperOn: true,
  facts: [{ lead: 'Putting', text: 'loses 0.9 a round' }],
  ...over,
});
const show = (d: ChBuilderData, preview?: BuilderPreview) =>
  render(
    <LazyMotion features={domAnimation}>
      <div className="ch-root" data-ui="clubhouse">
        <ToastProvider>
          <ChromeHost><Builder data={d} preview={preview} /></ChromeHost>
        </ToastProvider>
      </div>
    </LazyMotion>,
  );

/** The title is a button until tapped (RD-001): tap it, type, Enter. */
const editTitle = (value: string, from = 'Thursday practice') => {
  fireEvent.click(screen.getByRole('button', { name: from }));
  const field = screen.getByRole('textbox', { name: 'Plan title' });
  fireEvent.change(field, { target: { value } });
  fireEvent.keyDown(field, { key: 'Enter' });
};
/** The desk bar's save words. */
const saveWords = () => document.querySelector('.ch-prb-desk__save')?.textContent ?? '';

beforeEach(() => {
  [save, saveDraft, publish, del, copy, push].forEach((f) => f.mockReset());
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: false, media: q, addEventListener: vi.fn(), removeEventListener: vi.fn(), addListener: vi.fn(), removeListener: vi.fn() }));
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) { this.setAttribute('open', ''); };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) { this.removeAttribute('open'); };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Practice in the nav', () => {
  it('after Calendar, for both roles, beside Tournaments', () => {
    for (const role of ['coach', 'player'] as const) {
      const ids = navFor(role).map((i) => i.id);
      expect(ids[ids.indexOf('calendar') + 1]).toBe('practice');
      expect(ids).toContain('tournaments');
      expect(phoneSectionsFor(role).some((i) => i.id === 'practice')).toBe(true);
    }
    expect(CH_NAV_PRACTICE.href).toBe('/golf/dashboard/practice');
  });
  it('its addresses are rebuilt routes, so the page decides; the builder pushes in from Practice', () => {
    expect(isRebuilt('/golf/dashboard/practice', 'coach')).toBe(true);
    expect(isRebuilt('/golf/dashboard/practice/plan/abc/edit', 'coach')).toBe(true);
    expect(phonePushedTop('/golf/dashboard/practice/plan/abc/edit', 'coach')).toMatchObject({ back: 'Practice', parent: '/golf/dashboard/practice' });
    expect(phonePushedTop('/golf/dashboard/practice/plan/abc/edit', 'player')).toBeNull();
  });
});

const HOME: ChPracticeHome = { teamName: 'Demo', week: [], weekLine: null, upNext: null, drafts: [], published: [], past: [], open: [], copies: [], roster: [], firstRun: true, zone: 'America/New_York', helperOn: true };
/** The page's primary keys: the one thing each state asks the coach to do. */
const primaries = (c: HTMLElement) => [...c.querySelectorAll('.ch-btn--primary')].map((b) => b.textContent?.trim());

describe('the landing', () => {
  it('CH-13396 first run: one card, no empty headers, New plan on the page', () => {
    render(<PracticeHome data={{ ...HOME, open: [{ id: 'e', label: 'Thursday, Nov 5', detail: '2:00 to 5:00 PM', title: 'Practice', place: '', allDay: false }] }} />);
    expect(screen.getByText('Plan your first practice')).toBeTruthy();
    expect(screen.queryByText('Drafts')).toBeNull();
    expect(screen.getAllByRole('button', { name: /New plan/ }).length).toBeGreaterThan(0);
  });
  it('CH-13396 a coach with plans and no practice coming is told what to do about it, and the plans still list', async () => {
    const { container } = render(<PracticeHome data={{ ...HOME, firstRun: false, past: [{ id: 'a', day: 'Tue', title: 'Old', time: '3:00', line: '', state: 'Done', href: '/x' }] }} />);
    // W13, W52 (owner's preview, 11 Nov 2026): New plan was the page's primary and led to a sheet that could create nothing.
    // Q7 (owner, 12 Nov): New plan makes the practice itself. So there is one way in, New plan, the page's one primary, and the
    // calendar is a quiet link, never a second primary. EAR-C33: it is on the page once, in the empty state, not in the head too.
    expect(screen.getByText('No practice on the calendar in the next two weeks')).toBeTruthy();
    expect(screen.getByText('New plan puts one on the calendar and plans it.')).toBeTruthy();
    expect(screen.queryByText(/No practices? this week/)).toBeNull();
    expect(screen.queryByRole('link', { name: 'Add a practice' })).toBeNull();
    expect(primaries(container)).toEqual(['New plan']);
    const calendar = screen.getByRole('link', { name: 'Open the calendar' });
    expect(calendar.getAttribute('href')).toBe('/golf/dashboard/calendar');
    expect(calendar.className).toMatch(/ghost/);
    const empty = container.querySelector('[data-ch-code="CH-13396"]') as HTMLElement;
    const own = within(empty).getByRole('button', { name: /New plan/ });
    expect(own.className).toMatch(/primary/);
    expect(screen.getAllByRole('button', { name: /New plan/ })).toHaveLength(1);
    expect(screen.getByRole('button', { name: /Past plans \(1\)/ })).toBeTruthy();
    // And it leads somewhere: the sheet starts a new practice on the next weekday (RULES R1), and Change asks when.
    fireEvent.click(own);
    expect(screen.getByText(/New practice/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change', hidden: true }));
    expect(screen.getByRole('group', { name: 'When', hidden: true })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Build plan', hidden: true }) as HTMLButtonElement).disabled).toBe(false);
  });
  it('New plan offers CoachHelm only when CoachHelm is on for the coach and team (#2708, GAP row 18)', () => {
    const { unmount } = render(<PracticeHome data={{ ...HOME, firstRun: false, helperOn: false }} />);
    fireEvent.click(within(document.querySelector('[data-ch-code="CH-13396"]') as HTMLElement).getByRole('button', { name: /New plan/ }));
    expect(screen.queryByText('Ask CoachHelm')).toBeNull();
    expect(screen.getByRole('button', { name: 'Create plan', hidden: true })).toBeTruthy();
    unmount();
    render(<PracticeHome data={{ ...HOME, firstRun: false }} />);
    fireEvent.click(within(document.querySelector('[data-ch-code="CH-13396"]') as HTMLElement).getByRole('button', { name: /New plan/ }));
    expect(screen.getByText('Ask CoachHelm')).toBeTruthy();
  });
  it('New plan is the page’s primary, and Up next fills only the step its plan is waiting for (PRAC-7)', () => {
    const open = [{ id: 'e', label: 'Thursday, Nov 5', detail: '2:00 to 5:00 PM', title: 'Practice', place: '', allDay: false }];
    const up = { title: 'Thursday practice', when: 'Thu, Nov 5', rows: [], planHref: null, editHref: null, eventId: 'e' };
    // PRAC-7 (owner, 3 Dec 2026): Up next's lead key is filled on the phone and the desk. On a desk that is a second filled key
    // beside New plan, by the owner's decision; on a phone New plan is the bar's plus, so the card's lead is the page's only one.
    const states: Array<[string, ChPracticeHome, string[]]> = [
      ['first run, a practice to plan', { ...HOME, open }, []],
      ['first run, nothing on the calendar', HOME, []],
      // EAR-C33: with nothing ahead the empty state's New plan is the only one, on the desk and the phone.
      ['nothing coming', { ...HOME, firstRun: false }, ['New plan']],
      ['up next without a plan', { ...HOME, firstRun: false, open, upNext: up }, ['Build plan']],
      ['up next, a draft', { ...HOME, firstRun: false, upNext: { ...up, state: 'Draft', editHref: '/e', eventId: null } }, ['Review and publish']],
      ['up next, published', { ...HOME, firstRun: false, upNext: { ...up, state: 'Published', planHref: '/p', editHref: '/e', eventId: null } }, ['Open plan']],
    ];
    for (const [name, d, lead] of states) {
      const { container, unmount } = render(<PracticeHome data={d} />);
      expect(primaries(container).sort(), name).toEqual((lead[0] === 'New plan' ? lead : ['New plan', ...lead]).sort());
      unmount();
    }
    // On a phone New plan is the bar's plus (PhoneTop portals it into the shell's bar, which this harness has none of): the card's
    // lead key is the one filled key in the page, and a page with no plan waiting has none.
    device.phone = true;
    try {
      for (const [name, d, lead] of states) {
        const { unmount } = render(<PracticeHome data={d} />);
        expect(primaries(document.body), `phone: ${name}`).toEqual(lead);
        unmount();
      }
    } finally {
      device.phone = false;
    }
  });
  it('EAR-C51 a day the team is away says so, with the trip, and is not called a day with no practice', () => {
    const week = [
      { key: 'thu', day: 'Thu', date: '5', today: false, items: [], away: 'Coastal Invitational' },
      { key: 'fri', day: 'Fri', date: '6', today: false, items: [] },
    ];
    const { container } = render(<PracticeHome data={{ ...HOME, firstRun: false, week }} />);
    const away = screen.getAllByText('Away');
    expect(away).toHaveLength(1);
    expect(away[0]!.closest('.ch-prc-tile')!.textContent).toContain('Coastal Invitational');
    expect(away[0]!.closest('.ch-prc-tile')!.className).not.toContain('is-off');
    expect(within(container).getAllByText('No practice')).toHaveLength(1);
  });
  it('W15 a day with no practice is a quiet dash that still says so to a reader', () => {
    const week = [
      { key: 'mon', day: 'Mon', date: '2', today: false, items: [] },
      { key: 'tue', day: 'Tue', date: '3', today: true, items: [{ time: '3:00 PM', state: 'Done' as const, href: '/golf/dashboard/practice/p1', eventId: null }] },
    ];
    const { container } = render(<PracticeHome data={{ ...HOME, firstRun: false, week }} />);
    expect(container.querySelectorAll('.ch-prc-tile__none')).toHaveLength(1);
    const none = [...container.querySelectorAll('.ch-prc-tile__none')];
    expect(none.length).toBeGreaterThan(0);
    for (const n of none) {
      // F-0026 (audit 2026-11-13): the shared no-data mark (NO_DATA, an em dash), not an en dash.
      expect(n.querySelector('[aria-hidden="true"]')!.textContent).toBe('—');
      expect(n.querySelector('.ch-sr-only')!.textContent).toBe('No practice');
    }
  });
  it('CH-13397 a player with no practice coming up is told so, with no New plan', () => {
    render(<PlayerPracticeHome data={{ next: null, waiting: null, week: [], upcoming: [], past: [] }} />);
    expect(screen.getByText('No practices coming up')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /New plan/ })).toBeNull();
  });
});

describe('New plan (CH-13395)', () => {
  const events = [
    { id: 'e1', label: 'Thursday, Nov 5', detail: '2:00 to 5:00 PM · Lakeside', title: 'Thursday practice', place: 'Lakeside', allDay: false },
    { id: 'e2', label: 'Monday, Nov 9', detail: 'All day', title: 'Monday practice', place: '', allDay: true, severalDays: true, date: '2026-11-09' },
  ];
  const sheet = () => render(<NewPlanSheet open onClose={vi.fn()} events={events} copies={[]} roster={ROSTER.map((r) => r.id)} zone="America/New_York" />);

  it('CH-13181 an all-day entry over several days is listed and can’t be picked', () => {
    sheet();
    // The next timed practice is picked (RULES R1); the others are behind Change.
    expect(screen.getByText('Thursday, Nov 5')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Change', hidden: true }));
    const row = screen.getByRole('radio', { name: /Monday, Nov 9/, hidden: true }) as HTMLButtonElement;
    expect(row.disabled).toBe(true);
    expect(row.textContent).toContain('Set its times on the calendar');
  });
  it('Ask CoachHelm saves an empty plan and opens the builder filling', async () => {
    save.mockResolvedValue({ success: true, planId: 'p', version: 1, updatedAt: null });
    sheet();
    fireEvent.click(screen.getByRole('button', { name: 'Build plan', hidden: true }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/golf/dashboard/practice/plan/p/edit?fill=1'));
    expect(save.mock.calls[0]![0].body.variants.main.blocks).toEqual([]);
  });
  it('CH-13580 another coach got there first: says so and opens nothing', async () => {
    save.mockResolvedValue({ success: false, error: 'stale', stale: true });
    sheet();
    fireEvent.click(screen.getByRole('button', { name: 'Build plan', hidden: true }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(push).not.toHaveBeenCalled();
  });
});

describe('the builder', () => {
  it('flag off: no helper card, and the plan is still editable', () => {
    show(data({ helperOn: false }));
    expect(screen.queryByText('Fill this plan')).toBeNull();
    // The blank plan says what to do: one Add a warm-up, and the CoachHelm link only when the helper is on (RD-001).
    expect(screen.getByText(/Start with a warm-up/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Add a warm-up' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Or let CoachHelm draft it.' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ask CoachHelm to change it' })).toBeNull();
  });

  it('flag on: the helper leads with what was read, and nothing saves until something changes', async () => {
    show(data());
    // The desk keeps the helper in the inspector's CoachHelm panel (RD-001 D-9); the blank plan's link opens it there.
    expect(screen.getByRole('button', { name: 'Or let CoachHelm draft it.' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Or let CoachHelm draft it.' }));
    expect(screen.getByRole('button', { name: 'Fill this plan' })).toBeTruthy();
    expect(screen.getByText('loses 0.9 a round', { exact: false })).toBeTruthy();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 900));
    });
    expect(save).not.toHaveBeenCalled();
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('an edit saves 800ms later, by id, with the version it read, and the next with the one it got back', async () => {
    save.mockResolvedValueOnce({ success: true, planId: 'plan-1', version: 5, updatedAt: null }).mockResolvedValueOnce({ success: true, planId: 'plan-1', version: 6, updatedAt: null });
    show(data());
    editTitle('Short game day');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1), { timeout: 2000 });
    expect(save.mock.calls[0]![0]).toMatchObject({ planId: 'plan-1', expectedVersion: 4, title: 'Short game day' });
    // An empty draft's caption reads Draft once saved (A_p_empty); a failed save would read Not saved, offline Offline.
    await waitFor(() => expect(saveWords()).toBe('Draft'));
    editTitle('Wedges', 'Short game day');
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2), { timeout: 2000 });
    expect(save.mock.calls[1]![0]).toMatchObject({ expectedVersion: 5, title: 'Wedges' });
  });

  it('CH-13580 a stale save stops and offers Load latest, without overwriting', async () => {
    save.mockResolvedValue({ success: false, error: 'stale', stale: true });
    show(data());
    editTitle('Wedges');
    expect(await screen.findByRole('button', { name: 'Load latest' }, { timeout: 2000 })).toBeTruthy();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('CH-13080 three failures in a row ask; Try again retries', async () => {
    save.mockResolvedValue({ success: false, error: 'nope' });
    vi.useFakeTimers({ shouldAdvanceTime: true });
    show(data());
    editTitle('Wedges');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(800 + 2000 + 2000 + 100);
    });
    expect(save).toHaveBeenCalledTimes(3);
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('CH-13084 offline keeps the plan on this device and says so', async () => {
    // A copy of "your changes" kept by an earlier test's stale save would draw its own status line (RULES R16's mine-kept banner).
    window.sessionStorage.clear();
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    show(data());
    editTitle('Wedges');
    await waitFor(() => expect(saveWords()).toContain('Offline'), { timeout: 2000 });
    expect(save).not.toHaveBeenCalled();
    online.mockRestore();
    window.sessionStorage.clear();
  });

  it('CH-13581 CH-13895 a block’s inspector edits it, and Delete asks first and has Undo', async () => {
    const body = addBlock(emptyBody('Lakeside', [], false), makeBlock('team', emptyBody('Lakeside', [], false), 'a'));
    show(data({ body }), {});
    fireEvent.click(screen.getByRole('button', { name: /^2:00, / }));
    // A plan's first Team block is a 15-minute Warm-up (1 Dec 2026), so the chip for 20 is one step up. Length is chips now, not a stepper (RD-001).
    fireEvent.click(screen.getByRole('button', { name: /^20\smin$/ }));
    expect(screen.getByRole('button', { name: /^2:00, 20 min/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Delete block/ }));
    expect(screen.getByRole('button', { name: /^2:00, / })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Delete', hidden: true }));
    expect(screen.queryByRole('button', { name: /^2:00, / })).toBeNull();
    fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    expect(await screen.findByRole('button', { name: /^2:00, / })).toBeTruthy();
  });

  it('suggestions: nothing joins the plan until kept, Skip takes one away, Keep all keeps the rest', async () => {
    saveDraft.mockResolvedValue({ success: true, planId: 'plan-1', version: 5, documentId: null, folder: 'Practice plans', created: false, savedAt: '' });
    show(data(), { ghosts: PT_PLAN });
    const skips = () => screen.queryAllByRole('button', { name: /^Skip / });
    const n = skips().length;
    expect(n).toBeGreaterThan(1);
    // Nothing is in the plan yet: Publish says to add a block first.
    expect(screen.getByRole('button', { name: 'Publish, add a block first' })).toBeTruthy();
    // Each row's keep and skip are quiet; Keep all is the one primary (1 Dec 2026).
    expect(screen.getAllByRole('button', { name: /^Keep / })[0]!.className).not.toMatch(/primary/);
    fireEvent.click(skips()[0]!);
    expect(skips()).toHaveLength(n - 1);
    fireEvent.click(screen.getByRole('button', { name: 'Keep all' }));
    expect(skips()).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Publish' })).toBeTruthy();
  });

  it('CH-13180 CH-13896 a drill longer than its slot never blocks publishing', () => {
    // The old Drills step's "Drill runs 45 min; turn is 30 min." line left with that step: a drill is picked from the block's own Drill row now (spec A-13).
    const base = emptyBody('Lakeside', [], false);
    const team = { ...makeBlock('team', base, 't'), len: 30, drill: { src: 'lib', id: 'd1' } } as Parameters<typeof addBlock>[1];
    show(data({ body: addBlock(base, team) }), {});
    expect(screen.getByRole('button', { name: /^2:00, 30 min/ })).toBeTruthy();
    expect((screen.getByRole('button', { name: 'Publish' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('CH-13582 Split evenly deals every player into lettered groups', () => {
    show(data({ step: 'groups' }), {});
    // On a desk the groups open from Who's coming in Plan details (A_d_loaded).
    fireEvent.click(screen.getByRole('button', { name: /^No groups yet/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Split evenly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Split', hidden: true }));
    expect(screen.getByLabelText('Group A')).toBeTruthy();
    expect(screen.getByLabelText('Group B')).toBeTruthy();
  });

  it('CH-13583 removing a group asks nothing and has Undo, which brings it back with its players', async () => {
    show(data({ step: 'groups' }), {});
    fireEvent.click(screen.getByRole('button', { name: /^No groups yet/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Split evenly' }));
    fireEvent.click(screen.getByRole('button', { name: 'Split', hidden: true }));
    const groups = () => screen.getAllByRole('region', { name: /^Group / });
    const n = groups().length;
    const players = within(screen.getByLabelText('Group B')).getAllByRole('listitem').map((li) => li.textContent);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Group B' }));
    expect(groups()).toHaveLength(n - 1);
    expect(await screen.findByText('Group B removed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
    await waitFor(() => expect(groups()).toHaveLength(n));
    expect(within(screen.getByLabelText('Group B')).getAllByRole('listitem').map((li) => li.textContent)).toEqual(players);
  });

  it('Publish refuses an empty plan and says why in its name', () => {
    show(data(), {});
    const key = screen.getByRole('button', { name: 'Publish, add a block first' }) as HTMLButtonElement;
    expect(key.disabled).toBe(true);
  });

  it('CH-13081 one tap on Publish holds five seconds with Undo, then publishes the saved version and stays on the page', async () => {
    publish.mockResolvedValue({ success: true, version: 5, recipients: 2, documentId: null, firstPublish: true });
    const base = emptyBody('Lakeside', ROSTER.map((r) => r.id), false);
    show(data({ body: addBlock(base, makeBlock('team', base, 't')) }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
      // R11: only players are told, so the notice counts players, never the coaches (audit 1 Dec 2026).
      await screen.findByText(/Sending to 2 players/);
      expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
      // Nothing is written or sent until the hold runs out: five seconds, the publish hold's own (RD-001), not the toasts' ten.
      await act(() => vi.advanceTimersByTimeAsync(4000));
      expect(publish).not.toHaveBeenCalled();
      await act(() => vi.advanceTimersByTimeAsync(1500));
      await waitFor(() => expect(publish).toHaveBeenCalledWith({ planId: 'plan-1', expectedVersion: 4, notify: 'now' }));
      // The toast and the key's own label both say it.
      expect((await screen.findAllByText('Published')).length).toBeGreaterThan(0);
      expect((screen.getByRole('button', { name: 'Published' }) as HTMLButtonElement).disabled).toBe(true);
      // The coach stays where they were (RD-001): no push to the plan page.
      expect(push).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('a double tap on Publish starts one hold and publishes once (staging walkthrough, 1 Dec 2026)', async () => {
    publish.mockResolvedValue({ success: true, version: 5, recipients: 2, documentId: null, firstPublish: true });
    const base = emptyBody('Lakeside', ROSTER.map((r) => r.id), false);
    show(data({ body: addBlock(base, makeBlock('team', base, 't')) }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const key = screen.getByRole('button', { name: 'Publish' });
      fireEvent.click(key);
      fireEvent.click(key);
      await screen.findByText(/Sending to 2 players/);
      await act(() => vi.advanceTimersByTimeAsync(10500));
      await waitFor(() => expect(publish).toHaveBeenCalledTimes(1));
      expect(screen.getAllByText(/Sending to 2 players/).length).toBeLessThanOrEqual(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('Undo inside the 10 second hold publishes nothing and tells nobody', async () => {
    const base = emptyBody('Lakeside', ROSTER.map((r) => r.id), false);
    show(data({ body: addBlock(base, makeBlock('team', base, 't')) }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Undo' }));
      await act(() => vi.advanceTimersByTimeAsync(11000));
      expect(publish).not.toHaveBeenCalled();
      expect(screen.getByText('Not published. Nobody was told.')).toBeTruthy();
    } finally {
      vi.useRealTimers();
    }
  });

  it('Delete draft inside the hold takes the publish back first, so nothing is sent for a plan that is gone', async () => {
    del.mockResolvedValue({ success: true });
    const base = emptyBody('Lakeside', ROSTER.map((r) => r.id), false);
    const page = show(data({ body: addBlock(base, makeBlock('team', base, 't')) }));
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      fireEvent.click(screen.getByRole('button', { name: 'Publish' }));
      await screen.findByText(/Sending to 2 players/);
      fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
      fireEvent.click(screen.getByRole('button', { name: 'Delete', hidden: true }));
      await waitFor(() => expect(del).toHaveBeenCalledWith({ planId: 'plan-1' }));
      page.unmount();
      await act(() => vi.advanceTimersByTimeAsync(11000));
      expect(publish).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('CH-13082 Delete draft asks first and stays put when refused; CH-13083 is the bank’s toast', async () => {
    del.mockResolvedValue({ success: false, error: 'Players’ scores are saved in this plan (3 drill scores), so it can’t be deleted.' });
    const base = emptyBody('Lakeside', [], false);
    show(data({ body: addBlock(base, makeBlock('team', base, 't')) }));
    fireEvent.click(screen.getByRole('button', { name: 'Delete draft' }));
    // A plan that was taken down is a draft too, and players did see it.
    expect(screen.queryByText(/Players never saw it/)).toBeNull();
    expect(del).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Delete', hidden: true }));
    await waitFor(() => expect(del).toHaveBeenCalledWith({ planId: 'plan-1' }));
    expect(await screen.findByText(/3 drill scores/)).toBeTruthy();
    expect(push).not.toHaveBeenCalled();
  });
});
