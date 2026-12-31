import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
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
const line = () => document.querySelector<HTMLElement>('.ch-aka-line')!;
/** The line's sheet, opened. */
const sheet = () => {
  fireEvent.click(line());
  return document.querySelector<HTMLDialogElement>('dialog.ch-ak-line')!;
};
const questions = (data: ChAskData, more: Partial<Parameters<typeof AskQuestions>[0]> = {}) => {
  const onAsk = vi.fn();
  const { container } = render(<AskQuestions data={data} phone scopeLine="Finley University · this season" onAsk={onAsk} {...more} />);
  return { container, onAsk, text: () => container.textContent ?? '' };
};

describe('the open screen: the helm, the greeting and one line', () => {
  it('lays nothing else out: no cards, questions, digest, setup, meter or coverage', () => {
    const { container, text } = home({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST });
    // The closed sheet's <dialog> draws nothing until the line opens it.
    expect([...container.querySelector('.ch-aka-home')!.children].filter((el) => el.tagName !== 'DIALOG').map((el) => el.classList[0])).toEqual(['ch-aka-home__hi', 'ch-aka-line']);
    expect(container.querySelector('.ch-aka-cards, .ch-ak-digest, .ch-aka-setup, .ch-ak-meter, .ch-aka-qs')).toBeNull();
    expect(text()).not.toContain(pulse.coverage!);
  });

  it('the line opens a sheet with every finding, each asking its own question, and it closes on the pick', () => {
    const { onAsk } = home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS } });
    expect(line().textContent).toContain('3 things worth a look');
    expect(line().getAttribute('aria-haspopup')).toBe('dialog');
    for (const [i, finding] of ASK_PULSE_FINDINGS.slice(0, 3).entries()) {
      const rows = sheet().querySelectorAll<HTMLButtonElement>('.ch-aka-cards button');
      expect(rows).toHaveLength(3);
      expect(rows[i]!.textContent).toContain(finding.headline);
      expect(rows[i]!.textContent!.replaceAll('\u00a0', ' ')).toContain(finding.evidence);
      fireEvent.click(rows[i]!);
      expect(onAsk).toHaveBeenLastCalledWith(finding.ask);
    }
    // Opening a sheet and picking its question are silent (RD-010, haptics).
    expect(haptic).not.toHaveBeenCalled();
  });

  it('a line with no question of its own asks about its headline, so no line is dead', () => {
    const { onAsk } = home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [{ ...ASK_PULSE_FINDINGS[1]!, ask: null }] } });
    fireEvent.click(sheet().querySelector('.ch-aka-cards button')!);
    expect(onAsk.mock.calls[0]![0]).toContain(ASK_PULSE_FINDINGS[1]!.headline);
  });

  it('the sheet says when it was read, and that a read is missing, instead of letting a short list look whole', () => {
    home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS.slice(0, 1), missing: ['rounds', 'tasks'] } });
    const open = sheet();
    expect(open.textContent).toContain('as of 2:00 PM');
    expect(open.textContent).toContain('Rounds and tasks didn’t load, so there may be more.');
    expect(open.textContent).toContain(pulse.coverage!);
  });

  it('a pulse that failed is not "nothing to report", and neither line opens anything', () => {
    const { text } = home({ ...PREVIEW_ASK_DATA, pulse: null });
    expect(text()).toContain('I couldn’t check what’s new just now.');
    expect(text()).not.toContain('Nothing stands out');
    expect(line().tagName).toBe('P');
    cleanup();
    expect(home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [] } }).text()).toContain('Nothing stands out as of 2:00 PM.');
    expect(line().tagName).toBe('P');
    cleanup();
    expect(home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [], missing: ['schedule'] } }).text()).not.toContain('Nothing stands out');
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
    rerender(<AskHomeA data={{ ...PREVIEW_ASK_DATA, pulse: null }} onAsk={vi.fn()} offline />);
    expect(again()).toBeNull();
    rerender(<AskHomeA data={{ ...PREVIEW_ASK_DATA, role: 'player', pulse: null }} onAsk={vi.fn()} />);
    expect(again()).toBeNull();
  });

  it('a sheet with a digest or a short list says what did not load, with the same Try again', () => {
    router.refresh.mockClear();
    home({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST, pulse: null });
    const digest = sheet();
    expect(digest.textContent).toContain('I couldn’t check what’s new just now.');
    fireEvent.click(within(digest).getByRole('button', { name: 'Try again' }));
    cleanup();
    home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS.slice(0, 1), missing: ['rounds'] } });
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Try again' }));
    expect(router.refresh).toHaveBeenCalledTimes(2);
  });

  it('offline says so and opens nothing', () => {
    const { text } = home(PREVIEW_ASK_DATA, { offline: true });
    expect(text()).toContain('You’re offline.');
    expect(line().tagName).toBe('P');
  });

  it('a digest comes first in the sheet: three lines, and the rest on one tap', () => {
    home({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST });
    const open = sheet();
    const lines = () => open.querySelectorAll('.ch-ak-digest [data-ch-ask-source]');
    expect(open.querySelector('.ch-ak-digest')!.compareDocumentPosition(open.querySelector('.ch-aka-cards')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(lines()).toHaveLength(3);
    fireEvent.click(within(open).getByRole('button', { name: '2 more' }));
    expect(lines()).toHaveLength(PREVIEW_ASK_DIGEST.lines.length);
    expect(within(open).queryByRole('button', { name: '2 more' })).toBeNull();
  });

  it('a team with no rounds gets its steps in the sheet, and no claim about what stands out', () => {
    const { text } = home(PREVIEW_ASK_NOROUNDS);
    expect(text()).not.toContain('Nothing stands out');
    const open = sheet();
    expect(open.querySelectorAll('.ch-aka-setup li')).toHaveLength(3);
    expect(within(open).getByRole('progressbar', { name: 'Setup' })).toBeTruthy();
    expect(open.querySelector('.ch-aka-cards')).toBeNull();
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

  it('draws no teammate, finding, digest, coverage or chat, even when the data holds them: page, sheet or questions', () => {
    const { container, text } = home(hostile);
    noTeammates(text());
    const open = sheet();
    noTeammates(open.textContent ?? '');
    expect(container.querySelector('.ch-ak-digest')).toBeNull();
    cleanup();
    noTeammates(questions(hostile, { recent: PREVIEW_ASK_DATA.conversations.list, onOpenChat: vi.fn() }).text());
  });

  it('leads with their focus; the sheet has each line as a question, the week’s word and who reads it', () => {
    const { onAsk, text } = home(hostile);
    expect(line().textContent).toBe('Your focus: Approach from 125 to 150');
    const open = sheet();
    expect(open.textContent).toContain('Plenty left');
    // Read while it is open: the sheet empties once a question is picked.
    const said = open.textContent ?? '';
    fireEvent.click(within(open).getByRole('button', { name: 'Approach from 125 to 150' }));
    expect(onAsk).toHaveBeenCalledWith('How is my approach from 125 to 150 doing?');
    // CH-C22: a player's chat is kept nowhere and no coach can open it, so neither the page nor the sheet says either.
    expect(said).toContain('This chat isn’t saved');
    expect(`${text()} ${said}`).not.toMatch(/coaches see this|your program/);
  });

  it('out of the week’s Ask: the line says so, the sheet leads with the card, and no line offers a question', () => {
    const { onAsk } = home({ ...hostile, allowance: 'out' }, { paused: <p data-testid="out">Out of Ask</p> });
    expect(line().textContent).toContain('You’ve used this week’s Ask, resets Monday');
    const open = sheet();
    expect(open.querySelector('.ch-modal__body > *')).toBe(screen.getByTestId('out'));
    const row = within(open).getByRole('button', { name: 'Approach from 125 to 150' });
    expect(row).toBeDisabled();
    fireEvent.click(row);
    expect(onAsk).not.toHaveBeenCalled();
    // The card says it is out and when it comes back; the meter would say it twice.
    expect(open.querySelector('.ch-ak-meter')).toBeNull();
  });
});
