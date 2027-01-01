import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import '../../../../__tests__/dialog-polyfill';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import { haptic } from '../../../../lib/haptics';
import { ASK_PULSE_FINDINGS, PREVIEW_ASK_DATA, PREVIEW_ASK_DIGEST, PREVIEW_ASK_NOROUNDS } from '../../../../preview/fixtures-ask';
import type { ChAskData } from '../../../../data/coachhelm-chat-shape';
import { AskQuestions } from '../AskQuestions';
import { AskHomeA } from '../HomeA';

afterEach(cleanup);

const pulse = PREVIEW_ASK_DATA.pulse!;
const home = (data: ChAskData, more: Partial<Parameters<typeof AskHomeA>[0]> = {}) => {
  const onAsk = vi.fn();
  const { container } = render(<AskHomeA data={data} onAsk={onAsk} {...more} />);
  return { container, onAsk, text: () => container.textContent ?? '' };
};
const line = () => document.querySelector<HTMLElement>('.ch-aka-line');
const questions = (data: ChAskData, more: Partial<Parameters<typeof AskQuestions>[0]> = {}) => {
  const onAsk = vi.fn();
  const { container } = render(<AskQuestions data={data} phone scopeLine="Finley University · this season" onAsk={onAsk} {...more} />);
  return { container, onAsk, text: () => container.textContent ?? '' };
};

/**
 * Until 1 Jan 2027 the home was the greeting and one line that opened a sheet (RD-010). Nick asked for "more widgets and detail" and "more
 * detail and intentionality on each screen", so what the sheet held is on the page. What each test below protects is unchanged: nothing is
 * hidden when a read failed, no row is dead, and a quiet team is never said of one that was not read.
 */
describe('a coach’s home: what CoachHelm already knows, on the page', () => {
  it('leads with the strokes, then what stands out, with nothing to open first', () => {
    const { container, text } = home({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST });
    expect([...container.querySelector('.ch-aka-home')!.children].map((el) => el.classList[0])).toEqual(['ch-aka-home__hi', 'ch-akb']);
    expect([...container.querySelectorAll('.ch-akb h3')].map((h) => h.textContent)).toEqual(['Where the strokes go', 'Worth a look', 'Next up', 'On the move', 'Scoring']);
    expect(text()).toContain(pulse.coverage!);
  });

  it('opens before the team’s rounds are read: the greeting and the digest are there, the cards hold their places, then land', async () => {
    let land!: (b: NonNullable<ChAskData['board']>) => void;
    const boardSoon = new Promise<NonNullable<ChAskData['board']>>((done) => (land = done));
    let container!: HTMLElement;
    await act(async () => {
      container = render(<AskHomeA data={{ ...PREVIEW_ASK_DATA, board: undefined, boardSoon, digest: PREVIEW_ASK_DIGEST }} onAsk={vi.fn()} />).container;
    });
    expect(container.querySelector('.ch-aka-home__hi')).not.toBeNull();
    expect(screen.getByRole('status', { name: 'Loading your team’s figures' }).getAttribute('aria-busy')).toBe('true');
    expect(container.textContent).toContain(PREVIEW_ASK_DIGEST.lines[0]!.text);
    // Nothing is claimed of rounds that have not been read.
    expect(container.textContent).not.toMatch(/didn’t load|stands out|Nobody has moved/);
    await act(async () => land(PREVIEW_ASK_DATA.board!));
    expect(screen.queryByRole('status', { name: 'Loading your team’s figures' })).toBeNull();
    expect([...container.querySelectorAll('.ch-akb > .ch-akb__row h3')].map((h) => h.textContent)).toEqual(['Where the strokes go', 'Worth a look', 'Next up', 'On the move', 'Scoring']);
  });

  it('every finding is a row that asks its own question', () => {
    const { container, onAsk } = home({ ...PREVIEW_ASK_DATA, board: undefined, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS } });
    const rows = container.querySelectorAll<HTMLButtonElement>('.ch-akb-look .ch-akb__rows button');
    expect(rows).toHaveLength(Math.min(4, ASK_PULSE_FINDINGS.length));
    for (const [i, finding] of ASK_PULSE_FINDINGS.slice(0, 4).entries()) {
      expect(rows[i]!.textContent).toContain(finding.headline);
      expect(rows[i]!.textContent!.replaceAll('\u00a0', ' ')).toContain(finding.evidence);
      fireEvent.click(rows[i]!);
      expect(onAsk).toHaveBeenLastCalledWith(finding.ask);
    }
    expect(haptic).not.toHaveBeenCalled();
  });

  it('on a desktop, one or two findings are followed by what to do about the figures; a phone keeps to the findings', () => {
    const two = { ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS.filter((f) => !f.id.startsWith('movement') && !f.id.startsWith('rsvp')).slice(0, 2) } };
    const { container, onAsk } = home(two, { heroComposer: <i /> });
    const steps = [...container.querySelectorAll<HTMLButtonElement>('.ch-akb-look__next button')];
    expect(steps.length).toBeGreaterThan(0);
    for (const b of steps) {
      fireEvent.click(b);
      expect(onAsk).toHaveBeenLastCalledWith(b.textContent);
    }
    cleanup();
    expect(home(two).container.querySelector('.ch-akb-look__next')).toBeNull();
  });

  it('a finding with no question of its own asks about its headline, so no row is dead', () => {
    const { container, onAsk } = home({ ...PREVIEW_ASK_DATA, board: undefined, pulse: { ...pulse, findings: [{ ...ASK_PULSE_FINDINGS[1]!, ask: null }] } });
    fireEvent.click(container.querySelector('.ch-akb-look button')!);
    expect(onAsk.mock.calls[0]![0]).toContain(ASK_PULSE_FINDINGS[1]!.headline);
  });

  it('with every finding on another card, it says nothing else stands out, never that nothing does', () => {
    const { text } = home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [ASK_PULSE_FINDINGS[1]!] } });
    expect(text()).toContain('Nothing else stands out');
    cleanup();
    expect(home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [] } }).text()).toContain('Nothing stands out');
  });

  it('a summary that partly did not read never says nothing stands out', () => {
    const { text } = home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [], missing: ['tasks'] } });
    expect(text()).toContain('I can’t say what stands out');
    expect(text()).not.toMatch(/Nothing (else )?stands out/);
  });

  it('a part of the game asks where it is going and names who it costs most; brass marks the biggest loss only', () => {
    const { container, onAsk } = home(PREVIEW_ASK_DATA);
    const parts = [...container.querySelectorAll<HTMLElement>('.ch-akb-sg li')];
    expect(parts).toHaveLength(4);
    const looks = parts.filter((p) => p.dataset.look);
    expect(looks).toHaveLength(1);
    const legs = PREVIEW_ASK_DATA.board!.strokes!.legs;
    const low = legs.reduce((a, b) => ((b.value ?? 0) < (a.value ?? 0) ? b : a));
    expect(looks[0]!.textContent).toContain(low.label);
    expect(looks[0]!.textContent).toContain(low.worst!.name);
    fireEvent.click(looks[0]!.querySelector('button')!);
    expect(onAsk.mock.calls[0]![0]).toMatch(/^Where is the team losing strokes .*, and who is losing the most\?$/);
  });

  it('a mover asks what changed; the next event opens the calendar on that event', () => {
    const { container, onAsk } = home(PREVIEW_ASK_DATA);
    const { movers, next } = PREVIEW_ASK_DATA.board!;
    fireEvent.click(container.querySelector('.ch-akb-move button')!);
    expect(onAsk).toHaveBeenCalledWith(`What changed in ${movers![0]!.name}’s last three rounds?`);
    expect(container.querySelector('.ch-akb-next a')).toHaveAttribute('href', `/golf/dashboard/calendar?event=${next!.id}`);
  });

  it('says when it was read, and that a read is missing, instead of letting a short list look whole', () => {
    home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS.slice(0, 1), missing: ['rounds', 'tasks'] } });
    const look = document.querySelector('.ch-akb-look')!;
    expect(look.textContent).toContain('as of 2:00 PM');
    expect(look.textContent).toContain('Rounds and tasks didn’t load, so there may be more.');
  });

  it('a pulse that failed is not "nothing to report"', () => {
    const { text } = home({ ...PREVIEW_ASK_DATA, pulse: null });
    expect(text()).toContain('I couldn’t check what’s new just now.');
    expect(text()).not.toContain('Nothing stands out');
    cleanup();
    expect(home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [] } }).text()).toContain('Nothing stands out');
    cleanup();
    expect(home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [], missing: ['schedule'] } }).text()).not.toContain('Nothing stands out');
  });

  it('figures that did not read say so; a team with too few rounds is told what it takes, and the two never swap', () => {
    const failed = home({ ...PREVIEW_ASK_DATA, board: { failed: true, strokes: null, scoring: null } });
    expect(failed.text()).toContain('The rounds didn’t load');
    expect(failed.text()).not.toContain('three full rounds');
    cleanup();
    const few = home({ ...PREVIEW_ASK_DATA, board: { failed: false, strokes: null, scoring: null, movers: [], next: null } });
    expect(few.text()).toContain('three full rounds');
    expect(few.text()).not.toContain('didn’t load');
    expect(few.text()).toContain('Nobody has moved by a stroke or more.');
    expect(screen.getByRole('link', { name: 'Add an event' })).toHaveAttribute('href', '/golf/dashboard/calendar?new=1');
  });

  it.each([
    ['all of it', { pulse: null }],
    ['part of it', { pulse: { ...pulse, findings: [], missing: ['schedule' as const] } }],
  ])('a pulse that did not load (%s) has a Try again that reads it again and asks CoachHelm nothing', (_what, gap) => {
    router.refresh.mockClear();
    const { onAsk } = home({ ...PREVIEW_ASK_DATA, ...gap });
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(onAsk).not.toHaveBeenCalled();
  });

  it('the Try again goes once the pulse is there, and is never drawn offline, when nothing is wrong, or for a player', () => {
    const again = () => screen.queryByRole('button', { name: 'Try again' });
    const { rerender } = render(<AskHomeA data={{ ...PREVIEW_ASK_DATA, pulse: null }} onAsk={vi.fn()} />);
    expect(again()).not.toBeNull();
    rerender(<AskHomeA data={PREVIEW_ASK_DATA} onAsk={vi.fn()} />);
    expect(again()).toBeNull();
    rerender(<AskHomeA data={{ ...PREVIEW_ASK_DATA, pulse: null, board: { failed: true, strokes: null, scoring: null } }} onAsk={vi.fn()} offline />);
    expect(again()).toBeNull();
    rerender(<AskHomeA data={{ ...PREVIEW_ASK_DATA, role: 'player', pulse: null }} onAsk={vi.fn()} />);
    expect(again()).toBeNull();
  });

  it('offline says so in the line', () => {
    home(PREVIEW_ASK_DATA, { offline: true });
    expect(line()!.textContent).toContain('You’re offline.');
  });

  it('a digest: on a phone three lines, and the rest on one tap; a desk has the width for all of them', () => {
    const lines = () => document.querySelectorAll('.ch-ak-digest [data-ch-ask-source]');
    home({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST });
    expect(lines()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: '2 more' }));
    expect(lines()).toHaveLength(PREVIEW_ASK_DIGEST.lines.length);
    expect(screen.queryByRole('button', { name: '2 more' })).toBeNull();
    cleanup();
    home({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST }, { heroComposer: <div /> });
    expect(lines()).toHaveLength(PREVIEW_ASK_DIGEST.lines.length);
  });

  it('a team with no rounds gets its steps and questions that need none, and no claim about what stands out', () => {
    const { container, text } = home(PREVIEW_ASK_NOROUNDS);
    expect(text()).not.toContain('Nothing stands out');
    expect(container.querySelectorAll('.ch-aka-setup li')).toHaveLength(3);
    expect(screen.getByRole('progressbar', { name: 'Setup' })).toBeTruthy();
    expect(container.querySelector('.ch-akb-look, .ch-akb-sg')).toBeNull();
  });
});

describe('the questions over the box', () => {
  it('offers the newest chat to pick up on the phone, by the name it has now', () => {
    const onOpenChat = vi.fn();
    const recent = [{ id: 'c-1', title: 'Renamed a moment ago', updatedAt: PREVIEW_ASK_DATA.nowIso }];
    questions(PREVIEW_ASK_DATA, { recent, onOpenChat });
    fireEvent.click(screen.getByRole('button', { name: /^Back to Renamed a moment ago/ }));
    expect(onOpenChat).toHaveBeenCalledWith('c-1');
  });

  it('says what the answer reads, as words or as the way into Chat settings', () => {
    const onSettings = vi.fn();
    questions(PREVIEW_ASK_DATA, { onSettings });
    fireEvent.click(screen.getByRole('button', { name: /Chat settings/ }));
    expect(onSettings).toHaveBeenCalled();
    cleanup();
    const { text } = questions(PREVIEW_ASK_DATA);
    expect(text()).toContain('Reading Finley University, this season');
    expect(screen.queryByRole('button', { name: /Chat settings/ })).toBeNull();
  });

  it('a tap asks the question shown', () => {
    const { container, onAsk } = questions(PREVIEW_ASK_DATA);
    const first = container.querySelector<HTMLButtonElement>('.ch-aka-qs li button')!;
    fireEvent.click(first);
    expect(onAsk).toHaveBeenCalledWith(first.textContent);
  });
});

describe('option A home for a player: only their own data', () => {
  const hostile: ChAskData = {
    ...PREVIEW_ASK_DATA,
    role: 'player',
    firstName: 'Jonah',
    allowance: 'plenty' as ChAskData['allowance'],
    pulse: { ...pulse, findings: ASK_PULSE_FINDINGS },
    digest: PREVIEW_ASK_DIGEST,
    focus: [{ text: 'Approach from 125 to 150', ask: 'How is my approach from 125 to 150 doing?', trend: 'up' }],
  };
  const noTeammates = (text: string) => {
    for (const { name } of PREVIEW_ASK_DATA.players) if (!name.startsWith('Jonah')) expect(text).not.toContain(name.split(' ')[0]!);
    expect(text).not.toContain('worth a look');
    expect(text).not.toContain(pulse.coverage!);
    expect(text).not.toContain(PREVIEW_ASK_DATA.conversations.list[0]!.title);
  };

  it('draws no teammate, finding, digest, coverage, team event or chat, even when the data holds them: page or questions', () => {
    const { container, text } = home(hostile);
    noTeammates(text());
    expect(container.querySelector('.ch-ak-digest, .ch-akb-look, .ch-akb-next, .ch-akb-move')).toBeNull();
    expect(text()).not.toMatch(/the team|all players/);
    cleanup();
    noTeammates(questions(hostile, { recent: PREVIEW_ASK_DATA.conversations.list, onOpenChat: vi.fn() }).text());
  });

  it('has each focus line as a question, the week’s word and who keeps the chat', () => {
    const { onAsk, text } = home(hostile);
    expect(text()).toContain('plenty left');
    fireEvent.click(screen.getByRole('button', { name: /^Approach from 125 to 150/ }));
    expect(onAsk).toHaveBeenCalledWith('How is my approach from 125 to 150 doing?');
    // CH-C22: a player's chat is kept nowhere and no coach can open it, so the page says only that.
    expect(line()!.textContent).toContain('This chat isn’t saved');
    expect(text()).not.toMatch(/coaches see this|your program/);
  });

  it('a focus read that failed leaves the card out, where none set says so', () => {
    home({ ...hostile, focus: undefined });
    expect(document.querySelector('.ch-akb-focus')).toBeNull();
    cleanup();
    home({ ...hostile, focus: [] });
    expect(document.querySelector('.ch-akb-focus')!.textContent).toContain('No focus area set yet.');
  });

  it('out of the week’s Ask: the card leads, and nothing on the page offers a question', () => {
    const { container, onAsk } = home({ ...hostile, allowance: 'out' }, { paused: <p data-testid="out">Out of Ask</p> });
    expect(container.querySelector('.ch-akb')!.firstElementChild).toBe(screen.getByTestId('out'));
    for (const b of container.querySelectorAll<HTMLButtonElement>('.ch-akb button')) {
      expect(b).toBeDisabled();
      fireEvent.click(b);
    }
    expect(onAsk).not.toHaveBeenCalled();
    // The card says it is out and when it comes back; the week's own would say it twice.
    expect(container.querySelector('.ch-akb-week')).toBeNull();
  });
});
