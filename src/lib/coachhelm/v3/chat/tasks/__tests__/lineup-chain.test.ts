/**
 * set_lineup, then publish_lineup, in one Approve all, with alternates on the tournament. `golf_tournament_set_entries`
 * deletes every entry and inserts the ones it is given (supabase/migrations/20261116091000_golf_tournament_b_team.sql),
 * so after set_lineup the saved entries are exactly that card's entries, alternates included. publish_lineup compares
 * all entries, so it must be handed every player on the set card. The mock below does what the RPC does.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
const a = vi.hoisted(() => ({ setEntries: vi.fn(), publish: vi.fn() }));
vi.mock('@/app/golf/actions/tournaments', () => ({ setTournamentEntries: a.setEntries, publishTournamentLineup: a.publish, lockTournamentLineup: vi.fn() }));
vi.mock('@/app/actions/messages', () => ({ sendGolfMessage: vi.fn(), sendMessage: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-events', () => ({ createGolfEvent: vi.fn() }));
vi.mock('@/app/golf/actions/travel', () => ({ createGolfTravelItinerary: vi.fn() }));
vi.mock('@/app/golf/actions/qualifier-actions', () => ({ createGolfQualifier: vi.fn() }));
vi.mock('@/app/golf/actions/v3/goals', () => ({ createGoal: vi.fn() }));
vi.mock('@/app/golf/actions/round-coach-note', () => ({ saveRoundCoachNote: vi.fn() }));
vi.mock('@/app/golf/actions/calendar-blocked-time', () => ({ addCoachBlockedTime: vi.fn() }));
vi.mock('@/app/golf/actions/class-status', () => ({ addTeamBreak: vi.fn(), saveTeamTerm: vi.fn() }));
vi.mock('@/app/golf/actions/team-management', () => ({ setPlayerAvailabilityCoachNote: vi.fn() }));
vi.mock('@/app/golf/actions/recruiting', () => ({ createRecruit: vi.fn() }));
vi.mock('@/app/golf/actions/practice-library', () => ({ createTeamDrill: vi.fn() }));
vi.mock('@/app/golf/actions/documents', () => ({ saveTextDocument: vi.fn() }));
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }));

import { AVERY, BLAKE, STRANGER, TEAM, coachWho, fakeSb, toolCtx } from '../../context/__tests__/fake-sb';
import { lineupFlow } from '../../create-tools';
import type { StoredProposal } from '../kit';
import { publishLineupTool } from '../lineup-tasks';

const T = '70000000-0000-4000-8000-000000000001';
const stored = (p: StoredProposal) => JSON.parse(JSON.stringify(p)) as StoredProposal;
const who = () => {
  const w = coachWho();
  return { ...w, roster: [...w.roster, { id: STRANGER, name: 'Cole Rhee', first_name: 'Cole', last_name: 'Rhee', graduation_year: null }] };
};
const db = () =>
  fakeSb({
    golf_tournaments: { rows: [{ id: T, team_id: TEAM, name: 'Sandhills Invitational', start_date: '2027-03-14', end_date: '2027-03-16', version: 3, lineup_locked_at: null, substitutions: false, lineup_published_at: null }] },
    // An alternate is already on the tournament before the coach asks.
    golf_tournament_entries: { rows: [{ tournament_id: T, player_id: STRANGER, role: 'alternate', slot: null }] },
    golf_players: { rows: [{ id: AVERY, user_id: 'u-a' }, { id: BLAKE, user_id: 'u-b' }, { id: STRANGER, user_id: 'u-c' }] },
  });

beforeEach(() => {
  a.setEntries.mockReset();
  a.publish.mockReset();
});

describe('set_lineup then publish_lineup, with an alternate', () => {
  it('publishes when it is handed every player on the set card, alternates included; refuses when it is handed only the lineup seats', async () => {
    const { sb, tables } = db();
    // What set_lineup's run sends, and what the RPC does with it: every entry replaced by the card's.
    a.setEntries.mockImplementation(async (id: string, entries: Array<{ playerId: string; role: string; slot: number | null }>) => {
      tables.golf_tournament_entries!.rows = entries.map((e) => ({ tournament_id: id, player_id: e.playerId, role: e.role, slot: e.slot }));
      return { ok: true, data: { version: 4 } };
    });
    a.publish.mockImplementation(async () => ((tables.golf_tournaments!.rows![0]!.lineup_published_at = new Date().toISOString()), { success: true }));
    const entries = [
      { player_id: AVERY, role: 'lineup' as const, slot: 1 },
      { player_id: BLAKE, role: 'lineup' as const, slot: 2 },
      { player_id: STRANGER, role: 'alternate' as const, slot: null },
    ];

    // Both cards are planned before either runs, as the engine plans one response's calls side by side.
    const onlySeats = stored(await publishLineupTool.plan(toolCtx(sb, who()), { tournament_id: T, entries: entries.slice(0, 2) }));
    const everyone = stored(await publishLineupTool.plan(toolCtx(sb, who()), { tournament_id: T, entries }));
    const prepared = await lineupFlow.prepare!(sb as never, who() as never, { tournament_id: T, entries });
    expect((await lineupFlow.run(who() as never, prepared, { since: new Date().toISOString() } as never)).ok).toBe(true);
    expect(tables.golf_tournament_entries!.rows!.map((r) => r.player_id).sort()).toEqual([AVERY, BLAKE, STRANGER].sort());

    expect(await publishLineupTool.commit(toolCtx(sb, who()), onlySeats)).toMatchObject({ status: 'failed', error: 'card_out_of_date' });
    expect(a.publish).not.toHaveBeenCalled();
    expect(await publishLineupTool.commit(toolCtx(sb, who()), everyone)).toMatchObject({ status: 'completed', summary: 'The lineup for Sandhills Invitational is published, and 3 players are told.' });
    expect(a.publish).toHaveBeenCalledExactlyOnceWith(T);
  });

  it('the tool and the prompt ask for every player on the set card, alternates included', () => {
    expect(publishLineupTool.description).toMatch(/pass every player on it, alternates included/);
  });
});
