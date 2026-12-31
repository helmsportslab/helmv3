import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../lib/haptics', () => ({ haptic: vi.fn() }));
// The live write is the server action; every test here hands the chips its own.
vi.mock('@/app/golf/actions/coachhelm-corrections', () => ({ recordCoachHelmCorrection: vi.fn() }));

import type { CorrectionResult } from '@/lib/coachhelm/v3/corrections/input';
import { readCorrections } from '../../../data/coachhelm-corrections';
import { correctionsOf, laterRoundsLeft, snoozeRoundsSince, type ChCorrections, type ChCorrectionsInput } from '../../../data/coachhelm-engine-shape';
import { toChInsight } from '../../../data/coachhelm-map';
import { haptic } from '../../../lib/haptics';
import { PREVIEW_TOUR, slope } from '../../../preview/fixtures-coachhelm';
import { PREVIEW_DIVE_CORRECTIONS } from '../../../preview/fixtures-coachhelm-engine';
import { LEDGER_FIGURE } from '../parts';
import { CorrectionChips, CorrectionWritesProvider, answerLine } from '../Corrections';
import type { ChCorrectionWrites } from '../writes';

const READ_ID = '00000000-0000-4000-8000-000000000001';
const COACH: ChCorrectionsInput = { role: 'coach', latest: null, laterRounds: null };

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function writesThat(answer: CorrectionResult | Error) {
  const record = vi.fn(async () => {
    if (answer instanceof Error) throw answer;
    return answer;
  });
  return { record, writes: { record } satisfies ChCorrectionWrites };
}

function withWrites(writes: ChCorrectionWrites, node: ReactNode) {
  return render(<CorrectionWritesProvider value={writes}>{node}</CorrectionWritesProvider>);
}

describe('correction chips: the shape', () => {
  it('gives the coach all five chips and the player only the two the action takes from them', () => {
    expect(correctionsOf(READ_ID, COACH).kinds).toEqual(['not_this', 'wrong_cause', 'already_on_it', 'snooze', 'confirm']);
    expect(correctionsOf(READ_ID, { ...COACH, role: 'player' }).kinds).toEqual(['not_this', 'confirm']);
  });

  it('holds a read back only for a coach whose last answer is Show later', () => {
    expect(correctionsOf(READ_ID, { role: 'coach', latest: { kind: 'snooze', reason: null }, laterRounds: 2 }).laterRounds).toBe(2);
    expect(correctionsOf(READ_ID, { role: 'coach', latest: { kind: 'confirm', reason: null }, laterRounds: 2 }).laterRounds).toBeNull();
    expect(correctionsOf(READ_ID, { role: 'player', latest: { kind: 'snooze', reason: null }, laterRounds: 2 }).laterRounds).toBeNull();
  });

  it('counts Show later down over two rounds, then shows the read again', () => {
    expect(laterRoundsLeft(0)).toBe(2);
    expect(laterRoundsLeft(1)).toBe(1);
    expect(laterRoundsLeft(2)).toBeNull();
    expect(laterRoundsLeft(5)).toBeNull();
  });

  it('puts the chips on a card when the loader passes them, and none without them', () => {
    const row = slope('p-1');
    const plain = toChInsight(row, { tour: PREVIEW_TOUR, engine: { now: '2026-10-19T00:00:00Z' } });
    expect(plain.engine?.corrections).toBeUndefined();
    const withChips = toChInsight(row, { tour: PREVIEW_TOUR, engine: { now: '2026-10-19T00:00:00Z', corrections: COACH } });
    expect(withChips.engine?.corrections).toEqual({ insightId: row.id, role: 'coach', kinds: expect.any(Array), latest: null, laterRounds: null });
    expect(toChInsight(row, { tour: PREVIEW_TOUR }).engine).toBeUndefined();
  });

  it('says an answer quietly, with the reason under Not this', () => {
    expect(answerLine({ kind: 'not_this', reason: 'not_important' })).toBe('Your answer: Not this, not important.');
    expect(answerLine({ kind: 'confirm', reason: null })).toBe('Your answer: Good read.');
  });
});

describe('correction chips: taps', () => {
  const c: ChCorrections = correctionsOf(READ_ID, COACH);

  it('draws five true buttons with names that say what each does', () => {
    const { writes } = writesThat({ status: 'recorded', id: 'x' });
    withWrites(writes, <CorrectionChips c={c} />);
    const group = screen.getByRole('group', { name: 'Is this read right?' });
    expect(within(group).getAllByRole('button')).toHaveLength(5);
    expect(screen.getByRole('button', { name: /^Show later: hide this read for 2 rounds$/ })).toBeTruthy();
  });

  it('opens the reason picker on Not this and records the reason picked', async () => {
    const user = userEvent.setup();
    const { writes, record } = writesThat({ status: 'recorded', id: 'x' });
    withWrites(writes, <CorrectionChips c={c} />);
    const notThis = screen.getByRole('button', { name: /^Not this: say why/ });
    await user.click(notThis);
    expect(notThis.getAttribute('aria-expanded')).toBe('true');
    expect(record).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Not this: not important' }));
    expect(record).toHaveBeenCalledWith({ insightId: READ_ID, kind: 'not_this', reason: 'not_important' });
    expect((await screen.findByRole('status')).textContent).toBe('Your answer: Not this, not important.');
    expect(haptic).toHaveBeenCalledWith('success');
    // Append-only: no Undo is offered, only a new answer.
    expect(screen.queryByRole('button', { name: /undo/i })).toBeNull();
    expect(screen.getByRole('button', { name: 'Change your answer on this read' })).toBeTruthy();
  });

  it('tells the page the answer once it is saved, and never one that failed', async () => {
    const onAnswer = vi.fn();
    const ok = writesThat({ status: 'recorded', id: 'x' });
    withWrites(ok.writes, <CorrectionChips c={c} onAnswer={onAnswer} />);
    await userEvent.click(within(screen.getByRole('group', { name: 'Is this read right?' })).getByRole('button', { name: /Good read/ }));
    expect(onAnswer.mock.calls).toEqual([[{ kind: 'confirm', reason: null }]]);
    cleanup();
    onAnswer.mockClear();
    withWrites(writesThat(new Error('down')).writes, <CorrectionChips c={c} onAnswer={onAnswer} />);
    await userEvent.click(within(screen.getByRole('group', { name: 'Is this read right?' })).getByRole('button', { name: /Good read/ }));
    expect(onAnswer).not.toHaveBeenCalled();
  });

  it('rolls a failed save back and says so', async () => {
    const user = userEvent.setup();
    const { writes } = writesThat({ status: 'failed', error: 'nope' });
    withWrites(writes, <CorrectionChips c={c} />);
    await user.click(screen.getByRole('button', { name: /^Good read/ }));
    expect((await screen.findByRole('alert')).textContent).toBe('That answer didn’t save. Try again.');
    expect(screen.queryByRole('status')).toBeNull();
    expect(screen.getAllByRole('button', { name: /^(Not this|Wrong cause|Already on it|Show later|Good read)/ })).toHaveLength(5);
    expect(haptic).toHaveBeenCalledWith('error');
  });

  it('a changed answer that does not save says so beside the answer it goes back to', async () => {
    const user = userEvent.setup();
    withWrites(writesThat({ status: 'failed', error: 'nope' }).writes, <CorrectionChips c={{ ...c, latest: { kind: 'confirm', reason: null } }} />);
    await user.click(screen.getByRole('button', { name: 'Change your answer on this read' }));
    await user.click(screen.getByRole('button', { name: /^Wrong cause/ }));
    expect((await screen.findByRole('alert')).textContent).toBe('That answer didn’t save. Try again.');
    expect(screen.getByRole('status').textContent).toBe('Your answer: Good read.');
    await user.click(screen.getByRole('button', { name: 'Change your answer on this read' }));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('a comparison lines its figure up with the read’s own, whatever space its unit is written with', () => {
    expect(['PGA Tour 30 ft', 'PGA Tour 30\u00a0ft', 'Tour 0.3', 'Tour 61%'].map((t) => LEDGER_FIGURE.exec(t)?.slice(1))).toEqual([['PGA Tour', '30 ft'], ['PGA Tour', '30\u00a0ft'], ['Tour', '0.3'], ['Tour', '61%']]);
  });

  it('treats a write that throws as a failed save', async () => {
    const user = userEvent.setup();
    const { writes } = writesThat(new Error('network'));
    withWrites(writes, <CorrectionChips c={c} />);
    await user.click(screen.getByRole('button', { name: /^Wrong cause/ }));
    expect(await screen.findByRole('alert')).toBeTruthy();
  });

  it('takes the chips away when the action answers not available (the held table is missing)', async () => {
    const user = userEvent.setup();
    const { writes } = writesThat({ status: 'not_available', reason: 'table_missing' });
    const { container } = withWrites(writes, <CorrectionChips c={c} />);
    await user.click(screen.getByRole('button', { name: /^Already on it/ }));
    await act(async () => {});
    expect(container.querySelector('.ch-hl-cx')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(haptic).not.toHaveBeenCalledWith('error');
  });
});

describe('correction chips on the coach card', () => {

  it('gives a player on their own Deep dive read only Not this and Good read', () => {
    const read = PREVIEW_DIVE_CORRECTIONS.list[0]!.base;
    expect(read.engine?.corrections?.kinds).toEqual(['not_this', 'confirm']);
  });
});

describe('readCorrections (the loader)', () => {
  /** The corrections table answers with `answer`; `golf_rounds` (the Show later count) with `rounds`. */
  const sb = (answer: { data: unknown; error: unknown }, rounds: { data: unknown; error: unknown } = { data: [], error: null }) => {
    const make = (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ['select', 'eq', 'in', 'gt']) chain[m] = vi.fn(() => chain);
      if (table === 'golf_rounds') {
        chain.order = vi.fn(() => chain);
        chain.limit = vi.fn(async () => rounds);
      } else {
        chain.order = vi.fn(async () => answer);
      }
      return chain;
    };
    return {
      auth: { getUser: vi.fn(async () => ({ data: { user: { id: 'u-1' } } })) },
      from: vi.fn((table: string) => make(table)),
    } as unknown as Parameters<typeof readCorrections>[0];
  };
  const reads = [{ id: READ_ID, playerId: 'p-1' }];

  it('reads nothing when there are no reads', async () => {
    const client = sb({ data: [], error: null });
    expect(await readCorrections(client, { role: 'coach', reads: [] })).toBeNull();
    expect((client as unknown as { from: ReturnType<typeof vi.fn> }).from).not.toHaveBeenCalled();
  });

  it('says the answers did not load (onFail) when the read fails, and says nothing when there are no reads or the table is missing (S8)', async () => {
    const failed = vi.fn();
    expect(await readCorrections(sb({ data: null, error: { code: 'XX000', message: 'down' } }), { role: 'coach', reads, onFail: failed })).toBeNull();
    expect(failed).toHaveBeenCalledTimes(1);
    const quiet = vi.fn();
    await readCorrections(sb({ data: null, error: { code: '42P01' } }), { role: 'coach', reads, onFail: quiet });
    await readCorrections(sb({ data: [], error: null }), { role: 'coach', reads: [], onFail: quiet });
    expect(quiet).not.toHaveBeenCalled();
  });

  it('hides the chips when the held table is missing, without throwing', async () => {
    for (const code of ['42P01', 'PGRST205']) {
      expect(await readCorrections(sb({ data: null, error: { code } }), { role: 'coach', reads })).toBeNull();
    }
  });

  it('maps each read to the viewer and their last answer', async () => {
    const rows = [
      { insight_id: READ_ID, kind: 'confirm', reason: null, created_at: '2026-10-19T00:00:00Z' },
      { insight_id: READ_ID, kind: 'not_this', reason: 'wrong', created_at: '2026-10-18T00:00:00Z' },
    ];
    const out = await readCorrections(sb({ data: rows, error: null }), { role: 'player', reads });
    expect(out?.get(READ_ID)).toEqual({ role: 'player', latest: { kind: 'confirm', reason: null }, laterRounds: null });
  });

  describe('Show later rounds left', () => {
    const snooze = [{ insight_id: READ_ID, kind: 'snooze', reason: null, created_at: '2026-10-10T12:00:00Z', checkpoint_round_id: 'r-anchor' }];
    const full = { holes_played: 18, total_score: 80, front_nine: 40, back_nine: 40, total_putts: 31 };
    const round = (id: string, round_date: string, created_at: string, over: Record<string, unknown> = {}) => ({ id, round_date, created_at, ...full, ...over });
    const left = async (rounds: unknown[]) =>
      (await readCorrections(sb({ data: snooze, error: null }, { data: rounds, error: null }), { role: 'coach', reads }))?.get(READ_ID)?.laterRounds;

    it('counts the rounds ahead of the saved anchor, so a round started before the answer and finished after still counts', async () => {
      // r-late was created (started) before the answer at 12:00 but sorts ahead of the anchor by date; r-anchor is the answer's checkpoint.
      expect(await left([round('r-late', '2026-10-12', '2026-10-09T08:00:00Z'), round('r-anchor', '2026-10-09', '2026-10-09T09:00:00Z')])).toBe(1);
    });

    it('does not count a round that is not countable, or a back-dated one that sorts behind the anchor', async () => {
      expect(
        await left([
          round('r-short', '2026-10-13', '2026-10-13T08:00:00Z', { front_nine: null, back_nine: null }),
          round('r-anchor', '2026-10-09', '2026-10-09T09:00:00Z'),
          round('r-backdated', '2026-09-01', '2026-10-11T08:00:00Z'),
        ]),
      ).toBe(2);
    });

    it('brings the read back after two countable rounds', async () => {
      expect(await left([round('r-b', '2026-10-14', '2026-10-14T08:00:00Z'), round('r-a', '2026-10-12', '2026-10-12T08:00:00Z'), round('r-anchor', '2026-10-09', '2026-10-09T09:00:00Z')])).toBeNull();
    });

    it('falls back to rounds created after the answer when the anchor is gone, and to the whole list when there was none', () => {
      const rows = [round('r-b', '2026-10-14', '2026-10-14T08:00:00Z'), round('r-old', '2026-10-01', '2026-10-01T08:00:00Z')];
      expect(snoozeRoundsSince('deleted', '2026-10-10T12:00:00Z', rows)).toBe(1);
      expect(snoozeRoundsSince(null, '2026-10-10T12:00:00Z', rows)).toBe(2);
    });

    it('keeps the read held for the whole period when the count fails', async () => {
      const out = await readCorrections(sb({ data: snooze, error: null }, { data: null, error: { message: 'x' } }), { role: 'coach', reads });
      expect(out?.get(READ_ID)?.laterRounds).toBe(2);
    });
  });
});
