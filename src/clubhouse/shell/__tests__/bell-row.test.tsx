// @vitest-environment jsdom
import { cleanup, render } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { NotificationDetail, UnifiedNotificationItem } from '@/app/golf/actions/unified-notifications-model';
import { RowFacts, RowMark } from '../BellRow';
import { senderFor } from '../bell-preview';

afterEach(cleanup);

const EVENT: NotificationDetail = {
  t: 'event',
  title: 'Range work',
  startsAt: '2026-10-16T01:30:00Z',
  endsAt: '2026-10-16T03:00:00Z',
  allDay: false,
  firstDay: '2026-10-15',
  lastDay: '2026-10-15',
  zone: 'America/New_York',
  place: 'North range',
  cancelled: false,
  note: null,
  replies: { going: 6, waiting: 4, invited: 11, faces: [] },
  own: null,
};
const notice = (over: Partial<UnifiedNotificationItem>) => ({ category: 'events', title: 'Range work', body: '', ...over }) as unknown as UnifiedNotificationItem;
const draw = (item: UnifiedNotificationItem, quiet = false) => {
  const sender = senderFor(item, 'Events');
  return render(
    <>
      <RowMark item={item} sender={sender} quiet={quiet} />
      <RowFacts item={item} sender={sender} />
    </>,
  ).container;
};
const words = (el: Element) => el.textContent?.replace(/\s+/g, ' ').trim();

describe('a bell row’s seat and facts', () => {
  it('an event leads with its day, then the time, the place and how many are going', () => {
    const c = draw(notice({ detail: EVENT }));
    expect(words(c.querySelector('.ch-bw-mark')!)).toMatch(/Oct ?15/);
    expect(c.querySelector('.ch-bw-mark')?.getAttribute('aria-hidden')).toBe('true');
    expect(words(c.querySelector('.ch-bw-facts')!)).toMatch(/^Oct 15, .*North range.*6 of 11 going$/);
  });

  it('a person’s notice keeps their coin and says the whole day', () => {
    const c = draw(notice({ detail: EVENT, person: { id: 'p', name: 'Pat Sample' } as UnifiedNotificationItem['person'] }));
    expect(c.querySelector('.ch-bw-mark .ch-bf-avw')).not.toBeNull();
    expect(words(c.querySelector('.ch-bw-facts')!)).toMatch(/^Thu, Oct 15/);
  });

  it('says cancelled once', () => {
    const detail = { ...EVENT, cancelled: true } as NotificationDetail;
    expect(words(draw(notice({ detail })))).toMatch(/Cancelled$/);
    cleanup();
    expect(words(draw(notice({ detail, title: 'Cancelled: Range work' })))).not.toMatch(/Cancelled/);
  });

  it('a round shows its best and worst part against the Tour', () => {
    const c = draw(notice({ category: 'coachhelm', detail: { t: 'round', course: 'Pine', day: '2026-10-12', score: 74, toPar: 2, holes: 18, gained: [['Off the tee', 0.6], ['Approach', -0.8]] } }));
    expect(words(c.querySelector('.ch-bw-mark')!)).toMatch(/74 ?\+2/);
    expect(c.querySelector('[data-gain="up"]')?.textContent).toMatch(/0\.6/);
    expect(c.querySelector('[data-gain="down"]')?.textContent).toMatch(/0\.8/);
    expect(words(c)).toMatch(/vs Tour$/);
  });

  it('names a message’s chat once', () => {
    const person = { id: 'c', name: 'Coach Reed' } as UnifiedNotificationItem['person'];
    expect(words(draw(notice({ category: 'messages', title: 'Message from Coach Reed', chat: 'Team chat', person })).querySelector('.ch-bw-facts')!)).toBe('Team chat');
    cleanup();
    expect(draw(notice({ category: 'messages', title: 'Team chat, 4 new', chat: 'Team chat', person })).querySelector('.ch-bw-facts')).toBeNull();
  });

  it('draws no facts when the notice carries none', () => {
    expect(draw(notice({ category: 'tasks', title: 'Task finished' })).querySelector('.ch-bw-facts')).toBeNull();
  });
});
