/**
 * Keeps private links away from the usage tools (PostHog, Datadog, Vercel).
 *
 * Reset, join and invite links carry a working code, in the query or in the path. The tools read the whole address by
 * themselves, so there are two guards, and every tool uses both:
 *  1. `isPrivateLinkPage`: on these pages the tools do not start and count nothing.
 *  2. `cleanAddress`: everywhere else, the address each tool sends has no query, no fragment and no code in its path.
 * Crash reports (Sentry) are not a usage tool and have their own clean-up in remove-private-links.ts and redact-pii.ts.
 */

const SPORTS = 'golf|baseball|lifting';

/** Sign-in, reset, join and invite pages, for every sport. Whole path segments only. */
const PRIVATE_PAGE = new RegExp(
  `^/(?:(?:${SPORTS})/(?:login|forgot-password|reset-password|confirm-email|complete-signup|join|staff/join)|baseball/packet|auth)(?:/|$)`,
);

/** Codes that sit in the path: join and staff invite links, shared packets, calendar feeds. */
const CODE_IN_PATH = new RegExp(
  `(/(?:(?:${SPORTS})/(?:staff/)?join|baseball/packet|api/calendar/(?:coach|feeds))/)[^/?#"'\\s]+`,
  'g',
);

/** Sign-up can be opened from a join link with the team code in its query. */
const CODE_FIELDS = ['code', 'joinCode', 'token', 'token_hash', 'access_token', 'refresh_token'];

/** True where the address itself may be a key, so no usage tool starts there. */
export function isPrivateLinkPage(pathname: string | null | undefined, search = ''): boolean {
  if (pathname && PRIVATE_PAGE.test(pathname)) return true;
  const params = new URLSearchParams(search);
  return CODE_FIELDS.some((field) => params.has(field));
}

/**
 * An address safe to send to an outside company: no fragment, no code in the path, and no query except the `utm_`
 * fields a campaign link carries. Values that are not addresses ("$direct") come back as they are.
 */
export function cleanAddress(address: string): string {
  const [beforeFragment = ''] = address.split('#', 1);
  const queryStart = beforeFragment.indexOf('?');
  const path = (queryStart === -1 ? beforeFragment : beforeFragment.slice(0, queryStart)).replace(CODE_IN_PATH, '$1[code]');
  if (queryStart === -1) return path;
  const campaign = beforeFragment
    .slice(queryStart + 1)
    .split('&')
    .filter((pair) => pair.startsWith('utm_'));
  return campaign.length > 0 ? `${path}?${campaign.join('&')}` : path;
}

/** The same for addresses inside a longer text, such as an error message. */
export function cleanAddressesInText(text: string): string {
  return text.replace(/https?:\/\/[^\s"'<>)]+/g, cleanAddress);
}

const ADDRESS_KEY = /(?:url|referrer|pathname|href)$/i;

/**
 * Cleans every address in an analytics event's properties, nested ones included: `$current_url`, `$referrer`,
 * `$pathname`, `$session_entry_url`, the first-visit copies under `$set_once`, and the link targets of clicked elements.
 */
export function cleanEventProperties<T>(value: T, key = ''): T {
  if (typeof value === 'string') {
    if (key === '$elements_chain') {
      return value.replace(/href="([^"]*)"/g, (_match, href: string) => `href="${cleanAddress(href)}"`) as T;
    }
    return (ADDRESS_KEY.test(key) ? cleanAddress(value) : value) as T;
  }
  if (Array.isArray(value)) return value.map((item) => cleanEventProperties(item, key)) as T;
  if (value && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, cleanEventProperties(v, k)])) as T;
  }
  return value;
}
