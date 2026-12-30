import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import '../../../../__tests__/dialog-polyfill';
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
  it('shows the card to a coach in the line’s sheet; a line closes it, then fills the box, and never sends by itself', async () => {
    const onAsk = vi.fn();
    const fills: string[] = [];
    const onFill = (e: Event) => fills.push((e as CustomEvent<string>).detail);
    window.addEventListener('ch-ask-fill', onFill);
    render(<AskHomeA data={{ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST }} onAsk={onAsk} />);
    fireEvent.click(document.querySelector('.ch-aka-line')!);
    expect(document.querySelector('[data-ch="ask-digest"]')).not.toBeNull();
    fireEvent.click(screen.getByText(PREVIEW_ASK_DIGEST.lines[1]!.text));
    await waitFor(() => expect(fills).toEqual([PREVIEW_ASK_DIGEST.lines[1]!.question]));
    expect(onAsk).not.toHaveBeenCalled();
    window.removeEventListener('ch-ask-fill', onFill);
  });

  it('draws no card for a player, or when there is no digest', () => {
    const { rerender } = render(<AskHomeA data={{ ...PREVIEW_ASK_DATA, role: 'player', digest: PREVIEW_ASK_DIGEST }} onAsk={() => {}} />);
    expect(document.querySelector('[data-ch="ask-digest"]')).toBeNull();
    rerender(<AskHomeA data={{ ...PREVIEW_ASK_DATA, digest: null }} onAsk={() => {}} />);
    expect(document.querySelector('[data-ch="ask-digest"]')).toBeNull();
  });
});
