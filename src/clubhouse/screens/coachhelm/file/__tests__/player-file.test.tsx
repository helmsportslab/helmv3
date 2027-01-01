import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/golf/dashboard/coachhelm', useSearchParams: () => new URLSearchParams() }));
const device = vi.hoisted(() => ({ phone: false }));
// The phone's bar is drawn in the shell's own slot, which this page alone doesn't have: draw its action where the page is.
vi.mock('../../../../shell/phone-chrome', async (orig) => ({ ...(await orig<typeof import('../../../../shell/phone-chrome')>()), PhoneTop: (p: { action?: ReactNode }) => <div>{p.action}</div> }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => device.phone, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));
vi.mock('../../../../shell/nav', async (orig) => ({ ...(await orig<typeof import('../../../../shell/nav')>()), rebuiltHref: (href: string) => href }));
vi.mock('@/app/golf/actions/development', () => ({ acceptFocusArea: vi.fn(), createFocusAreaFromInsightV2: vi.fn(), declineFocusArea: vi.fn() }));
vi.mock('@/app/golf/actions/insights-feed', () => ({ dismissInsight: vi.fn(), reactivateInsight: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn(async () => ({ ok: true })) }));
vi.mock('@/app/golf/actions/insights-coachhelm', () => ({ refreshTeamAnalysisAsCoach: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-course-plan', () => ({ getCoursePlan: vi.fn(), getMyCoursePlan: vi.fn(), listCoursePlanCourses: vi.fn(), listMyCoursePlanCourses: vi.fn() }));
vi.mock('@/app/golf/actions/v3/intent', () => ({ setIntent: vi.fn() }));

import { FILE_BYPASS } from '../../../../data/coachhelm-views-shape';
import { previewPlayerFile, previewPlayerWeek } from '../../../../preview/fixtures-coachhelm-player-file';
import { ToastProvider } from '../../../../ui/Toast';
import { countsPenalties, type ChFileIntent, type ChPlayerWeek } from '../../../../data/coachhelm-file-shape';
import { correctionsOf } from '../../../../data/coachhelm-engine-shape';
import { moreReadsLine } from '../../../../data/coachhelm-shape';
import { recordCoachHelmCorrection } from '@/app/golf/actions/coachhelm-corrections';
import type { ChPlayerWrites } from '../../writes';
import { IntentSheet } from '../IntentSheet';
import { PlayerFile } from '../PlayerFile';
import { YourWeek } from '../YourWeek';
import '../../../../__tests__/dialog-polyfill';

/** Lenses W-LNS-4, W-LNS-8, W-LNS-14, W-LNS-15, W-LNS-16, S-FILE 31, S-FILE.lens, S-FILE.plan and S-BOARD: the coach's file, its lens and the player's own page in the DOM. */

const NOTE = 'Wants to play number one by spring.';
const Wrap = ({ children }: { children: ReactNode }) => (
  <LazyMotion features={domAnimation}>
    <ToastProvider>{children}</ToastProvider>
  </LazyMotion>
);

/** The field card's dots other than the player's own mark and the mean. */
const teammateDots = () => document.querySelectorAll('.dots > i:not(.mean):not(.me)');

beforeAll(() => {
  Element.prototype.animate = vi.fn(() => ({ cancel: () => {}, finished: Promise.resolve() })) as unknown as Element['animate'];
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  device.phone = false;
});

describe('the coach file and the lens', () => {
  it('dismissed reads that failed beside another part share the one notice and its one Try again', () => {
    const data = previewPlayerFile('default');
    const failed = { ...data.failed, dismissed: true as const };
    const { unmount } = render(<PlayerFile load={{ status: 'ready', data: { ...data, failed: { ...failed, plan: true } } }} roster={[]} />, { wrapper: Wrap });
    expect(document.querySelector('[data-ch-code="CH-1209"]')?.textContent).toMatch(/plan.*dismissed reads/i);
    expect(document.querySelector('[data-ch-code="CH-13948"]')).not.toBeNull();
    expect(screen.getAllByRole('button', { name: 'Try again' })).toHaveLength(1);
    unmount();
    render(<PlayerFile load={{ status: 'ready', data: { ...data, failed } }} roster={[]} />, { wrapper: Wrap });
    expect(document.querySelector('[data-ch-code="CH-1209"]')).toBeNull();
    expect(within(document.querySelector('[data-ch-code="CH-13948"]') as HTMLElement).getByRole('button', { name: 'Try again' })).toBeTruthy();
  });

  it('the read card is not a button wrapped around its actions: the title is the button', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} />, { wrapper: Wrap });
    const card = document.querySelector('[data-ch="file-feature"]') as HTMLElement;
    expect(card.getAttribute('role')).toBeNull();
    expect(card.getAttribute('tabindex')).toBeNull();
    expect(within(card).getByRole('button', { name: /^Open the read:/ }).closest('h2')).not.toBeNull();
  });

  it('the lens has no plan, track record, dismissed read or coach control in the DOM (S-FILE.lens 4)', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} initialLens="player" />, { wrapper: Wrap });
    const text = document.body.textContent ?? '';
    expect(text).toContain('As Eli sees it');
    for (const coachOnly of [NOTE, 'Fairways hit on par 5s', '’s track record', 'Only you']) expect(text).not.toContain(coachOnly);
    expect(document.querySelector('.dots')).not.toBeNull();
    expect(teammateDots()).toHaveLength(0);
  });

  it('the coach view holds what the lens does not, on the same fixture', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} />, { wrapper: Wrap });
    const text = document.body.textContent ?? '';
    for (const coachOnly of [NOTE, 'Fairways hit on par 5s', '’s track record', 'Only you']) expect(text).toContain(coachOnly);
    expect(teammateDots()).toHaveLength(5);
  });

  it('with no focus yet, Assign is on the coach view and off the lens', () => {
    const data = previewPlayerFile('noplan');
    render(<PlayerFile load={{ status: 'ready', data }} roster={null} />, { wrapper: Wrap });
    expect(screen.getAllByRole('button', { name: /Assign as focus/ }).length).toBeGreaterThan(0);
    cleanup();
    render(<PlayerFile load={{ status: 'ready', data }} roster={null} initialLens="player" />, { wrapper: Wrap });
    expect(screen.queryByRole('button', { name: /Assign as focus/ })).toBeNull();
  });

  it('a failed intent read says so and never reads as not set', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('intentfailed') }} roster={null} />, { wrapper: Wrap });
    expect(document.querySelector('[data-ch-code="CH-13761"]')).not.toBeNull();
    expect(document.body.textContent).not.toContain('Not set yet');
  });

  it('a player list that did not load says so where the list goes, with a Try again that reads the page again', async () => {
    router.refresh.mockClear();
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} />, { wrapper: Wrap });
    const rail = screen.getByRole('complementary', { name: 'By player' });
    expect(rail.textContent).toContain('The player list didn’t load');
    expect(within(rail).queryAllByRole('link')).toHaveLength(0);
    await userEvent.click(within(rail).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('no row at all reads Not set yet, never a made-up default (S-FILE 29)', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('nointent') }} roster={null} />, { wrapper: Wrap });
    expect(document.body.textContent).toContain('Not set yet');
  });
});

describe('the pop-up and the plan over a visit', () => {
  const file = (data: ReturnType<typeof previewPlayerFile>, over: object = {}) => <PlayerFile load={{ status: 'ready', data }} roster={null} {...over} />;
  const openFeature = async () => userEvent.click(within(document.querySelector('[data-ch="file-feature"]') as HTMLElement).getByRole('button', { name: /^Open the read:/ }));
  const withFeat = (over: object): ReturnType<typeof previewPlayerFile> => {
    const data = previewPlayerFile('default');
    const feat = data.cards.feat!;
    return { ...data, cards: { ...data.cards, feat: { ...feat, base: { ...feat.base, ...over } } } };
  };

  it('only a read that counts penalties draws the penalties of the last rounds: a word in the title or the metric is not one', async () => {
    render(file(previewPlayerFile('default')), { wrapper: Wrap });
    await openFeature();
    expect(screen.getByRole('dialog').textContent).toMatch(/Penalties in the last/);
    cleanup();
    render(file(withFeat({ metric: 'putt_slope_downhill_penalty_pct', title: 'Downhill putts: a real penalty' })), { wrapper: Wrap });
    await openFeature();
    expect(screen.getByRole('dialog').textContent).not.toMatch(/Penalties in the last/);
    expect(['penalty_rate_per_round', 'approach_rough_lie_penalty'].map(countsPenalties)).toEqual([true, false]);
  });

  it('a coach is asked Is this read right?, and the pop-up opened again shows what they said', async () => {
    vi.mocked(recordCoachHelmCorrection).mockResolvedValue({ status: 'recorded', id: 'x' } as never);
    const id = previewPlayerFile('default').cards.feat!.base.id;
    render(file(withFeat({ engine: { ...previewPlayerFile('default').cards.feat!.base.engine, corrections: correctionsOf(id, { role: 'coach', latest: null, laterRounds: null }) } })), { wrapper: Wrap });
    await openFeature();
    await userEvent.click(within(screen.getByRole('group', { name: 'Is this read right?' })).getByRole('button', { name: /Good read/ }));
    await screen.findByText(/Your answer: Good read/);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await openFeature();
    expect(screen.getByText(/Your answer: Good read/)).toBeTruthy();
  });

  it('a read assigned earlier in the visit opens again and stays open; dismissed from the pop-up, it closes', async () => {
    const ok = () => vi.fn(async () => ({ success: true }));
    const writes = { assign: ok(), dismiss: ok(), undo: ok() };
    render(file(previewPlayerFile('noplan'), { writes }), { wrapper: Wrap });
    await userEvent.click(document.querySelector('[data-ch-hf-assign]') as HTMLElement);
    await waitFor(() => expect(writes.assign).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(document.querySelector('[data-ch-hf-assign]:not([inert] *)')).toBeNull());
    await openFeature();
    await new Promise((r) => setTimeout(r, 400));
    expect(screen.getByRole('dialog')).toBeTruthy();
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('dismiss puts the keyboard on Undo, and Undo puts it on the read it brought back', async () => {
    const ok = () => vi.fn(async () => ({ success: true }));
    render(file(previewPlayerFile('default'), { writes: { assign: ok(), dismiss: ok(), undo: ok() } }), { wrapper: Wrap });
    const rows = () => document.querySelector('[data-ch-anchor="reads"] .ch-swap__body:not([inert])') as HTMLElement;
    const row = rows().querySelector('[data-ch-hf-read]') as HTMLElement;
    const id = row.getAttribute('data-ch-hf-read');
    await userEvent.click(row);
    await userEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Dismiss' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    const undo = await waitFor(() => rows().querySelector('[data-ch-hf-undo]') as HTMLElement);
    await userEvent.click(undo);
    await waitFor(() => expect(document.activeElement?.getAttribute('data-ch-hf-read')).toBe(id));
    expect(document.activeElement?.closest('[inert]')).toBeNull();
  });

  it('a last round in context that did not load is said to the coach, never in the player’s view, which has no such card', async () => {
    // As the loader hands it over: the player's cards never hold a field.
    const data = previewPlayerFile('fieldfailed');
    render(file({ ...data, lens: data.lens && { ...data.lens, field: null } }), { wrapper: Wrap });
    expect(document.body.textContent).toContain('Last round in context');
    await userEvent.click(document.querySelector('[data-ch-lens="player"]') as HTMLElement);
    await waitFor(() => expect(document.querySelector('.ch-hf-flow [data-ch-anchor="field"]:not([inert] *)')).toBeNull());
  });

  it('a plan that failed to load is the coach’s own once Try again brings it, never Not set yet', () => {
    const { rerender } = render(file(previewPlayerFile('intentfailed')), { wrapper: Wrap });
    rerender(file(previewPlayerFile('default')));
    expect(document.body.textContent).toContain(NOTE);
    expect(document.body.textContent).not.toContain('Not set yet');
  });

  it('More opens from its own button on both sizes: the button is what the menu is placed against', async () => {
    for (const phone of [true, false]) {
      device.phone = phone;
      render(file(previewPlayerFile('default')), { wrapper: Wrap });
      const more = screen.getByRole('button', { name: 'More for Eli' });
      expect(more.getAttribute('aria-haspopup')).toBe('menu');
      await userEvent.click(more);
      const menu = await screen.findByRole('menu', { name: 'More for Eli' });
      // Off the screen is where a menu with no button to open from is drawn.
      expect(menu.style.left).not.toBe('-9999px');
      expect(more.getAttribute('aria-expanded')).toBe('true');
      cleanup();
    }
  });

  it('the lens says the reads left for the Deep dive, as the player’s page does', () => {
    const data = previewPlayerFile('default');
    const more = { ...data, lens: data.lens && { ...data.lens, more: 3 } };
    render(file(more, { initialLens: 'player' }), { wrapper: Wrap });
    expect(document.body.textContent).toContain(moreReadsLine(3));
  });
});

describe('every figure on the file names the window it reads (one number, one source)', () => {
  it('the strokes card says the last ten, and its link to Standing says Standing’s own window', () => {
    render(<PlayerFile load={{ status: 'ready', data: previewPlayerFile('default') }} roster={null} />, { wrapper: Wrap });
    const card = document.querySelector('[data-ch-anchor="sg"]') as HTMLElement;
    expect(card.textContent).toContain('the last 10 rounds');
    expect(card.textContent).not.toContain('All time ·');
    const standing = within(card).getByRole('link', { name: 'Full standing, rounds on file' });
    // The route sends a coach's ?view=standing back to this file unless the address says it came from here (FILE_BYPASS):
    // without from=file the link would land on the file it was pressed on.
    const href = new URL(standing.getAttribute('href')!, 'https://x.test');
    expect(href.pathname).toBe('/golf/dashboard/coachhelm');
    expect(href.searchParams.get('view')).toBe('standing');
    expect(href.searchParams.get('from')).toBe(FILE_BYPASS);
    // A separator never starts a line, and the link keeps the space before it (it sat two pixels over it).
    expect(card.querySelector('.ch-hf-n')!.textContent).toContain('the last 10 rounds. Full standing, rounds on file');
    const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/coachhelm-file.css'), 'utf8');
    expect(css).toMatch(/\.ch-hf p \.lnk \{ position: relative; margin: 0; \}/);
  });

  it('a Team cell that comes from the standing rows says their window; a read’s own team figure is plain Team', () => {
    const data = previewPlayerFile('default');
    const first = render(<PlayerFile load={{ status: 'ready', data }} roster={null} />, { wrapper: Wrap });
    const cells = () => [...document.querySelectorAll('[data-ch="file-feature"] .ch-gap__m > span')].map((x) => x.textContent);
    expect(cells()).toContain('Team, all time');
    // The window is its own line under "Team" (it broke after "all" in the phone's cell); a reader still hears "Team, all time".
    const team = [...document.querySelectorAll('[data-ch="file-feature"] .ch-gap__m > span')].find((x) => x.textContent === 'Team, all time')!;
    expect(team.querySelector('small')?.textContent).toBe('all time');
    expect(team.querySelector('.ch-sr-only')?.textContent).toBe(', ');
    first.unmount();
    // The same read carrying its own team figure: that is the one the Team board's sheet draws, so the cell is plain "Team".
    const feat = data.cards.feat!;
    const own = { ...data, cards: { ...data.cards, feat: { ...feat, base: { ...feat.base, compare: { ...feat.base.compare!, team: 0.9 } } } } };
    render(<PlayerFile load={{ status: 'ready', data: own }} roster={null} />, { wrapper: Wrap });
    expect(cells()).toContain('Team');
    expect(cells()).not.toContain('Team, all time');
    expect(document.querySelector('[data-ch="file-feature"] .ch-gap')!.textContent).toContain('0.9');
  });
});

describe('IntentSheet (W-LNS-8)', () => {
  const VALUE: ChFileIntent = { aim: 'develop', alerts: 'balanced', watching: [], note: 'old' };

  function sheet(save: (i: never) => Promise<{ ok: boolean; error?: string }>, onSaved = vi.fn(), onClose = vi.fn()) {
    render(<IntentSheet open playerId="p1" first="Eli" value={VALUE} save={save as never} onSaved={onSaved} onClose={onClose} />, { wrapper: Wrap });
    return { onSaved, onClose };
  }

  it('Save plan writes once while Saving, for this player, with the note trimmed', async () => {
    let answer: (r: { ok: boolean }) => void = () => {};
    const save = vi.fn(() => new Promise<{ ok: boolean }>((res) => (answer = res)));
    const { onSaved } = sheet(save);
    const note = screen.getByRole('textbox');
    await userEvent.clear(note);
    await userEvent.type(note, '  new note  ');
    await userEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    const busy = screen.getByRole('button', { name: 'Saving' }) as HTMLButtonElement;
    expect(busy.disabled).toBe(true);
    await userEvent.click(busy);
    expect(save).toHaveBeenCalledTimes(1);
    expect(save.mock.calls[0]).toEqual([{ player_id: 'p1', narrative_goal: 'develop', alert_posture: 'balanced', highlight_categories: [], notes: 'new note' }]);
    expect(onSaved).not.toHaveBeenCalled();
    answer({ ok: true });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith({ aim: 'develop', alerts: 'balanced', watching: [], note: 'new note' }));
    expect(router.refresh).not.toHaveBeenCalled();
  });

  it('a refused save shows CH-13760, keeps the text and saves nothing locally', async () => {
    const { onSaved, onClose } = sheet(vi.fn(async () => ({ ok: false, error: 'no' })));
    const note = screen.getByRole('textbox') as HTMLTextAreaElement;
    await userEvent.type(note, ' more');
    await userEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-13760"]')).not.toBeNull());
    expect(onSaved).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(note.value).toBe('old more');
  });

  it('Try again on a refused save sends what the sheet says now, not the words it was refused with', async () => {
    const save = vi.fn(async (_i: { notes: string | null }) => ({ ok: false as boolean, error: 'no' }));
    sheet(save as never);
    const note = screen.getByRole('textbox') as HTMLTextAreaElement;
    await userEvent.type(note, ' first');
    await userEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    await screen.findByRole('button', { name: 'Try again' });
    await userEvent.type(note, ' second');
    save.mockResolvedValue({ ok: true, error: '' });
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(2));
    expect(save.mock.calls[1]?.[0].notes).toBe('old first second');
  });

  it('Try again once the sheet is closed saves nothing and says so, never as a save', async () => {
    const save = vi.fn(async () => ({ ok: false, error: 'no' }));
    const sheetAt = (open: boolean) => <IntentSheet open={open} playerId="p1" first="Eli" value={VALUE} save={save as never} onSaved={vi.fn()} onClose={vi.fn()} />;
    const { rerender } = render(sheetAt(true), { wrapper: Wrap });
    await userEvent.type(screen.getByRole('textbox'), ' more');
    await userEvent.click(screen.getByRole('button', { name: 'Save plan' }));
    await screen.findByRole('button', { name: 'Try again' });
    rerender(sheetAt(false));
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByText(/plan for Eli is closed/);
    expect(save).toHaveBeenCalledTimes(1);
  });

  it('the note is capped at 2000 characters', () => {
    sheet(vi.fn(async () => ({ ok: true })));
    expect((screen.getByRole('textbox') as HTMLTextAreaElement).maxLength).toBe(2000);
  });
});

describe('the player page (S-BOARD, W-LNS-14, W-LNS-15)', () => {
  const week = (state: string): ChPlayerWeek => previewPlayerWeek(state);

  it('130801 holds no coach plan, no track record, no dismissed read, no More menu and no coach control (Assign, Dismiss, Undo)', () => {
    render(<YourWeek load={{ status: 'ready', data: week('default') }} />, { wrapper: Wrap });
    const text = document.body.textContent ?? '';
    expect(text).toContain('Your reads');
    expect(text).not.toContain(NOTE);
    expect(text).not.toContain('Fairways hit on par 5s');
    expect(screen.queryByRole('button', { name: /More for/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /Assign|Dismiss|Undo|Share/ })).toBeNull();
  });

  it('on a desk the page opens with the player’s CoachHelm head: the page title and the line; the views are the route’s switch, not the head’s', () => {
    render(<YourWeek load={{ status: 'ready', data: week('default') }} />, { wrapper: Wrap });
    const main = screen.getByRole('main');
    // The canopy is what gives the head the page title's style (shell.css), and the tight head has no rule over the title.
    expect(main.getAttribute('data-canopy')).toBe('');
    const head = main.querySelector('header.ch-hl-h') as HTMLElement;
    expect(head.getAttribute('data-canopy-head')).toBe('tight');
    const title = within(head).getByRole('heading', { level: 1, name: 'Your reads' });
    expect(main.getAttribute('aria-labelledby')).toBe(title.id);
    expect(head.textContent).toMatch(/21 rounds · refreshed/);
    // The views are not drawn in the head any more: the switch is the route's, mounted once above every view in the same place
    // (SwitchFrame, N13P-18, production audit 2026-11-15 P1-19), so the head has no aside and the page draws no switch of its own.
    expect(head.querySelector('.ch-hl-h__aside')).toBeNull();
    expect(screen.queryByRole('radiogroup', { name: 'CoachHelm view' })).toBeNull();
    expect(main.querySelector('.ch-hf-head, .ch-seg')).toBeNull();
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1);
  });

  it('a read still learning sits in a closed line with its number and no title, badge or way in (coachhelm-02)', () => {
    const base = week('default');
    const d = base.cards.feat!;
    const held = { ...d, base: { ...d.base, id: 'learning-1', learning: true, title: 'You leave it short' } };
    render(<YourWeek load={{ status: 'ready', data: { ...base, cards: { ...base.cards, learning: [held] } } }} />, { wrapper: Wrap });
    const group = document.querySelector('details[data-ch-hf-learning]') as HTMLDetailsElement;
    expect(group.open).toBe(false);
    expect(group.querySelector('summary')!.textContent).toBe('Not enough yet (1)');
    expect(group.textContent).toContain(d.base.value);
    expect(group.textContent).not.toContain('You leave it short');
    expect(group.querySelector('button, .ch-badge')).toBeNull();
  });

  it('on the coach’s file it leaves the open list for that line, and still opens', () => {
    const base = previewPlayerFile('default');
    const [first, ...rest] = base.cards.reads;
    const held = { ...first!, base: { ...first!.base, learning: true } };
    render(<PlayerFile load={{ status: 'ready', data: { ...base, cards: { ...base.cards, reads: [held, ...rest] } } }} roster={null} />, { wrapper: Wrap });
    const card = document.querySelector('[data-ch-anchor="reads"]')!;
    const inGroup = card.querySelectorAll(`details [data-ch-hf-read="${held.base.id}"]`);
    expect(inGroup).toHaveLength(1);
    expect(card.querySelectorAll(`[data-ch-hf-read="${held.base.id}"]`)).toHaveLength(1);
    expect(inGroup[0]!.tagName).toBe('BUTTON');
  });

  it('with only reads still learning, the coach sees that line and no empty box above it', () => {
    const base = previewPlayerFile('default');
    const reads = base.cards.reads.map((d) => ({ ...d, base: { ...d.base, learning: true } }));
    render(<PlayerFile load={{ status: 'ready', data: { ...base, cards: { ...base.cards, reads, dismissed: [] } } }} roster={null} />, { wrapper: Wrap });
    const card = document.querySelector('[data-ch-anchor="reads"]')!;
    expect(card.querySelector('details[data-ch-hf-learning]')).not.toBeNull();
    expect([...card.querySelectorAll('.rows')].filter((r) => r.childElementCount === 0)).toHaveLength(0);
    expect(card.textContent).not.toContain('No reads yet');
  });

  it('What’s working says its figure once: the title carries it, and the line under it is the area and how firm the read is', () => {
    render(<YourWeek load={{ status: 'ready', data: week('default') }} />, { wrapper: Wrap });
    const row = within(screen.getByRole('region', { name: 'What’s working' })).getByRole('button');
    expect(row.querySelector('b')!.textContent).toBe('Double bogey-or-worse rate: 1.6%');
    expect(row.querySelector('small')!.textContent).toBe('Course and scoring · Solid read');
    expect(row.textContent!.match(/1\.6%/g)).toHaveLength(1);
  });

  it('draws no dot for another player on the field card', () => {
    render(<YourWeek load={{ status: 'ready', data: week('default') }} />, { wrapper: Wrap });
    expect(document.querySelector('.dots')).not.toBeNull();
    expect(teammateDots()).toHaveLength(0);
  });

  it('GAP-H-10 Accept acts on the proposal the plan card is (by id), never the first one listed', async () => {
    const writes: ChPlayerWrites = { accept: vi.fn(async () => ({ success: true })), decline: vi.fn(async () => ({ success: true })) };
    const base = week('proposed');
    const data: ChPlayerWeek = { ...base, proposals: { ...base.proposals, list: [{ id: 'fa-other', title: 'Lag putting', from: null, coachName: 'Coach Reyes' }, ...base.proposals.list] } };
    render(<YourWeek load={{ status: 'ready', data }} writes={writes} />, { wrapper: Wrap });
    const keys = document.querySelector('.ch-hf-prop') as HTMLElement;
    await userEvent.click(within(keys).getByRole('button', { name: 'Accept' }));
    expect(writes.accept).toHaveBeenCalledWith('fa-1');
  });

  it('GAP-H-10 with no proposal that is the plan card, the card offers no Accept or Decline', () => {
    const base = week('proposed');
    // Same title, another row: a title is not an identity.
    const data: ChPlayerWeek = { ...base, proposals: { ...base.proposals, list: [{ id: 'fa-other', title: 'Penalty strokes', from: null, coachName: 'Coach Reyes' }] } };
    render(<YourWeek load={{ status: 'ready', data }} />, { wrapper: Wrap });
    expect(document.querySelector('.ch-hf-prop')).toBeNull();
  });

  it('Accept calls the player write once with the proposal id; a refusal shows CH-13004 and keeps the buttons', async () => {
    const writes: ChPlayerWrites = { accept: vi.fn(async () => ({ success: false, error: 'no' })), decline: vi.fn(async () => ({ success: true })) };
    render(<YourWeek load={{ status: 'ready', data: week('proposed') }} writes={writes} />, { wrapper: Wrap });
    const proposals = screen.getAllByRole('button', { name: 'Accept' }).filter((b) => !(b as HTMLButtonElement).disabled);
    expect(proposals.length).toBeGreaterThan(0);
    await userEvent.click(proposals[0]!);
    expect(writes.accept).toHaveBeenCalledTimes(1);
    expect(writes.accept).toHaveBeenCalledWith('fa-1');
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-13004"]')).not.toBeNull());
    expect(screen.getAllByRole('button', { name: 'Accept' }).length).toBeGreaterThan(0);
    expect(within(document.body).queryByText('Declined')).toBeNull();
  });

  it('Decline is held: nothing writes until the page is left, then once; a refusal shows CH-13005 and brings the buttons back', async () => {
    const writes: ChPlayerWrites = { accept: vi.fn(async () => ({ success: true })), decline: vi.fn(async () => ({ success: false, error: 'no' })) };
    render(<YourWeek load={{ status: 'ready', data: week('proposed') }} writes={writes} />, { wrapper: Wrap });
    await userEvent.click(screen.getAllByRole('button', { name: 'Decline' }).filter((b) => !(b as HTMLButtonElement).disabled)[0]!);
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-13912"]')).not.toBeNull());
    expect(writes.decline).not.toHaveBeenCalled();
    window.dispatchEvent(new Event('pagehide'));
    await waitFor(() => expect(document.querySelector('[data-ch-code="CH-13005"]')).not.toBeNull());
    expect(writes.decline).toHaveBeenCalledTimes(1);
    expect(writes.decline).toHaveBeenCalledWith('fa-1');
    expect(writes.accept).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button', { name: 'Accept' }).some((b) => !(b as HTMLButtonElement).disabled)).toBe(true);
  });

  it('Undo on a held Decline means the write is never sent', async () => {
    const writes: ChPlayerWrites = { accept: vi.fn(async () => ({ success: true })), decline: vi.fn(async () => ({ success: true })) };
    render(<YourWeek load={{ status: 'ready', data: week('proposed') }} writes={writes} />, { wrapper: Wrap });
    await userEvent.click(screen.getAllByRole('button', { name: 'Decline' }).filter((b) => !(b as HTMLButtonElement).disabled)[0]!);
    await userEvent.click(await screen.findByRole('button', { name: 'Undo' }));
    window.dispatchEvent(new Event('pagehide'));
    expect(writes.decline).not.toHaveBeenCalled();
  });
});

describe('what each part of the file opens (more detail, 2027-01-01)', () => {
  const FORM = {
    average: '73.8',
    halves: null,
    best: { id: 'r1', date: 'Sep 1', course: 'Hilltop', score: 71, toPar: -1, printed: '−1', href: '/golf/dashboard/rounds/r1' },
    rounds: [
      { id: 'r1', date: 'Sep 1', course: 'Hilltop', score: 71, toPar: -1, printed: '−1', href: '/golf/dashboard/rounds/r1' },
      { id: 'r2', date: 'Sep 8', course: 'Hilltop', score: 76, toPar: 4, printed: '+4', href: '/golf/dashboard/rounds/r2' },
      { id: 'r3', date: 'Sep 15', course: 'Hilltop', score: 74, toPar: 2, printed: '+2', href: '/golf/dashboard/rounds/r3' },
    ],
  };

  it('the last rounds are named in words, and the newest and the best open', () => {
    const data = previewPlayerFile('default');
    render(<PlayerFile load={{ status: 'ready', data: { ...data, cards: { ...data.cards, form: FORM } } }} roster={null} />, { wrapper: Wrap });
    expect(screen.getByRole('img', { name: 'Score against par, oldest to newest: Sep 1 −1, Sep 8 +4, Sep 15 +2' })).toBeTruthy();
    expect([...document.querySelectorAll('[data-ch-hf-round]')].map((a) => a.getAttribute('href'))).toEqual(['/golf/dashboard/rounds/r3', '/golf/dashboard/rounds/r1']);
  });

  it('a part of the strokes with open reads counts them and opens the first; a part with none is not a key', () => {
    const data = previewPlayerFile('default');
    render(<PlayerFile load={{ status: 'ready', data }} roster={null} />, { wrapper: Wrap });
    const reads = [data.cards.feat!, ...data.cards.reads];
    const area: Record<string, string> = { tee: 'tee', approach: 'approach', short_game: 'around', putting: 'putting' };
    for (const r of data.cards.sg!.rows) {
      const about = new Set(reads.filter((d) => d.area === area[r.id]).map((d) => d.base.id));
      const key = document.querySelector(`[data-ch-hf-leg="${r.id}"]`);
      if (about.size === 0) expect(key).toBeNull();
      else expect(key!.textContent).toContain(`${about.size} read`);
    }
    const key = document.querySelector<HTMLElement>('[data-ch-hf-leg]')!;
    fireEvent.click(key);
    const first = reads.find((d) => d.area === area[key.dataset.chHfLeg!])!;
    expect(screen.getByRole('dialog').textContent).toContain(first.base.title);
  });
});
