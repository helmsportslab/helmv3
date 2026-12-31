import { act } from '@testing-library/react';
import { hydrateRoot } from 'react-dom/client';
import { renderToString } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { SectionMenuProvider, useSectionMenu } from '../section-menu-state';

vi.mock('@/contexts/notification-badge-context', () => ({ useNotificationBadges: () => ({ counts: null }) }));

const nextEvent = { href: '/golf/dashboard/calendar', kind: 'Practice', title: 'Short-game block', startsAt: '2026-10-15T19:30:00Z', endsAt: '2026-10-15T21:00:00Z' };
const extra = { nextEvent } as never;
const shell = { timezone: 'America/New_York', sectionMenu: { extra } };

function Eyebrow() {
  const menu = useSectionMenu();
  const tile = menu.model?.tiles.find((t) => t.id === 'calendar');
  return (
    <p>
      {menu.model?.upNext.eyebrow} / {tile?.figure}
    </p>
  );
}
const page = (
  // eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role
  <SectionMenuProvider role="coach" shell={shell as never} pathname="/golf/dashboard" loadExtra={async () => extra}>
    <Eyebrow />
  </SectionMenuProvider>
);

afterEach(() => vi.useRealTimers());

describe('the menu’s date at the start of a page', () => {
  it('a page drawn just before midnight and opened just after it hydrates without a mismatch, then shows the browser’s day', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-10-15T03:59:50Z') });
    const host = document.createElement('div');
    host.innerHTML = renderToString(page);
    expect(host.textContent).toBe('Today / Thu');
    vi.setSystemTime(new Date('2026-10-15T04:00:10Z'));
    const onRecoverableError = vi.fn();
    const root = await act(async () => hydrateRoot(host, page, { onRecoverableError }));
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(host.textContent).toBe('Today · Thu, Oct 15 / 3:30');
    act(() => root.unmount());
  });
});
