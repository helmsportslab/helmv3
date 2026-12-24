import { describe, it, expect, vi, beforeEach } from 'vitest';

// ---------------------------------------------------------------------------
// Chainable Supabase mock
// ---------------------------------------------------------------------------

const CHAIN_METHODS = ['select', 'eq', 'neq', 'in', 'is', 'gt', 'lt', 'gte', 'lte', 'not', 'or', 'order', 'limit', 'range', 'single', 'maybeSingle', 'insert', 'update', 'delete', 'upsert'] as const;

/** A chain whose every terminal resolves to one fixed result. */
function flatChain(result: Record<string, unknown>) {
  const chain: Record<string, unknown> = {};
  for (const method of CHAIN_METHODS) {
    chain[method] = vi.fn(() => ({ ...chain, ...result }));
  }
  return chain;
}

/**
 * Chainable Supabase mock with OPTIONAL per-operation results.
 *
 * `perOperation` lets one table return different shapes for different verbs in
 * the same test — e.g. a `select` that finds a row while the `delete` fails.
 * Entering an overridden verb switches the REST of that chain to the override,
 * so `.delete().eq(...)` resolves to the delete's result rather than the
 * select's; the sub-chain is flat, so an override cannot recurse into itself.
 *
 * WHY THIS EXISTS. `returns error when delete fails` was skipped on
 * TODO(fake-supabase-migration) — "with the current single-chain mock, the
 * select-for-existence-check and the delete can't return different shapes.
 * Re-enable after migrating this file to src/test/fixtures/fake-supabase.ts".
 * The blocker was real, but the requirement is just per-operation results, and
 * adding them here is ~15 lines against migrating 447 lines and 32 tests to a
 * different fixture — a migration that would risk the 31 specs that already
 * pass in order to enable one.
 */
function createChainableMock(
  finalResult: Record<string, unknown> = { data: [], error: null },
  perOperation: Partial<Record<(typeof CHAIN_METHODS)[number], Record<string, unknown>>> = {},
) {
  const chain: Record<string, unknown> = {};
  for (const method of CHAIN_METHODS) {
    chain[method] = vi.fn(() => {
      const override = perOperation[method];
      if (override) return { ...flatChain(override), ...override };
      return { ...chain, ...finalResult };
    });
  }
  return chain;
}

let mockFromResult: ReturnType<typeof createChainableMock>;
// golf_coaches lookups always return a truthy coach so the auth check passes;
// individual tests can override mockCoachResult if they want to assert the
// "not a coach" path. Most error-path tests want to assert post-auth failures.
let mockCoachResult: ReturnType<typeof createChainableMock>;
// Per-table results for one test (reset in beforeEach): lets a test give the staff check or the event read a result
// of its own while every other table keeps answering from mockFromResult.
let mockTableOverrides: Record<string, ReturnType<typeof createChainableMock>> = {};
const mockFrom = vi.fn((table: string) =>
  mockTableOverrides[table] ?? (table === 'golf_coaches' ? mockCoachResult : mockFromResult),
);
const mockGetUser = vi.fn((): { data: { user: { id: string } | null }; error: null } => ({
  data: { user: { id: 'user-1' } },
  error: null,
}));

vi.mock('@/lib/supabase/server', () => ({
  createClient: vi.fn(async () => ({
    from: mockFrom,
    auth: { getUser: mockGetUser },
    storage: {
      from: vi.fn(() => ({
        upload: vi.fn(() => ({ data: { path: 'test/path' }, error: null })),
        getPublicUrl: vi.fn(() => ({ data: { publicUrl: 'https://example.com/receipt.jpg' } })),
      })),
    },
  })),
}));

// What a trip save sends its travelers runs after the answer; here it runs at once.
const { mockNotifyTrip } = vi.hoisted(() => ({ mockNotifyTrip: vi.fn(async () => {}) }));
vi.mock('next/server', () => ({ after: (cb: () => unknown) => cb() }));
vi.mock('@/lib/golf/trip-notice', () => ({ notifyTrip: mockNotifyTrip, tripOwnList: async () => null }));
vi.mock('@/lib/golf/practice-publish-core', () => ({ practiceTeamZone: async () => 'America/New_York' }));

vi.mock('next/cache', () => ({
  revalidatePath: vi.fn(),
}));

vi.mock('@/lib/validation/server-action-validator', () => ({
  formatSafeErrorResponse: vi.fn((err: unknown) => ({
    success: false,
    error: err instanceof Error ? err.message : 'Unknown error',
  })),
}));

// ---------------------------------------------------------------------------
// Import after mocks
// ---------------------------------------------------------------------------

vi.mock('@/lib/server-error-logger', async (original) => ({ ...(await original<typeof import('@/lib/server-error-logger')>()), logServerError: vi.fn(async () => {}) }));

import { logServerError } from '@/lib/server-error-logger';
import { OBJECTIONABLE_LANGUAGE_MESSAGE } from '@/lib/moderation/word-filter';
import {
  createGolfTravelItinerary,
  updateGolfTravelItinerary,
  deleteGolfTravelItinerary,
  createTravelExpense,
  updateTravelExpense,
  deleteTravelExpense,
  getExpensesForItinerary,
  getExpensesForTeam,
  getExpenseSummary,
  setBudget,
  getBudgetsForItinerary,
  getItineraryForEvent,
} from '../travel';

import type {
  CreateTravelItineraryInput,
  CreateExpenseInput,
} from '../travel';

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('travel server actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTableOverrides = {};
    mockFromResult = createChainableMock({ data: { id: 'new-1' }, error: null });
    // Default: a valid coach exists for user-1 so the auth check passes.
    // Tests that want to assert the "not a coach" path can replace mockCoachResult.
    mockCoachResult = createChainableMock({
      data: { id: 'coach-1', user_id: 'user-1', team_id: 'team-1' },
      error: null,
    });
    mockGetUser.mockReturnValue({
      data: { user: { id: 'user-1' } },
      error: null,
    });
  });

  // ========================================================================
  // createGolfTravelItinerary
  // ========================================================================
  describe('createGolfTravelItinerary', () => {
    const validInput: CreateTravelItineraryInput = {
      team_id: '550e8400-e29b-41d4-a716-446655440000',
      event_name: 'SEC Championship',
      destination: 'Kiawah Island',
      transportation_type: 'flight',
      departure_date: '2026-03-15',
      created_by: '550e8400-e29b-41d4-a716-446655440001',
    };

    it('returns success for valid input', async () => {
      const result = await createGolfTravelItinerary(validInput);
      expect(result.success).toBe(true);
    });

    it('inserts into golf_travel_itineraries table', async () => {
      await createGolfTravelItinerary(validInput);
      expect(mockFrom).toHaveBeenCalledWith('golf_travel_itineraries');
    });

    it('returns error for invalid input (missing required fields)', async () => {
      const invalidInput = {
        team_id: 'not-a-uuid',
        event_name: '',
        destination: '',
        transportation_type: 'flight',
        departure_date: '2026-03-15',
        created_by: 'not-a-uuid',
      } as CreateTravelItineraryInput;

      const result = await createGolfTravelItinerary(invalidInput);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid travel itinerary data');
    });

    it('surfaces an actionable message when departure date is empty (iOS picker dismissed)', async () => {
      // The native iOS date picker returns "" when dismissed without a
      // selection. The action must hand the UI a field-specific message so the
      // toast tells the coach what's missing — not the generic copy.
      const result = await createGolfTravelItinerary({
        ...validInput,
        departure_date: '',
      });
      expect(result.success).toBe(false);
      expect(result.error).toBe('Departure date is required');
    });

    it('surfaces an actionable message for a malformed departure date', async () => {
      const result = await createGolfTravelItinerary({
        ...validInput,
        departure_date: '03/15/2026',
      });
      expect(result.success).toBe(false);
      expect(result.error).toContain('YYYY-MM-DD');
    });

    it('refuses a return before the departure, and saves nothing', async () => {
      const table = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockTableOverrides.golf_travel_itineraries = table;
      mockTableOverrides.golf_team_coach_staff = createChainableMock({ data: { id: 'staff-1' }, error: null });
      const result = await createGolfTravelItinerary({ ...validInput, return_date: '2026-03-14' });
      expect(result).toMatchObject({ success: false, error: 'The return can’t be before the departure.' });
      expect(table.insert).not.toHaveBeenCalled();
    });

    it('returns error for invalid transportation type', async () => {
      const result = await createGolfTravelItinerary({
        ...validInput,
        transportation_type: 'rocket' as 'bus',
      });
      expect(result.success).toBe(false);
    });

    it('handles Supabase insert error gracefully', async () => {
      mockFromResult = createChainableMock({ data: null, error: { message: 'DB error' } });
      // The coach is staffed on the team (create now checks), so the failure reached is the insert's own.
      mockTableOverrides.golf_team_coach_staff = createChainableMock({ data: { id: 'staff-1' }, error: null });

      const result = await createGolfTravelItinerary(validInput);
      expect(result.success).toBe(false);
      expect(result.error).toBe('Operation failed. Please try again.');
    });

    // C-27: create trusted the client's team_id and event_id; every sibling action checks staff on the team.
    it('refuses a team the coach is not staffed on, and inserts nothing', async () => {
      const mock = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockFromResult = mock;
      mockTableOverrides.golf_team_coach_staff = createChainableMock({ data: null, error: null });

      const result = await createGolfTravelItinerary(validInput);

      expect(result).toEqual({ success: false, error: 'Not authorized for this team' });
      expect(mock.insert as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });

    it('refuses to link an event that is on another team, and inserts nothing', async () => {
      const mock = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockFromResult = mock;
      mockTableOverrides.golf_events = createChainableMock({ data: { team_id: 'some-other-team' }, error: null });

      const result = await createGolfTravelItinerary({ ...validInput, event_id: '550e8400-e29b-41d4-a716-446655440009' });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/isn't on this team/);
      expect(mock.insert as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });

    it('refuses an event id that matches no event', async () => {
      const mock = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockFromResult = mock;
      mockTableOverrides.golf_events = createChainableMock({ data: null, error: null });

      const result = await createGolfTravelItinerary({ ...validInput, event_id: '550e8400-e29b-41d4-a716-446655440009' });

      expect(result.success).toBe(false);
      expect(mock.insert as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });

    it('says to retry, not "wrong team", when the event read fails', async () => {
      const mock = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockFromResult = mock;
      mockTableOverrides.golf_events = createChainableMock({ data: null, error: { message: 'timeout' } });

      const result = await createGolfTravelItinerary({ ...validInput, event_id: '550e8400-e29b-41d4-a716-446655440009' });

      expect(result.success).toBe(false);
      expect(result.error).toMatch(/try again/i);
      expect(mock.insert as ReturnType<typeof vi.fn>).not.toHaveBeenCalled();
    });

    it("links an event on the itinerary's own team", async () => {
      const mock = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockFromResult = mock;
      mockTableOverrides.golf_events = createChainableMock({ data: { team_id: validInput.team_id }, error: null });

      const result = await createGolfTravelItinerary({ ...validInput, event_id: '550e8400-e29b-41d4-a716-446655440009' });

      expect(result.success).toBe(true);
      expect((mock.insert as ReturnType<typeof vi.fn>).mock.calls[0]?.[0]).toMatchObject({ event_id: '550e8400-e29b-41d4-a716-446655440009' });
    });

    it('converts flight_info string to JSON object', async () => {
      const mock = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockFromResult = mock;

      await createGolfTravelItinerary({
        ...validInput,
        flight_info: 'Delta 1234, departs 8am',
      });

      const insertFn = mock.insert as ReturnType<typeof vi.fn>;
      expect(insertFn).toHaveBeenCalled();
      const insertArg = insertFn.mock.calls[0]?.[0];
      expect(insertArg).toHaveProperty('flight_info');
      expect(insertArg.flight_info).toEqual({ text: 'Delta 1234, departs 8am' });
    });

    it('converts gear_list string to array', async () => {
      const mock = createChainableMock({ data: { id: 'new-1' }, error: null });
      mockFromResult = mock;

      await createGolfTravelItinerary({
        ...validInput,
        gear_list: 'clubs, shoes, gloves',
      });

      const insertFn = mock.insert as ReturnType<typeof vi.fn>;
      const insertArg = insertFn.mock.calls[0]?.[0];
      expect(insertArg.gear_list).toEqual(['clubs', 'shoes', 'gloves']);
    });
  });

  // ========================================================================
  // updateGolfTravelItinerary
  // ========================================================================
  describe('updateGolfTravelItinerary', () => {
    it('returns success for valid update', async () => {
      const result = await updateGolfTravelItinerary({
        id: '550e8400-e29b-41d4-a716-446655440000',
        event_name: 'Updated Championship',
      });
      expect(result.success).toBe(true);
    });

    it('lets the departure move past a return the same save clears', async () => {
      mockTableOverrides.golf_travel_itineraries = createChainableMock({ data: { id: 'trip-1', team_id: 'team-1', departure_date: '2026-03-15', return_date: '2026-03-17' }, error: null });
      mockTableOverrides.golf_team_coach_staff = createChainableMock({ data: { id: 'staff-1' }, error: null });
      const result = await updateGolfTravelItinerary({ id: '550e8400-e29b-41d4-a716-446655440000', departure_date: '2026-03-20', return_date: '' });
      expect(result.success).toBe(true);
    });

    it('refuses a new return before the saved departure, and saves nothing', async () => {
      const table = createChainableMock({ data: { id: 'trip-1', team_id: 'team-1', departure_date: '2026-03-15', return_date: '2026-03-17' }, error: null });
      mockTableOverrides.golf_travel_itineraries = table;
      mockTableOverrides.golf_team_coach_staff = createChainableMock({ data: { id: 'staff-1' }, error: null });
      const result = await updateGolfTravelItinerary({ id: '550e8400-e29b-41d4-a716-446655440000', return_date: '2026-03-14' });
      expect(result).toMatchObject({ success: false, error: 'The return can’t be before the departure.' });
      expect(table.update).not.toHaveBeenCalled();
    });

    it('returns error for invalid id', async () => {
      const result = await updateGolfTravelItinerary({
        id: 'not-uuid',
        event_name: 'Test',
      });
      expect(result.success).toBe(false);
    });
  });

  // ========================================================================
  // deleteGolfTravelItinerary
  // ========================================================================
  describe('deleteGolfTravelItinerary', () => {
    const validId = '550e8400-e29b-41d4-a716-446655440000';

    it('deletes from golf_travel_itineraries', async () => {
      // Action does: auth → coach check → existence check → delete.
      // Seed data so the existence check finds the row and the delete returns ok.
      mockFromResult = createChainableMock({
        data: { id: validId, team_id: 'team-1' },
        error: null,
      });
      const result = await deleteGolfTravelItinerary(validId);
      expect(result.success).toBe(true);
      expect(mockFrom).toHaveBeenCalledWith('golf_travel_itineraries');
    });

    // UN-SKIPPED: `createChainableMock` now takes per-operation results, which is
    // all the parked TODO actually needed. The select-for-existence-check (and the
    // golf_team_coach_staff lookup behind validateCoachTeamAccess) succeed, while
    // the delete fails — the shape the single-result mock could not express.
    it('returns error when delete fails', async () => {
      mockFromResult = createChainableMock(
        // existence check + staff lookup both find a row
        { data: { id: validId, team_id: 'team-1' }, error: null },
        // ...and only the delete fails
        { delete: { data: null, error: { message: 'Delete failed' } } },
      );

      const result = await deleteGolfTravelItinerary(validId);

      expect(result.success).toBe(false);
      // The user-facing message, not the raw Postgres text — the action
      // deliberately does not leak `Delete failed` to the client.
      expect(result.error).toContain('Failed to delete');
      expect(result.error).not.toContain('Delete failed');
    });

    it('reports not-found before attempting a delete', async () => {
      // Guards the pair above from passing for the wrong reason: the error path
      // must be reachable only AFTER the existence check succeeds, so a missing
      // row has to produce a different message.
      mockFromResult = createChainableMock({ data: null, error: null });
      const result = await deleteGolfTravelItinerary(validId);
      expect(result.success).toBe(false);
      expect(result.error).toContain('Itinerary not found');
    });

    it('rejects non-UUID itinerary id', async () => {
      const result = await deleteGolfTravelItinerary('not-a-uuid');
      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid itinerary ID');
    });
  });

  // ========================================================================
  // Telling the travelers (HUB-C10)
  // ========================================================================
  describe('telling the travelers', () => {
    const id = '550e8400-e29b-41d4-a716-446655440000';
    const trip = { id, team_id: 'team-1', event_id: 'event-1', event_name: 'Fall Invitational', destination: 'Pinehurst', transportation_type: 'bus', departure_date: '2099-11-03', departure_time: '07:00:00', departure_location: null, return_date: '2099-11-05', return_time: null, hotel_name: null, hotel_address: null };
    /** The trip as it was, and as the save returns it. */
    const saving = (now: Record<string, unknown>) => {
      mockFromResult = createChainableMock({ data: trip, error: null }, { update: { data: { ...trip, ...now }, error: null } });
    };
    beforeEach(() => mockNotifyTrip.mockClear());

    it('a new leave time tells them once, with the old and the new time', async () => {
      saving({ departure_time: '06:15:00' });
      expect((await updateGolfTravelItinerary({ id, departure_time: '06:15', tell_travelers: true })).success).toBe(true);
      await vi.waitFor(() => expect(mockNotifyTrip).toHaveBeenCalledTimes(1));
      expect(mockNotifyTrip).toHaveBeenCalledWith(expect.anything(), { id, teamId: 'team-1', eventId: 'event-1' }, expect.objectContaining({ action: 'changed', body: 'Leaves at 6:15 AM, was 7:00 AM.' }));
    });

    it('new notes alone tell nobody, and neither does a save that did not ask to', async () => {
      saving({ notes: 'Bring rain gear' });
      await updateGolfTravelItinerary({ id, notes: 'Bring rain gear', tell_travelers: true });
      saving({ departure_time: '06:15:00' });
      await updateGolfTravelItinerary({ id, departure_time: '06:15' });
      await new Promise((r) => setTimeout(r, 0));
      expect(mockNotifyTrip).not.toHaveBeenCalled();
    });

    it('a removed trip tells them only when asked, and a trip already over tells nobody', async () => {
      mockFromResult = createChainableMock({ data: trip, error: null });
      await deleteGolfTravelItinerary(id);
      mockFromResult = createChainableMock({ data: { ...trip, departure_date: '2020-01-01', return_date: null }, error: null });
      await deleteGolfTravelItinerary(id, true);
      await new Promise((r) => setTimeout(r, 0));
      expect(mockNotifyTrip).not.toHaveBeenCalled();
      mockFromResult = createChainableMock({ data: trip, error: null });
      await deleteGolfTravelItinerary(id, true);
      await vi.waitFor(() => expect(mockNotifyTrip).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id }), expect.objectContaining({ action: 'removed' })));
    });
  });

  // ========================================================================
  // Expense CRUD
  // ========================================================================
  describe('createTravelExpense', () => {
    const validExpense: CreateExpenseInput = {
      team_id: '550e8400-e29b-41d4-a716-446655440000',
      category: 'lodging',
      description: 'Hotel for 3 nights',
      amount: 450.00,
      paid_by: 'team',
    };

    it('checks auth before creating expense', async () => {
      await createTravelExpense(validExpense);
      expect(mockGetUser).toHaveBeenCalled();
    });

    it('returns unauthorized when no user', async () => {
      // Not `...Once`: this action is `demoSafe`, so the wrapper resolves the
      // session for the shared-demo check BEFORE the implementation runs its
      // own auth check — two reads, not one. A one-shot mock was satisfied by
      // the first and left the second seeing the signed-in default, so the
      // action reported success for an unauthenticated caller. The scenario
      // being described is "nobody is signed in for this whole call", which is
      // what a persistent value says. `beforeEach` restores the default.
      mockGetUser.mockReturnValue({
        data: { user: null },
        error: null,
      });

      const result = await createTravelExpense(validExpense);
      expect(result.success).toBe(false);
      expect(result.error).toBe('Unauthorized');
    });

    it('returns success for valid expense', async () => {
      const result = await createTravelExpense(validExpense);
      expect(result.success).toBe(true);
    });

    it('validates amount must be positive', async () => {
      const result = await createTravelExpense({
        ...validExpense,
        amount: -10,
      });
      expect(result.success).toBe(false);
    });

    it('validates category enum', async () => {
      const result = await createTravelExpense({
        ...validExpense,
        category: 'invalid' as 'lodging',
      });
      expect(result.success).toBe(false);
    });

    // ---- DS-42 (B11-1): create was the last expense verb still gated on
    // "is a coach at all". golf_travel_expenses_coach_all is ORG-scoped RLS, so
    // that check let a men's-team coach INSERT onto the women's team with a
    // caller-supplied team_id. Same staff-strict wall as update/delete.
    it('runs the staff-strict team check on the caller-supplied team_id', async () => {
      await createTravelExpense(validExpense);
      expect(mockFrom).toHaveBeenCalledWith('golf_team_coach_staff');
    });

    it('rejects a team the coach is not staffed on', async () => {
      // No staff row for this coach/team, and no staff rows at all + no
      // organization_id on the coach row, so the legacy org fallback is dead too.
      mockFromResult = createChainableMock({ data: null, error: null });

      const result = await createTravelExpense(validExpense);
      expect(result.success).toBe(false);
      expect(result.error).toBe('Not authorized for this team');
    });

    it('rejects an itinerary belonging to a different team', async () => {
      // Staff lookup finds a row (coach IS staffed on their own team) but the
      // supplied itinerary belongs to a sibling team — the expense would
      // otherwise land in that team's list, summary and CSV export.
      mockFromResult = createChainableMock(
        { data: { id: 'new-1' }, error: null },
        { maybeSingle: { data: { id: 'staff-1', team_id: 'other-team' }, error: null } },
      );

      const result = await createTravelExpense({
        ...validExpense,
        itinerary_id: '550e8400-e29b-41d4-a716-446655440009',
      });
      expect(result.success).toBe(false);
      expect(result.error).toBe('Not authorized for this team');
    });

    it('accepts an itinerary on the same team', async () => {
      // Guards the test above from passing for the wrong reason.
      mockFromResult = createChainableMock(
        { data: { id: 'new-1' }, error: null },
        { maybeSingle: { data: { id: 'staff-1', team_id: validExpense.team_id }, error: null } },
      );

      const result = await createTravelExpense({
        ...validExpense,
        itinerary_id: '550e8400-e29b-41d4-a716-446655440009',
      });
      expect(result.success).toBe(true);
    });
  });

  describe('updateTravelExpense', () => {
    it('returns success for valid update', async () => {
      const result = await updateTravelExpense({
        id: '550e8400-e29b-41d4-a716-446655440000',
        amount: 500.00,
      });
      expect(result.success).toBe(true);
    });

    it('returns error for invalid id', async () => {
      const result = await updateTravelExpense({ id: 'bad', amount: 100 });
      expect(result.success).toBe(false);
    });
  });

  describe('deleteTravelExpense', () => {
    it('deletes from golf_travel_expenses', async () => {
      // DS-42 staff-strict wall: the action now looks up the expense's own
      // team_id (existence check) and re-verifies it via
      // validateCoachTeamAccess's golf_team_coach_staff lookup before the
      // delete — both go through `.maybeSingle()`, so seed that verb with a
      // matching team row. The eventual `.delete().eq(...)` isn't a
      // `maybeSingle` call, so it still resolves from the default result.
      mockFromResult = createChainableMock(
        { error: null },
        { maybeSingle: { data: { team_id: 'team-1' }, error: null } },
      );
      const result = await deleteTravelExpense('550e8400-e29b-41d4-a716-446655440002');
      expect(result.success).toBe(true);
      expect(mockFrom).toHaveBeenCalledWith('golf_travel_expenses');
    });

    it('rejects non-UUID expense id', async () => {
      const result = await deleteTravelExpense('bad-id');
      expect(result.success).toBe(false);
    });
  });

  // ========================================================================
  // Expense Queries
  // ========================================================================
  describe('getExpensesForItinerary', () => {
    it('returns empty array when no expenses', async () => {
      // DS-42: callerMayAccessTravelTeam needs the itinerary's team_id (fetched
      // via `.maybeSingle()`) and a matching golf_team_coach_staff row (also
      // `.maybeSingle()`) before the actual (non-maybeSingle) expenses query
      // below is even reached.
      mockFromResult = createChainableMock(
        { data: [], error: null },
        { maybeSingle: { data: { team_id: 'team-1' }, error: null } },
      );
      const result = await getExpensesForItinerary('550e8400-e29b-41d4-a716-446655440000');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('rejects non-UUID itinerary id', async () => {
      const result = await getExpensesForItinerary('bad-id');
      expect(result.success).toBe(false);
    });
  });

  describe('getExpensesForTeam', () => {
    it('returns empty array when no expenses', async () => {
      mockFromResult = createChainableMock({ data: [], error: null });
      const result = await getExpensesForTeam('550e8400-e29b-41d4-a716-446655440000');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });

    it('rejects non-UUID team id', async () => {
      const result = await getExpensesForTeam('bad-id');
      expect(result.success).toBe(false);
    });
  });

  describe('getExpenseSummary', () => {
    it('returns zeroed summary with no expenses', async () => {
      // DS-42: same team-access lookups as getExpensesForItinerary above.
      mockFromResult = createChainableMock(
        { data: [], error: null },
        { maybeSingle: { data: { team_id: 'team-1' }, error: null } },
      );
      const result = await getExpenseSummary('550e8400-e29b-41d4-a716-446655440000');
      expect(result.success).toBe(true);
      expect(result.data).toBeDefined();
      expect(result.data!.total).toBe(0);
      expect(result.data!.count).toBe(0);
      expect(result.data!.byCategory).toEqual({
        lodging: 0, transportation: 0, meals: 0,
        entry_fees: 0, equipment: 0, other: 0,
      });
      expect(result.data!.byPaidBy).toEqual({
        team: 0, player: 0, pending_reimbursement: 0, split: 0,
      });
    });

    it('aggregates expense amounts correctly', async () => {
      // DS-42: same team-access lookups as the two tests above — the actual
      // expense rows come back on the non-`maybeSingle` terminal call.
      mockFromResult = createChainableMock(
        {
          data: [
            { category: 'lodging', amount: '200', paid_by: 'team' },
            { category: 'meals', amount: '50', paid_by: 'player' },
            { category: 'lodging', amount: '100', paid_by: 'team' },
          ],
          error: null,
        },
        { maybeSingle: { data: { team_id: 'team-1' }, error: null } },
      );

      const result = await getExpenseSummary('550e8400-e29b-41d4-a716-446655440000');
      expect(result.success).toBe(true);
      expect(result.data!.total).toBe(350);
      expect(result.data!.count).toBe(3);
      expect(result.data!.byCategory.lodging).toBe(300);
      expect(result.data!.byCategory.meals).toBe(50);
      expect(result.data!.byPaidBy.team).toBe(300);
      expect(result.data!.byPaidBy.player).toBe(50);
    });
  });

  // ========================================================================
  // Budget
  // ========================================================================
  describe('setBudget', () => {
    it('returns success for valid budget', async () => {
      const result = await setBudget({
        itinerary_id: '550e8400-e29b-41d4-a716-446655440000',
        category: 'lodging',
        budgeted_amount: 1000,
      });
      expect(result.success).toBe(true);
    });

    it('validates amount is non-negative', async () => {
      const result = await setBudget({
        itinerary_id: '550e8400-e29b-41d4-a716-446655440000',
        category: 'meals',
        budgeted_amount: -50,
      });
      expect(result.success).toBe(false);
    });

    it('validates itinerary_id is UUID', async () => {
      const result = await setBudget({
        itinerary_id: 'not-a-uuid',
        category: 'lodging',
        budgeted_amount: 100,
      });
      expect(result.success).toBe(false);
    });
  });

  describe('getBudgetsForItinerary', () => {
    it('returns empty array when no budgets', async () => {
      mockFromResult = createChainableMock({ data: [], error: null });
      const result = await getBudgetsForItinerary('550e8400-e29b-41d4-a716-446655440000');
      expect(result.success).toBe(true);
      expect(result.data).toEqual([]);
    });
  });
});

describe('getItineraryForEvent: the event says when its trip leaves, comes back and where it stays (CAL-C14)', () => {
  const EVENT = '00000000-0000-4000-8000-0000000000e1';
  const ROW = { id: 't1', event_name: 'Fall Invitational', destination: 'Pinehurst', departure_date: '2026-10-09', departure_time: '06:30:00', return_date: '2026-10-12', return_time: '19:00:00', hotel_name: 'Mid Pines Inn' };
  const DETAILS = { leaves: { date: '2026-10-09', time: '06:30' }, returns: { date: '2026-10-12', time: '19:00' }, hotel: 'Mid Pines Inn' };
  const one = (data: unknown, error: unknown = null) => createChainableMock({ data, error });

  it('a coach gets them', async () => {
    mockTableOverrides = { golf_travel_itineraries: one(ROW), golf_coaches: one({ id: 'c1' }) };
    expect(await getItineraryForEvent(EVENT)).toEqual({ success: true, data: { id: 't1', event_name: 'Fall Invitational', destination: 'Pinehurst', details: DETAILS } });
  });

  it('a player on the event’s list gets them; one who isn’t gets the trip’s name and place only', async () => {
    mockTableOverrides = { golf_travel_itineraries: one(ROW), golf_coaches: one(null), golf_players: one({ id: 'p1' }), golf_event_attendance: one({ id: 'a1' }) };
    expect((await getItineraryForEvent(EVENT)).data?.details).toEqual(DETAILS);
    mockTableOverrides = { ...mockTableOverrides, golf_event_attendance: one(null) };
    expect((await getItineraryForEvent(EVENT)).data).toEqual({ id: 't1', event_name: 'Fall Invitational', destination: 'Pinehurst', details: null });
  });

  it('a check that fails gives the name and place only, and is reported', async () => {
    mockTableOverrides = { golf_travel_itineraries: one(ROW), golf_coaches: one(null), golf_players: one({ id: 'p1' }), golf_event_attendance: one(null, { message: 'down' }) };
    expect((await getItineraryForEvent(EVENT)).data?.details).toBeNull();
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('down'), expect.objectContaining({ action: 'getItineraryForEvent' }), 'warning');
    vi.mocked(logServerError).mockClear();
    mockTableOverrides = { golf_travel_itineraries: one(ROW), golf_coaches: one(null, { message: 'no coach read' }), golf_players: one(null) };
    expect((await getItineraryForEvent(EVENT)).data?.details).toBeNull();
    expect(logServerError).toHaveBeenCalledWith(expect.stringContaining('no coach read'), expect.objectContaining({ action: 'getItineraryForEvent' }), 'warning');
  });
});

// A blocked word, written ROT13 as the word filter's own list and tests are.
const rot13 = (s: string) => s.replace(/[a-zA-Z]/g, (c) => {
  const base = c <= 'Z' ? 65 : 97;
  return String.fromCharCode(((c.charCodeAt(0) - base + 13) % 26) + base);
});
const BLOCKED = rot13('lbh ner n snttbg');

describe('a trip checks the words the team reads (messages-06)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });
  const trip = { team_id: '550e8400-e29b-41d4-a716-446655440000', event_name: 'Spring trip', destination: 'Kiawah Island', transportation_type: 'bus' as const, departure_date: '2026-03-15', created_by: '550e8400-e29b-41d4-a716-446655440001' };

  it.each(['event_name', 'destination', 'notes'])('refuses a new trip and an edit over the %s, with nothing read or saved', async (field) => {
    const refusal = { success: false, error: OBJECTIONABLE_LANGUAGE_MESSAGE };
    expect(await createGolfTravelItinerary({ ...trip, [field]: BLOCKED })).toEqual(refusal);
    expect(await updateGolfTravelItinerary({ id: trip.team_id, [field]: BLOCKED })).toEqual(refusal);
    expect(mockFrom).not.toHaveBeenCalled();
  });
});
