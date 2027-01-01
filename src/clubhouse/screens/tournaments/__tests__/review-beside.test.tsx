import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { tourFixture } from '../../../preview/fixtures-tournaments';
import { ReviewBody } from '../Review';
import type { ChTourReviewData } from '../types';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn(), push: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/tournaments/e33' }));

const review = tourFixture('ready').review;
const e = review.event;
/** A one-round event with no field: the first round alone. */
const oneRound: ChTourReviewData = {
  ...review,
  event: { ...e, finish: null, field: null, rounds: e.rounds.slice(0, 1), playerRounds: e.playerRounds.filter((p) => p.roundNumber === 1), team: { ...e.team, rounds: e.team.rounds.slice(0, 1) } },
};
const right = (c: HTMLElement) => c.querySelectorAll<HTMLElement>('.ch-tour-cols > .ch-tour-col')[1]!;
afterEach(cleanup);

describe('what stands beside the review (desktop)', () => {
  it('shows a single round’s scores, the one left out marked, where there is no field and no round by round', () => {
    const { container } = render(<ReviewBody data={oneRound} phone={false} />);
    const col = within(right(container));
    expect(col.getByText('The team score')).toBeTruthy();
    expect(col.getByText('Lowest 4 of 5 scores')).toBeTruthy();
    expect(right(container).textContent).toContain('75 NC');
    expect(col.queryByText('Notes and reflections')).toBeNull();
  });
  it('moves the notes there when no team round is complete, so the column is never empty', () => {
    const { container } = render(<ReviewBody data={{ ...oneRound, event: { ...oneRound.event, team: { ...oneRound.event.team, rounds: [] } } }} phone={false} />);
    expect(within(right(container)).getByText('Notes and reflections')).toBeTruthy();
    expect(screen.getAllByText('Notes and reflections')).toHaveLength(1);
  });
  it('keeps the field and the rounds for a longer event', () => {
    const { container } = render(<ReviewBody data={review} phone={false} />);
    expect(right(container).textContent).toContain('Round by round');
    expect(screen.queryByText('The team score')).toBeNull();
  });
  it('says there is nothing to review for a finished event with no scores, never an empty card', () => {
    const bare = { ...oneRound, review: { ...oneRound.review!, layers: [], notes: [] }, event: { ...oneRound.event, playerRounds: [], team: { ...oneRound.event.team, rounds: [] } } };
    render(<ReviewBody data={bare} phone={false} />);
    expect(screen.getByText('Nothing to review yet')).toBeTruthy();
    expect(screen.queryByText('What the rounds show')).toBeNull();
  });
});
