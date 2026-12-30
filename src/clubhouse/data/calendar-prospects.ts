import type { ChCalEvent } from '../screens/calendar/model';
import { fullName } from './season';

/** The columns a coach's calendar reads of a prospect: who, and the dated next step (Recruiting's own fields). */
export const PROSPECT_STEP_COLUMNS = 'id, first_name, last_name, next_step_label, next_step_date';

export interface ChProspectStepRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  next_step_label: string | null;
  next_step_date: string | null;
}

/**
 * Prospects' dated next steps on a coach's calendar (REC-C3): a visit day was written on the prospect and appeared nowhere else. One
 * all-day row on its day, read-only here, opening Recruiting. It is a layer of the coach's page and never a `golf_events` row, since
 * players read events. Its type is `busy`, the one kind only a coach's calendar carries, so every count, copy and export of the team's
 * events already leaves it out. Pure (no server-only), so the loader and the tests share it.
 */
export function prospectStepRows(rows: readonly ChProspectStepRow[], range: { from: string; to: string }): ChCalEvent[] {
  return rows.flatMap((r) => {
    const date = r.next_step_date?.slice(0, 10);
    if (!date || date < range.from || date > range.to) return [];
    const name = r.first_name || r.last_name ? fullName(r) : 'Prospect';
    const step = r.next_step_label?.trim() || 'Next step';
    return {
      id: `prospect-${r.id}`,
      type: 'busy' as const,
      title: `${name} · ${step}`,
      date,
      start: null,
      end: null,
      allDay: true,
      location: null,
      notes: null,
      recurring: null,
      people: [],
      rsvp: {},
      rsvpRequired: false,
      owner: null,
      busyOnly: false,
      instructor: null,
      pattern: null,
      canEdit: false,
      cancelled: false,
      seriesId: null,
      startIso: `${date}T00:00:00Z`,
      span: null,
      prospect: { id: r.id, name, step },
    };
  });
}
