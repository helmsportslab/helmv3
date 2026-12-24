/**
 * ============================================================================
 * DuplicateReview.tsx — modal a11y consistency (audit: modals lacking
 * useFocusTrap)
 * ----------------------------------------------------------------------------
 * Locks in the two standard dismiss paths (Escape key, backdrop click) now
 * owned by CrmDialog. Also guards the "nested inside
 * ImportModal" case: closing the inner one must not also close its parent.
 * ========================================================================== */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@/test/utils';
import { fireEvent } from '@testing-library/react';
import { expectClosesOnClickOutside } from './__tests__/click-outside';
import { DuplicateReview } from './DuplicateReview';
import { CrmDialog } from './shell/CrmDialog';

vi.mock('@/app/golf/actions/crm-dedup', () => ({
  findDuplicateCoaches: vi.fn(async () => []),
  mergeCoaches: vi.fn(async () => ({ ok: true })),
}));

describe('DuplicateReview — a11y dismiss paths', () => {
  it('closes on Escape', async () => {
    const onClose = vi.fn();
    const { user } = render(<DuplicateReview onClose={onClose} />);
    await user.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalled();
  });

  it('closes on backdrop click, not on content click', async () => {
    const onClose = vi.fn();
    const { getByText } = render(<DuplicateReview onClose={onClose} />);

    fireEvent.click(getByText('Duplicates'));
    expect(onClose).not.toHaveBeenCalled();

    await expectClosesOnClickOutside(onClose);
  });

  it('a click outside does not also close the dialog that opened it', async () => {
    const innerClose = vi.fn();
    const outerClose = vi.fn();
    render(
      <CrmDialog title="Behind it" onClose={outerClose}>
        <DuplicateReview onClose={innerClose} />
      </CrmDialog>
    );
    await expectClosesOnClickOutside(innerClose);
    expect(outerClose).not.toHaveBeenCalled();
  });
});
