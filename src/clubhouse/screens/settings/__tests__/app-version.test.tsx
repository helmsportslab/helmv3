import { render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** Settings' Version row (A+ handoff 0.4: "an About row with the app version"), row 85. */

const native = vi.hoisted(() => ({ getNativeAppVersion: vi.fn() }));
vi.mock('@/lib/utils/capacitor', () => native);

import { useAppVersion, versionLine } from '../hooks';

afterEach(() => native.getNativeAppVersion.mockReset());

function Line() {
  return <p data-testid="v">{useAppVersion()}</p>;
}

describe('the Version row', () => {
  it('is the app version and build in the iOS app, with no code after it', () => {
    expect(versionLine({ version: '1.4.0', build: '52' }, '2026-12-23')).toBe('1.4.0 (52)');
    expect(versionLine({ version: '1.4.0', build: '52' }, null)).toBe('1.4.0 (52)');
  });

  it('on the web is the day it was built, in plain words, and never the release code', () => {
    expect(versionLine(null, '2026-12-23')).toBe('Web, Dec 23, 2026');
    expect(versionLine(null, null)).toBe('Web');
    expect(versionLine(null, '8860fd3')).toBe('Web');
  });

  it('first paints the web line (what the server drew), then the native version once the app answers', async () => {
    let answer: (v: { version: string; build: string }) => void = () => {};
    native.getNativeAppVersion.mockReturnValue(new Promise((r) => (answer = r)));
    render(<Line />);
    expect(screen.getByTestId('v').textContent).toBe('Web');
    answer({ version: '2.0.1', build: '7' });
    await waitFor(() => expect(screen.getByTestId('v').textContent).toBe('2.0.1 (7)'));
  });

  it('stays on the web line when the native shell has no answer', async () => {
    native.getNativeAppVersion.mockResolvedValue(null);
    render(<Line />);
    await waitFor(() => expect(native.getNativeAppVersion).toHaveBeenCalled());
    expect(screen.getByTestId('v').textContent).toBe('Web');
  });
});
