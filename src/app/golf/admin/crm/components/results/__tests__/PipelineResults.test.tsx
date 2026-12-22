/**
 * PipelineResults (the old Dashboard). Kept from the Dashboard's tests:
 *  1. A coach with no conference is never counted as a conference.
 *  2. Every division shows, not only D2 and D3.
 *  3. It measures and points at Today; it is not a second to-do list.
 *  4. While the coaches load it never says there is nothing to do.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ weeks: vi.fn(), path: vi.fn() }));
vi.mock('@/app/golf/actions/crm-kpis', () => ({ getWeeklyKpis: mocks.weeks }));
vi.mock('@/app/golf/actions/crm-meeting-path', () => ({ getMeetingPath: mocks.path }));

import { PipelineResults, tally } from '../PipelineResults';

function makeCoach(overrides: Partial<Coach>): Coach {
  return {
    id: overrides.id ?? Math.random().toString(36),
    name: 'Coach Name',
    title: null,
    email: 'coach@example.com',
    phone: null,
    school: 'Some School',
    conference: 'Big Ten Conference',
    division: 'D2',
    program: 'mens',
    status: 'new_lead',
    priority: 0,
    highlight_color: null,
    is_starred: false,
    notes: null,
    internal_comments: null,
    tags: null,
    team_size: null,
    current_software: null,
    budget_range: null,
    decision_timeline: null,
    pain_points: null,
    best_contact_method: null,
    best_contact_time: null,
    timezone: null,
    last_contacted_at: null,
    next_follow_up_at: null,
    email_status: 'valid',
    source: null,
    is_archived: false,
    archived_at: null,
    archived_by: null,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    athletics_url: null,
    role_level: null,
    is_primary_contact: false,
    ...overrides,
  };
}

const open = (coaches: Coach[], loading = false) => {
  const props = { onOpenStages: vi.fn(), onOpenNewLeads: vi.fn(), onOpenToday: vi.fn(), onOpenCoach: vi.fn() };
  render(<PipelineResults coaches={coaches} loading={loading} {...props} />);
  return props;
};
const card = (title: string) => within(screen.getByRole('heading', { name: title }).closest<HTMLElement>('.crm-card')!);

beforeEach(() => { vi.clearAllMocks(); mocks.weeks.mockResolvedValue([]); mocks.path.mockResolvedValue({ steps: {}, calendarConnected: true }); });

describe('PipelineResults', () => {
  it('leaves coaches with no conference out of the conferences', () => {
    open([makeCoach({ id: '1', conference: '' }), makeCoach({ id: '2', conference: '' }), makeCoach({ id: '3', conference: 'Big Ten Conference' })]);
    expect(card('Conferences').getByText('Big Ten Conference')).toBeInTheDocument();
    expect(card('Conferences').getByText('1 conference')).toBeInTheDocument();
  });

  it('shows every division there is, largest first', () => {
    const coaches = [makeCoach({ id: '1', division: 'NAIA' }), makeCoach({ id: '2', division: 'D1' }), makeCoach({ id: '3', division: 'D1' })];
    open(coaches);
    expect(card('Divisions').getByText('D1')).toBeInTheDocument();
    expect(card('Divisions').getByText('NAIA')).toBeInTheDocument();
    expect(tally(coaches, (c) => c.division)).toEqual([{ label: 'D1', value: 2 }, { label: 'NAIA', value: 1 }]);
  });

  it('points at Today for the follow-ups that are due', () => {
    const { onOpenToday } = open([makeCoach({ id: '1', next_follow_up_at: new Date(Date.now() - 3_600_000).toISOString() })]);
    fireEvent.click(screen.getByRole('button', { name: 'See who’s due' }));
    expect(onOpenToday).toHaveBeenCalled();
  });

  it('does not point at Today for a follow-up Today leaves out', () => {
    open([makeCoach({ id: '1', status: 'won', next_follow_up_at: new Date(Date.now() - 3_600_000).toISOString() })]);
    expect(screen.queryByRole('button', { name: 'See who’s due' })).not.toBeInTheDocument();
  });

  it('never says everyone was heard from, or nobody moved, while the coaches load', () => {
    open([], true);
    expect(screen.queryByText(/heard from you this week/)).not.toBeInTheDocument();
    expect(screen.queryByText(/Nobody has left New/)).not.toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('shows how far coaches get on the way to a meeting, and who they are', async () => {
    const [a, b] = [makeCoach({ id: 'a', name: 'Pat Lee' }), makeCoach({ id: 'b', name: 'Sam Roe' })];
    // "gone" is archived: it is in no list, so it is in no number.
    mocks.path.mockResolvedValue({ steps: { contacted: ['a', 'b', 'gone'], times: ['a'], no_show: ['gone'] }, calendarConnected: false });
    const props = open([a, b]);
    await waitFor(() => expect(card('The way to a meeting').getByText('Saw your times')).toBeInTheDocument());
    const path = card('The way to a meeting');
    expect(path.getByText(/connect Google Calendar in Settings/)).toBeInTheDocument();
    expect(path.getByText('50%')).toBeInTheDocument();
    expect(path.queryByText('Didn’t come')).toBeNull();
    fireEvent.click(path.getByRole('button', { name: /Saw your times/ }));
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /Pat Lee/ }));
    expect(props.onOpenCoach).toHaveBeenCalledWith(a);
  });

  it('never shows a failed read as nobody', async () => {
    mocks.path.mockRejectedValue(new Error('down'));
    open([makeCoach({ id: 'a' })]);
    expect(await card('The way to a meeting').findByRole('button', { name: /try again/i })).toBeInTheDocument();
  });

  it('reads no weekly rows as a failed read, not a quiet week', async () => {
    open([]);
    await waitFor(() => expect(screen.getByText('The weekly numbers didn’t load.')).toBeInTheDocument());
  });
});
