// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ChFileCards } from '../../../data/coachhelm-file-shape';
import { EarlyFeature, ReadsCard } from '../file/cards';
import { BoardPartial } from '../parts';

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

afterEach(cleanup);

// S8 (audit 2026-12-02): a part that did not load says so; it is never drawn as if there were nothing there.
describe('S8 reads that did not load', () => {
  it('the board names the verdicts and the answers when they did not load', () => {
    render(<BoardPartial missing={{ verdicts: true, corrections: true }} what="board" />);
    const notice = screen.getByText(/Part of this board didn’t load/).closest('[data-ch-code="CH-13208"]') ?? document.body;
    expect(notice.textContent).toContain('Verdicts on focus areas didn’t load');
    expect(notice.textContent).toContain('Answers given to reads');
  });

  const empty = { feat: null, featTeam: null, reads: [], cleared: [], dismissed: [], working: [], more: 0 } as unknown as ChFileCards;

  it('the coach’s All reads says the dismissed reads did not load, not "No open reads"', () => {
    render(<ReadsCard cards={empty} lens="coach" onOpen={() => undefined} dismissedFailed />);
    expect(document.querySelector('[data-ch-code="CH-13948"]')?.textContent).toContain('Dismissed reads didn’t load');
    expect(screen.queryByText('No open reads')).toBeNull();
  });

  it('CH-13948 its Try again is a button that reads the page again', () => {
    router.refresh.mockClear();
    render(<ReadsCard cards={empty} lens="coach" onOpen={() => undefined} dismissedFailed />);
    const note = document.querySelector('[data-ch-code="CH-13948"]') as HTMLElement;
    fireEvent.click(within(note).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it('with the dismissed reads loaded, an empty file draws no card: the green card over it says there are no open reads, and nothing claims a failure', () => {
    const { container } = render(<ReadsCard cards={empty} lens="coach" onOpen={() => undefined} />);
    expect(container.innerHTML).toBe('');
    render(<EarlyFeature lens="coach" first="Ava" rounds={12} progress={null} />);
    expect(screen.getByText('No open reads')).toBeTruthy();
    expect(document.querySelector('[data-ch-code="CH-13948"]')).toBeNull();
  });
});
