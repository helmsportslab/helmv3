import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmEmailTemplate } from '@/app/golf/actions/crm-templates';
import { NO_SETTINGS } from '@/lib/crm/settings';

const mocks = vi.hoisted(() => ({ health: vi.fn(), save: vi.fn() }));
vi.mock('@/app/golf/actions/crm-sync-health', () => ({ getSendingHealth: mocks.health }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ saveCrmSettings: mocks.save, getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));
vi.mock('@/components/ui/sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { EmailKitContext, type EmailKit } from '../../email/email-kit';
import { SendingCard } from '../SendingCard';
import { YourDetails } from '../YourDetails';

const loaded = <T,>(data: T) => ({ data, error: null, loading: false, reload: () => {} });
const kit = (over: Partial<EmailKit> = {}): EmailKit => ({ coaches: [], templates: loaded([]), details: loaded(NO_SETTINGS), settings: NO_SETTINGS, gmail: loaded({ configured: true, sentToday: 4, dailyCap: 50 }), first: null, setFirst: () => {}, write: () => {}, fix: () => {}, ...over });
beforeEach(() => { vi.clearAllMocks(); });

describe('Sending', () => {
  const open = () => render(<EmailKitContext.Provider value={kit()}><SendingCard /></EmailKitContext.Provider>);
  it('says why nothing can be sent, and how to put it right', async () => {
    mocks.health.mockResolvedValue({ unsubKey: false, resend: true, gmail: true });
    open();
    expect(await screen.findByText(/The CRM sends nothing without them/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Copy it' })).toBeInTheDocument();
    expect(screen.getAllByText('Waiting')).toHaveLength(2);
    expect(screen.queryByText('Ready')).toBeNull();
  });
  it('says what is ready, and how many went today', async () => {
    mocks.health.mockResolvedValue({ unsubKey: true, resend: true, gmail: true });
    open();
    expect(await screen.findByText(/4 of 50 sent today/)).toBeInTheDocument();
    expect(screen.getAllByText('Ready')).toHaveLength(3);
  });
});

describe('Your details', () => {
  const template = (name: string, body: string) => ({ id: name, name, body }) as CrmEmailTemplate;
  const templates = loaded([template('Intro', 'Helm · 12 Main Street, Springfield, NC 27000'), template('Follow-up', 'Helm · 9 Oak Ave, Springfield, NC 27001')]);

  it('offers the addresses already in the templates, and saves the one picked', async () => {
    mocks.save.mockResolvedValue({ settings: NO_SETTINGS });
    render(<EmailKitContext.Provider value={kit({ templates })}><YourDetails /></EmailKitContext.Provider>);
    expect(screen.getByText(/Your templates have 2 different ones/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.change(screen.getByLabelText('Postal address'), { target: { value: '12 Main Street, Springfield, NC 27000' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({ ...NO_SETTINGS, postalAddress: '12 Main Street, Springfield, NC 27000' }));
  });

  it('keeps what was typed when it can’t be saved', async () => {
    mocks.save.mockResolvedValue({ error: 'The booking link has to start with https:// and have no spaces.' });
    render(<EmailKitContext.Provider value={kit()}><YourDetails /></EmailKitContext.Provider>);
    fireEvent.change(screen.getByLabelText('Link to book a call'), { target: { value: 'book.test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByText(/has to start with https/)).toBeInTheDocument();
    expect(screen.getByLabelText('Link to book a call')).toHaveValue('book.test');
  });
});
