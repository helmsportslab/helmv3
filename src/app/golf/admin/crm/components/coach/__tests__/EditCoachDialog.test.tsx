import { describe, expect, it, vi } from 'vitest';
import { render } from '@/test/utils';
import type { Coach } from '../../../crm-config';
import { EditCoachDialog } from '../EditCoachDialog';

// What the coach list knows: the late columns are null until the panel has read them.
const ROW = {
  id: 'coach-1', name: 'Pat Coach', title: 'Head Coach', email: 'pat@example.edu', phone: null, school: 'Example State', conference: 'Example Conference',
  division: 'D2', program: 'both', team_size: 9, notes: 'Met at a clinic', current_software: null, decision_timeline: null,
  budget_range: null, best_contact_method: null, best_contact_time: null, timezone: null, internal_comments: null,
} as unknown as Coach;
const FULL = { ...ROW, budget_range: '$2,000', timezone: 'Central', internal_comments: 'Knows the AD' } as Coach;

describe('EditCoachDialog', () => {
  it('saves only what changed, so details that have not loaded are never emptied', async () => {
    const onSave = vi.fn();
    const { user, getByLabelText, getByRole } = render(<EditCoachDialog coach={ROW} details="loading" onClose={vi.fn()} onSave={onSave} />);
    await user.clear(getByLabelText(/^Name/));
    await user.type(getByLabelText(/^Name/), 'Pat Jones');
    await user.click(getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ name: 'Pat Jones' });
  });

  it('shows late details when they arrive and keeps what was already typed', async () => {
    const onSave = vi.fn();
    const props = { onClose: vi.fn(), onSave };
    const { user, getByLabelText, getByRole, rerender } = render(<EditCoachDialog coach={ROW} details="loading" {...props} />);
    expect(getByLabelText(/^Budget/)).toHaveProperty('disabled', true);
    await user.type(getByLabelText(/^Office phone/), '555');
    rerender(<EditCoachDialog coach={FULL} details="ready" {...props} />);
    expect(getByLabelText(/^Budget/)).toHaveProperty('value', '$2,000');
    expect(getByLabelText(/^Office phone/)).toHaveProperty('value', '555');
    await user.clear(getByLabelText(/^Budget/));
    await user.click(getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledExactlyOnceWith({ phone: '555', budget_range: null });
  });

  it('says which details did not load instead of showing them empty', () => {
    const { getByLabelText } = render(<EditCoachDialog coach={ROW} details="failed" onClose={vi.fn()} onSave={vi.fn()} />);
    for (const label of [/^Cell phone/, /^Budget/, /^Time zone/, /^Internal comments/]) {
      expect(getByLabelText(label)).toHaveProperty('disabled', true);
      expect(getByLabelText(label)).toHaveProperty('placeholder', 'Didn’t load');
    }
  });

  it('saves nothing when nothing changed', async () => {
    const onSave = vi.fn();
    const onClose = vi.fn();
    const { user, getByRole } = render(<EditCoachDialog coach={FULL} details="ready" onClose={onClose} onSave={onSave} />);
    await user.click(getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
  });
});
