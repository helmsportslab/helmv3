/**
 * BulkEmailModal — send-path suppression safety.
 *
 * Regression coverage: the Gmail-BCC bulk path built its BCC list straight
 * from the selected coaches with no email_status or crm_email_suppressions
 * gate, so an unsubscribed/bounced/complained coach could be BCC'd (CAN-SPAM
 * exposure). `coachesWithEmail` — the array both the BCC list and the Helm
 * recipient count are built from — must exclude a coach whose email_status
 * is suppressed (isSuppressedEmailStatus) OR whose address is on the
 * crm_email_suppressions do-not-contact list (getSuppressions), and the
 * modal must show the operator how many were excluded and why. The send
 * buttons must also stay disabled until that list has loaded at least once,
 * so a fast click can't race ahead of the suppression check.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@/test/utils';
import type { Coach } from '../crm-config';
import type { EmailSuppression } from '../types/foundations';

const getSuppressionsMock = vi.fn<(emails?: string[]) => Promise<EmailSuppression[]>>(
  async () => [],
);

vi.mock('@/app/golf/actions/crm-foundations', () => ({
  getSuppressions: (...args: [string[]?]) => getSuppressionsMock(...args),
}));

vi.mock('@/app/golf/actions/crm-templates', () => ({ listTemplates: vi.fn(async () => []) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }));
const sending = vi.hoisted(() => ({ health: vi.fn(), one: vi.fn() }));
vi.mock('@/app/golf/actions/crm-sync-health', () => ({ getSendingHealth: sending.health }));
vi.mock('@/app/golf/actions/crm-gmail-send', () => ({ getGmailSendStatus: vi.fn(), sendCoachViaGmail: sending.one }));

import { NO_SETTINGS } from '@/lib/crm/settings';
import { BulkEmailModal } from './BulkEmailModal';
import { EmailKitContext, type EmailKit } from './email/email-kit';

function makeCoach(overrides: Partial<Coach> = {}): Coach {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    name: 'Jamie Coach',
    title: 'Head Coach',
    email: 'jamie@example.edu',
    phone: null,
    school: 'Example State',
    conference: 'Old Dominion',
    division: 'D3',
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
    role_level: 'head_coach',
    is_primary_contact: true,
    ...overrides,
  };
}

function makeSuppression(overrides: Partial<EmailSuppression> = {}): EmailSuppression {
  return {
    id: overrides.id ?? Math.random().toString(36).slice(2),
    email: 'bounced@example.edu',
    reason: 'hard_bounce',
    source: 'resend_webhook',
    metadata: {},
    suppressed_at: new Date().toISOString(),
    suppressed_by: null,
    ...overrides,
  };
}

const noop = () => {};

beforeEach(() => { sending.health.mockResolvedValue({ unsubKey: true, resend: true, gmail: true }); });
afterEach(() => {
  vi.clearAllMocks();
  getSuppressionsMock.mockResolvedValue([]);
});

describe('BulkEmailModal recipient suppression gate', () => {
  it('excludes a coach whose email_status is suppressed from the recipient count and BCC list, and shows an excluded count', async () => {
    const validCoach = makeCoach({ id: 'c-valid', email: 'valid@example.edu', email_status: 'valid' });
    const bouncedCoach = makeCoach({ id: 'c-bounced', name: 'Bounced Coach', email: 'bounced@example.edu', email_status: 'bounced' });

    render(<BulkEmailModal coaches={[validCoach, bouncedCoach]} onClose={noop} onSuccess={noop} />);

    await waitFor(() => expect(getSuppressionsMock).toHaveBeenCalled());
    await waitFor(() => expect(screen.getByText('Goes to 1 coach.')).toBeTruthy());
    expect(screen.getByText('Bounced Coach is left out: unsubscribed, bounced or marked us as spam.')).toBeTruthy();
    // The excluded coach must never appear among the people it goes to.
    expect(screen.getByText('To').nextElementSibling).toHaveTextContent(/^Jamie Coach$/);
  });

  it('excludes a coach on the crm_email_suppressions do-not-contact list even when email_status is valid', async () => {
    const validCoach = makeCoach({ id: 'c-valid', email: 'valid@example.edu', email_status: 'valid' });
    const suppressedCoach = makeCoach({
      id: 'c-suppressed',
      name: 'Suppressed Coach',
      email: 'suppressed@example.edu',
      email_status: 'valid', // NOT reflected on the coach row — only the suppression table knows
    });
    getSuppressionsMock.mockResolvedValueOnce([
      makeSuppression({ email: 'suppressed@example.edu', reason: 'unsubscribed' }),
    ]);

    render(<BulkEmailModal coaches={[validCoach, suppressedCoach]} onClose={noop} onSuccess={noop} />);

    await waitFor(() =>
      expect(getSuppressionsMock).toHaveBeenCalledWith(
        expect.arrayContaining(['valid@example.edu', 'suppressed@example.edu']),
      ),
    );
    await waitFor(() => expect(screen.getByText('Goes to 1 coach.')).toBeTruthy());
    expect(screen.getByText(/^Suppressed Coach is left out/)).toBeTruthy();
    expect(screen.getByText('To').nextElementSibling).toHaveTextContent(/^Jamie Coach$/);
  });

  it('keeps the send button disabled (and labeled) while the suppression list is loading, then enables it once loaded', async () => {
    let resolveSuppressions: (rows: EmailSuppression[]) => void = () => {};
    const pending = new Promise<EmailSuppression[]>((resolve) => {
      resolveSuppressions = resolve;
    });
    getSuppressionsMock.mockReturnValueOnce(pending);

    const coach = makeCoach({ id: 'c-1', email: 'a@example.edu', email_status: 'valid' });
    render(<BulkEmailModal coaches={[coach]} onClose={noop} onSuccess={noop} />);

    expect(screen.getByRole('button', { name: /checking who unsubscribed/i })).toBeDisabled();

    resolveSuppressions([]);

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /send to 1 coach/i })).not.toBeDisabled(),
    );
  });

  it('does not exclude a coach with no suppression signal at all', async () => {
    const coach = makeCoach({ id: 'c-clean', email: 'clean@example.edu', email_status: 'valid' });
    render(<BulkEmailModal coaches={[coach]} onClose={noop} onSuccess={noop} />);

    await waitFor(() => expect(screen.getByText('Goes to 1 coach.')).toBeTruthy());
    expect(screen.queryByText(/left out/)).toBeNull();
  });

  it('will not open Gmail when it cannot tell who unsubscribed', async () => {
    getSuppressionsMock.mockRejectedValueOnce(new Error('down'));
    const { user } = render(<BulkEmailModal coaches={[makeCoach({ id: 'c-1' })]} onClose={noop} onSuccess={noop} />);
    expect(await screen.findByText('Couldn’t read the do-not-email list')).toBeTruthy();
    // Helm checks the list again as it sends. Gmail has nothing behind it.
    expect(screen.getByRole('button', { name: 'Send to 1 coach' })).toBeEnabled();
    await user.click(screen.getByRole('tab', { name: 'From your Gmail' }));
    expect(screen.getByRole('button', { name: 'Open Gmail for 1 coach' })).toBeDisabled();
  });
});

describe('BulkEmailModal, one email each', () => {
  const loaded = <T,>(data: T) => ({ data, error: null, loading: false, reload: vi.fn() });
  const fix = vi.fn();
  const kit = (gmail: EmailKit['gmail']['data']): EmailKit => ({ coaches: [], templates: loaded([]), details: loaded(NO_SETTINGS), settings: NO_SETTINGS, gmail: loaded(gmail), first: null, setFirst: vi.fn(), write: vi.fn(), fix });
  const two = [makeCoach({ id: 'a', name: 'Alex Reed', email: 'a@example.edu' }), makeCoach({ id: 'b', name: 'Sam Hill', email: 'b@example.edu' })];
  const open = (props: Partial<Parameters<typeof BulkEmailModal>[0]> = {}, gmail: EmailKit['gmail']['data'] = { configured: false }) =>
    render(<EmailKitContext.Provider value={kit(gmail)}><BulkEmailModal coaches={two} onClose={noop} onSuccess={noop} {...props} /></EmailKitContext.Provider>);

  it('shows how each coach is greeted', async () => {
    const { user } = open({ start: 'ready:first-email', sorted: true });
    await user.click(await screen.findByRole('button', { name: 'Show how each one starts' }));
    expect(screen.getByText('Hi Coach Reed,')).toBeInTheDocument();
    expect(screen.getByText('Hi Coach Hill,')).toBeInTheDocument();
  });

  it('opens a design as words to change, not as code', async () => {
    open({ start: 'design:scorecard', sorted: true });
    expect(await screen.findByLabelText('Button')).toHaveValue('See it for a whole team');
    expect(screen.queryByLabelText('Code')).toBeNull();
  });

  it('says before you write that Helm can’t send, and where to put it right', async () => {
    sending.health.mockResolvedValue({ unsubKey: false, resend: true, gmail: true });
    const { user } = open({ start: 'ready:first-email', sorted: true });
    expect(await screen.findByText('Helm can’t send yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Send to 2 coaches' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Open Settings' }));
    expect(fix).toHaveBeenCalledWith(null);
  });

  it('sends from Gmail to each coach by themselves once the CRM can, and leaves out whoever the server refuses', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 500 });
    // The pause between two emails is a random two to six seconds; the longest would outlast the wait below.
    const chance = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      sending.one.mockResolvedValueOnce({ status: 'skipped', reason: 'Contacted 2 days ago' }).mockResolvedValue({ status: 'sent' });
      const { user } = open({ start: 'ready:first-email', sorted: true }, { configured: true, sentToday: 0, dailyCap: 50 });
      await user.click(screen.getByRole('tab', { name: 'From your Gmail' }));
      await user.click(await screen.findByRole('button', { name: 'Send to 2 coaches' }));
      expect(await screen.findByRole('dialog', { name: '1 email sent' }, { timeout: 5_000 })).toBeInTheDocument();
      expect(sending.one.mock.calls.map(([sent]) => (sent as { coachId: string; cold: boolean }))).toMatchObject([{ coachId: 'a', cold: true }, { coachId: 'b', cold: true }]);
      expect(screen.getByText('Contacted 2 days ago')).toBeInTheDocument();
    } finally {
      chance.mockRestore();
      vi.useRealTimers();
    }
  });

  it('sends only what Gmail still takes today', async () => {
    sending.one.mockResolvedValue({ status: 'sent' });
    const { user } = open({ start: 'ready:first-email', sorted: true }, { configured: true, sentToday: 49, dailyCap: 50 });
    await user.click(screen.getByRole('tab', { name: 'From your Gmail' }));
    expect(await screen.findByText('Only the first one goes today')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Send to 1 coach' }));
    expect(await screen.findByRole('dialog', { name: '1 email sent' })).toBeInTheDocument();
    expect(sending.one).toHaveBeenCalledTimes(1);
  });

  it('sends once to an address two records share, and says so', async () => {
    const { user } = open({ coaches: [two[0]!, makeCoach({ id: 'c', name: 'Alex Again', email: 'A@example.edu' })], start: 'ready:first-email', sorted: true });
    expect(await screen.findByRole('button', { name: 'Send to 1 coach' })).toBeInTheDocument();
    expect(screen.getByText(/Alex Again shares an address/)).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'From your Gmail' }));
  });

  it('is never a personal answer, whatever it starts from', async () => {
    sending.one.mockResolvedValue({ status: 'sent' });
    const { user } = open({ coaches: [two[0]!], start: 'ready:after-tour', sorted: true }, { configured: true, sentToday: 0, dailyCap: 50 });
    await user.click(screen.getByRole('tab', { name: 'From your Gmail' }));
    await user.click(await screen.findByRole('button', { name: 'Send to 1 coach' }));
    await screen.findByRole('dialog', { name: '1 email sent' });
    expect(sending.one).toHaveBeenCalledWith(expect.objectContaining({ cold: true }));
  });

  it('stops when you leave the page', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      sending.one.mockResolvedValue({ status: 'sent' });
      const { user, unmount } = open({ start: 'ready:first-email', sorted: true }, { configured: true, sentToday: 0, dailyCap: 50 });
      await user.click(screen.getByRole('tab', { name: 'From your Gmail' }));
      await user.click(await screen.findByRole('button', { name: 'Send to 2 coaches' }));
      await waitFor(() => expect(sending.one).toHaveBeenCalledTimes(1));
      unmount();
      await vi.advanceTimersByTimeAsync(20_000);
      expect(sending.one).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('names nobody in a link that everyone shares', async () => {
    const { user } = open({ start: 'ready:first-email', sorted: true });
    await user.click(screen.getByRole('tab', { name: 'From your Gmail' }));
    const link = await screen.findByRole('link', { name: /Open Gmail for 2 coaches/ });
    expect(decodeURIComponent(link.getAttribute('href')!)).toContain('helmsportslabs.com/demo');
    expect(decodeURIComponent(link.getAttribute('href')!)).not.toMatch(/demo\?|\{email\}/);
  });
});
