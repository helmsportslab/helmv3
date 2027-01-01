import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Flag } from 'lucide-react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DeltaChip } from '../DeltaChip';
import { Menu, type MenuItem } from '../Menu';

afterEach(cleanup);

const open = async (items: MenuItem[], head?: React.ReactNode) => {
  render(
    <Menu
      label="Sort by"
      items={items}
      head={head}
      trigger={(t) => (
        <button type="button" data-ctl="CTL-TEST-001" {...t}>
          Sort
        </button>
      )}
    />,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Sort' }));
  await act(() => new Promise((r) => requestAnimationFrame(() => r(undefined))));
};

describe('Menu', () => {
  it('ticks the chosen row only when it has no icon of its own', async () => {
    await open([
      { label: 'Name', checked: false },
      { label: 'Average', checked: true },
      { label: 'Flag', icon: Flag, checked: true },
    ]);
    const ticks = screen.getAllByRole('menuitemradio').map((row) => !!row.querySelector('.ch-menu__tick'));
    expect(ticks).toEqual([false, true, false]);
    expect(screen.getByRole('menuitemradio', { name: 'Average' }).getAttribute('aria-checked')).toBe('true');
  });

  it('draws a head outside the menu, which still takes the focus, the keys and Escape', async () => {
    const pick = vi.fn();
    await open([{ label: 'Settings', onSelect: pick }, { label: 'Sign out' }], <p>Jordan Sample</p>);
    const menu = screen.getByRole('menu', { name: 'Sort by' });
    expect(menu.textContent).not.toContain('Jordan Sample');
    expect(screen.getByText('Jordan Sample').closest('.ch-menu')!.contains(menu)).toBe(true);
    expect(screen.getByRole('button', { name: 'Sort' }).getAttribute('aria-controls')).toBe(menu.id);
    expect(document.activeElement).toBe(menu);
    // A press on the head is refused, so the focus stays in the menu.
    expect(fireEvent.mouseDown(screen.getByText('Jordan Sample'))).toBe(false);
    expect(fireEvent.mouseDown(screen.getByRole('menuitem', { name: 'Settings' }))).toBe(true);
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: 'Settings' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Sort' }));
  });
});

describe('DeltaChip read aloud', () => {
  it('says "from" after no clear change, and "than" after better', () => {
    const said = (value: number) => render(<DeltaChip value={value} se={0.5} better="lower" against="than last month" />).container.querySelector('.ch-sr-only')!.textContent;
    expect(said(-0.1)).toBe('Level: minus 0.1 strokes, no clear change from last month');
    expect(said(-2)).toBe('Better by 2.0 strokes than last month');
  });
});
