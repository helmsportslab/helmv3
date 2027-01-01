import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

const menu = vi.hoisted(() => ({ model: null as unknown }));
vi.mock('../section-menu-state', () => ({ useSectionMenu: () => menu }));

import { AccountCard } from '../AccountCard';

const tile = (id: string, figure: string, says?: string) => ({ id, figure, says, href: `/golf/dashboard/${id}`, label: id, line: '', hot: false, name: id });
const USER = { name: 'Casey Tester', teamName: 'Walkthrough College', headCoach: true };
afterEach(cleanup);

describe('the account card', () => {
  it('opens Settings from the name, and each figure opens the page that explains it', () => {
    menu.model = { tiles: [tile('stats', '74.2', 'team average'), tile('calendar', '3', 'event days left'), tile('roster', '9', 'players')] };
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    render(<AccountCard role="coach" user={USER} onGo={vi.fn()} />);
    expect(screen.getByRole('link', { name: /^Casey Tester Head coach · Walkthrough College/ })).toHaveAttribute('href', '/golf/dashboard/settings');
    expect(screen.getByRole('link', { name: /team average ?74\.2/ })).toHaveAttribute('href', '/golf/dashboard/stats');
    expect(screen.getByRole('link', { name: /event days left ?3/ })).toHaveAttribute('href', '/golf/dashboard/calendar');
    expect(screen.getByRole('link', { name: /players ?9/ })).toHaveAttribute('href', '/golf/dashboard/roster');
  });

  it('with nothing read yet there is the person alone, never a dash or a time as a figure', () => {
    menu.model = { tiles: [tile('rounds', '—'), tile('calendar', '3:30'), tile('hub', '0')] };
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    render(<AccountCard role="player" user={USER} onGo={vi.fn()} />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
  });

  it('over the desktop menu’s rows it is a picture: the same words, nothing to press, and room for what is still read', () => {
    menu.model = { tiles: [tile('stats', '74.2', 'team average'), { ...tile('calendar', '—'), coming: true }] };
    // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
    const { container } = render(<AccountCard role="coach" user={USER} />);
    expect(container.querySelector('a, button')).toBeNull();
    expect(container.textContent).toMatch(/Casey Tester Head coach · Walkthrough College.*team average74\.2/);
    expect(container.querySelectorAll('.ch-acard__fig')).toHaveLength(2);
    expect(container.querySelector('.ch-acard__sk')).not.toBeNull();
  });
});
