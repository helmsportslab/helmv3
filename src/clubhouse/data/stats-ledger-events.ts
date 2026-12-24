import 'server-only';
import type { createClient } from '@/lib/supabase/server';
import { chLogServer } from '../lib/track-server';
import { loadCalendarTournaments } from './calendar-tournaments';
import { ledgerEvents, type ChLedgerEvent } from './stats-ledger';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Upper bound on the tournaments read: a season's schedule is a few dozen at most. */
const MAX_EVENTS = 200;

/**
 * The Strokes ledger's tournaments (DATA-CONTRACT "Tournaments"): the team's tournaments, names and dates, that start in the
 * window, and the next one after today, whether they are set up under Tournaments or are only on the calendar. Its own failure: `eventsError` is set and the page renders without pins; this never
 * throws, so a failed read never fails the page.
 */
export async function loadLedgerEvents(
  supabase: Supabase,
  teamId: string,
  window: { from: string | null; today: string; zone: string },
): Promise<{ events: ChLedgerEvent[]; nextEvent: ChLedgerEvent | null; eventsError: boolean }> {
  try {
    let q = supabase.from('golf_tournaments').select('id, name, start_date, end_date').eq('team_id', teamId);
    // Only what the ledger can show: from the window's first round on (the next event is after today, so it is included).
    if (window.from) q = q.gte('start_date', window.from);
    else q = q.gt('start_date', window.today);
    const [{ data, error }, calendar] = await Promise.all([
      q.order('start_date', { ascending: true }).order('id', { ascending: true }).range(0, MAX_EVENTS - 1),
      loadCalendarTournaments(supabase, teamId, { from: window.from ?? window.today, today: window.today, zone: window.zone }),
    ]);
    if (error || calendar.error) {
      chLogServer('stats', 'ledgerEvents', error ?? calendar.error);
      return { events: [], nextEvent: null, eventsError: true };
    }
    const tournaments: ChLedgerEvent[] = ((data ?? []) as Array<{ id: string; name: string | null; start_date: string | null; end_date: string | null }>)
      .filter((r) => r.start_date && r.name)
      .map((r) => ({ id: r.id, name: r.name!, startDate: r.start_date!.slice(0, 10), endDate: (r.end_date ?? r.start_date!).slice(0, 10) }));
    const onCalendar = calendar.groups.map((g): ChLedgerEvent => ({ id: g.eventIds[0]!, name: g.title, startDate: g.first, endDate: g.last, source: 'calendar' }));
    return { ...ledgerEvents([...tournaments, ...onCalendar], window.from, window.today), eventsError: false };
  } catch (err) {
    chLogServer('stats', 'ledgerEvents', err);
    return { events: [], nextEvent: null, eventsError: true };
  }
}
