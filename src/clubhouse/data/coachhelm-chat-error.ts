/**
 * The sentences Ask CoachHelm shows when an answer fails (Clubhouse P013).
 *
 * A refused request is worded by the server's mapper (`@/lib/coachhelm/v3/chat/error-message`); this file adds what
 * only the client knows: a dropped connection, a card whose answer was lost, and a stream failure whose `action` says
 * whether Try again can help. Pure and client-safe.
 *
 * `POST /api/coachhelm/v3/chat/stream` refuses a request with a JSON body
 * (`{"error": "..."}`) and a status code, before any stream exists. The AI SDK
 * turns that into an `APICallError` whose `message` IS the raw body, so the raw
 * JSON must never be printed. Two different failures reach `useChat`'s `error`:
 *
 *   - A REFUSAL carries a numeric `statusCode` and the raw `responseBody`: mapped by status.
 *   - A STREAM FAULT arrives inside a 200 response as an `error` chunk (a plain
 *     `Error(chunk.errorText)` with no `statusCode`): the server already wrote a sentence
 *     a coach can act on ("AI features are unavailable: ..."), so it is kept as it is.
 *
 * The shape is read structurally, not with `APICallError.isInstance`, because
 * `src/types/ai-shim.d.ts` shadows the SDK's types.
 */

/** What the failed answer's notice offers, so a button never promises a retry that cannot work. */
import { CHAT_ERROR_CONSENT, CHAT_ERROR_GENERIC, describeChatError as describeRefusalLib } from '@/lib/coachhelm/v3/chat/error-message';

/** One wording for each refusal, the server mapper's. */
export {
  CHAT_ERROR_CONSENT,
  CHAT_ERROR_CONVERSATION_GONE,
  CHAT_ERROR_GENERIC,
  CHAT_ERROR_HELM_OFF,
  CHAT_ERROR_IN_FLIGHT,
  CHAT_ERROR_NOT_A_COACH,
  CHAT_ERROR_RATE_LIMIT,
  CHAT_ERROR_SIGNED_OUT,
} from '@/lib/coachhelm/v3/chat/error-message';

export type ChatErrorRecovery =
  /** The same request may succeed: offer "Try again". */
  | 'retry'
  /** The conversation itself is gone; retrying it fails forever: offer a new chat. */
  | 'new-chat'
  /** Nothing the coach presses will change the outcome (a daily limit, the wrong role). */
  | 'none';

export interface ChatErrorNotice {
  message: string;
  recovery: ChatErrorRecovery;
}

/** A stream that ended with no error and no answer: offered with Retry, which asks the same question again. */
export const CHAT_ERROR_DID_NOT_FINISH: ChatErrorNotice = { message: "This answer didn't finish coming through.", recovery: 'retry' };
/** The pre-existing fallback for an error that carries no text at all. */
export const CHAT_ERROR_EMPTY = 'That answer did not come through.';

/** `fetch` rejecting before any response: Chrome, Firefox and Safari each word it differently. */
const NETWORK_FAILURE = /failed to fetch|load failed|networkerror|network request failed/i;

/** The request never arrived, or the stream ended without its last event. The words name what happened, not a guessed cause (error-copy guard). */
export const CHAT_ERROR_LOST = 'The answer stopped before it finished.';
export const CHAT_ERROR_CARD_RETRY = 'That didn’t reach us. Your draft is still here.';

/**
 * A turn that failed on an earlier visit: the server's words for it then, with the way on. Whatever was wrong may be over by now, except an
 * answer that ran too long: the same question runs too long again, so it is not offered (as live, engine/turn.ts).
 */
export const failedEarlier = (failed: { note: string; kind: string } | null): ChatErrorNotice | null => (failed === null ? null : { message: failed.note, recovery: failed.kind === 'truncated' ? 'none' : 'retry' });

export function describeChatError(error: unknown): ChatErrorNotice {
  const { statusCode, kind, action } = (error ?? {}) as { statusCode?: unknown; kind?: unknown; action?: unknown };
  // A refused request is the server's own mapper's to word (lib/coachhelm/v3/chat/error-message.ts): it knows the 409 for a
  // question already being answered and the 403 for CoachHelm turned off, which this copy did not (HANDOFF S4).
  if (typeof statusCode === 'number') return describeRefusalLib(error);
  // The hook names what it knows itself (engine E15): a dropped connection, the device offline, a decision whose response was lost.
  if (kind === 'lost' || kind === 'offline') {
    const said = typeof (error as { message?: unknown } | null)?.message === 'string' ? (error as { message: string }).message.trim() : '';
    if (!said || NETWORK_FAILURE.test(said)) return { message: CHAT_ERROR_LOST, recovery: 'retry' };
  }
  if (kind === 'card_retry') return { message: CHAT_ERROR_CARD_RETRY, recovery: 'retry' };
  // Not now in the consent sheet: nothing was sent. Try again opens the sheet again.
  if (kind === 'consent') return { message: CHAT_ERROR_CONSENT, recovery: 'retry' };
  // A failure the server sent on the stream says what to offer; a button never promises a retry that cannot work.
  const told = typeof (error as { message?: unknown } | null)?.message === 'string' ? (error as { message: string }).message.trim() : '';
  if (told && !told.startsWith('{') && !NETWORK_FAILURE.test(told) && (action === 'none' || action === 'new-chat' || action === 'retry')) return { message: told, recovery: action };

  const text =
    typeof (error as { message?: unknown } | null)?.message === 'string' ? (error as { message: string }).message.trim() : '';
  if (!text) return { message: CHAT_ERROR_EMPTY, recovery: 'retry' };

  // Never show a browser's own wording for a dropped connection, or a JSON body that reached us
  // without its status (a wrapper that flattened the error).
  if (NETWORK_FAILURE.test(text) || text.startsWith('{')) {
    return { message: CHAT_ERROR_GENERIC, recovery: 'retry' };
  }

  // A stream fault: the server's own provider sentence.
  return { message: text, recovery: 'retry' };
}
