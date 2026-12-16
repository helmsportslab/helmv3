import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button, CH_DONE_HOLD_MS, useDoneFlash } from '../Button';

vi.mock('../../lib/haptics', () => ({ haptic: vi.fn() }));

function Save({ onSave }: { onSave: () => Promise<void> }) {
  const [done, flash] = useDoneFlash();
  return (
    <Button variant="primary" done={done} onClick={() => void onSave().then(flash)}>
      Save
    </Button>
  );
}

// The done face's rules live in ui.css (premium feel pass, 16 Dec 2026), so they reach the sign-in and onboarding frames too.
const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/ui.css'), 'utf8');

/** W1 (motion audit 2026-12-03): a save that stays on screen says so on its own key, not in a toast. */
describe('the done flash', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('holds the check for 1200 ms, then returns to the label', async () => {
    expect(CH_DONE_HOLD_MS).toBe(1200);
    render(<Save onSave={() => Promise.resolve()} />);
    const key = screen.getByRole('button');
    const faces = key.querySelector('.ch-btn__faces')!;
    expect(faces.hasAttribute('data-done')).toBe(false);
    await act(async () => void fireEvent.click(key));
    expect(faces.hasAttribute('data-done')).toBe(true);
    expect(screen.getByRole('status').textContent).toBe('Saved');
    act(() => vi.advanceTimersByTime(CH_DONE_HOLD_MS - 1));
    expect(faces.hasAttribute('data-done')).toBe(true);
    act(() => vi.advanceTimersByTime(1));
    expect(faces.hasAttribute('data-done')).toBe(false);
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('keeps both faces mounted in one cell, so the key never changes width', () => {
    render(
      <Button done={false} doneLabel="Sent">
        Send
      </Button>,
    );
    const faces = screen.getByRole('button').querySelector('.ch-btn__faces')!;
    expect(faces.querySelector('.ch-btn__face')!.textContent).toBe('Send');
    expect(faces.querySelector('.ch-btn__done')!.textContent).toBe('Sent');
    expect(css).toMatch(/\.ch-btn__faces > \.ch-btn__face,\s*\.ch-btn__faces > \.ch-btn__done \{\s*grid-area: 1 \/ 1;\s*transition: opacity var\(--ch-dur-quick\) var\(--ch-ease-out\);/);
  });

  it('a key not wired for a done state keeps its plain markup', () => {
    render(<Button>Open</Button>);
    expect(screen.getByRole('button').querySelector('.ch-btn__faces')).toBeNull();
  });
});
