/**
 * Takes private calendar links out of a Sentry event before it leaves the process.
 *
 * A calendar link is its own key: the last part of `/api/calendar/(coach|feeds)/<private part>` opens the calendar with
 * no sign-in. Sentry copies the address into many fields (request, contexts, breadcrumbs, transaction name, every span),
 * and some fields hold the private part without the address around it. So the event is read twice: first to learn every
 * private part it mentions, then to rewrite each text that holds the address or one of those parts.
 *
 * Used by `beforeSend`, `beforeSendTransaction` and, through `enforceLogAttributeAllowlist`, `beforeSendLog` on Node,
 * Edge and in the browser. It returns a copy and never changes
 * the event it is given. It does not catch its own errors: the SDK drops an event whose hook throws, so a failure here
 * sends nothing instead of sending the address.
 */
import { redactSensitiveUrl } from '@/lib/security/redact-url';

const REDACTED = '[redacted]';

/** The route's own name in code, stack frames and grouping. It holds nothing private and must stay readable. */
const ROUTE_NAME = /(\/api\/calendar\/(?:coach|feeds)\/(?:\[token\]|%5Btoken%5D))/i;

/** One or more slashes, each plain or percent-encoded once or more (an address carried inside another address's query). */
const SLASH = '(?:/|%(?:25)*2F)+';

/** A calendar address in any text. Group 1 is everything before the private part, group 2 the private part. */
const CALENDAR_ADDRESS = new RegExp(
  `(api${SLASH}calendar${SLASH}(?:coach|feeds)${SLASH})((?:(?!%(?:25)*(?:2F|3F|23|26))[^/?#&\\s"'<>\\\\])+)`,
  'gi',
);

/** The private part as a database filter: `feed_token=eq.<private part>` or `eq(feed_token, <private part>)`, or in Postgres' own messages. */
const DATABASE_FILTER = /(feed_token(?:%3D|[=()"',:\s\\]){1,6}(?:eq\.)?)([\w-]{16,})/gi;

/** Fields that hold a key by name, such as `params.token` and `feed_token`. */
const TOKEN_FIELD = /(?:^|[._-])token$/i;

/** Real private parts are 32 characters or more. A shorter one could be an ordinary word, so it is not searched for. */
const MIN_PRIVATE_PART = 16;

/** Large, fixed fields that hold no address. `sdkProcessingMetadata` is live SDK state that is not sent. */
const NOT_READ = new Set(['sdk', 'modules', 'debug_meta', 'sdkProcessingMetadata']);

/** With the punctuation that can follow it in a sentence. */
const isRouteName = (part: string) => /^(?:\[token\]|%5Btoken%5D)[).,:;\]]*$/i.test(part);

function decoded(text: string): string {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** What JSON would send for an object that turns itself into something else, such as a URL, a Date or a `Sentry.logger.fmt` text. */
function asSent(value: object): unknown {
  if (value instanceof String) return value.valueOf();
  const { toJSON } = value as { toJSON?: unknown };
  return typeof toJSON === 'function' ? toJSON.call(value) : value;
}

/** Undefined for text cut in the middle of a character, which cannot be encoded. */
function encoded(text: string): string | undefined {
  try {
    return encodeURIComponent(text);
  } catch {
    return undefined;
  }
}

/** Every string in the value, with the name of the field that holds it. Each object is visited once. */
function eachText(value: unknown, visit: (text: string, field: string) => void, field = '', seen = new Set<object>()): void {
  if (typeof value === 'string') return visit(value, field);
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  const sent = asSent(value);
  if (sent !== value) return eachText(sent, visit, field, seen);
  if (Array.isArray(value)) {
    for (const item of value) eachText(item, visit, field, seen);
    return;
  }
  for (const [key, item] of Object.entries(value)) {
    visit(key, '');
    eachText(item, visit, key, seen);
  }
}

function findPrivateParts(value: unknown): string[] {
  const found = new Set<string>();
  const add = (part: string) => {
    if (isRouteName(part)) return;
    // The part as written, without punctuation that follows it in a sentence, and in its decoded and encoded forms.
    for (const form of [part, /^[\w.~%-]+/.exec(part)?.[0] ?? '', /^[\w-]+/.exec(part)?.[0] ?? '']) {
      for (const spelling of [form, decoded(form), encoded(decoded(form))]) {
        if (spelling && spelling.length >= MIN_PRIVATE_PART) found.add(spelling);
      }
    }
  };
  eachText(value, (text, field) => {
    for (const match of text.matchAll(CALENDAR_ADDRESS)) add(match[2] ?? '');
    for (const match of text.matchAll(DATABASE_FILTER)) add(match[2] ?? '');
    if (TOKEN_FIELD.test(field) && /^[\w.~%-]+$/.test(text)) add(text);
  });
  // Longest first, so a shorter form never leaves the tail of a longer one behind.
  return [...found].sort((a, b) => b.length - a.length);
}

function cleanText(text: string, privateParts: readonly string[]): string {
  let out = text.replace(CALENDAR_ADDRESS, (whole, before: string, part: string) => (isRouteName(part) ? whole : before + REDACTED));
  for (const part of privateParts) out = out.replaceAll(part, REDACTED);
  // One address at a time: `redactSensitiveUrl` reads to the end of what it is given.
  return out.replace(/[^\s"'<>\\]+/g, (word) =>
    word
      .split(ROUTE_NAME)
      .map((piece) => (ROUTE_NAME.test(piece) ? piece : (redactSensitiveUrl(piece) ?? piece)))
      .join(''),
  );
}

function cleanValue(value: unknown, privateParts: readonly string[], done: Map<object, unknown>): unknown {
  if (typeof value === 'string') return cleanText(value, privateParts);
  if (value === null || typeof value !== 'object') return value;
  if (done.has(value)) return done.get(value);
  const sent = asSent(value);
  if (sent !== value) return cleanValue(sent, privateParts, done);
  if (Array.isArray(value)) {
    const copy: unknown[] = [];
    done.set(value, copy);
    for (const item of value) copy.push(cleanValue(item, privateParts, done));
    return copy;
  }
  const copy = {};
  done.set(value, copy);
  for (const [key, item] of Object.entries(value)) {
    // defineProperty, not assignment: a field named "__proto__" must stay an ordinary field.
    Object.defineProperty(copy, cleanText(key, privateParts), {
      value: cleanValue(item, privateParts, done),
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }
  return copy;
}

/** The event with no private calendar link in it. Anything that is not one is returned as it was. */
export function removePrivateLinks<T extends object>(event: T): T {
  const fields = Object.entries(event);
  const read = Object.fromEntries(fields.filter(([key]) => !NOT_READ.has(key)));
  const metadata = (event as { sdkProcessingMetadata?: { dynamicSamplingContext?: unknown } }).sdkProcessingMetadata;
  // The one part of the SDK's own state that is sent: it carries the transaction name in the envelope's header.
  const sampling = metadata?.dynamicSamplingContext;
  const privateParts = findPrivateParts([read, sampling]);
  const done = new Map<object, unknown>();
  return {
    ...event,
    ...(cleanValue(read, privateParts, done) as Partial<T>),
    ...(sampling ? { sdkProcessingMetadata: { ...metadata, dynamicSamplingContext: cleanValue(sampling, privateParts, done) } } : {}),
  };
}
