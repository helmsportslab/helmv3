import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { LazyMotion, domAnimation } from 'motion/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const haptic = vi.hoisted(() => vi.fn());
vi.mock('../../../lib/haptics', () => ({ haptic }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh, replace: vi.fn() }) }));
vi.mock('next/link', () => ({
  default: ({ children, href, ...rest }: { children: React.ReactNode; href: string }) => <a href={href} {...rest}>{children}</a>,
  useLinkStatus: () => ({ pending: false }),
}));
// The live write is the Hub's server action; the tests pass their own, so the action module never loads.
const respondToEvent = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent }));

import type { ChHomeEvent } from '../../../data/home';
import { ToastProvider } from '../../../ui/Toast';
import { UpNext } from '../UpNext';

/**
 * NA-7 (owner pick, 3 Dec 2026, narrowed the same day to "just put accept or acknowledge"): one Accept key on Up next
 * while the player's answer is due. It writes `accepted` on the Hub's path, reads Accepted at once, and goes back to
 * Accept if the server refuses. No other answers; a coach's card and an answered event are the plain link they were.
 */
const ev = (over: Partial<ChHomeEvent> = {}): ChHomeEvent =>
  ({
    id: 'e1',
    title: 'Team dinner',
    type: 'meeting',
    date: '2026-12-05',
    startIso: '2026-12-05T23:00:00.000Z',
    endIso: null,
    allDay: false,
    startLabel: '6:00 PM',
    rangeLabel: '6:00 – 8:00 PM',
    location: 'Clubhouse',
    invitees: null,
    going: null,
    conflict: false,
    mine: 'needed',
    ...over,
  }) as ChHomeEvent;

const mount = (e: ChHomeEvent, accept?: (id: string) => Promise<{ success: boolean; error?: string }>) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <UpNext e={e} now={new Date('2026-12-04T12:00:00.000Z')} kicker="Up next" accept={accept} />
      </ToastProvider>
    </LazyMotion>,
  );

beforeEach(() => {
  haptic.mockClear();
  refresh.mockClear();
});
afterEach(cleanup);

describe('Up next Accept (NA-7)', () => {
  it('due: the card is a box whose title opens the event, with one Accept key and no other answers', () => {
    const { container } = mount(ev());
    const card = container.querySelector('.ch-h-up')!;
    expect(card.tagName).toBe('DIV');
    expect(screen.getByRole('link', { name: /Team dinner/ }).getAttribute('href')).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent?.trim())).toEqual(['Accept']);
    // VoiceOver hears the word and the event with a space between them, not "AcceptTeam dinner".
    expect(screen.getByRole('button', { name: 'Accept Team dinner' }).getAttribute('aria-label')).toBe('Accept Team dinner');
    expect(container.textContent).not.toMatch(/Going|Maybe|Can’t|Reply|RSVP/);
    expect(container.querySelector('a button')).toBeNull();
  });

  it('a tap reads Accepted at once, writes accepted with a select tick, and refreshes after', async () => {
    let settle!: (v: { success: boolean }) => void;
    const accept = vi.fn(() => new Promise<{ success: boolean }>((r) => (settle = r)));
    mount(ev(), accept);
    fireEvent.click(screen.getByRole('button', { name: /Accept/ }));
    expect(screen.getByRole('status').textContent).toBe('Accepted');
    expect(screen.queryByRole('button', { name: /Accept/ })).toBeNull();
    expect(haptic).not.toHaveBeenCalledWith('select');
    expect(accept).toHaveBeenCalledWith('e1');
    expect(refresh).not.toHaveBeenCalled();
    await act(async () => settle({ success: true }));
    expect(screen.getByRole('status').textContent).toBe('Accepted');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('a refusal goes back to Accept and says so (CH-10001)', async () => {
    const accept = vi.fn(async () => ({ success: false, error: 'Event not found' }));
    mount(ev(), accept);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Accept/ })));
    expect(screen.getByRole('button', { name: /Accept/ })).toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/Couldn’t accept Team dinner/);
  });

  it('a write that throws (the connection dropped) goes back to Accept and says so', async () => {
    const accept = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    mount(ev(), accept);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Accept/ })));
    expect(screen.getByRole('button', { name: /Accept/ })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
    expect(refresh).not.toHaveBeenCalled();
    expect(document.body.textContent).toMatch(/Couldn’t accept Team dinner/);
  });

  it('a new event in Up next starts at Accept, not the last one’s Accepted', async () => {
    const accept = vi.fn(async () => ({ success: true }));
    const { rerender } = mount(ev(), accept);
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Accept/ })));
    expect(screen.getByRole('status').textContent).toBe('Accepted');
    // Player Home keys the card by event id (UpNextSlot.tsx), so a refresh that brings another event remounts it.
    const next = ev({ id: 'e2', title: 'Range session' });
    rerender(
      <LazyMotion features={domAnimation}>
        <ToastProvider>
          <UpNext key={next.id} e={next} now={new Date('2026-12-04T12:00:00.000Z')} kicker="Up next" accept={accept} />
        </ToastProvider>
      </LazyMotion>,
    );
    expect(screen.getByRole('button', { name: 'Accept Range session' })).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('the live write is the Hub’s, with the existing accepted status', async () => {
    respondToEvent.mockResolvedValue({ success: true });
    mount(ev());
    await act(async () => void fireEvent.click(screen.getByRole('button', { name: /Accept/ })));
    expect(respondToEvent).toHaveBeenCalledWith('e1', 'accepted');
  });

  it('already answered, a trip, or a coach’s card: the plain link card, no Accept', () => {
    for (const e of [ev({ mine: 'going' }), ev({ mine: null }), ev({ mine: undefined }), ev({ trip: { id: 't1', leaves: null, back: '2026-12-07' } })]) {
      const { container, unmount } = mount(e);
      expect(container.querySelector('.ch-h-up')!.tagName).toBe('A');
      expect(screen.queryByRole('button', { name: /Accept/ })).toBeNull();
      unmount();
    }
  });
});

describe('the Accept key’s material', () => {
  const css = readFileSync(join(process.cwd(), 'src/clubhouse/styles/home.css'), 'utf8');
  it('the title link covers the card and the key sits over it, 44pt tall', () => {
    expect(css).toMatch(/\.ch-h-up__open::after \{[^}]*position: absolute;[^}]*inset: 0;/);
    expect(css).toMatch(/\.ch-h-up :is\(button, a\):not\(\.ch-h-up__open\) \{[^}]*position: relative;[^}]*z-index: 1;/);
    expect(css).toMatch(/\.ch-hm-accept__row \{[^}]*position: relative;[^}]*z-index: 2;/);
    expect(css).toMatch(/\.ch-hm-accept \{[^}]*min-height: 44px;/);
  });
});
