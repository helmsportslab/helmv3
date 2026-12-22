// A batch from Gmail: one email per coach. A failure stops it, because whatever stopped one would stop the rest.
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { NO_SETTINGS } from '@/lib/crm/settings';
import type { Words } from '@/lib/crm/compose-email';
import type { Coach } from '../../../crm-config';

vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ sendCoachViaGmail: vi.fn(), getGmailSendStatus: vi.fn() }));
vi.mock('@/app/golf/actions/crm-settings', () => ({ getCrmSettings: vi.fn() }));
vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn() }));

import { EmailKitContext, type EmailKit } from '../email-kit';
import { SendBatchDialog } from '../GmailBatchDialog';

const coach = (id: string, over: Partial<Coach> = {}) => ({ id, name: `Coach ${id}`, email: `${id}@x.edu`, school: `School ${id}`, conference: 'ODAC', status: 'new_lead', ...over }) as Coach;
const words: Words = { subject: 'Hello', body: 'Hi, how is the {conference}? Reply STOP and I will. 12 Main Street, Springfield, NC 27000', format: 'text' };
const idle = { data: undefined, error: null, loading: false, reload: () => {} };
const send = vi.fn();
const onSent = vi.fn();
const open = (people: Coach[]) => render(<SendBatchDialog people={people} wordsTo={() => words} templateFor={() => null} send={send} onSent={onSent} onClose={() => {}} />);
const press = (name: string) => act(async () => { fireEvent.click(screen.getByRole('button', { name })); await vi.runAllTimersAsync(); });

beforeEach(() => { vi.useFakeTimers(); send.mockReset().mockResolvedValue({ status: 'sent' }); onSent.mockReset(); });
afterEach(() => { vi.useRealTimers(); });

it('leaves out a coach without a detail the email uses', async () => {
  open([coach('a'), coach('b', { conference: '' })]);
  expect(screen.getByText('Left out: no conference on file.')).toBeInTheDocument();
  await press('Send 1 email');
  expect(send.mock.calls.map(([c]) => c.id)).toEqual(['a']);
});

it('stops at the first failure, says why, and picks up there without writing to anyone twice', async () => {
  send.mockResolvedValueOnce({ status: 'sent' }).mockResolvedValueOnce({ status: 'failed', reason: 'The list couldn’t be checked' });
  open([coach('a'), coach('b'), coach('c')]);
  await press('Send 3 emails');
  expect(send).toHaveBeenCalledTimes(2);
  expect(screen.getByText('The list couldn’t be checked.')).toBeInTheDocument();
  await press('Send the other 2');
  expect(send.mock.calls.map(([c]) => c.id)).toEqual(['a', 'b', 'b', 'c']);
  expect(onSent.mock.calls).toEqual([['a'], ['b'], ['c']]);
});

it('carries on past someone who shouldn’t get it', async () => {
  send.mockResolvedValueOnce({ status: 'skipped', reason: 'They unsubscribed' });
  open([coach('a'), coach('b')]);
  await press('Send 2 emails');
  expect(send).toHaveBeenCalledTimes(2);
  expect(screen.getByRole('dialog', { name: '1 email sent' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /Send the other/ })).toBeNull();
});

it('won’t start while the email breaks a rule the server refuses, and opens the template to fix', async () => {
  const fix = vi.fn();
  const onClose = vi.fn();
  const kit: EmailKit = { coaches: [], templates: idle, details: idle, settings: NO_SETTINGS, gmail: idle, first: null, setFirst: () => {}, write: () => {}, fix };
  render(
    <EmailKitContext.Provider value={kit}>
      <SendBatchDialog people={[coach('a')]} wordsTo={() => ({ ...words, body: 'Hi. Reply STOP and I will.' })} templateFor={() => 't1'} send={send} onClose={onClose} />
    </EmailKitContext.Provider>,
  );
  expect(screen.getByText('Postal address')).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: /^Send/ })).toBeNull();
  await press('Fix the email');
  expect(send).not.toHaveBeenCalled();
  expect(onClose).toHaveBeenCalled();
  expect(fix).toHaveBeenCalledWith('t1');
});
