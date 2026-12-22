/** Where a coach books a call with us, unless Settings names another page. The website and every email send people here through `/book`. */
export const BOOKING_LINK = 'https://calendar.app.google/s9DBb3bKD2teLLBT7';

/**
 * What a template carries: our own address, which records who opened it and then sends them on. Google tells nobody that
 * its booking page was opened, so a bare link to it leaves no trace.
 */
export const BOOK_IN_EMAIL = 'https://helmsportslabs.com/book';

/** Ours, or one of Google's short links to a booking page, as the older templates have them. */
const TO_BOOK = /https:\/\/(?:calendar\.app\.google\/[\w-]+|helmsportslabs\.com\/book(?![\w/?-]))/g;

/**
 * Any booking link in a template becomes this coach's own. It names them by id, not by address: nobody can guess one, so
 * nobody can look at our times in a coach's name, and no address ends up in a log.
 */
export const withOurBookingLink = (body: string, coachId: string): string => body.replace(TO_BOOK, coachId ? `${BOOK_IN_EMAIL}?c=${coachId}` : BOOK_IN_EMAIL);

const PAGES = ['calendar.app.google', 'calendar.google.com', 'calendly.com', 'cal.com', 'meetings.hubspot.com'];

/** The page to send people on to: the one saved in Settings when it is a booking page, or ours. Never what a visitor asks for. */
export function bookingPage(saved: string | null | undefined): string {
  const url = saved?.trim() ?? '';
  if (!URL.canParse(url)) return BOOKING_LINK;
  const { protocol, hostname, username } = new URL(url);
  return protocol === 'https:' && !username && PAGES.some((page) => hostname === page || hostname.endsWith(`.${page}`)) ? url : BOOKING_LINK;
}

/** The link after someone asked for a demo on the website. Relative, so it also works on a preview. */
export const bookAfterRequest = (source: string) => `/book?src=${source}`;
