// Writing to one person. Nothing may be marked as sent before it was, and an email with a hole in it doesn't go.
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { WaitingItem } from '@/lib/crm/activity-model';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ send: vi.fn(), log: vi.fn(), followUp: vi.fn(async () => {}), handled: vi.fn(async () => {}), error: vi.fn(), success: vi.fn() }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ sendCoachViaGmail: mocks.send, getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-manual-send', () => ({ logManualGmailTouch: mocks.log }));
vi.mock('@/app/golf/actions/crm-signals', () => ({ setNextFollowUp: mocks.followUp }));
vi.mock('@/app/golf/actions/crm-activity', () => ({ markHandled: mocks.handled }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: mocks.success, error: mocks.error } }));
vi.mock('../../timeline/CoachHistory', () => ({ CoachHistory: () => null }));

import { EmailKitContext, type EmailKit, type WriteRequest } from '../email-kit';
import { WriteDialog } from '../WriteDialog';

const pat = { id: 'c1', name: 'Pat Lee', email: 'pat@x.edu', email_status: 'valid', school: 'Lakeside', conference: '', status: 'new_lead', last_contacted_at: null, next_follow_up_at: null } as unknown as Coach;
const loaded = <T,>(data: T) => ({ data, error: null, loading: false, reload: () => {} });
const reply = { kind: 'reply', id: 'r1', coachId: 'c1', name: 'Pat Lee', school: 'Lakeside', email: 'pat@x.edu', subject: 'Re: Golf stats', text: 'Tell me more', at: new Date().toISOString(), messageId: '<m1@x.edu>', stop: false } as unknown as WaitingItem;
const settings = { ...NO_SETTINGS, postalAddress: '12 Main Street, Springfield, NC 27000' };
/** What the law wants in a first email. */
const END = 'Reply STOP and I will. 12 Main Street, Springfield, NC 27000';
const onSent = vi.fn();
const onClose = vi.fn();

function open(requests: WriteRequest[], { direct = true, coaches = [pat] }: { direct?: boolean; coaches?: Coach[] } = {}) {
  const kit: EmailKit = {
    coaches, templates: loaded([]), details: loaded(settings), settings, first: null, setFirst: () => {}, write: () => {}, fix: () => {},
    gmail: loaded(direct ? { configured: true, sentToday: 3, dailyCap: 50 } : { configured: false }),
  };
  return render(<EmailKitContext.Provider value={kit}><WriteDialog requests={requests} enrollments={{}} onSent={onSent} onClose={onClose} /></EmailKitContext.Provider>);
}
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); });
const write = (body: string) => fireEvent.change(screen.getByLabelText('Message'), { target: { value: body } });

beforeEach(() => { vi.clearAllMocks(); mocks.send.mockResolvedValue({ status: 'sent' }); mocks.log.mockResolvedValue({ ok: true }); });

describe('from Gmail itself', () => {
  it('sends exactly what is in the box, then sets the reminder', async () => {
    open([{ coachId: 'c1' }]);
    write(`Hi Pat, one question. ${END}`);
    await press('Send from Gmail');
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ coachId: 'c1', words: expect.objectContaining({ body: `Hi Pat, one question. ${END}`, format: 'text' }) }));
    await waitFor(() => expect(onSent).toHaveBeenCalled());
    expect(mocks.followUp).toHaveBeenCalledWith('c1', expect.any(String));
  });

  it('keeps the window open and marks nothing when it wasn’t sent', async () => {
    mocks.send.mockResolvedValue({ status: 'skipped', reason: 'They unsubscribed' });
    open([{ coachId: 'c1' }]);
    await press('Send from Gmail');
    expect(screen.getByText('They unsubscribed.')).toBeInTheDocument();
    expect(onSent).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();
    expect(mocks.followUp).not.toHaveBeenCalled();
  });

  it('won’t send an email with a detail nobody has', async () => {
    open([{ coachId: 'c1' }]);
    write('Hi Pat, how is the {conference}?');
    await press('Send from Gmail');
    expect(screen.getByText(/Nothing is on file for their conference/)).toBeInTheDocument();
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it('answers in their conversation, and takes them off the waiting list', async () => {
    open([{ waiting: reply }]);
    expect(screen.queryByLabelText('Subject')).toBeNull();
    await press('Send from Gmail');
    expect(mocks.send).toHaveBeenCalledWith(expect.objectContaining({ replyId: 'r1', words: expect.objectContaining({ subject: 'Re: Golf stats' }) }));
    await waitFor(() => expect(mocks.handled).toHaveBeenCalledWith('reply', 'r1', 'answered'));
  });

  it('says so when it went but the reminder didn’t save', async () => {
    mocks.followUp.mockRejectedValueOnce(new Error('down'));
    open([{ coachId: 'c1' }]);
    await press('Send from Gmail');
    await waitFor(() => expect(mocks.error).toHaveBeenCalledWith('It went, but the reminder didn’t save', expect.anything()));
    expect(onSent).toHaveBeenCalledWith({ coachId: 'c1', followUpAt: null });
  });
});

describe('when you press send in Gmail yourself', () => {
  it('counts them as written to only once you say it went', async () => {
    open([{ coachId: 'c1' }], { direct: false });
    fireEvent.click(screen.getByRole('link', { name: 'Open in Gmail' }));
    expect(mocks.log).not.toHaveBeenCalled();
    await press('Not yet');
    expect(mocks.log).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('link', { name: 'Open in Gmail' }));
    await press('Yes, it’s sent');
    expect(mocks.log).toHaveBeenCalledWith(expect.objectContaining({ coach_id: 'c1', first: true }));
    expect(onSent).toHaveBeenCalled();
  });
});

it('offers no way to send to someone who asked us to stop', () => {
  open([{ coachId: 'c1' }], { coaches: [{ ...pat, email_status: 'unsubscribed' } as Coach] });
  expect(screen.getByText('They asked not to be emailed')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Send from Gmail' })).toBeNull();
  expect(screen.queryByRole('link', { name: 'Open in Gmail' })).toBeNull();
});

it('goes on to the next person, starting from their own email', async () => {
  open([{ coachId: 'c1' }, { coachId: 'c2' }], { coaches: [pat, { ...pat, id: 'c2', name: 'Robin Vale', email: 'robin@y.edu' } as Coach] });
  write(`Only for Pat. ${END}`);
  await press('Send, then the next');
  expect(await screen.findByRole('dialog', { name: 'Write to Robin Vale' })).toBeInTheDocument();
  expect(screen.getByLabelText<HTMLTextAreaElement>('Message').value).toMatch(/^Hi Coach Vale,/);
});

it('shows what a first email still needs instead of sending it', async () => {
  open([{ coachId: 'c1' }]);
  write('Hi Pat, one question.');
  expect(screen.getByRole('button', { name: '2 to fix' })).toBeInTheDocument();
  await press('Send from Gmail');
  expect(mocks.send).not.toHaveBeenCalled();
  expect(document.activeElement).toContainElement(screen.getByRole('region', { name: 'Before it goes' }));
});

it('asks before skipping someone you wrote to', async () => {
  open([{ coachId: 'c1' }, { coachId: 'c2' }], { coaches: [pat, { ...pat, id: 'c2', name: 'Sam Roe', email: 'sam@x.edu' }] });
  write(`Hi Pat. ${END}`);
  await press('Skip');
  expect(screen.getByText(/Skip Pat Lee\?/)).toBeInTheDocument();
  await press('Keep writing');
  expect(screen.getByLabelText('Message')).toHaveValue(`Hi Pat. ${END}`);
  await press('Skip');
  await press('Skip');
  expect(screen.getByRole('dialog', { name: 'Write to Sam Roe' })).toBeInTheDocument();
});
