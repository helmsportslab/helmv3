/**
 * ============================================================================
 * LogContactDialog.tsx — modal a11y consistency (audit: modals lacking
 * useFocusTrap)
 * ----------------------------------------------------------------------------
 * Locks in the two standard dismiss paths (Escape key, backdrop click) now
 * wired through the shared useFocusTrap hook, so this dialog can't silently
 * regress back to "click the X or nothing" again.
 * ========================================================================== */
import { beforeEach, describe, it, expect, vi } from 'vitest';
import { render } from '@/test/utils';
import { fireEvent } from '@testing-library/react';
import { expectClosesOnClickOutside } from '../../__tests__/click-outside';
import { LogContactDialog } from '../LogContactDialog';
import { changesFrom, logContact, morningOf, newDraft } from '../log-contact';
import type { Coach } from '../../../crm-config';

const mocks = vi.hoisted(() => ({ insert: vi.fn(), note: vi.fn(async () => {}) }));
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({ from: () => ({ insert: mocks.insert }) }) }));
vi.mock('@/app/golf/actions/crm-foundations', () => ({ createCoachNote: mocks.note }));
beforeEach(() => { vi.clearAllMocks(); mocks.insert.mockResolvedValue({ error: null }); });

const COACH: Coach = {
  id: 'coach-1',
  name: 'Pat Coach',
  title: 'Head Coach',
  email: 'pat@example.edu',
  phone: null,
  school: 'Example State',
  conference: 'Example Conference',
  division: 'D2',
  program: 'both',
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
  email_status: 'unknown',
  source: null,
  is_archived: false,
  archived_at: null,
  archived_by: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-01T00:00:00.000Z',
  athletics_url: null,
  role_level: null,
  is_primary_contact: false,
};

describe('LogContactDialog — a11y dismiss paths', () => {
  it('closes on Escape', async () => {
    const onClose = vi.fn();
    const { user } = render(
      <LogContactDialog coach={COACH} onClose={onClose} onLogged={vi.fn()} />
    );
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('closes on backdrop click, not on content click', async () => {
    const onClose = vi.fn();
    const { getByText } = render(
      <LogContactDialog coach={COACH} onClose={onClose} onLogged={vi.fn()} />
    );

    // Click inside the dialog content — must NOT close.
    fireEvent.click(getByText(`${COACH.name}, ${COACH.school}`));
    expect(onClose).not.toHaveBeenCalled();

    // Click the page behind it: must close.
    await expectClosesOnClickOutside(onClose);
  });
});

describe('LogContactDialog, what was it', () => {
  it('saves nothing when a kind is picked, only when Save is pressed', async () => {
    const onLogged = vi.fn();
    const { user, getByRole } = render(<LogContactDialog coach={COACH} onClose={vi.fn()} onLogged={onLogged} />);
    await user.click(getByRole('radio', { name: 'Demo' }));
    expect(getByRole('radio', { name: 'Demo' }).getAttribute('aria-checked')).toBe('true');
    expect(mocks.insert).not.toHaveBeenCalled();
    await user.click(getByRole('button', { name: 'Save' }));
    await vi.waitFor(() => expect(onLogged).toHaveBeenCalledTimes(1));
    expect(mocks.insert).toHaveBeenCalledTimes(1);
  });
});

describe('what logging a contact changes', () => {
  const now = new Date('2026-12-21T15:00:00Z');

  it('moves a new lead to Contacted, and nobody else', () => {
    expect(changesFrom({ status: 'new_lead' }, newDraft('call'), now)).toEqual({ last_contacted_at: now.toISOString(), status: 'contacted' });
    expect(changesFrom({ status: 'engaged' }, newDraft('call'), now)).toEqual({ last_contacted_at: now.toISOString() });
  });

  it('never counts a note as contact', async () => {
    expect(changesFrom({ status: 'new_lead' }, newDraft('note'), now)).toEqual({});
    await logContact(COACH, { ...newDraft('note'), text: ' Prefers calls ', pinned: true });
    expect(mocks.note).toHaveBeenCalledWith({ coach_id: 'coach-1', body: 'Prefers calls', kind: 'note', is_pinned: true });
    expect(mocks.insert).not.toHaveBeenCalled();
  });

  it('puts a follow-up on the morning of the day picked, where the operator is', () => {
    const at = new Date(morningOf('2026-12-24'));
    expect([at.getDate(), at.getHours()]).toEqual([24, 9]);
  });

  it('changes nothing when the log did not save', async () => {
    mocks.insert.mockResolvedValue({ error: new Error('down') });
    await expect(logContact(COACH, newDraft('email'))).rejects.toThrow('down');
  });
});
