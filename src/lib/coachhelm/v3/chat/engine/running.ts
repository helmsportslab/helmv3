/**
 * The answers this server process is writing now, so a coach's Stop can reach one.
 *
 * An answer that is stored is finished whether or not its browser is still listening. A phone that locks, a page left for another
 * and a line that drops all look the same from here, and the coach who asked comes back to find the answer (`GET` on the stream
 * route). Vercel would not tell us in any case: a function hears that its caller has gone only when `supportsCancellation` is set for
 * it, and it is not (read in Vercel's functions reference, 22 Dec 2026). So Stop cannot be "the request went away". It is a request of
 * its own (`DELETE` on the stream route), and this is how it finds the turn: both handlers are one function, and one process of it
 * serves several requests at once (Fluid compute, on for this project).
 *
 * Nothing promises that Stop is answered by the same process, though. One that finds no turn here leaves word on the question's own row
 * (`markStopped`), and a turn that is stored looks there as it goes (`askedToStop`).
 */
export interface RunningTurn {
  conversationId: string;
  stop: () => void;
}

/** A Stop that found no turn is remembered this long: the question may still be being stored, and its turn begins a moment later. */
const EARLY_STOP_MS = 30_000;
/** How often a turn looks for a Stop that another process answered. */
export const STOP_LOOK_MS = 2_000;

const running = new Map<string, RunningTurn>();
const early = new Map<string, number>();

const nameOf = (userId: string, clientTurnId: string): string => `${userId}:${clientTurnId}`;

/** Whose turn it is, and what their Stop is told by. */
export interface Stoppable {
  userId: string;
  /** When its request came in: a Stop pressed since then ends the turn at once, one from before belongs to an earlier try of the question. */
  arrivedAt: number;
  /** Whether another process has left word to stop. Left out for a turn that is not stored: there is nowhere to leave it. */
  askedToStop?: () => Promise<boolean>;
}

/** Put a turn where Stop can find it; the function returned takes it out again. */
export function holdTurn(who: Stoppable & { clientTurnId: string }, turn: RunningTurn): () => void {
  const name = nameOf(who.userId, who.clientTurnId);
  running.set(name, turn);
  const stoppedAt = early.get(name);
  early.delete(name);
  if (stoppedAt !== undefined && stoppedAt >= who.arrivedAt) turn.stop();
  const { askedToStop } = who;
  const looking = askedToStop
    ? setInterval(() => {
        void askedToStop().then(
          (yes) => {
            if (yes) turn.stop();
          },
          () => undefined,
        );
      }, STOP_LOOK_MS)
    : undefined;
  return () => {
    clearInterval(looking);
    // A retry of the same question may have taken the name since.
    if (running.get(name) === turn) running.delete(name);
  };
}

/** Stop a turn of this person's. Returns it, or null when this process is not running it (not begun, over, or in another process). */
export function stopTurn(userId: string, clientTurnId: string): RunningTurn | null {
  const now = Date.now();
  for (const [name, at] of early) if (now - at > EARLY_STOP_MS) early.delete(name);
  const name = nameOf(userId, clientTurnId);
  const turn = running.get(name);
  if (!turn) {
    early.set(name, now);
    return null;
  }
  turn.stop();
  return turn;
}
