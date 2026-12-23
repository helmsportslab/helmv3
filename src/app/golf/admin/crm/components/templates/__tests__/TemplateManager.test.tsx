import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ results: vi.fn(), create: vi.fn(async () => {}), update: vi.fn(async () => {}), putAway: vi.fn() }));
vi.mock('@/app/golf/actions/crm-email-results', () => ({ getEmailResults: mocks.results }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn(), createTemplate: mocks.create, updateTemplate: mocks.update, deleteTemplate: vi.fn(), duplicateTemplate: vi.fn(), sendTestTemplate: vi.fn(), setDefaultTemplate: vi.fn(), putTemplateAway: mocks.putAway }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { EmailKitContext, type EmailKit } from '../../email/email-kit';
import { TemplateManager } from '../../TemplateManager';
import { audienceOf } from '../audience';

const ADDRESS = '12 Main Street, Springfield, NC 27000';
const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: `Coach ${id}`, email: `${id}@x.edu`, email_status: 'valid', school: 'Lakeside', conference: 'ODAC', status: 'new_lead', ...over }) as Coach;
const template = (id: string, over: Partial<CrmEmailTemplate> = {}) => ({ id, name: `Template ${id}`, subject: 'Hello', body: `Hi {first_name},\n\nReply STOP to stop.\n${ADDRESS}`, category: 'cold_outreach', format: 'text', is_default: false, last_used_at: null, ...over }) as CrmEmailTemplate;
const loaded = <T,>(data: T) => ({ data, error: null, loading: false, reload: vi.fn() });
const write = vi.fn();
const writeMany = vi.fn();
async function open(list: CrmEmailTemplate[], putAway: CrmEmailTemplate[] = []) {
  const settings = { ...NO_SETTINGS, postalAddress: ADDRESS };
  const kit: EmailKit = { coaches: [coach('a'), coach('b')], templates: loaded(list), putAway, details: loaded(settings), settings, gmail: loaded({ configured: true }), first: null, setFirst: () => {}, write, writeMany, fix: () => {} };
  await act(async () => { render(<EmailKitContext.Provider value={kit}><TemplateManager onOpenSettings={() => {}} /></EmailKitContext.Provider>); });
}
beforeEach(() => { vi.clearAllMocks(); mocks.results.mockResolvedValue([]); });

describe('Templates', () => {
  it('says which of yours need fixing, and makes the fix for you to look over', async () => {
    await open([template('good'), template('bad', { body: `Hi {first_name},\n${ADDRESS}` })]);
    fireEvent.click(screen.getByRole('button', { name: /Template bad.*1 to fix/ }));
    fireEvent.click(screen.getAllByRole('button', { name: 'Add one' })[0]!);
    const dialog = screen.getByRole('dialog', { name: 'Edit template' });
    expect(within(dialog).getByLabelText<HTMLTextAreaElement>('Message').value).toContain('reply STOP');
    expect(mocks.update).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.update).toHaveBeenCalledWith('bad', expect.objectContaining({ body: expect.stringContaining('reply STOP') })));
  });

  it('copies a ready-written one instead of changing it', async () => {
    await open([template('good')]);
    fireEvent.click(screen.getByRole('button', { name: /^First email\s*Ready-written/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Copy and edit' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'New template' })).getByRole('button', { name: 'Add template' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'First email', format: 'text' })));
  });

  it('has one shelf by moment, yours before the ready-written ones, with what each led to', async () => {
    mocks.results.mockResolvedValue([{ template_id: 'good', sent: 330, delivered: 304, opens_reported: true, opened: 70, clicked: 18, visited: 3, answered: 0 }]);
    await open([template('good')]);
    const first = screen.getByRole('region', { name: 'First email' });
    const rows = within(first).getAllByRole('button').map((b) => b.textContent);
    expect(rows[0]).toContain('Template good');
    expect(rows[0]).toContain('330 sent, 3 toured, 23% opened');
    expect(rows[1]).toContain('Ready-written');
    expect(screen.getByRole('region', { name: 'Customers' })).toBeInTheDocument();
  });

  it('folds away what was put away, and brings it back', async () => {
    mocks.putAway.mockResolvedValue({ ok: true });
    await open([template('good')], [template('old', { archived_at: '2026-12-22T00:00:00Z' })]);
    expect(screen.queryByRole('button', { name: /Template old/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Put away, 1' }));
    fireEvent.click(screen.getByRole('button', { name: /Template old/ }));
    expect(screen.queryByRole('button', { name: 'Write to a coach' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Edit' }));
    expect(screen.queryByRole('checkbox', { name: /^Use this one by default/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await act(async () => { fireEvent.click(screen.getByRole('button', { name: 'Bring back' })); });
    expect(mocks.putAway).toHaveBeenCalledWith('old', false);
  });

  it('starts a new one from a design, and changes its words without its code', async () => {
    await open([template('good')]);
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    const dialog = screen.getByRole('dialog', { name: 'New template' });
    fireEvent.change(within(dialog).getByLabelText('Start from a design'), { target: { value: 'letter' } });
    fireEvent.change(within(dialog).getByLabelText('Name'), { target: { value: 'Winter letter' } });
    fireEvent.change(within(dialog).getByLabelText('Button'), { target: { value: 'Have a look' } });
    // Looking at the code saves nothing.
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Code' }));
    fireEvent.click(within(dialog).getByRole('radio', { name: 'Words' }));
    expect(mocks.create).not.toHaveBeenCalled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Add template' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Winter letter', format: 'html', body: expect.stringContaining('>Have a look</a>') })));
  });

  it('writes to a coach starting from it', async () => {
    await open([template('good')]);
    fireEvent.click(screen.getByRole('button', { name: 'Write to a coach' }));
    fireEvent.change(screen.getByLabelText('Coach'), { target: { value: 'coach b' } });
    fireEvent.click(screen.getByRole('button', { name: 'Coach b, Lakeside' }));
    expect(write).toHaveBeenCalledWith({ coachId: 'b', start: 'good' });
  });

  it('has the designed ones on the shelf too, to copy or to send to many', async () => {
    await open([template('good')]);
    fireEvent.click(screen.getByRole('button', { name: /^Before the season\s*Designed/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Write to many' }));
    expect(writeMany).toHaveBeenCalledWith('design:season');
    fireEvent.click(screen.getByRole('button', { name: 'Copy and edit' }));
    fireEvent.click(within(screen.getByRole('dialog', { name: 'New template' })).getByRole('button', { name: 'Add template' }));
    await waitFor(() => expect(mocks.create).toHaveBeenCalledWith(expect.objectContaining({ name: 'Before the season', format: 'html' })));
  });

  it('doesn’t call a template without results a failure, or a failed read no results', async () => {
    mocks.results.mockRejectedValue(new Error('down'));
    await open([template('good')]);
    expect(screen.getByText('Couldn’t load what it led to')).toBeInTheDocument();
  });
});

it('counts who has a detail missing, and who has a customer near them', () => {
  const people = [coach('a', { conference: 'odac' }), coach('b', { conference: 'Unknown' })];
  expect(audienceOf(people, [...people, coach('won', { status: 'won' })])).toMatchObject({ total: 2, nearCustomers: 1, missing: { conference: 1 } });
});
