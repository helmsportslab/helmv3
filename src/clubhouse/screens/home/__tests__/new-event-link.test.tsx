/**
 * MAC-03 (production audit 2026-11-15) opened Home's Add event in an editor on Home. The Tile board (RD-002) dropped that editor:
 * an empty card's New event is a plain link to Calendar's `?new=1`, where the event editor lives, and a coach's Invite players
 * goes to Roster's invite sheet. Neither is drawn for a player.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));

import { InvitePlayersButton, NEW_EVENT_HREF, NewEventButton } from '../HomeBoard';

afterEach(cleanup);

describe('Home: New event and Invite players on an empty card', () => {
  it('New event is a link to Calendar’s new-event form, never an in-page editor', () => {
    render(<NewEventButton />);
    const a = screen.getByRole('link', { name: 'New event' });
    expect(a.getAttribute('href')).toBe('/golf/dashboard/calendar?new=1');
    expect(NEW_EVENT_HREF).toBe('/golf/dashboard/calendar?new=1');
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('Invite players opens Roster’s invite sheet', () => {
    render(<InvitePlayersButton />);
    expect(screen.getByRole('link', { name: 'Invite players' }).getAttribute('href')).toBe('/golf/dashboard/roster?invite=1');
  });
});
