import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import { SearchField } from '../SearchField';

afterEach(cleanup);

function Box() {
  const [q, setQ] = useState('sam');
  return <SearchField value={q} onChange={setQ} placeholder="Search" label="Search players" />;
}

describe('SearchField', () => {
  it('clearing the words keeps the keyboard in the field', () => {
    render(<Box />);
    const clear = screen.getByRole('button', { name: 'Clear search' });
    clear.focus();
    fireEvent.click(clear);
    const field = screen.getByRole<HTMLInputElement>('searchbox');
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);
  });
});
