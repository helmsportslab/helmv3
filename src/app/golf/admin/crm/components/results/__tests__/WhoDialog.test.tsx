import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Coach } from '../../../crm-config';

vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));

import { EmailKitContext, type EmailKit } from '../../email/email-kit';
import { WhoDialog } from '../WhoDialog';

it('writes only to those who can still be sold to', () => {
  const write = vi.fn();
  const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: id, school: 'S', email: `${id}@x.edu`, status: 'contacted', email_status: 'valid', ...over }) as Coach;
  const coaches = [coach('a'), coach('b'), coach('customer', { status: 'won' }), coach('left', { email_status: 'unsubscribed' })];
  const idle = { data: undefined, error: null, loading: false, reload: () => {} };
  const kit: EmailKit = { coaches, templates: idle, details: idle, settings: NO_SETTINGS, gmail: idle, first: null, setFirst: () => {}, write, fix: () => {} };
  render(<EmailKitContext.Provider value={kit}><WhoDialog title="Clicked" coaches={[...coaches, { id: 'archived', name: 'archived', school: 'S', email: null }]} onOpenCoach={() => {}} onClose={() => {}} /></EmailKitContext.Provider>);
  fireEvent.click(screen.getByRole('button', { name: 'Write to 2, one by one' }));
  expect(write).toHaveBeenCalledWith([{ coachId: 'a' }, { coachId: 'b' }]);
});
