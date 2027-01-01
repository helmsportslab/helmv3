import { LazyMotion, domAnimation } from 'motion/react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const phone = vi.hoisted(() => ({ on: false }));
vi.mock('next/navigation', () => ({
  usePathname: () => '/golf/dashboard/recruiting',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), prefetch: vi.fn(), back: vi.fn() }),
}));
vi.mock('../../../lib/use-phone', () => ({ useChPhone: () => phone.on }));

import '../../../__tests__/dialog-polyfill';
import { calendarLine } from '../../../data/recruiting-calendar';
import { notedLine, visibleProspects, withNote, type ChProspect, type ChRecruiting } from '../../../data/recruiting-shape';
import { classLines, dayAway, daysSince, noteLog, quietIn, seasonTrack, upNext, visitAhead } from '../../../data/recruiting-widgets';
import { PREVIEW_RECRUITING, PREVIEW_RECRUITING_NEXT, PREVIEW_RECRUITING_NOW } from '../../../preview/fixtures-recruiting';
import { ClubhouseMarker } from '../../../shell/context';
import { PhoneChromeProvider } from '../../../shell/phone-chrome';
import { ToastProvider } from '../../../ui/Toast';
import { RecruitingView } from '../RecruitingView';
import type { ChRecruitingWrites } from '../writes';

const now = new Date(PREVIEW_RECRUITING_NOW);
const list = PREVIEW_RECRUITING_NEXT.prospects;
const writes = { create: vi.fn(), update: vi.fn(), remove: vi.fn(), nextStepWrites: true, documents: { list: () => Promise.resolve({ success: true, data: [] }), upload: vi.fn() } };
const page = (data: ChRecruiting = PREVIEW_RECRUITING_NEXT) =>
  render(
    <LazyMotion features={domAnimation}>
      <ToastProvider>
        <PhoneChromeProvider>
          {/* eslint-disable-next-line jsx-a11y/aria-role -- role is a component prop, not an ARIA role */}
          <ClubhouseMarker role="coach">
            <RecruitingView data={data} writes={writes as unknown as ChRecruitingWrites} initial={{}} />
          </ClubhouseMarker>
        </PhoneChromeProvider>
      </ToastProvider>
    </LazyMotion>,
  );
const card = (name: string) => within(screen.getByRole('region', { name }));
const rows = () => within(screen.getByRole('table')).getAllByRole('rowheader').map((r) => r.querySelector('b')!.textContent);

beforeEach(() => {
  phone.on = false;
  localStorage.clear();
  sessionStorage.clear();
  Element.prototype.scrollIntoView = vi.fn();
});

describe('Recruiting · what the cards say', () => {
  it('up next: overdue, the soonest, no day, then serious prospects with nothing planned; a committed one’s old step is over', () => {
    expect(upNext(list, now, 'UTC').map((x) => `${x.p.firstName} ${x.kind}`)).toEqual(['Jack dated', 'Mason dated', 'Caleb dated', 'Owen undated', 'Maya unplanned', 'Hannah unplanned']);
    expect(upNext(list, now, 'UTC')[0]).toMatchObject({ late: true, days: -3 });
  });

  it('a distance in words', () => {
    expect([-1, -3, 0, 1, 5, 33, 100].map(dayAway)).toEqual(['1 day overdue', '3 days overdue', 'Today', 'Tomorrow', 'In 5 days', 'In 5 weeks', 'In 3 months']);
  });

  it('classes: every year with a prospect, and a year players leave with nobody coming; a class already gone is left out', () => {
    const { lines, unknown } = classLines([...list, { ...list[0]!, id: 'x', classYear: null }], { 2026: 4, 2027: 3, 2030: 2 }, now, 'UTC');
    expect(lines.map((l) => [l.year, l.total, l.committed, l.leaving])).toEqual([
      [2027, 3, 1, 3],
      [2028, 3, 0, 0],
      [2029, 2, 0, 0],
      [2030, 0, 0, 2],
    ]);
    expect(lines[0]!.stages).toEqual(['committed', 'offered', 'watched']);
    expect(unknown).toBe(1);
    // The roster could not be read: nothing is said of it, never "0 graduating".
    expect(classLines(list, undefined, now, 'UTC').lines.every((l) => l.leaving === null)).toBe(true);
  });

  it('a class already gone comes after the ones still to play for, so it never takes their place on the card', () => {
    const gone = [2024, 2025, 2026].map((classYear) => ({ ...list[0]!, id: `g${classYear}`, classYear, stage: 'committed' as const }));
    expect(classLines([...gone, ...list], undefined, new Date('2027-01-05T12:00:00Z'), 'UTC').lines.map((l) => l.year)).toEqual([2027, 2028, 2029, 2024, 2025, 2026]);
  });

  it('a committed prospect’s finished step sorts below every step still owed', () => {
    const order = (today?: string) => visibleProspects(list, { stage: null, query: '', sort: 'next', today }).map((p) => p.firstName);
    expect(order('2026-09-25')[0]).toBe('Jack');
    expect(order('2026-09-20')[0]).toBe('Lila');
  });

  it('days on the list are calendar days, not blocks of 24 hours', () => {
    expect(daysSince('2026-12-31T23:00:00Z', new Date('2027-01-01T09:00:00Z'), 'UTC')).toBe(1);
    expect(daysSince('2027-01-01T01:00:00Z', new Date('2027-01-01T09:00:00Z'), 'UTC')).toBe(0);
  });

  it('quiet counts nobody who has committed', () => {
    const old = (stage: ChProspect['stage']): ChProspect => ({ ...list[0]!, stage, updatedAt: '2026-08-01T00:00:00.000Z' });
    expect(quietIn([old('offered'), old('committed')], 'offered', now)).toBe(1);
    expect(quietIn([old('committed')], 'committed', now)).toBe(0);
  });

  it('the season track agrees with the calendar line, and is not drawn where no periods are set or the season is over', () => {
    const t = seasonTrack('ncaa-d1', 'mens', now, 'UTC')!;
    expect(t.coming[0]).toEqual({ kind: 'dead', from: '2026-11-09', days: 45 });
    expect(t.parts.at(-1)!.from + t.parts.at(-1)!.width).toBeCloseTo(100);
    expect(calendarLine('ncaa-d1', 'mens', now, 'UTC')!.kind).toBe('contact');
    expect(seasonTrack('ncaa-d3', 'mens', now, 'UTC')).toBeNull();
    expect(seasonTrack('ncaa-d1', null, now, 'UTC')).toBeNull();
    expect(seasonTrack('ncaa-d1', 'mens', new Date('2027-08-02T12:00:00Z'), 'UTC')).toBeNull();
  });

  it('the next visit says which period its day is in, and a dead one is told', () => {
    const on = (day: string) => visitAhead(list.map((p) => (p.id === 'p-mason' ? { ...p, nextStepDate: day } : p)), 'ncaa-d1', 'mens', now, 'UTC');
    expect(on('2026-09-30')).toMatchObject({ label: 'Official visit', period: 'contact', p: { id: 'p-mason' } });
    expect(on('2026-11-10')).toMatchObject({ period: 'dead' });
    // Past, outside the season, or no periods to speak of: nothing is said.
    expect(on('2026-09-01')).toBeNull();
    expect(on('2027-09-01')).toBeNull();
    expect(visitAhead(list, 'ncaa-d3', 'mens', now, 'UTC')).toBeNull();
    expect(visitAhead(list, 'ncaa-d1', null, now, 'UTC')).toBeNull();
  });

  it('the log takes apart what the page writes, and puts undated words in nobody’s name', () => {
    const notes = withNote(withNote('Saw him in July.', notedLine('Called: spoke to his dad.\n\nWants a visit.', 'Sam Reed', now, 'UTC')), notedLine('Emailed.', null, now, 'UTC'));
    expect(noteLog(notes)).toEqual([
      { day: 'Sep 25, 2026', by: null, text: 'Emailed.' },
      { day: 'Sep 25, 2026', by: 'Sam Reed', text: 'Called: spoke to his dad.' },
      { day: null, by: null, text: 'Wants a visit.' },
      { day: null, by: null, text: 'Saw him in July.' },
    ]);
  });
});

describe('Recruiting · where the cards go', () => {
  it('a step opens its prospect; nothing planned opens their next step to fill in', async () => {
    const user = userEvent.setup();
    page({ ...PREVIEW_RECRUITING_NEXT, prospects: list.filter((p) => ['p-jack', 'p-maya', 'p-mason'].includes(p.id)) });
    await user.click(card('Up next').getByRole('button', { name: /Jack Whitfield/ }));
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('complementary', { name: 'Jack Whitfield' })));
    await user.click(card('Up next').getByRole('button', { name: /Maya Castillo/ }));
    const form = await screen.findByRole('dialog');
    await waitFor(() => expect(document.activeElement).toBe(within(form).getByRole('combobox', { name: /Next step/ })));
  });

  it('the visit on the periods card opens its prospect', async () => {
    const user = userEvent.setup();
    page();
    await user.click(card('Contact periods').getByRole('button', { name: /Official visit Sep.30 Mason Reilly, in the contact period/ }));
    expect(screen.getByRole('complementary', { name: 'Mason Reilly' })).toBeTruthy();
  });

  it('a prospect with nothing to say yet has no plate of empty facts', () => {
    const p = { ...list[0]!, nextStepDate: null, nextStepLabel: null, notes: null, createdAt: PREVIEW_RECRUITING_NOW, updatedAt: PREVIEW_RECRUITING_NOW };
    page({ ...PREVIEW_RECRUITING_NEXT, prospects: [p] });
    expect(document.querySelector('.ch-rec-gl')).toBeNull();
  });

  it('See all puts the whole list in the order things are owed', async () => {
    const user = userEvent.setup();
    page();
    await user.click(card('Up next').getByRole('button', { name: 'See all 6' }));
    expect(rows()).toHaveLength(8);
    expect(screen.getByRole('radio', { name: 'Next step due' }).getAttribute('aria-checked')).toBe('true');
  });

  it('a class narrows the list, says so, and lets go', async () => {
    const user = userEvent.setup();
    page();
    const row = card('Classes').getByRole('button', { name: /^2029/ });
    await user.click(row);
    expect(rows()).toEqual(['Owen Park', 'Ben Adler']);
    expect(row.getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Show every class' }));
    expect(rows()).toHaveLength(8);
    // A year with nobody in it has nothing to show, so it isn't a button.
    expect(card('Classes').queryByRole('button', { name: /^2030/ })).toBeNull();
  });

  it('a class and a stage with nobody in both give one way back to everyone', async () => {
    const user = userEvent.setup();
    page();
    await user.click(card('Classes').getByRole('button', { name: /^2029/ }));
    await user.click(screen.getByRole('button', { name: /^Committed/ }));
    expect(screen.getByText('No prospects in Committed in the class of 2029')).toBeTruthy();
    await user.click(screen.getByRole('button', { name: 'Show everyone' }));
    expect(rows()).toHaveLength(8);
  });

  it('on the phone a class narrows the list too, and a step opens the prospect’s page', async () => {
    phone.on = true;
    const user = userEvent.setup();
    page();
    await user.click(card('Classes').getByRole('button', { name: /^2029/ }));
    expect(within(screen.getByRole('list', { name: 'Prospects' })).getAllByRole('button')).toHaveLength(2);
    await user.click(card('Up next').getByRole('button', { name: /Mason Reilly/ }));
    expect(await screen.findByRole('dialog', { name: 'Mason Reilly' }).catch(() => screen.getByRole('heading', { name: 'Mason Reilly' }))).toBeTruthy();
  });

  it('a committed prospect keeps the day of a finished step: never "None set", never overdue', async () => {
    const user = userEvent.setup();
    page();
    await user.click(within(screen.getByRole('table')).getByRole('button', { name: /^Lila Brennan/ }));
    const facts = screen.getByRole('complementary', { name: 'Lila Brennan' }).querySelector('.ch-rec-gl')!;
    expect(facts.textContent).toContain('Next stepSep 20');
    expect(facts.querySelector('.is-late')).toBeNull();
  });

  it('with no next-step columns there is no Up next card, and the page still draws', () => {
    page(PREVIEW_RECRUITING);
    expect(screen.queryByRole('region', { name: 'Up next' })).toBeNull();
    expect(screen.getByRole('region', { name: 'Classes' })).toBeTruthy();
  });
});
