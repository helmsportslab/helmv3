import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';

vi.mock('../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn(), chTagSession: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }), usePathname: () => '/golf/dashboard/coachhelm' }));
vi.mock('../lib/use-phone', () => ({ useChPhone: () => false, CH_PHONE_QUERY: '(max-width: 820px), (max-height: 500px) and (pointer: coarse)' }));

import { PREVIEW_MONDAY_BRIEF, PREVIEW_MONDAY_BRIEF_EMPTY } from '../preview/fixtures-coachhelm-brief';
import { MondayBrief } from '../screens/coachhelm/views/MondayBrief';

const counts = () => [...document.querySelectorAll('[data-ch-code="CH-13939"] > div')].map((d) => `${d.querySelector('dt')!.textContent} ${d.querySelector('dd')!.textContent}`);

describe('Monday brief (chs-28)', () => {
  it('the rounds by day add up to the week’s rounds, and each row’s figure, certainty and the pattern’s players are the brief’s own', () => {
    const d = PREVIEW_MONDAY_BRIEF;
    expect(d.days.map((x) => x.short)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    expect(d.days.reduce((n, x) => n + x.rounds, 0)).toBe(d.rounds);
    expect(d.team).toContain(`${d.rounds} countable rounds last week`);
    expect(d.rows[0]!).toMatchObject({ kind: 'team_pattern', level: null, amount: null });
    expect(d.rows[0]!.members).toHaveLength(5);
    expect(d.rows.slice(1).map((r) => r.level)).toEqual([3, 2, 1, 1]);
    for (const r of d.rows.slice(1)) expect(r.strokes).toContain(r.amount);
    // The largest fills its bar; the rest are measured against it.
    expect(Math.max(...d.rows.map((r) => r.pct))).toBe(100);
  });

  it('CH-13933 CH-13934 the preview fixture runs the real computation: the pattern first, then one read per player at Likely or above', () => {
    const d = PREVIEW_MONDAY_BRIEF;
    expect(d.rows.map((r) => [r.who, r.title, r.tag])).toEqual([
      ['Team pattern', 'Wedges 50–125 yd · finishing short', '5 of 6 players with enough rounds'],
      ['Priya Shah', 'Three-putts', 'Seen repeatedly'],
      ['Maya Chen', 'Tee shots with driver: penalties', 'Observed'],
      ['Theo Marchetti', 'Bogey after a missed green', 'Likely'],
      ['Jonah Okafor', 'Downhill putts, 4–6 ft', 'Likely'],
    ]);
    // The count is the rows that say so (CH-C24).
    expect(d.rows.filter((r) => r.behind)).toHaveLength(1);
    expect(d.rows[1]!.strokes).toBe('0.8 strokes a round');
    expect(d.rows[3]!.behind).toBe('Its newest round is not in it yet');
    expect(d.counts).toBe('2 new · 1 cleared · 0 contradicted · 1 out of date');
    expect(d.cleared).toEqual(['Noah Brandt · 4–6 ft putts']);
    expect(d.team).toBe('9 players · 6 with enough rounds · 14 countable rounds last week');
  });

  it('CH-13932 CH-13939 draws the team pattern as the lead and a row per player, each one target, and the counts line', () => {
    render(<MondayBrief load={{ status: 'ready', data: PREVIEW_MONDAY_BRIEF }} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Monday brief' })).toBeTruthy();
    // The team pattern is the week's lead panel, with its practice block and one way in.
    const lead = document.querySelector<HTMLElement>('.ch-hmb-lead')!;
    expect(within(lead).getByRole('heading', { level: 3, name: 'Wedges 50–125 yd · finishing short' })).toBeTruthy();
    expect(lead.textContent).toContain('Practice block');
    expect(within(lead).getAllByRole('link')).toHaveLength(1);
    expect(within(lead).getByRole('link', { name: 'Open the pattern' }).getAttribute('href')).toBe('/golf/dashboard/coachhelm');
    // Each player is one row and the row is the one target: no key inside it.
    const rows = screen.getAllByRole('listitem').filter((li) => li.className.includes('ch-hmb-row'));
    expect(rows).toHaveLength(4);
    for (const r of rows) {
      expect(within(r).getAllByRole('link')).toHaveLength(1);
      expect(within(r).queryByRole('button')).toBeNull();
    }
    expect(within(rows[0]!).getByRole('link').textContent).toContain('Priya Shah');
    expect(within(rows[0]!).getByRole('link').getAttribute('href')).toBe('/golf/dashboard/coachhelm?view=read&player=pv-priya&insight=pv-r1&from=monday-brief');
    // The counts are four figures, each under its own word, in the data's own order.
    expect(counts()).toEqual(['New 2', 'Cleared 1', 'Contradicted 0', 'Out of date 1']);
    expect(document.body.textContent).not.toMatch(/\d%/);
  });

  it('each figure says what it is measured against, and a week with no pattern leads with the player who has the most at stake', () => {
    const d = PREVIEW_MONDAY_BRIEF;
    const { unmount } = render(<MondayBrief load={{ status: 'ready', data: d }} />);
    expect(screen.getByRole('link', { name: /Three-putts.*0\.8 strokes a round against teammates/ })).toBeTruthy();
    expect(screen.getByRole('link', { name: /penalties.*0\.7 strokes a round against the Tour/ })).toBeTruthy();
    expect(screen.queryByText(/Start with/)).toBeNull();
    unmount();
    const rows = d.rows.filter((r) => r.kind === 'read');
    render(<MondayBrief load={{ status: 'ready', data: { ...d, rows } }} />);
    expect(screen.getByText(`Start with ${rows[0]!.who}`)).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Open the read' }).getAttribute('href')).toBe(rows[0]!.href);
    expect(screen.getByText(/No team pattern this week/)).toBeTruthy();
  });

  it('CH-13935 empty: says nothing reached Likely and still prints the counts', () => {
    render(<MondayBrief load={{ status: 'ready', data: PREVIEW_MONDAY_BRIEF_EMPTY }} />);
    expect(screen.getByText('Nothing to raise this week')).toBeTruthy();
    expect(counts()).toEqual(['New 0', 'Cleared 0', 'Contradicted 0', 'Out of date 0']);
  });

  it('CH-13937 CH-13936 failed and off are their own pages, never an empty brief', () => {
    const { unmount } = render(<MondayBrief load={{ status: 'failed' }} />);
    expect(screen.getByText('The Monday brief didn’t load')).toBeTruthy();
    unmount();
    render(<MondayBrief load={{ status: 'off', reason: null }} />);
    expect(screen.getByText('CoachHelm is off for your team')).toBeTruthy();
  });
});
