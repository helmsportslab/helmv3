import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LedgerRow } from '../Ledger';
import { Select } from '../Select';

afterEach(cleanup);

/** TypeScript lets any component take `data-ctl`, so one that doesn't write it on its control drops it without a word. */
describe('shared controls carry their caller’s control id', () => {
  it('Select writes it on the select', () => {
    render(<Select data-ctl="CTL-TEST-001" label="Handicap system" value="a" options={[{ value: 'a', label: 'A' }]} onChange={vi.fn()} />);
    expect(screen.getByRole('combobox', { name: 'Handicap system' }).getAttribute('data-ctl')).toBe('CTL-TEST-001');
  });

  it('LedgerRow writes it on its link and on its button', () => {
    render(
      <ul>
        <LedgerRow data-ctl="CTL-TEST-002" title="Linked" href="/golf/dashboard" />
        <LedgerRow data-ctl="CTL-TEST-003" title="Pressed" onClick={vi.fn()} />
      </ul>,
    );
    expect(screen.getByRole('link', { name: 'Linked' }).getAttribute('data-ctl')).toBe('CTL-TEST-002');
    expect(screen.getByRole('button', { name: 'Pressed' }).getAttribute('data-ctl')).toBe('CTL-TEST-003');
  });
});
