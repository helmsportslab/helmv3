import { act, render, renderHook, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { usePopupSave } from '../../lib/use-popup-save';
import { SaveFailed } from '../SaveFailed';

const COPY = { done: '', failed: 'Couldn’t save the note', hint: 'What you typed is still here. Try again.', code: 'CH-1901' };

describe('SaveFailed: a save that failed in its pop-up', () => {
  it('is an alert that names what happened and what is safe, with no button of its own', () => {
    render(<SaveFailed failure={{ title: 'Couldn’t save the note', body: 'What you typed is still here. Try again.', code: 'CH-1901' }} />);
    const strip = screen.getByRole('alert');
    expect(strip.textContent).toBe('Couldn’t save the noteWhat you typed is still here. Try again.');
    expect(strip.getAttribute('data-ch-code')).toBe('CH-1901');
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('draws nothing without a failure', () => {
    expect(render(<SaveFailed failure={null} />).container.innerHTML).toBe('');
  });
});

describe('usePopupSave', () => {
  it('says a failure in the open pop-up, clears it on the next press, and starts clean at the next opening', async () => {
    const action = vi.fn(async (_note: string) => ({ success: false as const, error: 'uuid syntax' }));
    const { result, rerender } = renderHook(({ open }) => usePopupSave('notes.save', action, COPY, { open }), { initialProps: { open: true } });
    await act(() => result.current.run('a'));
    expect(result.current.failure).toMatchObject({ title: 'Couldn’t save the note', body: 'What you typed is still here. Try again.', code: 'CH-1901' });
    action.mockImplementationOnce(async () => ({ success: true }) as never);
    await act(() => result.current.run('a'));
    expect(result.current.failure).toBeNull();
    await act(() => result.current.run('a'));
    rerender({ open: false });
    rerender({ open: true });
    expect(result.current.failure).toBeNull();
  });
  it('a failure that lands after the pop-up closed is not kept for the next one', async () => {
    let answer: (v: { success: false; error: string }) => void = () => {};
    const { result, rerender } = renderHook(({ open }) => usePopupSave('notes.save', () => new Promise<{ success: false; error: string }>((r) => (answer = r)), COPY, { open }), { initialProps: { open: true } });
    act(() => void result.current.run());
    rerender({ open: false });
    await act(async () => answer({ success: false, error: 'x' }));
    rerender({ open: true });
    expect(result.current.failure).toBeNull();
  });
});
