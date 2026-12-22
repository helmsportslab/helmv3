/**
 * P-5: a tournament's days in words, on calendar dates (YYYY-MM-DD, no zone). One implementation for the calendar
 * editor's receipt and lock line and for the invitation copy the server action writes.
 */
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const;
const at = (d: string) => new Date(`${d}T12:00:00Z`);
const dow = (d: string) => DOW[at(d).getUTCDay()]!;
const mon = (d: string) => MON[at(d).getUTCMonth()]!;
const dnum = (d: string) => at(d).getUTCDate();

/** "Thu, Nov 5". */
export const shortDay = (d: string) => `${dow(d)}, ${mon(d)} ${dnum(d)}`;

/** "Thu, Nov 5 to Sat 7", "Sat, Oct 31 to Mon, Nov 2", or one day "Thu, Nov 5". */
export function rangeText(first: string, last: string): string {
  if (first === last) return shortDay(first);
  return mon(first) === mon(last) ? `${shortDay(first)} to ${dow(last)} ${dnum(last)}` : `${shortDay(first)} to ${shortDay(last)}`;
}
