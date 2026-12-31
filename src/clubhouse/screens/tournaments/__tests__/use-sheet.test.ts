// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { useSheet } from '../use-sheet';

describe('useSheet', () => {
  it('a slow save’s answer closes only the sheet it came from, never the one opened after it', () => {
    const { result } = renderHook(() => useSheet<string>());
    act(() => result.current.show('Ava'));
    const avaDone = result.current.hide;
    act(() => avaDone());
    act(() => result.current.show('Theo'));
    act(() => avaDone());
    expect(result.current).toMatchObject({ open: true, value: 'Theo' });
    act(() => result.current.hide());
    expect(result.current).toMatchObject({ open: false, value: 'Theo' });
  });
});
