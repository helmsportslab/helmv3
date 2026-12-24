import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/** settings-33: the shared parts (the section menu, a kept draft's line, the welcome) draw the clock the person chose. */
vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({}) }));
vi.mock('../data/section-menu', () => ({ getSectionMenuExtra: vi.fn(async () => null) }));
vi.mock('../lib/track', () => ({ chReport: vi.fn() }));

import type { ReactNode } from 'react';
import { ChClockProvider, useChClockPref } from '../lib/use-clock';
import { FixedClock, useLastHereLabel } from '../screens/auth/use-hour';
import type { MenuExtra } from '../shell/menu-data';
import { SectionMenuProvider, useSectionMenu } from '../shell/section-menu-state';
import { DraftKept } from '../ui/DraftOffer';

afterEach(cleanup);

const HALF_PAST_THREE = new Date(2026, 9, 14, 15, 30);
const EXTRA: MenuExtra = {
  nextEvent: { id: 'e1', href: '/e1', kind: 'Practice', title: 'Short-game block', startsAt: '2099-10-14T19:30:00Z', endsAt: '2099-10-14T21:00:00Z' },
};

/** Settings' own switch, so a change is seen on a screen that is already up. */
function Switch() {
  const { setClock } = useChClockPref();
  return <button type="button" onClick={() => setClock('24')}>24 hours</button>;
}
const on = (children: ReactNode) =>
  render(
    <ChClockProvider clock="12">
      <Switch />
      {children}
    </ChClockProvider>,
  );
const choose24 = () => act(async () => void fireEvent.click(screen.getByText('24 hours')));

describe('shared times follow the clock at once', () => {
  it('a kept draft', async () => {
    on(<DraftKept at={HALF_PAST_THREE.getTime()} />);
    expect(document.body).toHaveTextContent('3:30 PM');
    await choose24();
    expect(document.body).toHaveTextContent('· 15:30');
  });

  it('when the person was last here', async () => {
    const Label = () => <output>{useLastHereLabel(HALF_PAST_THREE.toISOString())}</output>;
    on(
      <FixedClock.Provider value={new Date(2026, 9, 14, 20, 0)}>
        <Label />
      </FixedClock.Provider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('Today at 3:30 PM');
    await choose24();
    expect(screen.getByRole('status')).toHaveTextContent('Today at 15:30');
  });

  it('the section menu', async () => {
    const When = () => <output>{useSectionMenu().model?.upNext.when}</output>;
    const shell = { pendingJoinRequests: 0, timezone: 'America/New_York', askAvailable: true, overdueTasks: 0, sectionMenu: { extra: EXTRA }, fixture: true };
    on(
      // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
      <SectionMenuProvider role="coach" shell={shell as never} pathname="/golf/dashboard" loadExtra={async () => EXTRA}>
        <When />
      </SectionMenuProvider>,
    );
    expect(screen.getByRole('status')).toHaveTextContent('3:30 – 5:00 PM');
    await choose24();
    expect(screen.getByRole('status')).toHaveTextContent('15:30 – 17:00');
  });
});
