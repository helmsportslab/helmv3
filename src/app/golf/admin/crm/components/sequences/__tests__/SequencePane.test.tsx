/**
 * SequencePane: pause and stop one coach.
 *
 * Regression coverage for the wiring defect where pauseEnrollment()/
 * stopEnrollment() existed as fully-working server actions with zero UI
 * call sites: the fetched `enrollments` list was only used to derive a
 * count fallback, never rendered as rows. This verifies the enrollment
 * list now renders per-coach rows and that Pause/Stop actually invoke the
 * server actions, and that a completed/stopped enrollment offers neither.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { CrmSequenceEnrollment, SequenceSummary } from '@/app/golf/actions/crm-sequences';

const getSequence = vi.fn();
const listEnrollments = vi.fn();
const getSequencePerformance = vi.fn();
const pauseEnrollment = vi.fn();
const resumeEnrollment = vi.fn();
const stopEnrollment = vi.fn();
const stopStalledEnrollments = vi.fn();

vi.mock('@/app/golf/actions/crm-sequences', () => ({
  getSequence: (...args: unknown[]) => getSequence(...args),
  listEnrollments: (...args: unknown[]) => listEnrollments(...args),
  getSequencePerformance: (...args: unknown[]) => getSequencePerformance(...args),
  pauseEnrollment: (...args: unknown[]) => pauseEnrollment(...args),
  resumeEnrollment: (...args: unknown[]) => resumeEnrollment(...args),
  stopEnrollment: (...args: unknown[]) => stopEnrollment(...args),
  upsertSequenceStep: vi.fn(),
  deleteSequenceStep: vi.fn(),
  enrollCoachesInSequence: vi.fn(),
  listDueEmails: vi.fn(async () => []),
  stopStalledEnrollments: (...args: unknown[]) => stopStalledEnrollments(...args),
  updateSequence: vi.fn(),
  deleteSequence: vi.fn(),
}));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn(async () => []) }));

vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ getGmailSendStatus: vi.fn(), sendCoachViaGmail: vi.fn(), sendSequenceEmail: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));

const coachRows = [
  { id: 'coach-1', name: 'Pat Smith', email: 'pat@example.edu' },
  { id: 'coach-2', name: 'Jordan Lee', email: 'jordan@example.edu' },
];

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: (_table: string) => ({
      select: () => ({
        in: (_col: string, ids: string[]) =>
          Promise.resolve({
            data: coachRows.filter((c) => ids.includes(c.id)),
            error: null,
          }),
      }),
    }),
  }),
}));

import { SequencePane } from '../SequencePane';

const SEQUENCE = {
  id: 'seq-1',
  name: 'Test drip',
  description: null,
  trigger_kind: 'manual',
  is_active: true,
  created_at: '',
  updated_at: '',
  steps: 0,
  counts: { total: 1, active: 1, paused: 0, completed: 0, stopped: 0, stalled: 0, due: 0 },
} as unknown as SequenceSummary;

const rowOf = async (name: string) => within((await screen.findByText(name)).closest('li')!);
const pick = async (user: ReturnType<typeof userEvent.setup>, name: string, item: string) => {
  await user.click((await rowOf(name)).getByRole('button', { name: `More for ${name}` }));
  await user.click(await screen.findByRole('menuitem', { name: item }));
};

/** A change the server keeps: the list reloads after one, and has to come back with it. */
const saves = (action: ReturnType<typeof vi.fn>, row: CrmSequenceEnrollment) =>
  action.mockImplementation(async () => { listEnrollments.mockResolvedValue([row]); return row; });

function enrollment(
  overrides: Partial<CrmSequenceEnrollment>,
): CrmSequenceEnrollment {
  return {
    id: 'enr-1',
    sequence_id: 'seq-1',
    coach_id: 'coach-1',
    status: 'active',
    current_step: 1,
    next_send_at: null,
    enrolled_at: new Date().toISOString(),
    completed_at: null,
    stopped_at: null,
    stop_reason: null,
    enrolled_by: 'user-1',
    metadata: {},
    ...overrides,
  };
}

describe('SequencePane — enrollment management', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    getSequence.mockResolvedValue({
      sequence: {
        id: 'seq-1',
        name: 'Test drip',
        description: null,
        trigger_kind: 'manual',
        is_active: true,
        created_at: '',
        updated_at: '',
      },
      steps: [],
    });
    getSequencePerformance.mockResolvedValue(null);
  });

  it('offers a new step only once it knows which places are taken', async () => {
    const user = userEvent.setup();
    listEnrollments.mockResolvedValue([]);
    let arrive: (value: unknown) => void = () => {};
    getSequence.mockReturnValue(new Promise((resolve) => { arrive = resolve; }));
    render(<SequencePane sequence={SEQUENCE} lists={[]} onChanged={vi.fn()} onDeleted={vi.fn()} />);
    expect(await screen.findByRole('button', { name: 'Add a step' })).toBeDisabled();
    arrive({ sequence: SEQUENCE, steps: [1, 2].map((n) => ({ id: `s${n}`, sequence_id: 'seq-1', step_order: n, delay_hours: 0, template_id: null, subject_override: `Email ${n}`, body_override: 'Hi', condition: {} })) });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Add a step' })).toBeEnabled());
    await user.click(screen.getByRole('button', { name: 'Add a step' }));
    expect(await screen.findByDisplayValue('3')).toBeInTheDocument();
  });

  it('renders enrolled coaches with working Pause/Stop actions', async () => {
    const user = userEvent.setup();
    listEnrollments.mockResolvedValue([
      enrollment({ id: 'enr-active', coach_id: 'coach-1', status: 'active' }),
    ]);
    saves(pauseEnrollment, enrollment({ id: 'enr-active', coach_id: 'coach-1', status: 'paused' }));

    render(<SequencePane sequence={SEQUENCE} lists={[]} onChanged={vi.fn()} onDeleted={vi.fn()} />);

    // Coach identity resolves via the batched client-side lookup.
    await waitFor(() => screen.getByText('Pat Smith'));
    expect(screen.getByText('pat@example.edu')).toBeInTheDocument();
    await pick(user, 'Pat Smith', 'Pause for this coach');
    expect(pauseEnrollment).toHaveBeenCalledWith('enr-active');
    await waitFor(() => expect(screen.getAllByText('Paused before email 2').length).toBeGreaterThan(0));
  });

  it('resumes a paused enrollment via the Resume action', async () => {
    const user = userEvent.setup();
    listEnrollments.mockResolvedValue([
      enrollment({ id: 'enr-paused', coach_id: 'coach-1', status: 'paused', current_step: 2 }),
    ]);
    saves(resumeEnrollment, enrollment({ id: 'enr-paused', coach_id: 'coach-1', status: 'active', current_step: 2 }));

    render(<SequencePane sequence={SEQUENCE} lists={[]} onChanged={vi.fn()} onDeleted={vi.fn()} />);

    // A paused coach can be stopped outright, but not paused again.
    await user.click((await rowOf('Pat Smith')).getByRole('button', { name: 'More for Pat Smith' }));
    expect(screen.queryByRole('menuitem', { name: 'Pause for this coach' })).not.toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Stop for this coach' })).toBeInTheDocument();
    await user.click(screen.getByRole('menuitem', { name: 'Carry on for this coach' }));

    expect(resumeEnrollment).toHaveBeenCalledWith('enr-paused');
    // Where they were is kept across the pause: two emails sent, the third is next.
    await waitFor(() => expect(screen.getAllByText('Email 3 is next').length).toBeGreaterThan(0));
  });

  it('stops an enrollment via the confirm-gated Stop action', async () => {
    const user = userEvent.setup();
    listEnrollments.mockResolvedValue([
      enrollment({ id: 'enr-paused', coach_id: 'coach-2', status: 'paused' }),
    ]);
    saves(stopEnrollment, enrollment({ id: 'enr-paused', coach_id: 'coach-2', status: 'stopped', stop_reason: 'manual' }));

    render(<SequencePane sequence={SEQUENCE} lists={[]} onChanged={vi.fn()} onDeleted={vi.fn()} />);

    await pick(user, 'Jordan Lee', 'Stop for this coach');
    expect(stopEnrollment).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Stop' }));
    expect(stopEnrollment).toHaveBeenCalledWith('enr-paused', 'manual');
    await waitFor(() => expect(screen.getAllByText('You stopped it').length).toBeGreaterThan(0));
  });

  it('offers no Pause/Resume/Stop controls for a completed enrollment', async () => {
    listEnrollments.mockResolvedValue([
      enrollment({ id: 'enr-done', coach_id: 'coach-1', status: 'completed' }),
    ]);

    render(<SequencePane sequence={SEQUENCE} lists={[]} onChanged={vi.fn()} onDeleted={vi.fn()} />);

    expect((await rowOf('Pat Smith')).queryByRole('button')).not.toBeInTheDocument();
  });

  it('asks before it takes out everyone who waited too long', async () => {
    const user = userEvent.setup();
    listEnrollments.mockResolvedValue([]);
    stopStalledEnrollments.mockResolvedValue(3);
    const counts = { ...SEQUENCE.counts, active: 4, due: 4, stalled: 3 };
    render(<SequencePane sequence={{ ...SEQUENCE, counts }} lists={[]} onChanged={vi.fn()} onDeleted={vi.fn()} />);
    expect(await screen.findByText('4 coaches are due an email')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Take out\s+3$/ }));
    expect(stopStalledEnrollments).not.toHaveBeenCalled();
    await user.click(await screen.findByRole('button', { name: 'Take them out' }));
    expect(stopStalledEnrollments).toHaveBeenCalledWith('seq-1');
  });

  it('shows an honest empty state when nobody is enrolled', async () => {
    listEnrollments.mockResolvedValue([]);

    render(<SequencePane sequence={SEQUENCE} lists={[]} onChanged={vi.fn()} onDeleted={vi.fn()} />);

    await waitFor(() =>
      expect(screen.getByText(/^Nobody yet/)).toBeInTheDocument(),
    );
  });
});
