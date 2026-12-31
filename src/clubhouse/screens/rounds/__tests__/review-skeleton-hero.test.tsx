import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RoundReviewSkeleton } from '../RoundsSkeleton';

const who = vi.hoisted(() => ({ role: null as null | 'coach' | 'player' }));
vi.mock('@/contexts/golf-user-context', async (orig) => ({ ...(await orig<object>()), useGolfUserOptional: () => (who.role ? { role: who.role } : null) }));
beforeEach(() => {
  who.role = null;
});

/** F-0060 (audit 2026-10-29): the loading page's masthead is the loaded page's own green one, so it never flashes pale to green. */
describe('Round review skeleton hero (F-0060)', () => {
  it('the first block is the masthead itself, loading, before any card', () => {
    render(<RoundReviewSkeleton />);
    const main = document.querySelector('main.ch-rv')!;
    expect(main.getAttribute('aria-busy')).toBe('true');
    const head = main.querySelector(':scope > header')!;
    expect(head.classList.contains('ch-rf')).toBe(true);
    expect(head.hasAttribute('data-on-green')).toBe(true);
    expect(head.querySelector('.ch-rf__bar')).not.toBeNull();
    expect(head.compareDocumentPosition(main.querySelector('.ch-tile')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('its keys are drawn and off, so nothing can be pressed before the round is here', () => {
    render(<RoundReviewSkeleton />);
    for (const k of document.querySelectorAll('.ch-rf__acts button')) expect((k as HTMLButtonElement).disabled).toBe(true);
    expect(document.querySelectorAll('.ch-rf__acts button').length).toBeGreaterThan(1);
  });

  it('a coach’s own note has its place held; a player, who may have none, is not promised one', () => {
    who.role = 'coach';
    const { unmount, getByRole } = render(<RoundReviewSkeleton />);
    const note = getByRole('heading', { level: 2, name: 'Coach note' });
    expect(note.compareDocumentPosition(getByRole('heading', { level: 2, name: 'Scorecard' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    unmount();
    who.role = 'player';
    const { queryByRole } = render(<RoundReviewSkeleton />);
    expect(queryByRole('heading', { name: 'Coach note' })).toBeNull();
  });
});
