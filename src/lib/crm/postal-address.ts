/** "12 Main Street, Suite 4, Springfield, NC 27000". The ZIP code can be missing, which is how some were written. */
const ADDRESS = /\b\d{1,6} [A-Z][\w.' -]{2,40}?,(?: [\w.# -]{2,30},)? [A-Z][\w.' -]{1,30}, [A-Z]{2}\b(?: \d{5}(?:-\d{4})?)?/g;

/** The US postal addresses in a text or in HTML, exactly as written there, each once. */
export const addressesIn = (text: string): string[] => [...new Set(text.match(ADDRESS) ?? [])];

/** Whether a text has a postal address in it, however it is written. */
export const hasPostalAddress = (text: string): boolean =>
  /\b\d{1,6}\s+[A-Za-z0-9.'\- ]{3,40}\b(st|street|ave|avenue|rd|road|blvd|boulevard|dr|drive|ln|lane|way|ct|court|suite|ste|floor)\b/i.test(text) ||
  /\b[A-Z][a-z]+,?\s+(?:[A-Z]{2})\s+\d{5}(?:-\d{4})?\b/.test(text);
