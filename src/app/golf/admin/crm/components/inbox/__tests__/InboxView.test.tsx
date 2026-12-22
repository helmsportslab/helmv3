import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActivityRow, WaitingItem } from '@/lib/crm/activity-model';

const mocks = vi.hoisted(() => ({
  getWaiting: vi.fn(),
  getActivity: vi.fn(),
  markHandled: vi.fn(),
  addLeadToCrm: vi.fn(),
  restoreCoach: vi.fn(),
}));
vi.mock('@/app/golf/actions/crm-activity', () => ({
  getWaiting: mocks.getWaiting, getActivity: mocks.getActivity, markHandled: mocks.markHandled, addLeadToCrm: mocks.addLeadToCrm,
  restoreCoach: mocks.restoreCoach,
}));
vi.mock('../../timeline/CoachHistory', () => ({ CoachHistory: () => <p>History</p> }));
vi.mock('@/app/golf/actions/crm-unmatched', () => ({}));

import { ActivityView } from '../ActivityView';
import { WaitingView } from '../WaitingView';

const coaches = [
  { id: 'a', name: 'Pat Able', school: 'Able College', email: 'pat@able.edu' },
  { id: 'b', name: 'Sam Baker', school: 'Baker College', email: 'sam@baker.edu' },
];
const waiting = (over: Partial<WaitingItem>): WaitingItem => ({
  kind: 'request', id: 'r1', coachId: 'a', archived: false, name: null, school: null, email: 'pat@able.edu', at: '2026-07-07T16:00:00Z', massEmailSince: null, subject: null, text: 'Pricing?', messageId: null, ...over,
});
const row = (over: Partial<ActivityRow>): ActivityRow => ({
  id: 'x', at: '2026-07-07T16:00:00Z', direction: 'sent', type: 'email', subject: 'Hello', coachIds: ['a'], from: null, ...over,
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getWaiting.mockResolvedValue([waiting({})]);
  mocks.markHandled.mockResolvedValue(undefined);
});

const list = () => screen.findByRole('region', { name: 'Waiting for an answer' });
/** "Open coach" sits in the menu beside the answer keys. */
async function openCoach(name: string) {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: new RegExp(`More for (${name})`) }));
  await user.click(await screen.findByRole('menuitem', { name: 'Open coach' }));
}

describe('WaitingView', () => {
  const open = () => {
    const props = { onOpenCoach: vi.fn(), onChanged: vi.fn(), onCoachAdded: vi.fn() };
    render(<WaitingView coaches={coaches} {...props} />);
    return props;
  };

  it('names who is waiting, says what went out since, and opens them', async () => {
    mocks.getWaiting.mockResolvedValue([waiting({ massEmailSince: '2026-08-01T12:00:00Z' })]);
    const { onOpenCoach } = open();
    expect(await list()).toHaveTextContent('Pat Able');
    expect(screen.getByText(/Only a mass email since, on Aug 1/)).toBeInTheDocument();
    await openCoach('Pat Able');
    expect(onOpenCoach).toHaveBeenCalledWith('a');
  });

  it('takes someone off the list only once that is saved', async () => {
    mocks.markHandled.mockRejectedValueOnce(new Error('down'));
    const { onChanged } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Already answered' }));
    await waitFor(() => expect(mocks.markHandled).toHaveBeenCalledWith('request', 'r1', 'answered'));
    expect(await list()).toHaveTextContent('Pat Able');
    expect(onChanged).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.getByRole('button', { name: 'Already answered' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: 'Already answered' }));
    expect(await screen.findByText('Everyone has an answer')).toBeInTheDocument();
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it('adds someone new to the CRM and then offers to open them', async () => {
    mocks.getWaiting.mockResolvedValue([waiting({ coachId: null, name: 'New Person', email: 'new@else.edu' })]);
    mocks.addLeadToCrm.mockResolvedValue('b');
    const { onCoachAdded, onOpenCoach } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Add to CRM' }));
    await openCoach('New Person|Sam Baker');
    expect(onOpenCoach).toHaveBeenCalledWith('b');
    expect(onCoachAdded).toHaveBeenCalled();
  });

  it('offers to bring an archived coach back, because the page has no panel for them', async () => {
    mocks.getWaiting.mockResolvedValue([waiting({ archived: true, name: 'Pat Able' })]);
    const { onCoachAdded } = open();
    fireEvent.click(await screen.findByRole('button', { name: 'Bring back from the archive' }));
    await openCoach('Pat Able');
    expect(mocks.restoreCoach).toHaveBeenCalledWith('a');
    expect(onCoachAdded).toHaveBeenCalled();
  });

  it('reloads when the page says something changed behind the coach panel', async () => {
    const props = { coaches, onOpenCoach: vi.fn() };
    const { rerender } = render(<WaitingView {...props} refreshKey={0} />);
    expect(await list()).toHaveTextContent('Pat Able');
    mocks.getWaiting.mockResolvedValue([]);
    rerender(<WaitingView {...props} refreshKey={1} />);
    expect(await screen.findByText('Everyone has an answer')).toBeInTheDocument();
  });

  it('never shows a failed load as "everyone has an answer"', async () => {
    mocks.getWaiting.mockRejectedValue(new Error('down'));
    open();
    expect(await screen.findByText('Couldn’t work out who is waiting')).toBeInTheDocument();
    expect(screen.queryByText('Everyone has an answer')).not.toBeInTheDocument();
  });
});

describe('ActivityView', () => {
  it('opens the coach from a row, and lists who got a mass email', async () => {
    mocks.getActivity.mockResolvedValue([
      row({ id: '1', direction: 'received', type: 'reply', coachIds: ['a'] }),
      row({ id: '2', subject: 'Launch', coachIds: ['a', 'b'] }),
    ]);
    const onOpenCoach = vi.fn();
    render(<ActivityView coaches={coaches} onOpenCoach={onOpenCoach} />);
    const rows = within(await screen.findByRole('region', { name: 'All activity' }));
    fireEvent.click(rows.getByRole('button', { name: /Pat Able/ }));
    const pane = within(screen.getByRole('region', { name: 'Open item' }));
    fireEvent.click(pane.getByRole('button', { name: 'Open coach' }));
    expect(onOpenCoach).toHaveBeenLastCalledWith('a');

    fireEvent.click(rows.getByRole('button', { name: /2 coaches/ }));
    fireEvent.click(pane.getByRole('button', { name: /Sam Baker/ }));
    expect(onOpenCoach).toHaveBeenLastCalledWith('b');
  });

  it('filters by direction and finds a coach inside a mass email', async () => {
    mocks.getActivity.mockResolvedValue([
      row({ id: '1', direction: 'demo', type: 'visit', subject: null, coachIds: [], from: 'Walk In' }),
      row({ id: '2', subject: 'Launch', coachIds: ['a', 'b'] }),
    ]);
    render(<ActivityView coaches={coaches} onOpenCoach={vi.fn()} />);
    expect((await screen.findAllByText('Walk In')).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search activity' }), { target: { value: 'baker' } });
    expect(screen.queryByText('Walk In')).not.toBeInTheDocument();
    expect(screen.getAllByText(/2 coaches/).length).toBeGreaterThan(0);
    fireEvent.change(screen.getByRole('combobox', { name: 'Show' }), { target: { value: 'demo' } });
    expect(screen.getByText('Nothing matches')).toBeInTheDocument();
  });
});
