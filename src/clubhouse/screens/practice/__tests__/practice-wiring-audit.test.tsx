import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState, type ReactNode } from 'react';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBodyV2 } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ChDrillDetail, ChPracticeTemplate } from '../../../data/practice-library-shape';
import type { ChPracticeHome } from '../../../data/practice-home-shape';

/** Practice audit, 31 Dec 2026: edits that were dropped without a word, saves that ran twice, and sheets that came back or vanished. */
const room = vi.hoisted(() => ({ phone: false }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
const act_ = vi.hoisted(() => ({ update: vi.fn(), saveTemplate: vi.fn(), create: vi.fn(), save: vi.fn(), publish: vi.fn(), record: vi.fn(), format: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const haptic = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/practice', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => room.phone, CH_PHONE_QUERY: '(max-width: 820px)' }));
vi.mock('../../../lib/haptics', () => ({ haptic, hapticScrub: vi.fn() }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => toast, ToastProvider: ({ children }: { children: ReactNode }) => children }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn(), archiveTeamDrill: vi.fn(), copyLibraryDrill: vi.fn(), updateTeamDrill: act_.update, savePracticeGroup: vi.fn(), deletePracticeGroup: vi.fn(), savePracticeTemplate: act_.saveTemplate, renamePracticeTemplate: vi.fn(), deletePracticeTemplate: vi.fn() }));
vi.mock('@/app/golf/actions/practice-create', () => ({ createPracticePlan: act_.create }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ copyPlanBody: vi.fn(), savePracticePlan: act_.save, recordPracticePlanOpen: vi.fn() }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ publishPracticePlan: act_.publish }));
vi.mock('@/app/golf/actions/practice-schedule', () => ({ movePracticeStart: vi.fn(), setPracticePlanTime: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: vi.fn(), createGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/practice-scores', () => ({ recordDrillScore: act_.record, clearDrillScore: vi.fn(), setDrillScoreFormat: act_.format }));

import { HeaderSheets } from '../builder/PlanDetails';
import { TimeSheet } from '../builder/TimeSheet';
import { DrillPage, GroupsPage, TemplatesPage } from '../LibraryPages';
import { NewPlanSheet } from '../NewPlanSheet';
import { PracticeHome } from '../PracticeHome';
import { PracticeSheet } from '../PracticeSheet';
import { RunningLate } from '../RunningLate';
import { RunScores } from '../ScoreEntry';
import { DrillScoring } from '../ScoreFormatField';

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  room.phone = false;
  for (const f of [router.push, router.refresh, toast, haptic, ...Object.values(act_)]) f.mockReset();
});
afterEach(() => {
  cleanup();
  window.history.replaceState(null, '', '/');
});

const btn = (name: string | RegExp) => screen.getByRole('button', { name, hidden: true });
const ask = () => screen.queryByRole('heading', { name: 'Discard your changes?', hidden: true }) ?? screen.queryByText('Discard your changes?');
const body = (over: Partial<PlanBodyV2> = {}): PlanBodyV2 => ({ v: 2, focus: '', notes: '', place: 'Range', arrivalBufferMin: 15, bring: [], players: ['p1'], groups: [], variants: { rain: null, main: { blocks: [{ id: 'w', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place: 'Range', drill: null }, { id: 'c', kind: 'team', title: 'Chipping', len: 30, coach: null, note: '', place: 'Green', drill: null }] } }, ...over });

describe('a Practice form on a Mac protects what was typed, as the phone’s does', () => {
  function Form({ busy = false, onClose }: { busy?: boolean; onClose: () => void }) {
    const [v, setV] = useState('Lag ladder');
    return (
      <PracticeSheet open onClose={onClose} title="Edit" onAction={vi.fn()} dirty={v !== 'Lag ladder'} busy={busy}>
        <input aria-label="Name" value={v} onChange={(e) => setV(e.target.value)} />
      </PracticeSheet>
    );
  }
  it('Cancel asks first when something changed, and Keep editing keeps it', () => {
    const onClose = vi.fn();
    render(<Form onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Name'), { target: { value: 'Ladder' } });
    fireEvent.click(btn('Cancel'));
    expect(onClose).not.toHaveBeenCalled();
    expect(ask()).toBeTruthy();
    fireEvent.click(btn('Keep editing'));
    expect((screen.getByLabelText('Name') as HTMLInputElement).value).toBe('Ladder');
    fireEvent.click(btn('Cancel'));
    fireEvent.click(btn('Discard'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('nothing closes it while it saves', () => {
    const onClose = vi.fn();
    render(<Form busy onClose={onClose} />);
    fireEvent.click(btn('Cancel'));
    fireEvent.click(btn('Close'));
    expect(onClose).not.toHaveBeenCalled();
  });
});

const drill: ChDrillDetail = { id: 'd1', source: 'team', name: 'Clock drill', area: 'putting', areaLabel: 'Putting', kind: 'skill', minutes: 20, players: null, levels: null, setup: 'Tees', goal: '', equipment: [], scoring: [], tags: [], mediaUrl: null, usedIn: 0, archived: false };
describe('library sheets', () => {
  it('Edit drill asks before dropping a change, and opens on the saved drill again', () => {
    render(<DrillPage teamId="t" drill={drill} />);
    fireEvent.click(btn('Edit'));
    const name = () => screen.getByRole('textbox', { name: 'Name', hidden: true }) as HTMLInputElement;
    fireEvent.change(name(), { target: { value: 'Half typed' } });
    fireEvent.click(btn('Cancel'));
    expect(ask()).toBeTruthy();
    fireEvent.click(btn('Discard'));
    fireEvent.click(btn('Edit'));
    expect(name().value).toBe('Clock drill');
  });
  it('a new group with players picked asks before it closes', () => {
    render(<GroupsPage teamId="t" groups={[]} roster={[{ id: 'p1', name: 'Sofia Reyes' }] as never} />);
    fireEvent.click(btn('New group'));
    fireEvent.click(screen.getByRole('checkbox', { hidden: true }));
    fireEvent.click(btn('Cancel'));
    expect(ask()).toBeTruthy();
  });
  it('Scoring asks before it drops a change, and says a refusal by touch too', async () => {
    act_.format.mockResolvedValue({ success: false, error: 'No.' });
    render(<DrillScoring teamId="t" drillId="d1" scoring={{ format: null, results: [] } as never} />);
    fireEvent.click(btn('Score this drill'));
    fireEvent.click(screen.getByRole('radio', { name: 'Points', hidden: true }));
    fireEvent.click(btn('Save'));
    await waitFor(() => expect(haptic).toHaveBeenCalledWith('error'));
    fireEvent.click(btn('Cancel'));
    expect(ask()).toBeTruthy();
  });
});

const tmpl = (id: string, kind: ChPracticeTemplate['kind'], name = id): ChPracticeTemplate => ({ id, name, kind, minutes: 60, body: body() }) as ChPracticeTemplate;
describe('templates', () => {
  it('offers only the kinds the team has, and GolfHelm’s stay put when the kind changes', () => {
    const { unmount } = render(<TemplatesPage teamId="t" templates={[tmpl('a', 'session')]} />);
    expect(screen.queryByRole('radiogroup', { name: 'Kind' })).toBeNull();
    unmount();
    render(<TemplatesPage teamId="t" templates={[tmpl('a', 'session'), tmpl('b', 'block')]} />);
    expect(screen.queryByRole('radio', { name: 'Week' })).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Block' }));
    expect(screen.getByRole('region', { name: 'From GolfHelm' })).toBeTruthy();
    expect(screen.getByText('b')).toBeTruthy();
  });
  it('a week is never duplicated as a session', () => {
    render(<TemplatesPage teamId="t" templates={[tmpl('w', 'week')]} />);
    fireEvent.click(btn('w: more'));
    expect(screen.getAllByRole('menuitem').map((m) => m.textContent)).not.toContain('Duplicate');
  });
  it('a copy of a 60-letter name still says it is a copy', async () => {
    act_.saveTemplate.mockResolvedValue({ success: true, id: 'n' });
    const long = 'x'.repeat(60);
    render(<TemplatesPage teamId="t" templates={[tmpl('a', 'session', long)]} />);
    fireEvent.click(btn(`${long}: more`));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Duplicate' }));
    await waitFor(() => expect(act_.saveTemplate).toHaveBeenCalled());
    const sent = act_.saveTemplate.mock.calls[0]![0].name as string;
    expect(sent.length).toBeLessThanOrEqual(60);
    expect(sent.endsWith(' copy')).toBe(true);
  });
});

const event = { id: 'e1', label: 'Thursday, Nov 19', detail: '2:00 to 5:00 PM', title: 'Practice', place: '', allDay: false, minutes: 180, date: '2027-11-19', clock: '14:00' };
const home = (over: Partial<ChPracticeHome> = {}): ChPracticeHome => ({ teamName: 'Demo', week: [], weekLine: null, upNext: { title: 'Practice', when: 'Thu', rows: [], planHref: null, editHref: null, eventId: 'e1' }, drafts: [], published: [], past: [], open: [event], copies: [], roster: [], firstRun: false, zone: 'UTC', ...over }) as ChPracticeHome;
const planDialog = () => screen.queryByRole('heading', { name: 'New plan', hidden: true })?.closest('dialog') ?? null;
describe('New plan', () => {
  it('makes one plan however often Create is pressed while the builder opens', async () => {
    act_.create.mockResolvedValue({ success: true, planId: 'p9', eventId: 'e1' });
    render(<NewPlanSheet open onClose={vi.fn()} events={[event] as never} copies={[]} roster={[]} zone="UTC" initialStart="blank" />);
    fireEvent.click(btn('Create plan'));
    await waitFor(() => expect(router.push).toHaveBeenCalledTimes(1));
    await act(async () => {});
    fireEvent.click(btn('Create plan'));
    await act(async () => {});
    expect(act_.create).toHaveBeenCalledTimes(1);
  });
  it('a link opens it once: the address is left plain, and Back to Practice doesn’t open it again', () => {
    window.history.replaceState(null, '', '/golf/dashboard/practice?new=1&event=e1');
    const first = render(<PracticeHome data={home()} openNew newEvent="e1" />);
    expect(planDialog()?.hasAttribute('open')).toBe(true);
    expect(window.location.search).toBe('');
    first.unmount();
    render(<PracticeHome data={home()} openNew newEvent="e1" />);
    expect(planDialog()?.hasAttribute('open') ?? false).toBe(false);
  });
  it('closes as the sheet that opened, so its way out plays', () => {
    render(<PracticeHome data={home()} />);
    fireEvent.click(btn('Build plan'));
    const dialog = planDialog();
    expect(dialog?.hasAttribute('open')).toBe(true);
    fireEvent.click(btn('Cancel'));
    expect(dialog?.isConnected).toBe(true);
    expect(dialog?.hasAttribute('open')).toBe(false);
  });
  it('a start abandoned with a template isn’t the next New plan’s start', () => {
    const own = { name: 'Mine', body: body(), minutes: 60 };
    render(<PracticeHome data={home()} openNew template={own} />);
    expect(screen.getByRole('radio', { name: /Team template/, hidden: true }).getAttribute('aria-checked')).toBe('true');
    fireEvent.click(btn('Cancel'));
    fireEvent.click(btn('New plan'));
    expect(screen.queryByRole('radio', { name: /Team template/, hidden: true })).toBeNull();
  });
});

describe('the builder’s phone sheets', () => {
  it('Where closes as the sheet that opened, and opens fresh next time', () => {
    room.phone = true;
    const props = { onClose: vi.fn(), data: { roster: [], savedGroups: [] } as never, body: body(), setBody: vi.fn(), onAsk: vi.fn() };
    const { rerender } = render(<HeaderSheets open="place" {...props} />);
    const field = screen.getByRole('textbox', { name: 'Where', hidden: true }) as HTMLInputElement;
    const dialog = field.closest('dialog')!;
    fireEvent.change(field, { target: { value: 'Course' } });
    rerender(<HeaderSheets open={null} {...props} />);
    expect(dialog.isConnected).toBe(true);
    rerender(<HeaderSheets open="place" {...props} />);
    expect((screen.getByRole('textbox', { name: 'Where', hidden: true }) as HTMLInputElement).value).toBe('Range');
  });
  it('Day and time asks before it drops a new arrival time', () => {
    room.phone = true;
    const onClose = vi.fn();
    render(<TimeSheet open onClose={onClose} eventId="e" start="2026-11-05T19:00:00Z" end="2026-11-05T22:00:00Z" zone="America/New_York" inSeries={false} plannedMin={60} arrivalBufferMin={15} onArrive={vi.fn()} />);
    fireEvent.click(btn('On time'));
    fireEvent.click(btn('Cancel'));
    expect(onClose).not.toHaveBeenCalled();
    expect(ask()).toBeTruthy();
  });
});

describe('Run', () => {
  it('moved but not published: the sheet closes and the page re-reads, so a second press can’t hit its own save', async () => {
    act_.save.mockResolvedValue({ success: true, version: 4 });
    act_.publish.mockResolvedValue({ success: false, error: 'Saved, but players still see the old times.' });
    const onClose = vi.fn();
    const start = new Date('2026-11-05T19:00:00Z');
    render(<RunningLate open onClose={onClose} mode="rest" planId="p" title="T" version={3} body={body()} start={start} index={0} eventEnd={null} zone="UTC" now={start.getTime() + 5 * 60_000} />);
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-ctl="CTL-P017-038"]')!);
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.objectContaining({ tone: 'error' })));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });
  it('a player picked while a score saves stays picked, with what was typed for them', async () => {
    let land: (v: unknown) => void = () => {};
    act_.record.mockReturnValue(new Promise((r) => (land = r)));
    const players = [{ id: 'p1', name: 'Sofia Reyes' }, { id: 'p2', name: 'Eli Brooks' }, { id: 'p3', name: 'Maya Chen' }];
    render(<RunScores planId="plan" blockId="b1" drills={[{ blockId: 'b1', drillId: 'd1', name: 'Six-footers', format: { type: 'makes', attempts: 10 }, outcomes: [] }]} results={[]} players={players} />);
    const field = () => screen.getByRole('textbox', { name: /Score for/ }) as HTMLInputElement;
    fireEvent.change(field(), { target: { value: '7' } });
    fireEvent.click(btn(/^Save( |$)/));
    fireEvent.click(btn(/^Maya/));
    fireEvent.change(field(), { target: { value: '4' } });
    await act(async () => land({ success: true, id: 'r' }));
    expect(btn(/^Maya/).getAttribute('aria-pressed')).toBe('true');
    expect(field().value).toBe('4');
    expect(act_.record.mock.calls[0]![0]).toMatchObject({ playerId: 'p1', value: 7 });
  });
});
