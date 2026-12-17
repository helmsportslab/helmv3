import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * RD-001, the call sheet's header: the row words (pure), the editable title, and the four rows that each open their own place.
 */

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn(), hapticScrub: vi.fn() }));
vi.mock('../../../../lib/use-phone', () => ({ useChPhone: () => true }));
vi.mock('../../../../lib/track', () => ({ chReport: vi.fn(), chTrail: vi.fn() }));
vi.mock('@/hooks/golf/use-appearance-preferences', () => ({ useAppearancePreferences: () => ({ showAnimations: true, updatePreferences: vi.fn() }) }));

import { SessionHeader, headerWords, noGroupNote, statusLine, whenWords, TITLE_RULE, type HeaderInput, type SessionHeaderProps } from '../SessionHeader';

afterEach(cleanup);

const NB = '\u00a0';
const ZONE = 'America/New_York';
// 2:00 PM to 5:00 PM on Thursday 5 Nov 2026 in New York (EST, UTC-5).
const START = '2026-11-05T19:00:00Z';
const END = '2026-11-05T22:00:00Z';
const input = (over: Partial<HeaderInput> = {}): HeaderInput => ({ dayWord: 'Thursday', start: START, end: END, zone: ZONE, place: 'Lakeside Golf Club', focus: 'Putts inside 6 feet', players: 11, groups: 3, ...over });

describe('whenWords', () => {
  it('reads the day, then the range with one AM or PM, in the practice’s own zone', () => {
    expect(whenWords('Thursday', START, END, ZONE)).toBe(`Thursday${NB}· 2:00–5:00${NB}PM`);
  });
  it('shows the start alone when the calendar gives no end', () => {
    expect(whenWords('Thursday', START, null, ZONE)).toBe(`Thursday${NB}· 2:00${NB}PM`);
  });
  it('keeps both AM or PM when the practice crosses noon', () => {
    expect(whenWords('Saturday', '2026-11-07T16:00:00Z', '2026-11-07T18:00:00Z', ZONE)).toBe(`Saturday${NB}· 11:00${NB}AM–1:00${NB}PM`);
  });
  it('follows the zone, not the machine', () => {
    expect(whenWords('Thursday', START, END, 'America/Los_Angeles')).toBe(`Thursday${NB}· 11:00${NB}AM–2:00${NB}PM`);
  });
  it('holds a no-break space before the middle dot and before AM or PM, so neither starts a line', () => {
    const words = whenWords('Thursday', START, END, ZONE);
    expect(words).toContain(`${NB}·`);
    expect(words).toContain(`${NB}PM`);
    expect(words).not.toMatch(/ [AP]M/);
  });
});

describe('headerWords', () => {
  it('says each row in the spec’s words', () => {
    expect(headerWords(input())).toEqual({
      when: { text: `Thursday${NB}· 2:00–5:00${NB}PM`, empty: false },
      place: { text: 'Lakeside Golf Club', empty: false },
      focus: { text: 'Putts inside 6 feet', empty: false },
      who: { text: `11${NB}players${NB}· 3${NB}groups`, empty: false },
    });
  });
  it('invites the coach to add what is empty, and treats blanks as empty', () => {
    const w = headerWords(input({ place: '   ', focus: '', players: 0, groups: 0 }));
    expect(w.place).toEqual({ text: 'Add a place', empty: true });
    expect(w.focus).toEqual({ text: 'Add a focus for the day', empty: true });
    expect(w.who).toEqual({ text: 'Add players', empty: true });
    expect(w.when.empty).toBe(false);
  });
  it('drops the groups part when there are no groups, and counts one player as one', () => {
    expect(headerWords(input({ groups: 0 })).who.text).toBe(`11${NB}players`);
    expect(headerWords(input({ players: 1, groups: 1 })).who.text).toBe(`1${NB}player${NB}· 1${NB}group`);
  });
  it('never shortens long text: the row wraps instead', () => {
    const long = 'Lakeside Golf Club, North Course short game and practice facility with the pitching green behind the clubhouse';
    expect(headerWords(input({ place: long })).place.text).toBe(long);
  });
});

describe('statusLine and noGroupNote', () => {
  it('reads Draft, Published, or Draft with its send time', () => {
    expect(statusLine('draft')).toBe('Draft');
    expect(statusLine('published')).toBe('Published');
    expect(statusLine('draft', null)).toBe('Draft');
    expect(statusLine('draft', 'Fri 9 AM')).toBe(`Draft${NB}· Publishes Fri 9 AM`);
  });
  it('takes the first player’s own message and counts the rest', () => {
    const p = (message: string) => ({ code: 'CH-17105', message });
    expect(noGroupNote(undefined)).toBeNull();
    expect(noGroupNote([{ code: 'CH-17106', message: 'x' }])).toBeNull();
    expect(noGroupNote([p('Eli isn’t in a group.')])).toEqual({ message: 'Eli isn’t in a group.', more: 0 });
    expect(noGroupNote([p('Eli isn’t in a group.'), p('Ava isn’t in a group.'), p('Jade isn’t in a group.')])).toEqual({ message: 'Eli isn’t in a group.', more: 2 });
  });
});

const draw = (over: Partial<SessionHeaderProps> = {}) => render(<SessionHeader variant="phone" title="Thursday practice" onTitle={vi.fn()} status="Draft" onOpen={vi.fn()} {...input()} {...over} />);

describe('the header on the page', () => {
  it('draws the title as the heading, the status line, and the four rows with their names', () => {
    draw({ titleId: 'ch-prb-title' });
    const h = screen.getByRole('heading', { level: 1, name: 'Thursday practice' });
    expect(h).toHaveAttribute('id', 'ch-prb-title');
    expect(screen.getByText('Draft')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Day and time: Thursday · 2:00–5:00 PM' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Place: Lakeside Golf Club' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Focus: Putts inside 6 feet' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Who’s coming: 11 players · 3 groups' })).toBeInTheDocument();
  });

  it('each row reports itself to onOpen', () => {
    const onOpen = vi.fn();
    draw({ onOpen });
    for (const [name, row] of [[/^Day and time/, 'when'], [/^Place/, 'place'], [/^Focus/, 'focus'], [/^Who/, 'who']] as const) {
      fireEvent.click(screen.getByRole('button', { name }));
      expect(onOpen).toHaveBeenLastCalledWith(row);
    }
    expect(onOpen).toHaveBeenCalledTimes(4);
  });

  it('an empty row says what to add and is marked, and the desk lays the rows in two columns', () => {
    draw({ variant: 'desk', focus: '', place: '' });
    expect(screen.getByRole('button', { name: 'Focus: Add a focus for the day' })).toHaveAttribute('data-empty');
    expect(screen.getByRole('button', { name: 'Place: Add a place' })).toHaveAttribute('data-empty');
    expect(document.querySelector('.ch-prb-hd-root')).toHaveClass('is-desk');
  });

  it('shows long text in full, and a long title wraps (it is words in a heading, not a truncated field)', () => {
    const title = 'Thursday practice before the Hargrove Invitational qualifier at Pinehurst No. 2';
    const place = 'Lakeside Golf Club, North Course short game and practice facility';
    draw({ title, place });
    expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.getByText(place)).toBeInTheDocument();
  });

  it('puts the player-in-no-group warning under Who’s coming, with the rest counted', () => {
    draw({ noGroup: { message: 'Eli isn’t in a group.', more: 2 } });
    const who = screen.getByRole('button', { name: /^Who’s coming/ });
    expect(within(who).getByText(/Eli isn’t in a group\. And 2 more\./)).toBeInTheDocument();
    expect(who).toHaveAccessibleDescription(/Eli isn’t in a group/);
    expect(who.querySelector('.lucide-triangle-alert')).not.toBeNull();
    expect(within(screen.getByRole('button', { name: /^Place/ })).queryByText(/group/)).toBeNull();
  });

  it('shows no warning line without one', () => {
    draw();
    expect(document.querySelector('.ch-prb-hd-warn')).toBeNull();
  });
});

describe('the editable title', () => {
  const open = (over: Partial<SessionHeaderProps> = {}) => {
    const onTitle = vi.fn();
    draw({ onTitle, ...over });
    fireEvent.click(screen.getByRole('button', { name: 'Thursday practice' }));
    return { onTitle, field: screen.getByRole('textbox', { name: 'Plan title' }) as HTMLInputElement };
  };

  it('a tap turns it into a field of up to 80 characters holding the name, with the plan-title class', () => {
    const { field } = open();
    expect(field.value).toBe('Thursday practice');
    expect(field.maxLength).toBe(80);
    expect(field).toHaveClass('ch-prb-title');
    expect(field).toHaveFocus();
  });

  it('Return keeps the trimmed name and goes back to words with focus on them', () => {
    const { field, onTitle } = open();
    fireEvent.change(field, { target: { value: '  Short game day  ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onTitle).toHaveBeenCalledTimes(1);
    expect(onTitle).toHaveBeenCalledWith('Short game day');
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('button', { name: 'Thursday practice' })).toHaveFocus();
  });

  it('leaving the field keeps the name, once', () => {
    const { field, onTitle } = open();
    fireEvent.change(field, { target: { value: 'Putting day' } });
    fireEvent.blur(field);
    expect(onTitle).toHaveBeenCalledTimes(1);
    expect(onTitle).toHaveBeenCalledWith('Putting day');
  });

  it('an unchanged name is not a change', () => {
    const { field, onTitle } = open();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onTitle).not.toHaveBeenCalled();
  });

  it('an empty name reverts and says the rule, and the next edit clears the line', () => {
    const { field, onTitle } = open();
    fireEvent.change(field, { target: { value: '   ' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onTitle).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Thursday practice' })).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent(TITLE_RULE);
    expect(TITLE_RULE).toBe('Name the plan in 1 to 80 characters.');
    fireEvent.click(screen.getByRole('button', { name: 'Thursday practice' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('Escape drops the edit', () => {
    const { field, onTitle } = open();
    fireEvent.change(field, { target: { value: 'Something else' } });
    fireEvent.keyDown(field, { key: 'Escape' });
    expect(onTitle).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Thursday practice' })).toBeInTheDocument();
  });

  it('the desk edits the same way', () => {
    const { field, onTitle } = open({ variant: 'desk' });
    fireEvent.change(field, { target: { value: 'Desk name' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onTitle).toHaveBeenCalledWith('Desk name');
  });
});
