/**
 * The qualifier-to-lineup flow (11 Dec 2026): update_qualifier, confirm_qualifier_selection and publish_lineup. Fake clients
 * and mocked app actions; the notices on the cards come from the same pure copy functions the app sends.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const a = vi.hoisted(() => ({
  confirm: vi.fn(),
  advance: vi.fn(),
  entrants: vi.fn(),
  squad: vi.fn(),
  status: vi.fn(),
  publish: vi.fn(),
  workspace: vi.fn(),
  verifyTeamAccess: vi.fn(),
}));
vi.mock('@/app/golf/actions/v3/qualifying', () => ({ confirmQualifierSelection: a.confirm, advanceSelectionState: a.advance }));
vi.mock('@/app/golf/actions/qualifier-setup', () => ({ setQualifierEntrants: a.entrants, setQualifierSquadSize: a.squad }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ updateQualifierStatus: a.status }));
vi.mock('@/app/golf/actions/tournaments', () => ({ publishTournamentLineup: a.publish }));
vi.mock('@/lib/coachhelm/v3/qualifying/loader', async (orig) => ({ ...(await orig<typeof import('@/lib/coachhelm/v3/qualifying/loader')>()), loadQualifyingWorkspace: a.workspace }));
import { assignScoreSlots, rankCandidates } from '@/lib/coachhelm/v3/qualifying/loader';
vi.mock('@/lib/auth/verify-player-access', () => ({ verifyTeamAccess: a.verifyTeamAccess }));

import type { QualifyingWorkspace, SelectionCandidate } from '@/lib/coachhelm/v3/qualifying/types';
import { AVERY, BLAKE, STRANGER, TEAM, coachWho, fakeSb, playerWho, toolCtx } from '../../context/__tests__/fake-sb';
import type { StoredProposal } from '../kit';
import { publishedSince, publishLineupTool } from '../lineup-tasks';
import { confirmBlocker, confirmQualifierSelectionTool, noticesOf, qualifierFlowTools, squadOf, updateQualifierTool } from '../qualifier-flow-tasks';

const Q = '30000000-0000-4000-8000-000000000001';
const T = '70000000-0000-4000-8000-000000000001';
const fact = (p: StoredProposal, label: string) => p.facts.find((f) => f.label === label)?.value;
const stored = (p: StoredProposal) => JSON.parse(JSON.stringify(p)) as StoredProposal;

const cand = (id: string, first: string, last: string, over: Partial<SelectionCandidate> = {}): SelectionCandidate => ({ player_id: id, player_first_name: first, player_last_name: last, rounds_completed: 2, total_score: 144, total_to_par: 0, leaderboard_rank: 1, selection: null, is_top_score_slot: true, ...over });
const ws = (over: Partial<QualifyingWorkspace> = {}): QualifyingWorkspace => ({
  qualifier_id: Q,
  team_id: TEAM,
  name: 'Fall qualifier',
  start_date: '2026-11-01',
  end_date: '2026-11-02',
  status: 'completed',
  selection_state: 'closed',
  selection_slots_total: 2,
  selection_slots_coach_pick: 1,
  target_tournament_id: T,
  candidates: [cand(AVERY, 'Avery', 'Lane'), cand(BLAKE, 'Blake', 'Ortiz', { leaderboard_rank: 2, is_top_score_slot: false, selection: { selection_type: 'coach_pick', coach_reasoning: 'Wind player' } as never })],
  coach_picks_complete: true,
  tie_at_cut: null,
  rounds_owed: 0,
  ...over,
});
const qrow = (over: Record<string, unknown> = {}) => ({ id: Q, team_id: TEAM, name: 'Fall qualifier', status: 'completed', selection_state: 'closed', selection_slots_total: 2, selection_slots_coach_pick: 1, target_tournament_id: T, ...over });

beforeEach(() => {
  for (const f of Object.values(a)) f.mockReset();
  a.verifyTeamAccess.mockResolvedValue({ allowed: true, reason: 'coach', coachId: 'c' });
});

describe('confirm_qualifier_selection', () => {
  const db = () =>
    fakeSb({
      golf_qualifiers: { rows: [qrow()] },
      golf_qualifier_selections: { rows: [] },
      golf_players: { rows: [{ id: AVERY, user_id: 'u-avery' }, { id: BLAKE, user_id: null }] },
      golf_tournaments: { rows: [{ id: T, name: 'Sandhills Invitational' }] },
    });

  // The link is to round 1's calendar event (its foreign key is golf_events), not to the tournament's own row.
  it('names the tournament it picks for through the round the link points at, and a plain event by its title', async () => {
    a.workspace.mockResolvedValue(ws());
    const R1 = '80000000-0000-4000-8000-000000000001';
    const linked = (over: Record<string, { rows: Array<Record<string, unknown>> }>) => fakeSb({ golf_qualifiers: { rows: [qrow({ target_tournament_id: R1 })] }, golf_qualifier_selections: { rows: [] }, golf_players: { rows: [{ id: AVERY, user_id: 'u-avery' }] }, ...over }).sb;
    const next = async (sb: unknown) => fact(await confirmQualifierSelectionTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, confirm_with_rounds_owed: false }), 'Next');
    expect(await next(linked({ golf_tournament_rounds: { rows: [{ round_event_id: R1, tournament_id: T }] }, golf_tournaments: { rows: [{ id: T, name: 'Sandhills Invitational' }] } }))).toBe('This qualifier picks the squad for Sandhills Invitational. Set and publish its lineup next.');
    expect(await next(linked({ golf_events: { rows: [{ id: R1, title: 'Lakeside Cup' }] } }))).toBe('This qualifier picks the squad for Lakeside Cup. Set and publish its lineup next.');
    expect(await next(linked({}))).toBeUndefined();
    // A read that fails is said, not told as "picks for nothing", and it does not hold the squad back.
    const down = { rows: [], error: { message: 'timeout' } };
    for (const table of ['golf_tournament_rounds', 'golf_tournaments', 'golf_events']) {
      expect(await next(linked({ [table]: down })), table).toBe('This qualifier picks the squad for a tournament whose name could not be read just now. Set and publish its lineup next.');
    }
  });

  it('says why a squad cannot be confirmed yet, in the service’s order', () => {
    expect(confirmBlocker(ws({ selection_state: 'selected' }), false)).toMatch(/already confirmed/);
    expect(confirmBlocker(ws({ selection_state: 'scoring' }), false)).toMatch(/still open for scoring\. Close it for selection first \(update_qualifier, start_selecting\)/);
    expect(confirmBlocker(ws({ rounds_owed: 2 }), false)).toBe('2 rounds are still to be played in Fall qualifier. Ask the coach whether to confirm anyway.');
    expect(confirmBlocker(ws({ rounds_owed: 2 }), true)).toBeNull();
    expect(confirmBlocker(ws({ candidates: [cand(AVERY, 'Avery', 'Lane'), cand(BLAKE, 'Blake', 'Ortiz', { leaderboard_rank: 2, is_top_score_slot: false })] }), false)).toMatch(/^0 of 1 coach’s picks are made/);
    expect(confirmBlocker(ws(), false)).toBeNull();
  });

  it('composes every entrant’s own notice from the app’s copy', () => {
    const n = noticesOf(ws({ candidates: [cand(AVERY, 'Avery', 'Lane'), cand(BLAKE, 'Blake', 'Ortiz', { leaderboard_rank: null, is_top_score_slot: false, total_score: null, rounds_completed: 0 })], selection_slots_coach_pick: 0 }));
    expect(n.map((x) => [x.name, x.outcome, x.title])).toEqual([['Avery Lane', 'selected', 'You made the travel squad'], ['Blake Ortiz', 'not_scored', 'No qualifier score recorded']]);
  });

  it('the card writes nothing and shows the squad, each notice, who will not get it, and what comes next', async () => {
    a.workspace.mockResolvedValue(ws());
    const { sb, writes } = db();
    const p = await confirmQualifierSelectionTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, confirm_with_rounds_owed: false });
    expect(writes).toEqual([]);
    expect(a.confirm).not.toHaveBeenCalled();
    expect(fact(p, 'Squad (2)')).toBe('Avery Lane (on score)\nBlake Ortiz (coach’s pick)');
    expect(fact(p, 'Selected players get')).toBe('“You made the travel squad”, “Fall qualifier: you were selected.”');
    expect(fact(p, 'Will not get it')).toBe('Blake Ortiz (no account yet)');
    expect(fact(p, 'Next')).toBe('This qualifier picks the squad for Sandhills Invitational. Set and publish its lineup next.');
    expect(p.recipients?.map((r) => r.name)).toEqual(['Avery Lane']);
    expect(p.delivery?.each).toEqual([{ id: AVERY, name: 'Avery Lane', body: 'You made the travel squad. Fall qualifier: you were selected.' }]);
    expect(p.undo?.after).toMatch(/^Reopen the squad on the Qualifiers screen/);
    a.workspace.mockResolvedValue(ws({ selection_state: 'scoring' }));
    await expect(confirmQualifierSelectionTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, confirm_with_rounds_owed: false })).rejects.toThrow(/still open for scoring/);
    await expect(confirmQualifierSelectionTool.plan(toolCtx(sb, playerWho(), 'player'), { qualifier_id: Q, confirm_with_rounds_owed: false })).rejects.toThrow('Only a coach can do that.');
  });

  it('confirms with the card’s squad as the guard; a changed board is reported as nothing sent; a failed notice is partial', async () => {
    a.workspace.mockResolvedValue(ws());
    const { sb, tables } = db();
    const p = stored(await confirmQualifierSelectionTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, confirm_with_rounds_owed: false }));
    a.confirm.mockResolvedValueOnce({ ok: false, error: 'standings changed since you loaded the page' });
    expect(await confirmQualifierSelectionTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'failed', retryable: false, summary: expect.stringMatching(/the squad changed\. Ask for the squad again\. Nothing was confirmed and nobody was told\.$/) });
    expect(a.confirm).toHaveBeenLastCalledWith(Q, [AVERY, BLAKE], false);
    a.confirm.mockImplementation(async () => {
      tables.golf_qualifiers!.rows![0]!.selection_state = 'selected';
      tables.golf_qualifier_selections!.rows!.push({ qualifier_id: Q, player_id: AVERY }, { qualifier_id: Q, player_id: BLAKE });
      return { ok: true, notified: false };
    });
    expect(await confirmQualifierSelectionTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'partial', summary: 'The squad for Fall qualifier is confirmed, but telling the players did not go through.' });
    // Run again (a retried Confirm): the squad is already this card's, so the action is not called a third time.
    expect((await confirmQualifierSelectionTool.commit(toolCtx(sb, coachWho()), p)).status).toBe('completed');
    expect(a.confirm).toHaveBeenCalledTimes(2);
  });
});

describe('confirm_qualifier_selection: the notices are pinned, not only the squad', () => {
  const db = () =>
    fakeSb({
      golf_qualifiers: { rows: [qrow()] },
      golf_qualifier_selections: { rows: [] },
      golf_players: { rows: [{ id: AVERY, user_id: 'u-avery' }, { id: BLAKE, user_id: 'u-blake' }, { id: STRANGER, user_id: 'u-cole' }] },
      golf_tournaments: { rows: [{ id: T, name: 'Sandhills Invitational' }] },
    });
  const unscored = cand(STRANGER, 'Cole', 'Rhee', { leaderboard_rank: null, is_top_score_slot: false, total_score: null, rounds_completed: 0 });
  const withCole = (cole: SelectionCandidate) => ws({ candidates: [...ws().candidates, cole] });

  it('refuses, tells nobody and does not call the action when an entrant’s outcome flipped with the squad unchanged', async () => {
    a.workspace.mockResolvedValue(withCole(unscored));
    const { sb } = db();
    const p = stored(await confirmQualifierSelectionTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, confirm_with_rounds_owed: false }));
    // Cole posts a score below the line: the squad is the same two players, but his notice is now "not selected".
    a.workspace.mockResolvedValue(withCole(cand(STRANGER, 'Cole', 'Rhee', { leaderboard_rank: 3, is_top_score_slot: false, total_score: 152 })));
    expect(await confirmQualifierSelectionTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'failed', retryable: false, error: 'card_out_of_date', summary: expect.stringMatching(/^An entrant’s outcome changed after this card was made/) });
    expect(a.confirm).not.toHaveBeenCalled();
  });

  it('refuses when an update_qualifier ahead of it in the batch added an entrant', async () => {
    a.workspace.mockResolvedValue(ws());
    const { sb } = db();
    const p = stored(await confirmQualifierSelectionTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, confirm_with_rounds_owed: false }));
    a.workspace.mockResolvedValue(withCole(unscored));
    expect(await confirmQualifierSelectionTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date', summary: expect.stringMatching(/^Who is in the qualifier’s field changed/) });
    expect(a.confirm).not.toHaveBeenCalled();
  });

  it('an entrant out of the field (withdrew, left) is never in the squad, never pickable and never sent a notice', () => {
    // The loader's own ranking: an out player is never ranked, so never a place on score (the service's topScoreRows
    // takes is_top_score_slot with a rank) and never a pick, even with the best card in the field.
    const ranked = rankCandidates([
      { ...cand(AVERY, 'Avery', 'Lane'), total_score: 140, total_to_par: -4 },
      { ...cand(BLAKE, 'Blake', 'Ortiz'), total_score: 150, total_to_par: 6 },
      { ...cand(STRANGER, 'Cole', 'Rhee'), total_score: 130, total_to_par: -14, out: 'withdrawn' as const },
    ] as never);
    const slots = assignScoreSlots(ranked, new Map(), 2);
    const cole = slots.find((c) => c.player_id === STRANGER)!;
    expect([cole.leaderboard_rank, cole.is_top_score_slot]).toEqual([null, false]);
    const w = ws({ candidates: slots, selection_slots_coach_pick: 0 });
    expect([...squadOf(w).onScore, ...squadOf(w).picks].map((c) => c.player_id)).toEqual([AVERY, BLAKE]);
    expect(noticesOf(w).map((n) => n.id)).not.toContain(STRANGER);
    // Defensive: even a hand-built out candidate marked as a place is left out of the squad on the card.
    expect(squadOf(ws({ candidates: [cand(STRANGER, 'Cole', 'Rhee', { out: 'left' })] })).onScore).toEqual([]);
  });
});

describe('update_qualifier', () => {
  const db = (over: Record<string, unknown> = {}) => fakeSb({ golf_qualifiers: { rows: [qrow({ status: 'in_progress', selection_state: 'scoring', ...over })] }, golf_qualifier_entries: { rows: [{ qualifier_id: Q, player_id: AVERY }] }, golf_qualifier_selections: { rows: [] }, golf_rounds: { rows: [] } });

  it('the card says what changes, that nobody is told, and that closing for selection cannot be undone later', async () => {
    const { sb, writes } = db();
    const p = await updateQualifierTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, entrant_ids: [AVERY, BLAKE], status: 'completed', start_selecting: true });
    expect(writes).toEqual([]);
    expect(p.facts.map((f) => f.label)).toEqual(['Qualifier', 'Entered after this', 'Status', 'Selection']);
    expect(fact(p, 'Entered after this')).toBe('2 players; adds Blake Ortiz');
    expect(fact(p, 'Status')).toBe('In progress to Played');
    expect([p.recipients, p.notifications]).toEqual([[], ['Nobody is told.']]);
    expect(p.undo?.after).toMatch(/closing for selection cannot\.$/);
    await expect(updateQualifierTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, coach_picks: 3 })).rejects.toThrow('There cannot be more coach’s picks than places in the squad.');
    await expect(updateQualifierTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, entrant_ids: [STRANGER] })).rejects.toThrow('That player is not on your active roster.');
    await expect(updateQualifierTool.plan(toolCtx(db({ selection_state: 'closed' }).sb, coachWho()), { qualifier_id: Q, start_selecting: true })).rejects.toThrow(/already closed for selection/);
  });

  it('QUAL-C39 a confirmed squad refuses a change to who is entered before the card shows; the same players are no change', async () => {
    const locked = () => toolCtx(db({ status: 'completed', selection_state: 'selected' }).sb, coachWho());
    await expect(updateQualifierTool.plan(locked(), { qualifier_id: Q, entrant_ids: [AVERY, BLAKE] })).rejects.toThrow('The squad for Fall qualifier is confirmed, so who is entered cannot change. Reopen the squad on the Qualifiers screen first.');
    const p = await updateQualifierTool.plan(locked(), { qualifier_id: Q, entrant_ids: [AVERY], status: 'in_progress' }).catch((e: Error) => e.message);
    expect(p).toBe('The squad for Fall qualifier is confirmed. Reopen the squad first.');
  });

  it('runs each part in the screen’s order through the app’s actions, and a later failure is partial', async () => {
    const { sb } = db();
    const p = stored(await updateQualifierTool.plan(toolCtx(sb, coachWho()), { qualifier_id: Q, entrant_ids: [AVERY, BLAKE], start_selecting: true }));
    a.entrants.mockResolvedValue({ success: true });
    a.advance.mockResolvedValue({ ok: false, error: 'illegal transition' });
    expect(await updateQualifierTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'partial', summary: 'Fall qualifier is partly changed: entrants saved.' });
    expect(a.entrants).toHaveBeenCalledWith(Q, [AVERY, BLAKE]);
    expect(a.advance).toHaveBeenCalledWith(Q, 'closed');
    expect(qualifierFlowTools().map((t) => t.name)).toEqual(['update_qualifier', 'confirm_qualifier_selection']);
  });
});

describe('publish_lineup', () => {
  const db = (over: { entries?: string[]; published?: string | null; saw?: unknown } = {}) =>
    fakeSb({
      golf_tournaments: { rows: [{ id: T, team_id: TEAM, name: 'Sandhills Invitational', start_date: '2027-03-14', end_date: '2027-03-16', version: 3, lineup_locked_at: null, substitutions: false, lineup_published_at: over.published ?? null, lineup_published_entries: over.saw ?? null }] },
      golf_tournament_entries: { rows: (over.entries ?? [AVERY]).map((player_id, i) => ({ tournament_id: T, player_id, role: 'lineup', slot: i + 1 })) },
      golf_players: { rows: [{ id: AVERY, user_id: 'u-avery' }, { id: BLAKE, user_id: 'u-blake' }] },
    });

  const seat = (player_id: string, slot: number) => ({ player_id, role: 'lineup' as const, slot });
  const LAST_WEEK = '2026-12-01T00:00:00Z';

  it('names who is told and the exact words; with set_lineup’s players it says it publishes only that lineup', async () => {
    const { sb, writes } = db();
    const p = await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T });
    expect(writes).toEqual([]);
    expect(fact(p, 'What they get')).toBe('“Lineup posted: Sandhills Invitational”, “See if you’re in.”');
    // Only Avery is on the lineup. Blake, left off it, is told too, so the card counts and names both (TRN-C38).
    expect(fact(p, 'Tells')).toBe('2 players, push and bell');
    expect(p.recipients?.map((r) => r.id)).toEqual([AVERY, BLAKE]);
    expect(p.affects.map((r) => r.id)).toEqual([AVERY, BLAKE]);
    expect(p.notifications[0]).toMatch(/^2 players get a push and a bell row/);
    expect(p.undo?.after).toBe('The app has no unpublish. Publishing again after a change tells the players whose place changed.');
    const chained = await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T, entries: [seat(AVERY, 1), seat(BLAKE, 2)] });
    expect(fact(chained, 'Lineup')).toMatch(/^The lineup on the set_lineup card above \(Avery Lane and Blake Ortiz\)\. It publishes only if that is the lineup saved when this runs/);
    expect(fact(await publishLineupTool.plan(toolCtx(db({ published: LAST_WEEK }).sb, coachWho()), { tournament_id: T }), 'What they get')).toBe('“Lineup changed: Sandhills Invitational”, “Your coach changed the lineup. See if you’re in.”');
  });

  it('publishes nothing when the saved lineup is not the card’s (the set card was cancelled), and publishes once when it is', async () => {
    const { sb, tables } = db();
    const p = stored(await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T, entries: [seat(AVERY, 1), seat(BLAKE, 2)] }));
    expect(await publishLineupTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    expect(a.publish).not.toHaveBeenCalled();
    tables.golf_tournament_entries!.rows!.push({ tournament_id: T, player_id: BLAKE, role: 'lineup', slot: 2 });
    a.publish.mockImplementation(async () => ((tables.golf_tournaments!.rows![0]!.lineup_published_at = new Date().toISOString()), { success: true }));
    expect(await publishLineupTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'completed', summary: 'The lineup for Sandhills Invitational is published, and 2 players are told.' });
    expect((await publishLineupTool.commit(toolCtx(sb, coachWho()), p)).status).toBe('completed');
    expect(a.publish).toHaveBeenCalledExactlyOnceWith(T);
  });

  it('published again, it counts and names only the players whose place changed, as the notice does', async () => {
    // Players last saw Avery alone. Blake has been added since, so only Blake hears.
    const { sb } = db({ entries: [AVERY, BLAKE], published: LAST_WEEK, saw: [seat(AVERY, 1)] });
    const p = await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T });
    expect(p.action).toBe('Publish to 1 player');
    expect(fact(p, 'Tells')).toBe('1 player whose place changed, push and bell');
    expect([p.recipients?.map((r) => r.id), p.affects.map((r) => r.id)]).toEqual([[BLAKE], [BLAKE]]);
    // The same players in the other order: both moved.
    const swapped = await publishLineupTool.plan(toolCtx(db({ entries: [BLAKE, AVERY], published: LAST_WEEK, saw: [seat(AVERY, 1), seat(BLAKE, 2)] }).sb, coachWho()), { tournament_id: T });
    expect(swapped.recipients?.map((r) => r.id)).toEqual([AVERY, BLAKE]);
  });

  it('published again with no place changed, it says nobody is told and why, and still publishes', async () => {
    const { sb, tables } = db({ published: LAST_WEEK, saw: [seat(AVERY, 1)] });
    const p = stored(await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T }));
    expect(p.action).toBe('Publish the lineup');
    expect(fact(p, 'Tells')).toBe('Nobody: no player’s place changed since it was last published');
    expect(fact(p, 'What they get')).toBeUndefined();
    expect(p.notifications).toEqual(['Nobody is told: no player’s place changed since it was last published.']);
    a.publish.mockImplementation(async () => ((tables.golf_tournaments!.rows![0]!.lineup_published_at = new Date().toISOString()), { success: true }));
    expect(await publishLineupTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'completed', summary: 'The lineup for Sandhills Invitational is published, and nobody is told.' });
  });

  it('the receipt says what the publish answered: nobody told when it told nobody, and nothing published when it could not read the roster', async () => {
    const { sb, tables } = db();
    const p = stored(await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T }));
    a.publish.mockResolvedValueOnce({ success: false, error: 'The roster couldn’t be read. Try again.', code: 'failed' });
    expect(await publishLineupTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'failed', retryable: true, summary: expect.stringMatching(/Nothing was published and nobody was told\.$/) });
    // The same card, run again: it still goes to everyone on it.
    a.publish.mockImplementation(async () => ((tables.golf_tournaments!.rows![0]!.lineup_published_at = new Date().toISOString()), { success: true, data: { publishedAt: '', told: 'unchanged' } }));
    const receipt = await publishLineupTool.commit(toolCtx(sb, coachWho()), p);
    expect(receipt).toMatchObject({ status: 'completed', summary: 'The lineup for Sandhills Invitational is published, and nobody is told.' });
    expect(JSON.stringify(receipt)).not.toContain('queued');
  });

  it('is not run when the spots moved after the card, or when someone else published in between', async () => {
    const moved = db({ entries: [AVERY, BLAKE] });
    const p = stored(await publishLineupTool.plan(toolCtx(moved.sb, coachWho()), { tournament_id: T }));
    moved.tables.golf_tournament_entries!.rows!.forEach((e, i) => (e.slot = 2 - i));
    expect(await publishLineupTool.commit(toolCtx(moved.sb, coachWho()), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    // Another coach published Avery alone since: now only Blake would hear, not the two on the card.
    const other = db({ entries: [AVERY, BLAKE], published: LAST_WEEK });
    const q = stored(await publishLineupTool.plan(toolCtx(other.sb, coachWho()), { tournament_id: T }));
    other.tables.golf_tournaments!.rows![0]!.lineup_published_entries = [seat(AVERY, 1)];
    expect(await publishLineupTool.commit(toolCtx(other.sb, coachWho()), q)).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    expect(a.publish).not.toHaveBeenCalled();
  });

  it('a card made before someone joined the roster is not run: it would tell one more player than it said', async () => {
    const { sb } = db();
    const p = stored(await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T }));
    const w = coachWho();
    const joined = { ...w, roster: [...w.roster, { ...w.roster[0]!, id: '10000000-0000-4000-8000-0000000000ff', name: 'Cole Rhee' }] };
    expect(await publishLineupTool.commit(toolCtx(sb, joined), p)).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    expect(a.publish).not.toHaveBeenCalled();
  });

  it('publish, change, publish again a minute later: the second publish runs, and is not mistaken for the first', async () => {
    // Published 30 seconds ago, then a player added. A publish shortly before the card is not this card's publish.
    const { sb, tables } = db({ published: new Date(Date.now() - 30_000).toISOString() });
    tables.golf_tournament_entries!.rows!.push({ tournament_id: T, player_id: BLAKE, role: 'lineup', slot: 2 });
    const p = stored(await publishLineupTool.plan(toolCtx(sb, coachWho()), { tournament_id: T }));
    expect(p.facts.find((f) => f.label === 'What they get')?.value).toMatch(/^“Lineup changed/);
    a.publish.mockImplementation(async () => ((tables.golf_tournaments!.rows![0]!.lineup_published_at = new Date(Date.now() + 1000).toISOString()), { success: true }));
    expect(await publishLineupTool.commit(toolCtx(sb, coachWho()), p)).toMatchObject({ status: 'completed' });
    expect(a.publish).toHaveBeenCalledExactlyOnceWith(T);
    // Run again: the publish it made is later than the one the card read, so it is not sent twice.
    expect((await publishLineupTool.commit(toolCtx(sb, coachWho()), p)).status).toBe('completed');
    expect(a.publish).toHaveBeenCalledTimes(1);
  });

  it('times are compared as instants, not as text', () => {
    expect(publishedSince('2026-12-11T10:00:00.5+00:00', '2026-12-11T10:00:00Z')).toBe(true);
    expect(publishedSince('2026-12-11T09:00:00Z', '2026-12-11T10:00:00+01:00')).toBe(false);
    expect(publishedSince('2026-12-11T09:00:00Z', null)).toBe(true);
    expect(publishedSince(null, null)).toBe(false);
  });
});
