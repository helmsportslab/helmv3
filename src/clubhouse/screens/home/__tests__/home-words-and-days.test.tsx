import { renderToString } from 'react-dom/server';
import { LazyMotion, domAnimation } from 'motion/react';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }) }));
// The writes are Team Hub's server actions; nothing here presses them, so the action modules never load.
vi.mock('@/app/golf/actions/calendar-events', () => ({ respondToEvent: vi.fn() }));
vi.mock('@/app/golf/actions/communication', () => ({ acknowledgeAnnouncement: vi.fn() }));

import type { ChHomeEvent } from '../../../data/home';
import { joinedLately, type ChAskItem, type ChPlayerAsks, type ChPlayerHome } from '../../../data/player-home';
import { PREVIEW_HOME_NOW } from '../../../preview/fixtures';
import { PREVIEW_PLAYER_HOME, PREVIEW_PLAYER_HOME_EMPTY } from '../../../preview/fixtures-player-home';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import './../../../__tests__/dialog-polyfill';
import { Countdown } from '../Countdown';
import { visitSeen } from '../DayCard';
import { HomeSkeleton } from '../HomeSkeleton';
import { PlayerHome } from '../PlayerHome';
import { QueueTile } from '../QueueTile';
import { WeekTile } from '../WeekTile';
import { askNote, firstAsk, keepInView } from '../asks-parts';
import { coachQueueTile, playerAsksTile, weekAhead } from '../board-model';
import { upNextCoins } from '../UpNext';

afterEach(cleanup);
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

const show = (node: React.ReactNode) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          <div className="ch-root" data-ui="clubhouse">
            {node}
          </div>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
const tile = (name: string) => document.querySelector<HTMLElement>(`[data-tile="${name}"]`)!;

const ev = (id: string): ChAskItem => ({ kind: 'event', id, title: `Event ${id}`, when: 'Fri · 8:42 AM' }) as ChAskItem;
const ack = (id: string): ChAskItem => ({ kind: 'ack', id, title: `Post ${id}` }) as ChAskItem;
const task = (id: string, due: string): ChAskItem => ({ kind: 'task', id, title: `Task ${id}`, due }) as ChAskItem;

describe('From your coach names the ask to answer first', () => {
  const today = '2026-10-14';

  it('an overdue task leads, then the soonest event, the soonest task due and the newest post', () => {
    expect(firstAsk([ev('a'), ack('c'), task('late', '2026-10-10')], today)).toMatchObject({ id: 'late' });
    expect(firstAsk([ack('c'), task('d', '2026-10-20'), ev('a')], today)).toMatchObject({ id: 'a' });
    expect(firstAsk([ack('c'), task('d', '2026-10-20')], today)).toMatchObject({ id: 'd' });
    expect(firstAsk([ack('c')], today)).toMatchObject({ id: 'c' });
    expect(firstAsk([], today)).toBeNull();
    // Without the team's day no task is called overdue.
    expect(firstAsk([ev('a'), task('late', '2026-10-10')], null)).toMatchObject({ id: 'a' });
  });

  it('the ask the card names is always in the list it opens, however many come before it', () => {
    const all = [ev('a'), ev('b'), ack('c'), ack('d'), task('late', '2026-10-10')];
    expect(keepInView(all, firstAsk(all, today), 3).map((x) => x.id)).toEqual(['late', 'a', 'b', 'c', 'd']);
    // One that is drawn anyway keeps its place.
    const few = [ev('a'), ack('c'), task('late', '2026-10-10')];
    expect(keepInView(few, firstAsk(few, today), 3)).toEqual(few);
    expect(keepInView(all, null, 3)).toEqual(all);
  });

  it('the note says what it wants and by when', () => {
    expect(askNote(ev('a'), today)).toBe('To accept · Fri · 8:42 AM');
    expect(askNote(task('d', '2026-10-20'), today)).toBe('Task · due Tue, Oct 20');
    expect(askNote(ack('c'), today)).toBe('To acknowledge');
  });

  it('the card leads with it, then the others, and says how many more there are; a lone ask has no "more"', () => {
    const asks: ChPlayerAsks = { rsvps: 1, acks: 1, tasksDue: 1, items: [ev('a'), ack('c')], first: task('late', '2026-10-10') };
    show(<QueueTile who="player" model={playerAsksTile(asks, false, today)} fail={false} asks={asks} today={today} />);
    expect([...tile('queue').querySelectorAll('.ch-h-q__b')].map((x) => x.textContent)).toEqual(['Task lateTask · overdue since Sat, Oct 10', expect.stringMatching(/^Event a/), 'Post cTo acknowledge']);
    expect(tile('queue').textContent).not.toContain('more');
    cleanup();
    const one: ChPlayerAsks = { rsvps: 0, acks: 1, tasksDue: 0, items: [ack('c')] };
    show(<QueueTile who="player" model={playerAsksTile(one, false, today)} fail={false} asks={one} today={today} />);
    expect([...tile('queue').querySelectorAll('.ch-h-q__b > *')].map((x) => x.textContent)).toEqual(['Post c', 'To acknowledge']);
    expect(tile('queue').textContent).not.toContain('more');
  });
});

describe('Up next’s faces', () => {
  const invited = (names: string[], extra: Partial<ChHomeEvent> = {}) => ({ ...PREVIEW_PLAYER_HOME.next!, invitees: names, inviteeIds: names.map((_, i) => `p${i}`), awaitingIds: [], ...extra }) as ChHomeEvent;

  it('21 invited are six faces and how many more', () => {
    const c = upNextCoins(invited(Array.from({ length: 21 }, (_, i) => `Player ${i}`)));
    expect(c.faces).toHaveLength(6);
    expect(c.more).toBe(15);
    expect(upNextCoins(invited(['Ada', 'Bo'])).more).toBe(0);
  });

  it('two players with one name are two faces', () => {
    const c = upNextCoins(invited(['Sam Lee', 'Sam Lee']));
    expect(c.faces).toHaveLength(2);
    expect(new Set(c.faces.map((f) => f.key)).size).toBe(2);
  });
});

describe('The week card', () => {
  it('the player’s desk names each day’s events; the phone lists what is ahead, without the one Up next carries', () => {
    const { days } = PREVIEW_PLAYER_HOME.week;
    show(<PlayerHome data={PREVIEW_PLAYER_HOME} now={PREVIEW_HOME_NOW} />);
    const cols = [...tile('week').querySelectorAll('.ch-h-wk > li')];
    days.forEach((d, i) => {
      for (const e of (d.events ?? []).slice(0, 3)) expect(cols[i]!.textContent).toContain(e.title);
    });
    cleanup();
    const ahead = weekAhead(days, new Date(PREVIEW_HOME_NOW), PREVIEW_PLAYER_HOME.next!.id);
    show(<WeekTile days={days} note={null} now={new Date(PREVIEW_HOME_NOW)} skip={PREVIEW_PLAYER_HOME.next!.id} fail={false} who="player" />);
    const list = [...tile('week').querySelectorAll('.ch-h-wkl__title')].map((x) => x.textContent);
    expect(list).toEqual(ahead.slice(0, 3).map((r) => r.title));
    expect(ahead.some((r) => r.id === PREVIEW_PLAYER_HOME.next!.id)).toBe(false);
  });

  it('days whose events’ names aren’t known keep the one line for the next notable event', () => {
    const days = PREVIEW_PLAYER_HOME.week.days.map(({ events: _, ...d }) => d);
    show(<WeekTile days={days} note={{ weekday: 'Fri', title: 'Fall Invitational' }} fail={false} who="player" />);
    expect(tile('week').querySelector('.ch-h-wk__line')!.textContent).toContain('Fall Invitational');
    expect(tile('week').querySelector('.ch-h-wkl')).toBeNull();
  });
});

describe('Welcome to the team', () => {
  const hello = (data: ChPlayerHome) => {
    show(<PlayerHome data={data} now={PREVIEW_HOME_NOW} />);
    return screen.getByRole('heading', { level: 1 }).textContent;
  };

  it('is for the first week on the team: a longtime player’s empty page greets them by the day', () => {
    expect(hello(PREVIEW_PLAYER_HOME_EMPTY)).toContain('Welcome to the team');
    cleanup();
    const { newHere: _new, ...longtime } = PREVIEW_PLAYER_HOME_EMPTY;
    expect(hello(longtime)).toBe('Good afternoon, Theo');
  });

  it('new is seven days from joining; an unknown date is not new', () => {
    const now = new Date('2026-10-14T16:00:00Z');
    expect(joinedLately('2026-10-08T16:00:00Z', now)).toBe(true);
    expect(joinedLately('2026-08-15T16:00:00Z', now)).toBe(false);
    expect(joinedLately(null, now)).toBe(false);
    expect(joinedLately('not a date', now)).toBe(false);
  });
});

describe('First drawing and return visits', () => {
  it('the countdown’s figure is in the server’s own drawing, not a dash', () => {
    const at = Date.parse('2026-10-14T12:00:00Z');
    const html = renderToString(<Countdown to="2026-10-14T14:17:30Z" serverNow={at} />);
    expect(html).toContain('2 hours and 17 minutes');
    expect(html).not.toContain('—');
    expect(renderToString(<Countdown to="2026-10-14T14:17:30Z" />)).toContain('—');
  });

  it('one visit keeps the last look it began with; half an hour away is a new visit', () => {
    const look = (id: string) => localStorage.setItem('ch.home.seen.v1', JSON.stringify({ rounds: [id], event: null, changes: [] }));
    const t0 = Date.parse('2026-10-14T12:00:00Z');
    look('r1');
    expect(visitSeen(t0)?.rounds).toEqual(['r1']);
    look('r2');
    expect(visitSeen(t0 + 5 * 60_000)?.rounds).toEqual(['r1']);
    // Each opening counts from the last one.
    expect(visitSeen(t0 + 30 * 60_000)?.rounds).toEqual(['r1']);
    expect(visitSeen(t0 + 61 * 60_000)?.rounds).toEqual(['r2']);
  });

  it('the outline names no card as a coach’s or a player’s before it knows which it is for', () => {
    show(<HomeSkeleton />);
    for (const words of ['Team scoring', 'Recent rounds', 'Waiting on you', 'Scoring', 'Your rounds', 'From your coach']) expect(document.body.textContent).not.toContain(words);
  });

  it('an empty Waiting on you says what lands there for a coach', () => {
    show(<QueueTile who="coach" model={coachQueueTile(null)} fail={false} />);
    expect(tile('queue').textContent).toContain('overdue tasks');
  });
});
