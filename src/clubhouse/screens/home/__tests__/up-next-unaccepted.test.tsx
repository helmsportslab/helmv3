import { cleanup, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
  useLinkStatus: () => ({ pending: false }),
}));
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn() }));

import type { ChHomeEvent } from '../../../data/home';
import { ToastProvider } from '../../../ui/Toast';
import { UpNext } from '../UpNext';
import { upNextUnaccepted } from '../UpNextUnaccepted';

/**
 * HOME-2 (owner pick B, 3 Dec 2026, kept light the same day: "just put accept or acknowledge"): the coach's Up next says
 * how many haven't accepted, in words, and Nudges them, only while the event still takes an answer and someone hasn't
 * given one. No breakdown of going, maybe or can't. The Nudge opens Messages prefilled (never sends) and is never inside
 * the card's link.
 */
const ev = (over: Partial<ChHomeEvent> = {}): ChHomeEvent => ({
  id: 'q1',
  title: 'Pinehurst qualifier',
  type: 'qualifier',
  date: '2026-12-04',
  timezone: 'America/New_York',
  startIso: '2026-12-04T13:42:00.000Z',
  endIso: '2026-12-04T19:00:00.000Z',
  allDay: false,
  startLabel: '8:42 AM',
  rangeLabel: '8:42 AM – 2:00 PM',
  location: 'Pinehurst No. 2',
  invitees: ['Sofia Alvarez', 'Jonah Okafor', 'Theo Marchetti', 'Eli Brooks', 'Sam Moore', 'Sam Lee'],
  going: 3,
  awaiting: [
    { id: 'p4', name: 'Eli Brooks', label: 'Eli' },
    { id: 'p5', name: 'Sam Moore', label: 'Sam M.' },
    { id: 'p6', name: 'Sam Lee', label: 'Sam L.' },
  ],
  replyOpen: true,
  conflict: false,
  ...over,
});
const today = '2026-12-03';
const mount = (e: ChHomeEvent) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <UpNext e={e} now={new Date('2026-12-03T22:00:00.000Z')} kicker="Up next" unaccepted={upNextUnaccepted(e, today)} />
      </ToastProvider>
    </LazyMotion>,
  );
afterEach(cleanup);

describe('Up next says who hasn’t accepted (HOME-2)', () => {
  it('only while the event takes an answer and someone hasn’t given one', () => {
    expect(upNextUnaccepted(ev(), today)?.words).toBe('3 not accepted');
    expect(upNextUnaccepted(ev({ replyOpen: false }), today)).toBeNull();
    expect(upNextUnaccepted(ev({ awaiting: [] }), today)).toBeNull();
    expect(upNextUnaccepted(ev({ awaiting: null }), today)).toBeNull();
  });

  it('draws the going count, the waiting coins and a Nudge that opens Messages prefilled, with no breakdown and no reply wording', () => {
    const { container } = mount(ev());
    // The card says it as "3 of 6 going" with the three who haven't answered drawn as outlined coins (RD-002).
    expect(container.querySelector('.ch-h-up__going')!.textContent).toBe('3 of 6 going');
    expect(container.querySelectorAll('.ch-h-up__coin.is-waiting')).toHaveLength(3);
    expect(container.querySelector('.ch-hm-next__bar')).toBeNull();
    const nudge = screen.getByRole('link', { name: 'Nudge 3 players about Pinehurst qualifier' });
    expect(nudge.textContent).toBe('Nudge 3');
    expect(nudge.getAttribute('href')).toContain('/golf/dashboard/messages');
    expect(container.textContent).not.toMatch(/repl|RSVP|maybe|can’t/i);
  });

  it('the card is the box with a stretched title link, and the Nudge is never inside a link; no Accept on a coach’s card', () => {
    const { container } = mount(ev());
    expect(container.querySelector('.ch-h-up')!.tagName).toBe('DIV');
    expect(container.querySelector('h2 > a.ch-h-up__open')!.textContent).toContain('Pinehurst qualifier');
    expect(container.querySelector('a a')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Accept/ })).toBeNull();
  });

  it('one player: named, two Sams told apart (HOME-12)', () => {
    const one = ev({ awaiting: [{ id: 'p5', name: 'Sam Moore', label: 'Sam M.' }], going: 5 });
    expect(upNextUnaccepted(one, today)?.words).toBe('Sam M. hasn’t accepted');
    const { container } = mount(one);
    expect(container.querySelector('.ch-h-up__going')!.textContent).toBe('5 of 6 going');
    expect(container.querySelectorAll('.ch-h-up__coin.is-waiting')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'Nudge Sam M. about Pinehurst qualifier' }).textContent).toBe('Nudge Sam M.');
  });

  it('with nothing to say the card is the plain link it was (a player’s card, an event that asks nothing)', () => {
    const { container } = mount(ev({ replyOpen: false }));
    expect(container.querySelector('.ch-h-up')!.tagName).toBe('A');
    expect(container.querySelector('.ch-h-up__pill')).toBeNull();
    expect(container.querySelectorAll('.ch-h-up__coin.is-waiting')).toHaveLength(3);
  });
});
