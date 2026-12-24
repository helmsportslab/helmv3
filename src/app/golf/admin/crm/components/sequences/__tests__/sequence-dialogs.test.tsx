import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmSequenceStep } from '@/app/golf/actions/crm-sequences';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ enroll: vi.fn(), due: vi.fn(), send: vi.fn() }));
vi.mock('@/app/golf/actions/crm-sequences', () => ({ enrollCoachesInSequence: mocks.enroll, listDueEmails: mocks.due }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ sendSequenceEmail: mocks.send, sendCoachViaGmail: vi.fn(), getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { EmailKitContext, type EmailKit } from '../../email/email-kit';
import type { CoachList } from '../../segments/SavedSegmentsRail';
import { AddListDialog } from '../AddListDialog';
import { SequenceSendDialog } from '../SequenceSendDialog';

const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: `Coach ${id}`, email: `${id}@x.edu`, email_status: 'valid', school: `School ${id}`, conference: 'ODAC', status: 'new_lead', is_archived: false, ...over }) as Coach;
const loaded = <T,>(data: T) => ({ data, error: null, loading: false, reload: () => {} });
beforeEach(() => { vi.clearAllMocks(); });

describe('AddListDialog', () => {
  const coaches = [coach('a'), coach('b'), coach('customer', { status: 'won' }), coach('bounced', { email_status: 'bounced' }), coach('blocked', { email_status: 'blocked' as Coach['email_status'] })];
  const lists = [{ id: 'l1', name: 'Interested', coaches, count: 5 }, { id: 'l2', name: 'Opened', coaches: null, count: null }] as unknown as CoachList[];

  it('adds exactly who the list shows, without the ones who can’t be emailed', async () => {
    mocks.enroll.mockResolvedValue({ enrolled: 2, skipped: 0 });
    const onAdded = vi.fn();
    render(<AddListDialog sequenceId="s1" sequenceName="Fall" lists={lists} onClose={() => {}} onAdded={onAdded} />);
    fireEvent.change(screen.getByLabelText('List'), { target: { value: 'l1' } });
    expect(screen.getByText(/3 coaches stay out/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Add 2 coaches' }));
    await waitFor(() => expect(onAdded).toHaveBeenCalled());
    expect(mocks.enroll).toHaveBeenCalledWith({ sequence_id: 's1', coach_ids: ['a', 'b'] });
  });

  it('won’t offer a list whose coaches are not known yet', () => {
    render(<AddListDialog sequenceId="s1" sequenceName="Fall" lists={lists} onClose={() => {}} onAdded={() => {}} />);
    expect(screen.getByRole('option', { name: 'Opened' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add coaches' })).toBeDisabled();
  });
});

describe('SequenceSendDialog', () => {
  const step = (step_order: number, body: string) => ({ id: `st${step_order}`, step_order, template_id: null, subject_override: `Email ${step_order}`, body_override: `${body} Reply STOP and I will. 12 Main Street, Springfield, NC 27000` }) as CrmSequenceStep;
  const steps = [step(1, 'Hi, how is the {conference}?'), step(2, 'Hi again.')];
  const kit = (coaches: Coach[]): EmailKit => ({ coaches, templates: loaded([]), details: loaded(NO_SETTINGS), settings: NO_SETTINGS, gmail: loaded({ configured: true, sentToday: 0, dailyCap: 50 }), first: null, setFirst: () => {}, write: () => {}, fix: () => {} });
  const open = async (coaches: Coach[]) => { await act(async () => { render(<EmailKitContext.Provider value={kit(coaches)}><SequenceSendDialog sequenceId="s1" steps={steps} onClose={() => {}} /></EmailKitContext.Provider>); }); };

  it('names who it passes over, and sends each coach their own step', async () => {
    mocks.due.mockResolvedValue([{ id: 'e-hole', coach_id: 'hole', current_step: 0 }, { id: 'e-b', coach_id: 'b', current_step: 1 }]);
    mocks.send.mockResolvedValue({ status: 'sent' });
    await open([coach('hole', { conference: '' }), coach('b')]);
    expect(screen.getByText(/Passed over: Coach hole\./)).toBeInTheDocument();
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Send 1 email' })); });
    await waitFor(() => expect(mocks.send).toHaveBeenCalledTimes(1));
    expect(mocks.send).toHaveBeenCalledWith('e-b');
  });

  it('says that nobody is due, and says a failed read is a failed read', async () => {
    mocks.due.mockResolvedValue([]);
    await open([coach('b')]);
    expect(screen.getByText('Nobody is due an email.')).toBeInTheDocument();
    mocks.due.mockRejectedValue(new Error('down'));
    await open([coach('b')]);
    expect(screen.getByText('Couldn’t load who is next')).toBeInTheDocument();
  });
});
