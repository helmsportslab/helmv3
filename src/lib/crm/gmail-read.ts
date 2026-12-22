import 'server-only';
import { importPKCS8, SignJWT } from 'jose';
import type { Json } from '@/lib/types';
import { logServerError } from '@/lib/server-error-logger';
import { isOwnContact } from './activity-model';

// ============================================================================
// GMAIL API READ — mirror coach replies from the real admin@ mailbox into the
// CRM, WITHOUT changing what coaches see.
// ============================================================================
//
// Product decision (Nick, 2026-07-20): outreach must stay personal — Reply-To
// remains the real mailbox (admin@helmsportslabs.com), NOT a Resend-inbound
// address. That keeps replies out of the Resend webhook forever, so the CRM
// ingests them from the source instead: this module reads the impersonated
// mailbox's inbox via the SAME domain-wide-delegation service account used by
// gmail-send.ts, and the ingest-gmail-replies cron mirrors coach replies into
// crm_replies.
//
// ONE-TIME SETUP (Workspace Admin, else every call 403s and the cron no-ops):
//   Admin console -> Security -> Access and data control -> API controls ->
//   Domain-wide delegation -> edit the existing service-account client ->
//   ADD scope: https://www.googleapis.com/auth/gmail.readonly
// Uses the same env as sending: GMAIL_SA_CLIENT_EMAIL / GMAIL_SA_PRIVATE_KEY /
// GMAIL_SEND_AS. Nothing here can send, delete, or modify mail.
//
// READ-ONLY INVARIANT: the JWT is minted for gmail.readonly ONLY, and every
// Gmail call in this file goes through gmailGet(), which hard-codes an HTTP
// GET. Do not add a transport helper that takes a method — a mutating call
// here would touch a real founder mailbox. The 2026-07-24 additions below
// (automation headers, original-case sender) are extra PARSING of the same GET
// response and add no new API surface.
// ============================================================================

const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

export function isGmailReadConfigured(): boolean {
  return Boolean(
    process.env.GMAIL_SA_CLIENT_EMAIL &&
      process.env.GMAIL_SA_PRIVATE_KEY &&
      process.env.GMAIL_SEND_AS,
  );
}

function privateKeyPem(): string {
  return (process.env.GMAIL_SA_PRIVATE_KEY ?? '').replace(/\\n/g, '\n').trim();
}

// Separate token cache from gmail-send.ts — different scope, different token.
let cached: { token: string; expMs: number } | null = null;

async function getReadToken(): Promise<string> {
  if (cached && cached.expMs > Date.now() + 60_000) return cached.token;
  const saEmail = process.env.GMAIL_SA_CLIENT_EMAIL!;
  const sendAs = process.env.GMAIL_SEND_AS!;
  const key = await importPKCS8(privateKeyPem(), 'RS256');
  const nowSec = Math.floor(Date.now() / 1000);
  const assertion = await new SignJWT({ scope: SCOPE })
    .setProtectedHeader({ alg: 'RS256', typ: 'JWT' })
    .setIssuer(saEmail)
    .setSubject(sendAs)
    .setAudience(TOKEN_URL)
    .setIssuedAt(nowSec)
    .setExpirationTime(nowSec + 3600)
    .sign(key);
  // Google's token endpoint returns a bare `500 {"error": "internal_failure"}`
  // now and then (2026-12-07 13:20Z and 2026-12-08 20:20Z, Bridge 9a6ca58c /
  // 5d9ca21a). Throwing on the first one failed the whole hourly run, so the
  // exchange retries the same transient statuses gmailGet() does. A 4xx still
  // throws at once: see below.
  let res: Response | null = null;
  let transportError: Error | null = null;
  for (let attempt = 0; attempt <= GMAIL_RETRY_DELAYS_MS.length; attempt += 1) {
    if (attempt > 0) {
      const delay = GMAIL_RETRY_DELAYS_MS[attempt - 1] ?? 0;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    try {
      res = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion }),
      });
      transportError = null;
    } catch (err) {
      // Transport-level failure (DNS, socket reset). Same class as a 5xx.
      res = null;
      transportError = err instanceof Error ? err : new Error(String(err));
      continue;
    }
    if (res.ok || !isRetryableGmailStatus(res.status)) break;
  }
  if (!res) throw transportError ?? new Error('Gmail read token exchange failed: no response');
  if (!res.ok) {
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    // A 4xx here almost always means the gmail.readonly scope has not been
    // added to the DWD client yet (see header) — callers treat it as "not
    // configured", not as a crash.
    throw new Error(`Gmail read token exchange failed (${res.status}): ${detail}`);
  }
  const json = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: json.access_token, expMs: Date.now() + json.expires_in * 1000 };
  return json.access_token;
}

/**
 * Statuses worth trying again. Gmail returns a bare `backendError` 500 on
 * individual messages fairly regularly — one did exactly that on
 * 2026-08-19T23:01Z and took the whole ingest run down with it.
 *
 * 4xx is deliberately excluded. A 403 means the `gmail.readonly` scope has
 * not been granted on the DWD client (see the setup block in this file's
 * header) and a 404 means the message is gone; retrying either burns the
 * cron's 120s budget to arrive at the same answer.
 */
function isRetryableGmailStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

/** Small fixed backoff — the cron's whole budget is 120s, so this stays tiny. */
const GMAIL_RETRY_DELAYS_MS = [250, 1000];

/**
 * The ONLY Gmail transport in this module. The GET is hard-coded — read the
 * read-only invariant in the file header before adding anything here.
 *
 * Retries transient upstream faults; a non-retryable status throws on the
 * first response, exactly as before.
 */
async function gmailGet<T>(token: string, path: string): Promise<T> {
  let lastError: Error | null = null;
  for (let attempt = 0; attempt <= GMAIL_RETRY_DELAYS_MS.length; attempt += 1) {
    if (attempt > 0) {
      const delay = GMAIL_RETRY_DELAYS_MS[attempt - 1] ?? 0;
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    } catch (err) {
      // Transport-level failure (DNS, socket reset). Same class as a 5xx.
      lastError = err instanceof Error ? err : new Error(String(err));
      continue;
    }
    if (res.ok) return (await res.json()) as T;
    const detail = (await res.text().catch(() => '')).slice(0, 300);
    // Without the search itself, which can name a coach.
    lastError = new Error(`Gmail API ${path.split('?')[0]} failed (${res.status}): ${detail}`);
    if (!isRetryableGmailStatus(res.status)) throw lastError;
  }
  throw lastError ?? new Error(`Gmail API ${path.split('?')[0]} failed`);
}

/**
 * Fetch one batch of message details WITHOUT letting a single poisoned message
 * sink the batch.
 *
 * `Promise.all` rejects on the first rejection, so one message's 500 discarded
 * every other message fetched alongside it AND propagated out of the cron's
 * try/catch as `Cron failed: ingest-gmail-replies` — an entire run lost to one
 * bad id. Skipping is safe and self-healing: `crm_replies.message_id` and
 * `crm_unmatched_inbound.message_id` are both UNIQUE, so the next scheduled
 * run re-reads the same window and picks up whatever was skipped for free.
 */
async function fetchMessageBatch(
  refs: Array<{ id: string }>,
  fetchOne: (id: string) => Promise<GmailMessage>,
): Promise<{ messages: GmailMessage[]; skipped: number; firstError: string | null }> {
  const settled = await Promise.allSettled(refs.map((ref) => fetchOne(ref.id)));
  const messages: GmailMessage[] = [];
  let skipped = 0;
  let firstError: string | null = null;
  for (const outcome of settled) {
    if (outcome.status === 'fulfilled') {
      messages.push(outcome.value);
      continue;
    }
    skipped += 1;
    if (firstError === null) {
      firstError =
        outcome.reason instanceof Error ? outcome.reason.message : String(outcome.reason);
    }
  }
  return { messages, skipped, firstError };
}

/**
 * One log line for a whole run's skipped messages, not one per message —
 * trading a single cron-failure incident for N per-message incidents would
 * not be an improvement. Warning, not error: the run succeeded and the next
 * one re-reads the same window.
 */
async function reportSkippedMessages(
  scope: string,
  skipped: number,
  firstError: string | null,
): Promise<void> {
  if (skipped === 0) return;
  await logServerError(
    `${scope}: skipped ${skipped} message(s) after retries; first error: ${firstError ?? 'unknown'}`,
    { action: 'cron.ingest_gmail_replies', featureArea: 'crm', source: 'cron' },
    'warning',
  ).catch(() => {});
}

interface GmailHeader { name: string; value: string }
interface GmailPart {
  mimeType?: string;
  body?: { data?: string };
  parts?: GmailPart[];
}
interface GmailMessage {
  id: string;
  threadId: string;
  internalDate?: string;
  payload?: GmailPart & { headers?: GmailHeader[] };
}

function header(msg: GmailMessage, name: string): string | null {
  const h = msg.payload?.headers?.find((x) => x.name.toLowerCase() === name.toLowerCase());
  return h?.value ?? null;
}

function b64urlDecode(data: string): string {
  return Buffer.from(data.replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
}

/** Depth-first: first text/plain part's body, else first text/html. */
function extractBodies(part: GmailPart | undefined): { text: string | null; html: string | null } {
  let text: string | null = null;
  let html: string | null = null;
  const walk = (p: GmailPart | undefined) => {
    if (!p) return;
    if (p.mimeType === 'text/plain' && p.body?.data && text === null) text = b64urlDecode(p.body.data);
    if (p.mimeType === 'text/html' && p.body?.data && html === null) html = b64urlDecode(p.body.data);
    for (const child of p.parts ?? []) walk(child);
  };
  walk(part);
  return { text, html };
}

/**
 * First `message/delivery-status` part's raw text (RFC 3464 DSN). Mirrors
 * extractBodies()'s depth-first walk shape — that walker only matches
 * text/plain and text/html and silently skips this part, which is where a
 * standards-conformant DSN actually reports the failed address(es).
 */
function extractDeliveryStatus(part: GmailPart | undefined): string | null {
  let out: string | null = null;
  const walk = (p: GmailPart | undefined) => {
    if (!p || out !== null) return;
    if (p.mimeType === 'message/delivery-status' && p.body?.data) {
      out = b64urlDecode(p.body.data);
      return;
    }
    for (const child of p.parts ?? []) walk(child);
  };
  walk(part);
  return out;
}

/**
 * "Nick Rini <nick@x.com>" -> "nick@x.com", ORIGINAL CASING PRESERVED.
 *
 * Split out of parseAddress() on 2026-07-24 so the ingest cron can store a
 * sender exactly as it arrived. crm_coaches.email keeps whatever casing the
 * import CSV had, and the mismatch between that and the lowercased form below
 * is precisely what made every mixed-case coach row unmatchable — keeping the
 * original around makes that diagnosable from the captured row itself rather
 * than only from the Gmail UI.
 */
export function parseAddressPreserveCase(raw: string | null): string | null {
  if (!raw) return null;
  const m = raw.match(/<([^>]+)>/);
  return (m?.[1] ?? raw).trim() || null;
}

/** "Nick Rini <nick@x.com>" -> "nick@x.com" (lowercased). */
export function parseAddress(raw: string | null): string | null {
  return parseAddressPreserveCase(raw)?.toLowerCase() || null;
}

// ---------------------------------------------------------------------------
// Automation / bounce detection
// ---------------------------------------------------------------------------
//
// The ingest cron now captures mail from senders that do NOT match a coach
// (crm_unmatched_inbound) instead of dropping it — that is the whole point of
// the fix, since a cold prospect emailing admin@ used to vanish with no row
// and no log. But an inbox is mostly machines: bounce notifications, vacation
// auto-replies, no-reply@ blasts. Without a filter the new table fills with
// noise and nobody reads it, which reintroduces the original failure by a
// different route.
//
// DELIBERATELY NARROW. A false positive here silently discards a real buying
// signal — the exact failure mode this workstream exists to fix. A false
// negative just costs one junk row an admin can ignore. So the sender list
// holds only local-parts that are machines by convention (RFC 5321 postmaster,
// RFC 3834 no-reply style, bounce daemons) and NOT plausible-but-shared human
// mailboxes like info@, support@, athletics@ or notifications@ — a college
// coach really does reply from addresses like those.

/** Local-parts that are machines by convention. Exact match, after +tag strip. */
const AUTOMATED_SENDER_LOCAL_PARTS = new Set([
  'mailer-daemon',
  'mailerdaemon',
  'mail-daemon',
  'postmaster',
  'no-reply',
  'noreply',
  'no_reply',
  'donotreply',
  'do-not-reply',
  'do_not_reply',
  'autoreply',
  'auto-reply',
  'bounce',
  'bounces',
]);

/**
 * Same convention, but with a per-send suffix — `noreply-a83f21@vendor.com`,
 * `mailer-daemon-2@googlemail.com`. Kept separate from the exact set so the
 * exact set stays readable and so prefix matching stays an explicit choice.
 */
const AUTOMATED_SENDER_LOCAL_PREFIXES = [
  'mailer-daemon',
  'no-reply',
  'noreply',
  'donotreply',
  'do-not-reply',
];

/**
 * Precedence values treated as machine mail. NOTE the omission: `list` is NOT
 * here. Some university mail systems stamp `Precedence: list` on ordinary
 * staff mail that passes through a departmental alias, and dropping those
 * would lose real coach replies — the cost asymmetry described above.
 */
const AUTOMATED_PRECEDENCE_VALUES = new Set(['bulk', 'auto_reply', 'junk']);

export type InboundAutomationReason =
  /** Return-Path: <> — the null reverse path every bounce carries (RFC 5321). */
  | 'null_return_path'
  /** X-Failed-Recipients present — a delivery status notification. */
  | 'failed_recipients'
  /** Auto-Submitted with any value other than `no` (RFC 3834). */
  | 'auto_submitted'
  /** X-Autoreply / X-Autorespond present — non-standard vacation responders. */
  | 'auto_reply_header'
  /** Precedence: bulk | auto_reply | junk. */
  | 'bulk_precedence'
  /** Sender local-part is a machine by convention (see the lists above). */
  | 'automated_sender';

/**
 * The signals classifyInboundAutomation() reads. Narrow on purpose so a test
 * can build a literal instead of a whole InboundGmailMessage.
 */
export type InboundAutomationSignals = Pick<
  InboundGmailMessage,
  'fromAddress' | 'autoSubmitted' | 'precedence' | 'returnPath' | 'hasAutoReplyHeader' | 'failedRecipients'
>;

/** True when `address`'s local-part is a machine by convention. */
export function isAutomatedSenderAddress(address: string | null): boolean {
  if (!address) return false;
  const at = address.lastIndexOf('@');
  if (at <= 0) return false;
  // Strip any `+tag`: `noreply+1234@x.com` is the same mailbox as `noreply@`.
  const localPart = address.slice(0, at).toLowerCase().split('+')[0] ?? '';
  if (!localPart) return false;
  if (AUTOMATED_SENDER_LOCAL_PARTS.has(localPart)) return true;
  return AUTOMATED_SENDER_LOCAL_PREFIXES.some((prefix) => {
    const suffix = localPart.slice(prefix.length);
    return (
      localPart.startsWith(prefix) &&
      suffix.length > 0 &&
      (/^[\d._-]/.test(suffix))
    );
  });
}

/**
 * Returns WHY a message is machine-generated, or null if it looks human.
 *
 * Pure — every input is an argument, so the cron filters without a network
 * call and the suite can exercise every branch. Ordered most-specific-first so
 * the reason recorded in the cron's counters is the informative one: a bounce
 * from mailer-daemon reports 'null_return_path', not the weaker
 * 'automated_sender'.
 */
export function classifyInboundAutomation(
  message: InboundAutomationSignals,
): InboundAutomationReason | null {
  // Bounces first. The null reverse path is the definitive marker, and DSNs
  // from hosts that omit it still carry X-Failed-Recipients.
  if (message.returnPath !== null && /^\s*<\s*>\s*$/.test(message.returnPath)) {
    return 'null_return_path';
  }
  if (message.failedRecipients !== null && message.failedRecipients.trim() !== '') {
    return 'failed_recipients';
  }

  // RFC 3834: `Auto-Submitted: no` is the explicit "a human sent this" value;
  // auto-generated / auto-replied / anything else means a machine did.
  if (message.autoSubmitted !== null) {
    const value = message.autoSubmitted.trim().toLowerCase();
    if (value !== '' && value !== 'no') return 'auto_submitted';
  }
  if (message.hasAutoReplyHeader) return 'auto_reply_header';

  if (message.precedence !== null) {
    // Precedence can carry parameters (`bulk; foo=bar`) — compare the token.
    const token = message.precedence.trim().toLowerCase().split(';')[0]?.trim() ?? '';
    if (AUTOMATED_PRECEDENCE_VALUES.has(token)) return 'bulk_precedence';
  }

  if (isAutomatedSenderAddress(message.fromAddress)) return 'automated_sender';

  return null;
}

/** One domain is the other, or part of it: mail.school.edu and school.edu. */
const sameOrganization = (a: string, b: string) => a === b || (b.includes('.') && a.endsWith(`.${b}`)) || (a.includes('.') && b.endsWith(`.${a}`));

/**
 * Whether Gmail confirmed that a message came from the domain in its From line, which anybody can write anything in.
 * DMARC answers it when the domain has a policy; otherwise a signature or a sending server of that same domain does.
 */
export function isSenderVerified(message: Pick<InboundGmailMessage, 'fromAddress' | 'authenticationResults'>): boolean {
  const from = message.fromAddress?.split('@')[1];
  // Quoted text and comments can hold words the sender chose.
  const [server, ...results] = (message.authenticationResults ?? '').slice(0, 8192).replace(/"[^"]*"|\([^()]*\)/g, ' ').toLowerCase().split(';').map((part) => part.trim());
  if (!from || server !== 'mx.google.com') return false;
  const passed = (method: string, where: RegExp) => results.some((result) => {
    const domain = result.startsWith(`${method}=pass `) ? result.match(where)?.[1] : undefined;
    return !!domain && sameOrganization(domain, from);
  });
  if (results.some((result) => result.startsWith('dmarc='))) {
    return !results.some((result) => /^dmarc=(?!pass )/.test(result)) && passed('dmarc', /\bheader\.from=([\w.-]+)/);
  }
  return passed('dkim', /\bheader\.[id]=(?:[^\s@]*@)?([\w.-]+)/) || passed('spf', /\bsmtp\.mailfrom=(?:[^\s@]*@)?([\w.-]+)/);
}

export interface InboundGmailMessage {
  gmailId: string;
  threadId: string;
  messageIdHeader: string | null;
  inReplyTo: string | null;
  /** Lowercased — use this for every comparison. */
  fromAddress: string | null;
  /** The same address with the sender's original casing (parseAddressPreserveCase). */
  fromAddressRaw: string | null;
  toAddresses: string[];
  subject: string | null;
  bodyText: string | null;
  bodyHtml: string | null;
  receivedAt: string;
  // --- automation signals: raw header values, read by classifyInboundAutomation ---
  /** Auto-Submitted (RFC 3834). */
  autoSubmitted: string | null;
  /** Precedence. */
  precedence: string | null;
  /** Return-Path — `<>` on bounces. */
  returnPath: string | null;
  /** X-Autoreply or X-Autorespond present. */
  hasAutoReplyHeader: boolean;
  /** X-Failed-Recipients — present on delivery status notifications. */
  failedRecipients: string | null;
  /** First message/delivery-status part's raw text (RFC 3464 DSN), or null. The
   *  reliable machine-readable source for WHICH address bounced when a
   *  university mail server generates a standards-conformant DSN. */
  deliveryStatusText: string | null;
  /** What Gmail found when it checked who sent this. Read by isSenderVerified. */
  authenticationResults: string | null;
  /** Original Gmail API message, retained for lossless unmatched-mail recovery. */
  rawPayload: Json;
}

// ---------------------------------------------------------------------------
// Lookback window
// ---------------------------------------------------------------------------

/**
 * Default window. Was a hard-coded 2 days at the call site, which left almost
 * no slack for a daily cron: one missed run plus a slow retry silently lost a
 * day of replies with no way to get them back.
 */
export const DEFAULT_LOOKBACK_DAYS = 7;
/**
 * Hard ceiling for a manual backfill. 365 days, wide enough for a `?days=`
 * backfill to reach back to the March start of the campaign this cron exists
 * to recover replies from. The actual runtime safety valve is MAX_MESSAGES
 * (500), NOT this constant — MAX_MESSAGES is independent of `days`, so
 * raising the day ceiling does not raise the worst-case GET count per run,
 * it only lets a wider window be requested. Every `?days=` window ends now, so
 * a narrower one never reaches older mail: for that, use a DateRange.
 */
export const MAX_LOOKBACK_DAYS = 365;
export const MIN_LOOKBACK_DAYS = 1;
/** Message budget grows with the window, up to Gmail's own maxResults cap. */
const MESSAGES_PER_DAY = 50;
export const MAX_MESSAGES = 500;
/**
 * Gmail message bodies are independent requests. Fetch a small batch in
 * parallel so a 350-message scheduled window does not become 350 serial
 * network round trips, while staying well below Gmail's per-user burst limits.
 */
const MESSAGE_FETCH_CONCURRENCY = 10;

/**
 * Turn a caller-supplied `days` value into a SAFE (days, maxMessages) pair.
 *
 * The value is CLAMPED to [MIN_LOOKBACK_DAYS, MAX_LOOKBACK_DAYS] rather than
 * rejected, and anything unparseable falls back to the default — a scheduled
 * invocation passes no value at all, and a typo in a hand-run backfill
 * (`?days=3000`) must not become an unbounded mailbox scan (that ceiling is
 * MAX_LOOKBACK_DAYS; the actual per-run cost cap is MAX_MESSAGES, below).
 *
 * Lives here rather than in the route because a Next.js App Router `route.ts`
 * may only export handlers and the known segment-config symbols; an exported
 * helper there fails the build's route type-check and so could never be
 * unit-tested.
 */
export function resolveLookbackWindow(rawDays: string | null): {
  days: number;
  maxMessages: number;
} {
  let requested: number | null = null;
  if (rawDays !== null) {
    const parsed = Number.parseInt(rawDays, 10);
    if (Number.isFinite(parsed)) requested = parsed;
  }
  const days =
    requested === null
      ? DEFAULT_LOOKBACK_DAYS
      : Math.min(MAX_LOOKBACK_DAYS, Math.max(MIN_LOOKBACK_DAYS, requested));
  return { days, maxMessages: Math.min(MAX_MESSAGES, days * MESSAGES_PER_DAY) };
}

/** Mail between two moments (epoch ms), for reaching back past MAX_MESSAGES. */
export interface DateRange {
  after: number;
  before: number;
}

const MAX_RANGE_MS = 31 * 24 * 60 * 60 * 1000;

/** Null when the pair is not a real range of at most 31 days. */
export function resolveDateRange(after: string | null, before: string | null): DateRange | null {
  const range = { after: Date.parse(after ?? ''), before: Date.parse(before ?? '') };
  const length = range.before - range.after;
  return length > 0 && length <= MAX_RANGE_MS ? range : null;
}

/** `listed` counts what Gmail found, `skipped` those that then could not be fetched. */
export interface MailPage<T> {
  messages: T[];
  listed: number;
  skipped: number;
}

function whenTerm(lookback: number | DateRange): string {
  if (typeof lookback === 'number') return `newer_than:${lookback}d`;
  return `after:${Math.floor(lookback.after / 1000)} before:${Math.ceil(lookback.before / 1000)}`;
}

/**
 * List inbound messages from the impersonated mailbox within the lookback
 * window (not sent by the mailbox itself). Read-only. Scans ALL mail, not
 * just Inbox — see the search-query comment below for why.
 *
 * `max` goes straight to Gmail's `maxResults`, which the API hard-caps at 500.
 * There is no pagination here on purpose: every listed message costs a second
 * GET and the cron's maxDuration is 120s. Message detail requests are fetched
 * in bounded parallel batches so a normal seven-day window does not serialize
 * hundreds of independent round trips. Reach older mail with several DateRanges;
 * crm_replies.message_id and crm_unmatched_inbound.message_id are both UNIQUE,
 * so overlapping ranges are free.
 */
export async function listInboundMessages(lookback: number | DateRange = 2, max = 50): Promise<MailPage<InboundGmailMessage>> {
  if (!isGmailReadConfigured()) throw new Error('Gmail read is not configured (missing service-account env).');
  const token = await getReadToken();
  // No `in:` qualifier searches ALL mail (archived, labelled, filtered —
  // everything `in:inbox` was missing) while Gmail's own default still
  // excludes Spam and Trash without an explicit -in:spam -in:trash (documented
  // Gmail search behavior). -in:drafts keeps an unsent draft in our own
  // Compose window from ever being read as "inbound".
  const q = encodeURIComponent(`-from:me -in:drafts ${whenTerm(lookback)}`);
  const list = await gmailGet<{ messages?: Array<{ id: string }> }>(
    token,
    `/messages?q=${q}&maxResults=${max}`,
  );
  const refs = list.messages ?? [];
  const out: InboundGmailMessage[] = [];
  let skippedInbound = 0;
  let firstInboundError: string | null = null;
  for (let offset = 0; offset < refs.length; offset += MESSAGE_FETCH_CONCURRENCY) {
    const batch = refs.slice(offset, offset + MESSAGE_FETCH_CONCURRENCY);
    const { messages, skipped, firstError } = await fetchMessageBatch(batch, (id) =>
      gmailGet<GmailMessage>(token, `/messages/${id}?format=full`),
    );
    skippedInbound += skipped;
    if (firstInboundError === null) firstInboundError = firstError;
    for (const msg of messages) {
      const { text, html } = extractBodies(msg.payload);
      const fromHeader = header(msg, 'From');
      out.push({
        gmailId: msg.id,
        threadId: msg.threadId,
        messageIdHeader: header(msg, 'Message-ID'),
        inReplyTo: header(msg, 'In-Reply-To'),
        fromAddress: parseAddress(fromHeader),
        fromAddressRaw: parseAddressPreserveCase(fromHeader),
        toAddresses: (header(msg, 'To') ?? '')
          .split(',')
          .map((a) => parseAddress(a))
          .filter((a): a is string => Boolean(a)),
        subject: header(msg, 'Subject'),
        bodyText: text,
        bodyHtml: html,
        receivedAt: msg.internalDate
          ? new Date(Number(msg.internalDate)).toISOString()
          : new Date().toISOString(),
        autoSubmitted: header(msg, 'Auto-Submitted'),
        precedence: header(msg, 'Precedence'),
        returnPath: header(msg, 'Return-Path'),
        hasAutoReplyHeader:
          header(msg, 'X-Autoreply') !== null || header(msg, 'X-Autorespond') !== null,
        failedRecipients: header(msg, 'X-Failed-Recipients'),
        deliveryStatusText: extractDeliveryStatus(msg.payload),
        // The first one is Gmail's own: it adds its headers on top of those a message came with.
        authenticationResults: header(msg, 'Authentication-Results'),
        rawPayload: msg as unknown as Json,
      });
    }
  }
  await reportSkippedMessages('listInboundMessages', skippedInbound, firstInboundError);
  return { messages: out, listed: refs.length, skipped: skippedInbound };
}

// ---------------------------------------------------------------------------
// Bounce recipient extraction
// ---------------------------------------------------------------------------

export interface BounceRecipientSignals {
  failedRecipients: string | null;
  deliveryStatusText: string | null;
  bodyText: string | null;
}

/**
 * Pull the address(es) that bounced out of a DSN, most-reliable source first.
 * Pure — narrow signals so a test can build a literal, matching
 * InboundAutomationSignals's pattern above.
 *
 *   1. X-Failed-Recipients — de-facto standard many MTAs (incl. Google's own)
 *      stamp with a comma/semicolon list of failed addresses. Authoritative
 *      when present.
 *   2. RFC 3464 `Final-Recipient: rfc822; addr` field(s) inside the
 *      message/delivery-status part — the machine-readable part almost every
 *      standards-conformant MTA (Postfix/Exchange/Sendmail) includes even
 *      when X-Failed-Recipients is absent. Collects every occurrence (a
 *      multi-recipient bounce can report more than one).
 *   3. Best-effort prose fallback for bounces that skip both — scoped to the
 *      single paragraph right after the "failed"/"undeliverable" phrase so a
 *      DSN that quotes the ORIGINAL message underneath (with ITS OWN To/From
 *      headers) can never leak an unrelated address into the result.
 *
 * Returns [] when nothing could be extracted — callers must log that
 * (`processBounce` in the route does), never assume "no recipient failed".
 */
export function extractBouncedRecipients(message: BounceRecipientSignals): string[] {
  const out = new Set<string>();

  // A DSN is only PERMANENT when it says so. RFC 3464 emits the same report
  // shape for `Action: delayed` (4.x.x transient — Gmail's "Delivery Status
  // Notification (Delay)" after a greylist or a brief outage) and for
  // `Action: relayed`/`expanded`, and those carry BOTH a null Return-Path and
  // an X-Failed-Recipients header. Treating one as a hard bounce suppresses a
  // coach whose mailbox is fine and whose mail delivers minutes later, with no
  // signal that anything went wrong — an unrecoverable, silent loss of a real
  // prospect. Bail before extracting anything unless the report is permanent.
  if (message.deliveryStatusText && !isPermanentFailureDsn(message.deliveryStatusText)) {
    return [];
  }

  if (message.failedRecipients) {
    for (const raw of message.failedRecipients.split(/[;,]/)) {
      const addr = parseAddress(raw);
      if (addr) out.add(addr);
    }
    if (out.size > 0) return Array.from(out);
  }

  if (message.deliveryStatusText) {
    const re = /Final-Recipient:\s*rfc822;\s*([^\s<>,;]+@[^\s<>,;]+)/gi;
    let m: RegExpExecArray | null;
    while ((m = re.exec(message.deliveryStatusText)) !== null) {
      const addr = parseAddress(m[1] ?? null);
      if (addr) out.add(addr);
    }
    if (out.size > 0) return Array.from(out);
  }

  if (message.bodyText) {
    const scoped = scopedBounceParagraph(message.bodyText);
    if (scoped) {
      const emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
      let m: RegExpExecArray | null;
      while ((m = emailRe.exec(scoped)) !== null) out.add(m[0].toLowerCase());
    }
  }

  return Array.from(out);
}

/**
 * True only for a DSN reporting PERMANENT failure.
 *
 * RFC 3464 §2.3.3: `Action` is one of failed / delayed / delivered / relayed /
 * expanded, and only `failed` is terminal. §2.3.4's `Status` is `class.subject
 * .detail`, where class 5 is permanent and 4 is transient. We require either
 * signal to say permanent, and we require at least one of them to be PRESENT —
 * a report carrying neither is not something we will suppress a real address
 * on. Fails closed by design: an unparseable DSN yields no suppression, which
 * costs us one re-send, versus wrongly blacklisting a live coach forever.
 */
function isPermanentFailureDsn(deliveryStatusText: string): boolean {
  const hasAction = /^\s*Action:/im.test(deliveryStatusText);
  const hasStatus = /^\s*Status:/im.test(deliveryStatusText);
  if (!hasAction && !hasStatus) return false;

  if (/^\s*Action:\s*failed\b/im.test(deliveryStatusText)) return true;
  // Status 5.x.x with no contradicting Action: failed line still counts —
  // some MTAs omit Action entirely.
  if (!hasAction && /^\s*Status:\s*5\.\d+\.\d+/im.test(deliveryStatusText)) return true;

  return false;
}

/**
 * Longest body we will scan for bounce prose. A bounce notice is short; the cap
 * exists so an attacker-supplied body cannot drive the scan super-linear.
 */
const MAX_BOUNCE_SCAN_CHARS = 64 * 1024;

/** Window taken from the matched phrase — the extraction only needs prose. */
const BOUNCE_WINDOW_CHARS = 8 * 1024;

/**
 * The literal openers the old alternation matched, lower-cased for indexOf.
 * `delivery to the following recipient[s]? failed` is spelled out as both
 * arms rather than a pattern, so this stays a literal search.
 */
const BOUNCE_OPENERS = [
  'failed permanently',
  "wasn't delivered to",
  "couldn't be delivered to",
  'delivery to the following recipient failed',
  'delivery to the following recipients failed',
] as const;

/**
 * Paragraph-scoped prose window for the last-resort fallback above.
 *
 * This used to be one unanchored regex with a leading multi-branch literal
 * alternation and two lazy `[\s\S]*?` spans, run over the FULL body of any
 * email an outside sender could send to the admin mailbox. On a body with no
 * newline anywhere, each literal hit forced a failed suffix scan to the end of
 * the input, so ~1MB of repeated openers cost on the order of 10^10 character
 * comparisons — enough to burn the ingest cron's whole execution budget. And
 * because bounce rows are not deduped by `message_id` the way replies are, the
 * same poison message came back on every scheduled run until it aged out of the
 * lookback window (up to 365 days).
 *
 * Now: cap the input, locate the opener with indexOf (no backtracking), and run
 * the paragraph scan only inside a small bounded window from that offset.
 */
function scopedBounceParagraph(bodyText: string): string | null {
  const body =
    bodyText.length > MAX_BOUNCE_SCAN_CHARS ? bodyText.slice(0, MAX_BOUNCE_SCAN_CHARS) : bodyText;
  const haystack = body.toLowerCase();

  let start = -1;
  for (const opener of BOUNCE_OPENERS) {
    const at = haystack.indexOf(opener);
    if (at !== -1 && (start === -1 || at < start)) start = at;
  }
  if (start === -1) return null;

  const window = body.slice(start, start + BOUNCE_WINDOW_CHARS);

  // Original semantics: from the opener, skip to the first blank-line break,
  // then return through the paragraph that follows, ending at the next blank
  // line (or, here, the end of the bounded window).
  const separator = /\n\s*\n/g;
  const firstBreak = separator.exec(window);
  if (!firstBreak) return null;
  separator.lastIndex = firstBreak.index + firstBreak[0].length;
  const secondBreak = separator.exec(window);
  return window.slice(0, secondBreak ? secondBreak.index : window.length);
}

// ---------------------------------------------------------------------------
// Sent-mail sync (attribution)
// ---------------------------------------------------------------------------

export interface SentGmailMessage {
  gmailId: string;
  threadId: string;
  /** Lowercased, via parseAddress — same normalization as InboundGmailMessage.fromAddress. */
  toAddresses: string[];
  subject: string | null;
  sentAt: string;
}

/**
 * List messages the impersonated mailbox itself sent within the lookback
 * window (`in:sent`). Read-only, same token/scope as listInboundMessages.
 * Feeds the sent-mail sync in ingest-gmail-replies/route.ts (item 4): a
 * coach's reply needs an existing crm_contact_log row to attribute against,
 * and any 1:1 send made straight from the Gmail UI (outside the app's
 * compose flow) never produced one.
 *
 * format=metadata + repeated metadataHeaders keeps each fetch small since
 * only the recipient and subject are read — no body decode needed.
 */
export async function listSentMessages(lookback: number | DateRange = 2, max = 50): Promise<MailPage<SentGmailMessage>> {
  if (!isGmailReadConfigured()) throw new Error('Gmail read is not configured (missing service-account env).');
  const token = await getReadToken();
  const q = encodeURIComponent(`in:sent ${whenTerm(lookback)}`);
  const list = await gmailGet<{ messages?: Array<{ id: string }> }>(
    token,
    `/messages?q=${q}&maxResults=${max}`,
  );
  const refs = list.messages ?? [];
  const out: SentGmailMessage[] = [];
  let skippedSent = 0;
  let firstSentError: string | null = null;
  for (let offset = 0; offset < refs.length; offset += MESSAGE_FETCH_CONCURRENCY) {
    const batch = refs.slice(offset, offset + MESSAGE_FETCH_CONCURRENCY);
    const { messages, skipped, firstError } = await fetchMessageBatch(batch, (id) =>
      gmailGet<GmailMessage>(
        token,
        `/messages/${id}?format=metadata&metadataHeaders=To&metadataHeaders=Subject`,
      ),
    );
    skippedSent += skipped;
    if (firstSentError === null) firstSentError = firstError;
    for (const msg of messages) {
      out.push({
        gmailId: msg.id,
        threadId: msg.threadId,
        toAddresses: (header(msg, 'To') ?? '')
          .split(',')
          .map((a) => parseAddress(a))
          .filter((a): a is string => Boolean(a)),
        subject: header(msg, 'Subject'),
        sentAt: msg.internalDate ? new Date(Number(msg.internalDate)).toISOString() : new Date().toISOString(),
      });
    }
  }
  await reportSkippedMessages('listSentMessages', skippedSent, firstSentError);
  return { messages: out, listed: refs.length, skipped: skippedSent };
}

/**
 * Read the Gmail message id a crm_contact_log row was stamped with, or null.
 * Both write paths — the app's compose-send (crm-gmail-send.ts's
 * recordGmailTouch) and the sent-mail sync pass added to
 * ingest-gmail-replies/route.ts — store it at metadata.gmail_message_id.
 * crm_contact_log has NO unique constraint of any kind on this (verified live
 * via pg_indexes), so this pure reader is the actual dedupe contract the two
 * write paths hand-shake on; kept here, not in the route, so it is
 * unit-testable without mocking Supabase.
 */
export function readContactLogGmailId(metadata: Json | null): string | null {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, Json>).gmail_message_id;
  return typeof value === 'string' ? value : null;
}

// ---------------------------------------------------------------------------
// One message, one conversation
// ---------------------------------------------------------------------------

/** A sent message, whole. */
export interface SentEmail {
  gmailId: string;
  threadId: string;
  messageIdHeader: string | null;
  subject: string | null;
  text: string | null;
  html: string | null;
  /** Everybody it went to, BCC included. Lowercased. */
  recipients: string[];
}

const addressesIn = (msg: GmailMessage, names: readonly string[]): string[] =>
  names.flatMap((name) => (header(msg, name) ?? '').split(',')).map(parseAddress)
    // A mass email can say only "undisclosed-recipients:;", which is nobody.
    .filter((a): a is string => a !== null && a.includes('@'));

async function sentEmail(token: string, id: string): Promise<SentEmail> {
  const msg = await gmailGet<GmailMessage>(token, `/messages/${encodeURIComponent(id)}?format=full`);
  return { gmailId: msg.id, threadId: msg.threadId, messageIdHeader: header(msg, 'Message-ID'), subject: header(msg, 'Subject'), ...extractBodies(msg.payload), recipients: addressesIn(msg, ['To', 'Cc', 'Bcc']) };
}

/** Null when it isn't in the mailbox any more. */
export async function readSentEmail(gmailId: string): Promise<SentEmail | null> {
  try {
    return await sentEmail(await getReadToken(), gmailId);
  } catch (err) {
    if (/failed \(404\)/.test(String(err))) return null;
    throw err;
  }
}

/**
 * The email behind a log entry that has no Gmail id: by its subject, in the day around the entry. One sent to many
 * people in BCC can name none of them, so the subject alone finds it too. One that names other people and not this one
 * is somebody else's email.
 */
export async function findSentEmail({ subject, at, to }: { subject: string; at: string; to: string | null }): Promise<SentEmail | null> {
  const token = await getReadToken();
  const second = (ms: number) => Math.floor(ms / 1000);
  const day = `after:${second(Date.parse(at) - 86_400_000)} before:${second(Date.parse(at) + 86_400_000)}`;
  // Quotes end a search term, and a subject is somebody's own words.
  const about = `in:sent subject:"${subject.replace(/["\\]/g, ' ')}" ${day}`;
  for (const q of [to && `${about} to:"${to.replace(/["\\\s]/g, '')}"`, about]) {
    if (!q) continue;
    const { messages } = await gmailGet<{ messages?: Array<{ id: string }> }>(token, `/messages?q=${encodeURIComponent(q)}&maxResults=5`);
    for (const { id } of messages ?? []) {
      const found = await sentEmail(token, id);
      const others = found.recipients.filter((email) => !isOwnContact({ email }));
      if (others.length > 0 && !others.includes((to ?? '').trim().toLowerCase())) continue;
      // Gmail's search is loose: "Intro" also finds "Re: Intro call".
      if ((found.subject ?? '').trim().toLowerCase() === subject.trim().toLowerCase()) return found;
    }
  }
  return null;
}

/** Whom we wrote the email to that this one answers. Lowercased, and nobody when it answers none of ours. */
export async function emailAnswered(threadId: string, inReplyTo: string): Promise<string[]> {
  const thread = await gmailGet<{ messages?: Array<GmailMessage & { labelIds?: string[] }> }>(
    await getReadToken(),
    `/threads/${encodeURIComponent(threadId)}?format=metadata&metadataHeaders=To&metadataHeaders=Message-ID`,
  );
  const ours = (thread.messages ?? []).find((m) => m.labelIds?.includes('SENT') && header(m, 'Message-ID')?.trim() === inReplyTo.trim());
  return ours ? [...new Set(addressesIn(ours, ['To']))] : [];
}
