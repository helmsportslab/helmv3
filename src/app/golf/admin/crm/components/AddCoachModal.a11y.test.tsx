/**
 * ============================================================================
 * AddCoachModal.tsx — modal a11y consistency (audit: modals lacking
 * useFocusTrap)
 * ----------------------------------------------------------------------------
 * Locks in the two standard dismiss paths (Escape key, backdrop click) now
 * owned by CrmDialog.
 * ========================================================================== */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@/test/utils';
import { fireEvent } from '@testing-library/react';
import { expectClosesOnClickOutside } from './__tests__/click-outside';
import { AddCoachModal } from './AddCoachModal';

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({ insert: vi.fn(async () => ({ error: null })) }),
  }),
}));

describe('AddCoachModal — a11y dismiss paths', () => {
  it('closes on Escape', async () => {
    const onClose = vi.fn();
    const { user } = render(<AddCoachModal onClose={onClose} onSuccess={vi.fn()} />);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('closes on backdrop click, not on content click', async () => {
    const onClose = vi.fn();
    const { getByText } = render(
      <AddCoachModal onClose={onClose} onSuccess={vi.fn()} />
    );

    fireEvent.click(getByText('Add a coach'));
    expect(onClose).not.toHaveBeenCalled();

    await expectClosesOnClickOutside(onClose);
  });
});
