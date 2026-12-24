import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PP_PLAN_PART } from '../../../preview/fixtures-practice-plan';
import { PlanAlerts, namesLine, rosterTitle, type PlanAlertsData } from '../PlanAlerts';

const save = vi.hoisted(() => vi.fn());
const update = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn() }) }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ savePracticePlan: save }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ updateGolfEvent: update }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));
vi.mock('../../../lib/track', async (o) => ({ ...(await o<object>()), chReport: vi.fn() }));

const MIN = 60_000;
const start = new Date('2026-11-05T19:00:00Z');
const base: PlanAlertsData = {
  planId: 'p1',
  title: 'Thursday practice',
  version: 4,
  published: true,
  draft: PP_PLAN_PART.draft.body,
  eventId: 'ev-1',
  start,
  end: new Date(start.getTime() + 120 * MIN),
  zone: 'America/New_York',
  drift: [],
  overrun: null,
  draftOver: 0,
  roster: { out: [], missing: 0, ungrouped: 0 },
};

beforeEach(() => {
  save.mockReset().mockResolvedValue({ success: true });
  update.mockReset().mockResolvedValue({ success: true });
});

describe('PlanAlerts (R12, R15, R18)', () => {
  it('draws nothing when there is nothing to say', () => {
    const { container } = render(<PlanAlerts data={base} />);
    expect(container.innerHTML).toBe('');
  });
  it('R15: says how far past, and Trim saves the draft trimmed; nothing publishes', async () => {
    render(<PlanAlerts data={{ ...base, overrun: { over: 60, extendTo: new Date(start.getTime() + 180 * MIN) }, draftOver: 60 }} />);
    expect(screen.getByRole('heading', { name: 'This plan now runs 1 h past the practice' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Trim the last blocks' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const sent = save.mock.calls[0]![0] as { body: typeof base.draft; step: string };
    expect(sent.step).toBe('review');
    const total = sent.body.variants.main.blocks.reduce((s, b) => s + b.len, 0);
    expect(total).toBeLessThan(180);
  });
  it('on a rain day Trim fits the rain layout and leaves the dry one as it is (PRAC-C12)', async () => {
    const main = { blocks: [base.draft.variants.main.blocks[0]!] };
    const draft = { ...base.draft, variants: { main, rain: { blocks: base.draft.variants.main.blocks } } };
    render(<PlanAlerts data={{ ...base, draft, variant: 'rain', overrun: { over: 60, extendTo: new Date(start.getTime() + 180 * MIN) }, draftOver: 60 }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Trim the last blocks' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const sent = (save.mock.calls[0]![0] as { body: typeof base.draft }).body.variants;
    expect(sent.main).toEqual(main);
    expect(sent.rain!.blocks.reduce((s, b) => s + b.len, 0)).toBeLessThan(180);
  });
  it('R15: Extend moves the practice through the calendar’s own update', async () => {
    render(<PlanAlerts data={{ ...base, overrun: { over: 60, extendTo: new Date(start.getTime() + 180 * MIN) }, draftOver: 60 }} />);
    fireEvent.click(screen.getByRole('button', { name: /^Extend to 5:00/ }));
    await waitFor(() => expect(update).toHaveBeenCalledTimes(1));
    expect(update.mock.calls[0]![1]).toMatchObject({ startDate: '2026-11-05', startTime: '14:00', endTime: '17:00' });
    expect(save).not.toHaveBeenCalled();
  });
  it('R18: names who is out and Add puts them in the draft', async () => {
    render(<PlanAlerts data={{ ...base, roster: { out: [{ id: 'new-1', name: 'Ava Ruiz' }, { id: 'new-2', name: 'Jade Kim' }], missing: 2, ungrouped: 0 } }} />);
    expect(screen.getByRole('heading', { name: '2 players aren’t in this plan' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add them' }));
    await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
    const sent = save.mock.calls[0]![0] as { body: typeof base.draft };
    expect(sent.body.players).toEqual(expect.arrayContaining(['new-1', 'new-2']));
  });
  it('R12: says a drill changed since publish and links to Review', () => {
    render(<PlanAlerts data={{ ...base, drift: [{ key: 'team:d1', name: 'Lag ladder', why: 'changed' }] }} />);
    expect(screen.getByRole('heading', { name: 'Drill updated since publish' })).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Review and republish' }).getAttribute('href')).toBe('/golf/dashboard/practice/plan/p1/edit?step=review');
  });
  it('words', () => {
    expect(rosterTitle(1)).toBe('1 player isn’t in this plan');
    expect(namesLine(['A', 'B', 'C', 'D'])).toBe('A, B and 2 more');
  });
});
