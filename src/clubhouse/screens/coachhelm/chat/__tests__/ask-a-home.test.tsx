import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../../lib/haptics', () => ({ haptic: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), refresh: vi.fn() }), usePathname: () => '/', useSearchParams: () => new URLSearchParams() }));

import { ASK_PULSE_FINDINGS, PREVIEW_ASK_DATA, PREVIEW_ASK_DIGEST, PREVIEW_ASK_NOROUNDS } from '../../../../preview/fixtures-ask';
import type { ChAskData } from '../../../../data/coachhelm-chat-shape';
import { AskHomeA } from '../HomeA';

afterEach(cleanup);

const pulse = PREVIEW_ASK_DATA.pulse!;
const home = (data: ChAskData, more: Partial<Parameters<typeof AskHomeA>[0]> = {}) => {
  const onAsk = vi.fn();
  const { container } = render(<AskHomeA data={data} onAsk={onAsk} {...more} />);
  return { container, onAsk, text: () => container.textContent ?? '' };
};

describe('option A home on the phone: it leads with what changed', () => {
  it('shows every line open, with nothing to unfold, and each asks its own question', () => {
    const { container, onAsk } = home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS } });
    expect(container.querySelector('[aria-haspopup]')).toBeNull();
    expect(screen.getByRole('heading', { name: '3 things worth a look' })).toBeTruthy();
    const lines = [...container.querySelectorAll<HTMLButtonElement>('.ch-aka-cards button')];
    expect(lines).toHaveLength(3);
    for (const [i, line] of lines.entries()) {
      expect(line.textContent).toContain(ASK_PULSE_FINDINGS[i]!.headline);
      expect(line.textContent!.replaceAll('\u00a0', ' ')).toContain(ASK_PULSE_FINDINGS[i]!.evidence);
      fireEvent.click(line);
      expect(onAsk).toHaveBeenLastCalledWith(ASK_PULSE_FINDINGS[i]!.ask);
    }
  });

  it('a line with no question of its own asks about its headline, so no line is dead', () => {
    const { container, onAsk } = home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [{ ...ASK_PULSE_FINDINGS[1]!, ask: null }] } });
    fireEvent.click(container.querySelector('.ch-aka-cards button')!);
    expect(onAsk.mock.calls[0]![0]).toContain(ASK_PULSE_FINDINGS[1]!.headline);
  });

  it('puts what changed before the questions', () => {
    const { container } = home(PREVIEW_ASK_DATA);
    const first = container.querySelector('.ch-aka-cards')!;
    expect(first.compareDocumentPosition(container.querySelector('.ch-aka-starters')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it('says a read is missing instead of letting a short list look whole', () => {
    const { text } = home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: ASK_PULSE_FINDINGS.slice(0, 1), missing: ['rounds', 'tasks'] } });
    expect(text()).toContain('Rounds and tasks didn’t load, so there may be more.');
  });

  it('a pulse that failed is not "nothing to report"', () => {
    const { text } = home({ ...PREVIEW_ASK_DATA, pulse: null });
    expect(text()).toContain('I couldn’t check what’s new just now.');
    expect(text()).not.toContain('Nothing stands out');
    cleanup();
    expect(home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [] } }).text()).toContain('Nothing stands out as of 2:00 PM.');
    cleanup();
    expect(home({ ...PREVIEW_ASK_DATA, pulse: { ...pulse, findings: [], missing: ['schedule'] } }).text()).not.toContain('Nothing stands out');
  });

  it('a digest shows three lines, and the rest on one tap', () => {
    const { container } = home({ ...PREVIEW_ASK_DATA, digest: PREVIEW_ASK_DIGEST });
    const lines = () => container.querySelectorAll('.ch-ak-digest [data-ch-ask-source]');
    expect(lines()).toHaveLength(3);
    fireEvent.click(screen.getByRole('button', { name: '2 more' }));
    expect(lines()).toHaveLength(PREVIEW_ASK_DIGEST.lines.length);
    expect(screen.queryByRole('button', { name: '2 more' })).toBeNull();
  });

  it('offers the newest chat to pick up, by the name it has now', () => {
    const onOpenChat = vi.fn();
    const recent = [{ id: 'c-1', title: 'Renamed a moment ago', updatedAt: PREVIEW_ASK_DATA.nowIso }];
    home(PREVIEW_ASK_DATA, { recent, onOpenChat });
    fireEvent.click(screen.getByRole('button', { name: /^Back to Renamed a moment ago/ }));
    expect(onOpenChat).toHaveBeenCalledWith('c-1');
  });

  it('a team with no rounds gets its steps, and no claim about what stands out', () => {
    const { container, text } = home(PREVIEW_ASK_NOROUNDS);
    expect(container.querySelectorAll('.ch-aka-setup li')).toHaveLength(3);
    expect(text()).not.toContain('Nothing stands out');
    expect(container.querySelector('.ch-aka-cards')).toBeNull();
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

  it('draws no teammate, finding, digest, coverage or chat, even when the data holds them', () => {
    const { container, text } = home(hostile, { recent: PREVIEW_ASK_DATA.conversations.list });
    for (const { name } of PREVIEW_ASK_DATA.players) if (!name.startsWith('Jonah')) expect(text()).not.toContain(name.split(' ')[0]!);
    expect(container.querySelector('.ch-ak-digest')).toBeNull();
    expect(text()).not.toContain('worth a look');
    expect(text()).not.toContain(PREVIEW_ASK_DATA.pulse!.coverage!);
    expect(text()).not.toContain(PREVIEW_ASK_DATA.conversations.list[0]!.title);
  });

  it('leads with their focus, each line a question, and the week’s word', () => {
    const { onAsk, text } = home(hostile);
    fireEvent.click(screen.getByRole('button', { name: 'Approach from 125 to 150' }));
    expect(onAsk).toHaveBeenCalledWith('How is my approach from 125 to 150 doing?');
    // CH-C22: a player's chat is kept nowhere and no coach can open it, so the page never says either.
    expect(text()).toContain('This chat isn’t saved');
    expect(text()).not.toMatch(/coaches see this|your program/);
    expect(text()).toContain('Plenty left');
  });

  it('out of the week’s Ask: the card that says so follows the greeting, and nothing below it offers a question', () => {
    const { container, onAsk } = home({ ...hostile, allowance: 'out' }, { paused: <p data-testid="out">Out of Ask</p> });
    expect(container.querySelector('.ch-aka-home__hi')!.nextElementSibling).toBe(screen.getByTestId('out'));
    const line = screen.getByRole('button', { name: 'Approach from 125 to 150' });
    expect(line).toBeDisabled();
    fireEvent.click(line);
    expect(onAsk).not.toHaveBeenCalled();
    expect(screen.queryByRole('list', { name: 'Questions to start with' })).toBeNull();
    // The card says it is out and when it comes back; the meter would say it twice.
    expect(container.querySelector('.ch-ak-meter')).toBeNull();
  });
});
