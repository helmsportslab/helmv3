import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSheetBack } from '../../lib/sheet-back';

describe('a pop up timer that outlives its page', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('does nothing once the page is gone', () => {
    vi.useFakeTimers();
    renderHook(() => useSheetBack(true, () => {}));
    vi.stubGlobal('window', undefined);
    expect(() => vi.runAllTimers()).not.toThrow();
  });
});
