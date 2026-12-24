import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { tourTable } from '@/lib/golf/tournaments/db';
import { calendarEntryOf, setupGroups, type ChTourSetupGroup } from '../screens/tournaments/setup-groups';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Upper bound on the read: a season's schedule is a few dozen at most. */
const MAX_EVENTS = 200;

/** The day before a YYYY-MM-DD, so a read by UTC time never misses an entry that starts late that evening on the team's clock. */
const dayBefore = (day: string) => new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString();

/**
 * The tournaments that live only on the team's calendar: nobody has set them up under Tournaments yet. The same entries Tournaments
 * offers under "Set up from calendar": series and cancelled events left out, each entry read with its own first and last day on the
 * team's clock, consecutive days of one event joined into one. `from` (YYYY-MM-DD) is a floor, not a cut: the caller keeps the days it
 * wants. Throws nothing; `error` says a read failed.
 */
export async function loadCalendarTournaments(
  supabase: Supabase,
  teamId: string,
  opts: { from: string; today: string; zone: string },
): Promise<{ groups: ChTourSetupGroup[]; error: unknown }> {
  const events = await supabase
    .from('golf_events')
    .select('id, title, start_time, end_time, all_day')
    .eq('team_id', teamId)
    .eq('event_type', 'tournament')
    .neq('status', 'cancelled')
    .is('recurrence_rule', null)
    .is('parent_event_id', null)
    .gte('start_time', dayBefore(opts.from))
    .order('start_time', { ascending: true })
    .order('id', { ascending: true })
    .range(0, MAX_EVENTS - 1);
  if (events.error) return { groups: [], error: events.error };
  const rows = events.data ?? [];
  if (!rows.length) return { groups: [], error: null };
  // A calendar entry that is a set-up tournament's round belongs to that tournament, which carries its own name and days.
  const rounds = await tourTable(supabase, 'golf_tournament_rounds')
    .select('round_event_id')
    .in(
      'round_event_id',
      rows.map((r) => r.id),
    );
  if (rounds.error) return { groups: [], error: rounds.error };
  const tracked = new Set(((rounds.data ?? []) as unknown as Array<{ round_event_id: string }>).map((r) => r.round_event_id));
  return { groups: setupGroups(rows.filter((r) => !tracked.has(r.id)).map((r) => calendarEntryOf(r, opts.zone)), opts.today), error: null };
}
