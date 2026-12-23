/**
 * ============================================================================
 * AddCoachModal.tsx — Division select must cover the full division set
 * ----------------------------------------------------------------------------
 * The Division <Select> previously hard-coded only D2/D3, so any D1 or NAIA
 * coach (the two largest live segments) could never be entered correctly
 * through this form. Locks the option set so it can't silently shrink back
 * to two entries.
 * ========================================================================== */
import { describe, it, expect, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import { AddCoachModal } from './AddCoachModal';

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    from: () => ({
      insert: vi.fn(async () => ({ error: null })),
    }),
  }),
}));

describe('AddCoachModal — Division options (audit: coaches-list high)', () => {
  it('offers D1, D2, D3, NAIA, and JUCO — not just D2/D3', () => {
    render(<AddCoachModal onClose={vi.fn()} onSuccess={vi.fn()} />);
    const optionLabels = within(screen.getByLabelText('Division')).getAllByRole('option').map(o => o.textContent);

    expect(optionLabels).toEqual(['D1', 'D2', 'D3', 'NAIA', 'JUCO']);
  });
});
