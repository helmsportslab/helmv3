/** Calendar dates as YYYY-MM-DD, and the days a span or a repeating busy block covers: the Clubhouse calendar and the calendar link share them. */

function parts(date: string): [number, number, number] {
  const [y, m, d] = date.split('-').map(Number);
  return [y!, m!, d!];
}
function utc(date: string): Date {
  const [y, m, d] = parts(date);
  return new Date(Date.UTC(y, m - 1, d, 12));
}
const iso = (d: Date) => d.toISOString().slice(0, 10);

export function addDays(date: string, n: number): string {
  const d = utc(date);
  d.setUTCDate(d.getUTCDate() + n);
  return iso(d);
}

/**
 * The days of a span that fall inside the loaded window, first to last. The span's own ends may lie outside it (a season
 * block that began in the autumn), so it starts at the window's first day and stops at the window's last. It had a cap of
 * 62 days counted from the clamped start; the window is now the month grid and 42 days either side (up to 126 days), so a
 * long block was cut 62 days in and left the current month empty (6 Dec 2026). The window is the bound, as the loop's
 * own `d > to` break already said; a day-count guard only stops a malformed row.
 */
export function spanDaysInWindow(first: string, last: string, win: { from: string; to: string }): string[] {
  const out: string[] = [];
  for (let d = first < win.from ? win.from : first, n = 0; d <= last && d <= win.to && n < 400; d = addDays(d, 1), n++) out.push(d);
  return out;
}

/** Sunday that starts the week containing `date`. */
export function weekStart(date: string): string {
  return addDays(date, -utc(date).getUTCDay());
}

/**
 * Dates a blocked-time row covers inside [from, to]: one-off spans day by day,
 * and daily or weekly (by weekday) rules expanded, bounded by UNTIL, COUNT and
 * a hard cap. Monthly rules fall back to the first occurrence.
 */
export function expandBusyDates(
  row: { start_date: string; end_date: string },
  rule: { frequency: 'daily' | 'weekly' | 'biweekly' | 'monthly'; weekdays?: number[]; until?: string; count?: number; interval?: number } | null,
  from: string,
  to: string,
): string[] {
  if (!rule) {
    return spanDaysInWindow(row.start_date, row.end_date, { from, to });
  }
  const out: string[] = [];
  // parseRecurrenceRule already returns UNTIL as an inclusive YYYY-MM-DD.
  const last = rule.until ?? null;
  const startDow = new Date(`${row.start_date}T12:00:00Z`).getUTCDay();
  const days = rule.frequency === 'daily' ? [0, 1, 2, 3, 4, 5, 6] : rule.weekdays?.length ? rule.weekdays : [startDow];
  const step = rule.frequency === 'biweekly' ? 2 : rule.frequency === 'weekly' ? (rule.interval ?? 1) : 1;
  if (rule.frequency === 'monthly') return row.start_date >= from && row.start_date <= to ? [row.start_date] : [];
  let seen = 0;
  for (let d = row.start_date, n = 0; n < 740; d = addDays(d, 1), n++) {
    if (last && d > last) break;
    if (d > to) break;
    const weeks = Math.floor((Date.parse(`${d}T12:00:00Z`) - Date.parse(`${weekStart(row.start_date)}T12:00:00Z`)) / (7 * 86400000));
    if (!days.includes(new Date(`${d}T12:00:00Z`).getUTCDay()) || weeks % step !== 0) continue;
    seen++;
    if (rule.count && seen > rule.count) break;
    if (d >= from) out.push(d);
  }
  return out;
}
