/**
 * CoachHelm's AI consent: the person's own permission for CoachHelm to send their questions, and the team and player
 * data it reads to answer them, to Anthropic (App Store guideline 5.1.2(i): disclose sharing with third-party AI and
 * get explicit permission first).
 *
 * Stored per person in the auth account's own metadata (`auth.users.raw_user_meta_data`, the `user_metadata` the
 * session returns), under one key. It is the person's own choice about their own account, so the person may write it
 * (`supabase.auth.updateUser({ data })` merges the key in); the chat route reads it from `auth.getUser()`, which asks
 * the auth server, so a withdrawal counts on the very next request. No table and no migration.
 *
 * Pure and client-safe: the chat route, the dashboard layout and the consent sheet all read it.
 */

/** The `user_metadata` key the choice is kept under. */
export const AI_CONSENT_METADATA_KEY = 'coachhelm_ai_consent';

/**
 * The version of what the sheet discloses. A grant given under an older version is not a grant: raise this when the
 * sheet starts to name a new recipient or a new kind of data, and everyone is asked again.
 *
 * 2 (22 Dec 2026): the sheet names everything Ask reads and the company that may carry it, and says what a player's no
 * leaves out.
 */
export const AI_CONSENT_VERSION = 2;

/** What the person chose. `declined` is Not now; withdrawing in Settings stores `declined` too. */
export type AiConsentStatus = 'granted' | 'declined';

export interface AiConsentRecord {
  status: AiConsentStatus;
  /** When the choice was made (ISO 8601). */
  at: string;
  /** `AI_CONSENT_VERSION` when the choice was made. */
  version: number;
}

/** The stored choice, or null when there is none (or it is not one this code wrote). Never throws. */
export function aiConsentOf(metadata: unknown): AiConsentRecord | null {
  if (!metadata || typeof metadata !== 'object') return null;
  const raw = (metadata as Record<string, unknown>)[AI_CONSENT_METADATA_KEY];
  if (!raw || typeof raw !== 'object') return null;
  const { status, at, version } = raw as Record<string, unknown>;
  if (status !== 'granted' && status !== 'declined') return null;
  if (typeof at !== 'string' || typeof version !== 'number' || !Number.isFinite(version)) return null;
  return { status, at, version };
}

/** True only for a grant given under the current disclosure. Anything else (none, Not now, withdrawn, an older version) is no. */
export function hasAiConsent(metadata: unknown): boolean {
  const record = aiConsentOf(metadata);
  return record !== null && record.status === 'granted' && record.version >= AI_CONSENT_VERSION;
}

/** What the client starts from: granted, declined, or never asked (null). An outdated grant reads as never asked. */
export function aiConsentState(metadata: unknown): AiConsentStatus | null {
  const record = aiConsentOf(metadata);
  if (!record) return null;
  if (record.status === 'granted' && record.version < AI_CONSENT_VERSION) return null;
  return record.status;
}

/** The `data` for `auth.updateUser`: the choice, stamped with the time and the disclosure version. */
export function aiConsentPatch(status: AiConsentStatus, now: Date = new Date()): Record<string, AiConsentRecord> {
  return { [AI_CONSENT_METADATA_KEY]: { status, at: now.toISOString(), version: AI_CONSENT_VERSION } };
}

/** The chat route's refusal when there is no grant (403, `kind: 'consent'`). */
export const AI_CONSENT_REFUSAL = 'CoachHelm needs your permission before it sends anything to Anthropic.';

/**
 * What a file reader says (a practice plan sample, a schedule photo) when the person chose Not now, or the server holds
 * no grant: nothing was sent.
 */
export const AI_CONSENT_NOT_READ = 'Not read. CoachHelm needs your permission before it shares a file with Anthropic.';
