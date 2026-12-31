import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { RoundReviewSkeleton } from '../RoundsSkeleton';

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
});
