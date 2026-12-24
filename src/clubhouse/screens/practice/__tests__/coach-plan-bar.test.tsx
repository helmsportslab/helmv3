import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { CoachPlanBar, type ChPlanStatus } from '../CoachPlanBar';

const take = vi.fn();
const post = vi.fn();
const copy = vi.fn();
const saveTemplate = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ takeDownPracticePlan: (...a: unknown[]) => take(...a) }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ postPracticePlanToChat: (...a: unknown[]) => post(...a) }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ copyPlanBody: (...a: unknown[]) => copy(...a) }));
vi.mock('@/app/golf/actions/practice-library', () => ({ savePracticeTemplate: (...a: unknown[]) => saveTemplate(...a) }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => vi.fn() }));

const base: ChPlanStatus = { planId: 'p1', title: 'Plan', version: 2, status: 'published', edited: false, seen: { names: ['Sofia', 'Maya'], of: 9 } };

beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  take.mockReset().mockResolvedValue({ success: true });
  post.mockReset().mockResolvedValue({ success: true });
});

describe('CoachPlanBar', () => {
  it('counts who has seen it, and names them', () => {
    render(<CoachPlanBar status={base} />);
    fireEvent.click(screen.getByRole('button', { name: 'Seen by 2 of 9' }));
    expect(screen.getByText('Sofia')).toBeTruthy();
  });
  it('says when edits haven’t been published', () => {
    render(<CoachPlanBar status={{ ...base, edited: true }} />);
    expect(screen.getByText('Edits not published')).toBeTruthy();
  });
  it('a plan for a cancelled practice says so and offers it to another practice, never Publish or Share (PRAC-C10)', () => {
    render(<CoachPlanBar status={{ ...base, edited: true, cancelled: true }} after={<div data-testid="run" />} />);
    expect(screen.getByText('Practice cancelled')).toBeTruthy();
    expect(screen.getByText('Players can’t open this plan. You can use it for another practice.')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Use for another practice' }).getAttribute('href')).toBe('/golf/dashboard/practice?new=1&copy=p1');
    for (const name of ['Publish edits', 'Review and publish', 'Edit']) expect(screen.queryByRole('link', { name })).toBeNull();
    for (const name of ['Share', 'Discard edits', 'Seen by 2 of 9']) expect(screen.queryByRole('button', { name })).toBeNull();
    expect(screen.getByRole('link', { name: 'Print' })).toBeTruthy();
  });
  it('saves the plan as a template from its own page, tee times left behind (PRAC-C13)', async () => {
    const course = { id: 'c', kind: 'course', title: 'Course', len: 120, coach: null, note: '', place: '', pairings: [{ players: ['a'] }] };
    copy.mockResolvedValue({ success: true, body: { v: 2, players: ['a'], groups: [], variants: { main: { blocks: [course] }, rain: null } } });
    saveTemplate.mockResolvedValue({ success: true, id: 't9' });
    render(<CoachPlanBar status={{ ...base, teamId: 'team-1' }} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save as template' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(saveTemplate).toHaveBeenCalledTimes(1));
    expect(copy).toHaveBeenCalledWith({ planId: 'p1' });
    expect(saveTemplate.mock.calls[0]![0]).toMatchObject({ teamId: 'team-1', name: 'Plan', kind: 'session', body: { variants: { main: { blocks: [{ id: 'c', pairings: [] }] } } } });
  });
  it('has no Seen by on a draft', () => {
    render(<CoachPlanBar status={{ ...base, status: 'draft', seen: null }} />);
    expect(screen.queryByRole('button', { name: /Seen by/ })).toBeNull();
  });
  it('a draft has nobody to share with: Edit and Print, no Share', () => {
    render(<CoachPlanBar status={{ ...base, status: 'draft', seen: null }} />);
    expect(screen.queryByRole('button', { name: 'Share' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Print' }).getAttribute('href')).toBe('/golf/dashboard/practice/print/p1');
  });
  it('draws what the page hands it under the status', () => {
    const { container } = render(<CoachPlanBar status={base} after={<div data-testid="run" />} />);
    const bar = container.querySelector('.ch-prc-planbar')!;
    expect(bar.compareDocumentPosition(screen.getByTestId('run')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(bar.contains(screen.getByRole('button', { name: 'Seen by 2 of 9' }))).toBe(true);
  });
  it('edits through the builder', () => {
    render(<CoachPlanBar status={base} />);
    expect(screen.getByRole('link', { name: 'Edit' }).getAttribute('href')).toBe('/golf/dashboard/practice/plan/p1/edit');
  });
  it('takes the plan down at its version, telling players by default', async () => {
    const { container } = render(<CoachPlanBar status={base} />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Take down' }));
    const dialog = [...container.ownerDocument.querySelectorAll('dialog')].find((d) => d.textContent?.includes('Take this plan down?'))!;
    fireEvent.click([...dialog.querySelectorAll('button')].find((b) => b.textContent === 'Take down')!);
    await waitFor(() => expect(take).toHaveBeenCalledWith({ planId: 'p1', expectedVersion: 2, notify: true, title: 'Plan' }));
  });
});
