/** The ranges an empty schedule names, as they read after "No events". */
export type NoEventsRange =
  | 'today'
  | 'this week'
  | 'this month'
  | 'left this week'
  | 'on this day'
  | 'in this range'
  | 'in the next 7 days'
  | 'in the next four months'
  | 'coming up'
  | 'yet';

/**
 * #2912 (UI Constitution: "Empty states say what will appear", "Voice is constant"): one phrase per empty situation, from
 * one place. An empty schedule is "No events" and its range, as Apple Calendar says it ("No events today", "No events
 * this week", "No events coming up"), never "Nothing scheduled" in one card and "Nothing on the calendar" in the next.
 * An empty feed is "Nothing new", never "You’re all caught up" (the stock inbox line Messages already avoids).
 */
export const EMPTY_COPY = {
  noEvents: (range?: NoEventsRange) => (range ? `No events ${range}` : 'No events'),
  feedEmpty: 'Nothing new',
} as const;
