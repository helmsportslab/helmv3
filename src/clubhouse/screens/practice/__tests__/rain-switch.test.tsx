import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ChPlanRain } from '../../../data/practice-home-shape';
import { CoachPlanBar, type ChPlanStatus } from '../CoachPlanBar';
import { RainSwitch } from '../RainSwitch';

const turn = vi.hoisted(() => vi.fn());
const toast = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh }) }));
vi.mock('@/app/golf/actions/practice-publish', () => ({ switchPracticeVariant: turn, takeDownPracticePlan: vi.fn() }));
vi.mock('@/app/golf/actions/coachhelm-practice-plans', () => ({ postPracticePlanToChat: vi.fn() }));
vi.mock('@/app/golf/actions/practice-plans', () => ({ copyPlanBody: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ savePracticeTemplate: vi.fn() }));
vi.mock('../../../ui/Toast', () => ({ useToast: () => toast }));
vi.mock('../../../lib/track', async (o) => ({ ...(await o<object>()), chReport: vi.fn() }));

const rain: ChPlanRain = { planId: 'p1', version: 4, active: 'main', published: true, edited: false };
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute('open', '');
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute('open');
  };
});
beforeEach(() => {
  turn.mockReset().mockResolvedValue({ success: true, version: 6, recipients: 4 });
  toast.mockReset();
  refresh.mockReset();
});
/** The key and the confirm carry the same words: the key first, then the sheet's. */
const press = () => {
  fireEvent.click(screen.getByRole('button', { name: /^Use the/ }));
  const keys = screen.getAllByRole('button', { name: /^Use the/, hidden: true });
  fireEvent.click(keys[keys.length - 1]!);
};

describe('The rain plan switch (PRAC-C12)', () => {
  it('says who hears before anything happens, then switches once', async () => {
    render(<RainSwitch rain={rain} />);
    fireEvent.click(screen.getByRole('button', { name: 'Use the rain plan' }));
    expect(screen.getByText('Players get the rain plan right away, and anyone whose stops change is told. You can switch back.')).toBeTruthy();
    expect(turn).not.toHaveBeenCalled();
    const keys = screen.getAllByRole('button', { name: 'Use the rain plan', hidden: true });
    fireEvent.click(keys[keys.length - 1]!);
    await waitFor(() => expect(turn).toHaveBeenCalledTimes(1));
    expect(turn).toHaveBeenCalledWith({ planId: 'p1', expectedVersion: 4, variant: 'rain' });
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'The rain plan is on. Everyone whose stops changed was told.' }));
    expect(refresh).toHaveBeenCalled();
  });
  it('on a draft it says nobody is told, and offers the dry plan while the rain one is on', async () => {
    render(<RainSwitch rain={{ ...rain, active: 'rain', published: false }} />);
    press();
    expect(screen.getByText('The dry plan is the one players get when you publish. Nobody is told now.')).toBeTruthy();
    await waitFor(() => expect(turn).toHaveBeenCalledWith({ planId: 'p1', expectedVersion: 4, variant: 'main' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ title: 'The dry plan is on. Players get it when you publish.' }));
  });
  it('an answer that was lost never says it failed: the page is read again', async () => {
    turn.mockRejectedValue(new Error('offline'));
    render(<RainSwitch rain={rain} />);
    press();
    await waitFor(() => expect(toast).toHaveBeenCalledWith({ tone: 'error', title: 'Couldn’t confirm the switch. Check which plan is on before you try again.' }));
    expect(refresh).toHaveBeenCalled();
  });
  it('waits while other edits do', () => {
    const { container } = render(<RainSwitch rain={{ ...rain, edited: true }} />);
    expect(container.innerHTML).toBe('');
  });
});

describe('The plan page', () => {
  const base: ChPlanStatus = { planId: 'p1', title: 'Plan', version: 2, status: 'published', edited: false, seen: { names: [], of: 9 } };
  it('says when the rain plan is on and offers the dry one', () => {
    render(<CoachPlanBar status={{ ...base, rain: 'rain' }} />);
    expect(screen.getByText('The rain plan is on.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Use the dry plan' })).toBeTruthy();
  });
  it('with edits not published, says what to do first in place of the key', () => {
    render(<CoachPlanBar status={{ ...base, rain: 'main', edited: true }} />);
    expect(screen.getByText('Publish or discard your edits to use the rain plan.')).toBeTruthy();
    expect(screen.queryByRole('button', { name: /^Use the/ })).toBeNull();
  });
  it('a plan with no rain plan, or a cancelled practice, offers nothing', () => {
    const { rerender } = render(<CoachPlanBar status={base} />);
    expect(screen.queryByRole('button', { name: /^Use the/ })).toBeNull();
    rerender(<CoachPlanBar status={{ ...base, rain: 'main', cancelled: true }} />);
    expect(screen.queryByRole('button', { name: /^Use the/ })).toBeNull();
  });
});
