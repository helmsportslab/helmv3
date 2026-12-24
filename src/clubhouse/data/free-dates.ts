'use server';

import { z } from 'zod';
import { getGolfSessionProfile } from '@/lib/auth/session';
import { MAX_SERIES_OCCURRENCES } from '@/lib/golf/recurrence';
import { resolveClubhouseTeam } from '../routes/team';
import { freeCheck, type ChFreeCheck } from '../screens/calendar/free-check';
import { addDays } from '../screens/calendar/model';
import { chLogServer } from '../lib/track-server';
import { loadCalendar } from './calendar';

const schema = z.object({
  invited: z.array(z.string().uuid()).min(1).max(200),
  dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1).max(MAX_SERIES_OCCURRENCES),
  win: z.tuple([z.number().min(0).max(24), z.number().min(0).max(24)]),
  ignoreId: z.string().uuid().optional(),
});

/** Each read covers about 18 weeks, so this reaches a year past the days already loaded. */
const MAX_READS = 4;

/**
 * Who is free on dates the calendar has not loaded: a repeating event's later dates, or a day months out (CAL-C09). The
 * same reads and the same check as the loaded days, under the coach's own RLS-scoped client; the role and the team come
 * from the session, never from the browser. A date missing from the answer was not checked, and the editor says so.
 */
export async function checkFreeDates(input: z.input<typeof schema>): Promise<ChFreeCheck[]> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) return [];
  const { invited, win, ignoreId } = parsed.data;
  const out: ChFreeCheck[] = [];
  try {
    const session = await getGolfSessionProfile();
    if (!session) return [];
    const team = await resolveClubhouseTeam(session);
    if (team?.role !== 'coach') return [];
    let left = [...new Set(parsed.data.dates)].sort();
    for (let i = 0; i < MAX_READS && left.length; i++) {
      // The window reaches 42 days back from the anchor's month, so this anchor starts it on or before the first date.
      const data = await loadCalendar({ role: 'coach', teamId: team.teamId, viewerPlayerId: null, coachId: team.coachId, view: 'week', date: addDays(left[0]!, 42) });
      if (data.eventsError || data.settingsError || data.classesError || data.membersError) break;
      const known = new Set(data.people.map((p) => p.id));
      const asked = invited.filter((id) => known.has(id));
      const inside = left.filter((d) => d >= data.range.from && d <= data.range.to);
      if (!inside.length) break;
      for (const date of inside) out.push(freeCheck({ events: data.events, terms: data.classTerms ?? {}, invited: asked, date, win, ignoreId }));
      left = left.filter((d) => !inside.includes(d));
    }
  } catch (err) {
    chLogServer('calendar', 'freeDates', err, 'calendar');
  }
  return out;
}
