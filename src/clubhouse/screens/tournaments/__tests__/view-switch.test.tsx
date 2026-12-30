// @vitest-environment jsdom
/** Events, Compare and History switch in place with the same fade as Practice's tabs (tournaments-70). */
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const chSwitchTo = vi.fn((go: () => void) => go());
vi.mock('next/navigation', async (load) => ({ ...(await load<object>()), useRouter: () => ({ push }), usePathname: () => '/clubhouse/tournaments' }));
vi.mock('../../../lib/nav-motion', async (load) => ({ ...(await load<object>()), chSwitchTo: (go: () => void) => chSwitchTo(go) }));

import { TourViewSwitch } from '../parts';

beforeEach(() => {
  push.mockClear();
  chSwitchTo.mockClear();
});

describe('TourViewSwitch', () => {
  it('goes to the next view through the shared fade, once', () => {
    render(<TourViewSwitch current="home" phone />);
    fireEvent.click(screen.getByText('Compare'));
    expect(chSwitchTo).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledTimes(1);
    expect(push.mock.calls[0]?.[0]).toMatch(/compare/);
  });
});
