import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PlanBlock } from '@/lib/coachhelm/v3/practice-plan/model';
import type { ScoredDrill } from '@/lib/golf/practice-scores';
import { expectDeclaredKeyboards, expectKeyboard, onTouchKeyboard } from '../../../ui/__tests__/keyboard-fields';
import { emptyBody } from '../builder/builder-model';
import { BlockEditor } from '../builder/BlockEditor';
import { BankList, NewDrillSheet } from '../builder/Sheets';
import { RunScores } from '../ScoreEntry';
import '../../../__tests__/dialog-polyfill';

const record = vi.hoisted(() => vi.fn());
const createDrill = vi.hoisted(() => vi.fn());
vi.mock('@/app/golf/actions/practice-scores', () => ({ recordDrillScore: record, clearDrillScore: vi.fn(), setDrillScoreFormat: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: createDrill }));
vi.mock('../../../ui/Toast', async (orig) => ({ ...(await orig<typeof import('../../../ui/Toast')>()), useToast: () => vi.fn(), useDelayedToast: () => () => () => {} }));
vi.mock('../../../lib/use-refresh', () => ({ useRefresh: () => ({ refresh: vi.fn() }) }));

// Layer 3 of the input-keyboards test method (2026-12-03): a drill's score, a block's fields, the drill bank's search and
// New drill.
beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  record.mockReset().mockResolvedValue({ success: true, id: 'new' });
  createDrill.mockReset().mockResolvedValue({ success: true, id: 'd9' });
});
afterEach(() => {
  act(() => vi.runOnlyPendingTimers());
  vi.useRealTimers();
  cleanup();
});
const user = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

// These forms are typed on a phone: Return's labelled behaviour is a touch keyboard's (a desk's Enter is the browser's).
onTouchKeyboard();

describe('a drill’s score (ScoreKeypad)', () => {
  const MAKES: ScoredDrill = { blockId: 'b1', drillId: 'd1', name: 'Six-footers', format: { type: 'makes', attempts: 10 }, outcomes: [] };
  const PLAYERS = [
    { id: 'p1', name: 'Sofia Reyes' },
    { id: 'p2', name: 'Eli Brooks' },
  ];

  it('opens the digit pad (with its sign kept by the pattern) and its key reads Done', () => {
    const { container } = render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={[]} players={PLAYERS} />);
    expectDeclaredKeyboards(container);
    const score = screen.getByRole('textbox', { name: /Score for Sofia/ });
    expectKeyboard(score, { inputMode: 'numeric', type: 'text', pattern: '-?[0-9]*', enterKeyHint: 'done', autoComplete: 'off' });
  });

  it('Done keeps what was typed and puts the keyboard away; outside a form it saves nothing', async () => {
    const u = user();
    render(<RunScores planId="plan" blockId="b1" drills={[MAKES]} results={[]} players={PLAYERS} />);
    const score = screen.getByRole('textbox', { name: /Score for Sofia/ }) as HTMLInputElement;
    await u.click(score);
    await u.keyboard('7{Enter}');
    expect(score.value).toBe('7');
    expect(document.activeElement).not.toBe(score);
    expect(record).not.toHaveBeenCalled();
  });
});

describe('a block’s fields (BlockEditor)', () => {
  const block: PlanBlock = { id: 'b1', kind: 'team', title: 'Warm-up', len: 30, coach: null, note: '', place: 'Cart barn', drill: null } as PlanBlock;
  function Fields() {
    const [b, setB] = useState<PlanBlock>(block);
    return <BlockEditor mode="sheet" block={b} body={emptyBody('Lakeside', ['r1'], false)} onChange={setB} />;
  }

  it('text keyboards; Next walks name → place → coach, and Return in the note starts a new line', async () => {
    const u = user();
    const { container } = render(<Fields />);
    expectDeclaredKeyboards(container);
    const name = screen.getByRole('textbox', { name: 'Name' });
    const place = screen.getByRole('textbox', { name: /^Where/ });
    const note = screen.getByRole('textbox', { name: /^Note/ }) as HTMLTextAreaElement;
    expectKeyboard(name, { inputMode: 'text', type: 'text', enterKeyHint: 'next' });
    expectKeyboard(place, { inputMode: 'text', type: 'text', enterKeyHint: 'next' });
    expectKeyboard(note, { inputMode: 'text', enterKeyHint: 'enter' });
    await u.click(name);
    await u.keyboard('{Enter}');
    expect(document.activeElement).toBe(place);
    await u.keyboard('Range{Enter}');
    expect(document.activeElement).toBe(screen.getByRole('combobox', { name: 'Coach' }));
    await u.click(note);
    await u.keyboard('Bring towels{Enter}Hydrate');
    expect(note.value).toBe('Bring towels\nHydrate');
    expect(document.activeElement).toBe(note);
  });
});

describe('the drill bank’s search (BankList)', () => {
  it('opens the search keyboard, and Search puts it away without picking a drill', async () => {
    const u = user();
    const onPick = vi.fn();
    const onNew = vi.fn();
    const { container } = render(<BankList drills={[]} pickLabel="Use" onPick={onPick} onNew={onNew} />);
    expectDeclaredKeyboards(container);
    const search = screen.getByRole('searchbox', { name: 'Search drills' });
    expectKeyboard(search, { type: 'search', inputMode: 'search', enterKeyHint: 'search' });
    await u.click(search);
    await u.keyboard('lag{Enter}');
    expect(document.activeElement).not.toBe(search);
    expect(onPick).not.toHaveBeenCalled();
    expect(onNew).not.toHaveBeenCalled();
  });
});

describe('New drill (NewDrillSheet)', () => {
  it('the name opens a text keyboard and Next goes on to the area', async () => {
    const u = user();
    render(<NewDrillSheet open onClose={vi.fn()} teamId="t" onSaved={vi.fn()} />);
    const sheet = screen.getByRole('dialog');
    expectDeclaredKeyboards(sheet);
    const name = within(sheet).getByLabelText('Name');
    expectKeyboard(name, { inputMode: 'text', type: 'text' });
    await u.click(name);
    expect(name.getAttribute('enterkeyhint')).toBe('next');
    await u.keyboard('Gate drill{Enter}');
    expect(document.activeElement).toBe(within(sheet).getByRole('combobox', { name: 'Area' }));
    expect(createDrill).not.toHaveBeenCalled();
  });

  it('the minutes can be typed as well as stepped (PRAC-C42)', async () => {
    const u = user();
    render(<NewDrillSheet open onClose={vi.fn()} teamId="t" onSaved={vi.fn()} />);
    const sheet = screen.getByRole('dialog');
    await u.type(within(sheet).getByLabelText('Name'), 'Gate drill');
    const minutes = within(sheet).getByRole('textbox', { name: 'Minutes, minutes' });
    await u.clear(minutes);
    await u.type(minutes, '45');
    await u.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(createDrill).toHaveBeenCalledWith(expect.objectContaining({ minutes: 45 }));
  });
});
