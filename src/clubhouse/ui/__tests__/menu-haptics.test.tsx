import { cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { haptic } from '../../lib/haptics';
import { Menu } from '../Menu';

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: false }) }));
afterEach(() => {
  cleanup();
  vi.mocked(haptic).mockClear();
});

const trigger = (p: Parameters<Parameters<typeof Menu>[0]['trigger']>[0]) => <button {...p}>Actions</button>;

function pick(items: Parameters<typeof Menu>[0]['items'], label: string) {
  const view = render(<Menu label="Actions" items={items} trigger={trigger} />);
  fireEvent.click(view.getByRole('button', { name: 'Actions' }));
  fireEvent.click(view.getByText(label));
}

/** The haptic map (motion audit 2026-12-03): a menu pick is an ordinary tap unless it is a choice or a remove. */
describe('menu haptics', () => {
  it('an ordinary pick is silent', () => {
    pick([{ label: 'Copy link' }], 'Copy link');
    expect(haptic).not.toHaveBeenCalled();
  });

  it('a choice (a row with a checked state) ticks select', () => {
    pick([{ label: 'By name', checked: false }], 'By name');
    expect(haptic).toHaveBeenCalledWith('select');
  });

  it('a remove that asks nothing first commits (a confirmed delete is not a warning: nothing went wrong)', () => {
    pick([{ label: 'Remove', feel: 'commit', danger: true }], 'Remove');
    expect(haptic).toHaveBeenCalledWith('commit');
    expect(haptic).not.toHaveBeenCalledWith('warning');
  });
});
