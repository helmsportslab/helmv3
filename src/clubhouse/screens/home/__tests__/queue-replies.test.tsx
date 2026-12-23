/**
 * home-50 (Nick's pick, Dec 2026): Waiting on you's sheet names who hasn't accepted each event, beside the Nudge Up next has. The
 * Nudge opens Messages prefilled for those players only and never sends.
 */
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/golf/dashboard', useSearchParams: () => new URLSearchParams() }));
vi.mock('../../../lib/track', () => ({ chTrail: vi.fn(), chReport: vi.fn() }));

import type { ChCoachQueue, ChQueueEvent } from '../../../data/home-queue';
import { coachQueueTile } from '../board-model';
import { whoWaits } from '../QueueReplies';
import { QueueTile } from '../QueueTile';

HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
  this.setAttribute('open', '');
};
HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
  this.removeAttribute('open');
};

const people = (...labels: string[]) => labels.map((label, i) => ({ id: `p${i + 1}`, name: `${label} Test`, label }));
const PRACTICE: ChQueueEvent = { id: 'e1', date: '2026-11-16', missing: 2, title: 'Short game', allDay: false, startLabel: '3:30 PM', awaiting: people('Eli', 'Sam M.') };
const MATCH: ChQueueEvent = { id: 'e2', date: '2026-11-20', missing: 1, title: 'Fall match', allDay: true, startLabel: 'All day', awaiting: [{ id: 'p9', name: 'Jo Test', label: 'Jo' }] };
const queue = (events: ChQueueEvent[], over: Partial<ChCoachQueue> = {}): ChCoachQueue => ({
  joinRequests: 1,
  replies: { missing: events.reduce((n, e) => n + e.missing, 0), events },
  overdueTasks: 0,
  unackedPosts: 0,
  ...over,
});
const open = async (q: ChCoachQueue) => {
  render(<QueueTile who="coach" model={coachQueueTile(q)} fail={false} today="2026-11-16" />);
  await userEvent.click(screen.getByRole('button', { name: /^Waiting on you/ }));
  return within(await screen.findByRole('dialog', { name: 'Waiting on you' }));
};
/** What the Nudge left for Messages, read back by its key. */
const prefill = (a: HTMLElement) => JSON.parse(window.sessionStorage.getItem(Object.keys(window.sessionStorage).find((k) => k.endsWith(new URL(a.getAttribute('href')!, 'http://x').searchParams.get('prefill')!))!)!) as { players: string[]; draft: string };

beforeEach(() => window.sessionStorage.clear());
afterEach(cleanup);

describe('Waiting on you: a Nudge on each event', () => {
  it('names who hasn’t accepted each event, and opens that event', async () => {
    const sheet = await open(queue([PRACTICE, MATCH]));
    const practice = sheet.getByRole('link', { name: /Short game.*Not accepted/ });
    expect(practice.textContent).toContain('Today, 3:30 PM');
    expect(practice.textContent).toContain('Not accepted: Eli and Sam M.');
    expect(practice.getAttribute('href')).toBe('/golf/dashboard/calendar?date=2026-11-16&event=e1');
    const match = sheet.getByRole('link', { name: /Fall match.*Not accepted/ });
    expect(match.textContent).toContain('Not accepted: Jo');
    expect(match.textContent).not.toContain('All day');
    // The other kinds keep their row.
    expect(sheet.getByRole('link', { name: /join request/ })).toBeTruthy();
  });

  it('the Nudge opens Messages with those players and a draft about that event', async () => {
    const sheet = await open(queue([PRACTICE, MATCH]));
    const two = sheet.getByRole('link', { name: 'Nudge 2 players about Short game' });
    expect(prefill(two)).toMatchObject({ players: ['p1', 'p2'] });
    expect(prefill(two).draft).toContain('Short game (today at 3:30 PM)');
    const one = sheet.getByRole('link', { name: 'Nudge Jo about Fall match' });
    expect(prefill(one)).toMatchObject({ players: ['p9'] });
  });

  it('without the names, the one count row stays, as before', async () => {
    const sheet = await open(queue([{ id: 'e1', date: '2026-11-16', missing: 2, title: 'Short game' }]));
    expect(sheet.getByRole('link', { name: /not accepted/ })).toBeTruthy();
    expect(sheet.queryByRole('link', { name: /Nudge/ })).toBeNull();
  });

  it('says three names, then how many more', () => {
    expect(whoWaits(people('Eli'))).toBe('Eli');
    expect(whoWaits(people('Eli', 'Sam', 'Jo'))).toBe('Eli, Sam and Jo');
    expect(whoWaits(people('Eli', 'Sam', 'Jo', 'Max', 'Lee'))).toBe('Eli, Sam, Jo and 2 more');
  });
});
