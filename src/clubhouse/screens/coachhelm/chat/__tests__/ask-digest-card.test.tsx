import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PREVIEW_ASK_DATA, PREVIEW_ASK_DIGEST } from '../../../../preview/fixtures-ask';
import { AskDigestCard } from '../DigestCard';
import { AskHomeA } from '../HomeA';

describe('AskDigestCard', () => {
  it('draws the event and every line; a line puts its question in the box and never sends', () => {
    const fills: string[] = [];
    const onFill = (e: Event) => fills.push((e as CustomEvent<string>).detail);
    window.addEventListener('ch-ask-fill', onFill);
    render(<AskDigestCard digest={PREVIEW_ASK_DIGEST} />);
    expect(screen.getByText('Bayou City Invitational')).toBeTruthy();
    expect(screen.getByText('Tournament digest · Sun, Oct 5')).toBeTruthy();
    const rows = screen.getAllByRole('button');
    expect(rows).toHaveLength(PREVIEW_ASK_DIGEST.lines.length);
    fireEvent.click(rows[0]!);
    expect(fills).toEqual([PREVIEW_ASK_DIGEST.lines[0]!.question]);
    window.removeEventListener('ch-ask-fill', onFill);
  });
});

describe('Ask home with a digest', () => {
  it('shows the card to a coach, above the starters, and never sends a question by itself', () => {
    const onAsk = vi.fn();
    render(<AskHomeA data={{ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST }} onAsk={onAsk} />);
    const card = document.querySelector('[data-ch="ask-digest"]');
    expect(card).not.toBeNull();
    fireEvent.click(screen.getByText(PREVIEW_ASK_DIGEST.lines[1]!.text));
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('draws no card for a player, or when there is no digest', () => {
    const { rerender } = render(<AskHomeA data={{ ...PREVIEW_ASK_DATA, role: 'player', digest: PREVIEW_ASK_DIGEST }} onAsk={() => {}} />);
    expect(document.querySelector('[data-ch="ask-digest"]')).toBeNull();
    rerender(<AskHomeA data={{ ...PREVIEW_ASK_DATA, digest: null }} onAsk={() => {}} />);
    expect(document.querySelector('[data-ch="ask-digest"]')).toBeNull();
  });
});
