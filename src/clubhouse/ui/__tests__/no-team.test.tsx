import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ClubhouseMarker } from '../../shell/context';
import { NoTeam } from '../NoTeam';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }) }));
afterEach(cleanup);

const PLAYER = { role: 'player' as const };
const COACH = { role: 'coach' as const };

/** SET-C6: a join counts a place marked inactive, so a page that says "not on a team" left the refusal unexplained. */
describe('the no-team state', () => {
  const home = <NoTeam code="CH-2313" coach={false} body="Ask your coach for your team’s code." />;

  it('names the team a player is still on, and who can change it', () => {
    render(<ClubhouseMarker {...PLAYER} inactiveTeam={{ name: 'Harbor Point' }}>{home}</ClubhouseMarker>);
    expect(screen.getByRole('heading', { name: 'You’re still on Harbor Point, marked inactive' })).toBeInTheDocument();
    expect(screen.getByText(/^Ask your coach to make you active again, or to remove you/)).toBeInTheDocument();
    expect(screen.queryByText('You aren’t on a team yet')).toBeNull();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('says what it always did to a player on no team, with the way to join one', () => {
    render(<ClubhouseMarker {...PLAYER}>{home}</ClubhouseMarker>);
    expect(screen.getByText('You aren’t on a team yet')).toBeInTheDocument();
    expect(screen.getByText('Ask your coach for your team’s code.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open team settings' })).toBeInTheDocument();
  });

  it('never says it to a coach', () => {
    render(
      <ClubhouseMarker {...COACH} inactiveTeam={{ name: 'Harbor Point' }}>
        <NoTeam code="CH-2307" coach body="Home shows your week." />
      </ClubhouseMarker>,
    );
    expect(screen.getByText('You aren’t on a team yet')).toBeInTheDocument();
  });
});
