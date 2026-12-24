/**
 * How often a dropped signal costs a round a save (RND-C12).
 *
 * Network errors are left out of the error reports on purpose, and a save that never reached the server can't report
 * itself, so nobody could see how often it happens. The phone counts them and tells the server with the next save that
 * works. It is counts only: nothing about the round, the shots or the player.
 */
export interface MissedSaves {
  /** Saves since the last good one that did not get through. */
  saves: number;
  /** Whole seconds from the first of them until this save was sent. */
  gapSeconds: number;
  /** The most finished holes that waited on the phone at once. */
  holesWaited: number;
}

const MAX_SAVES = 10_000;
const MAX_GAP_SECONDS = 7 * 24 * 60 * 60;
const MAX_HOLES = 18;

export interface MissedSaveCounter {
  missed: (holesWaiting: number, now?: number) => void;
  /** What to send with the next save; undefined when none was missed. */
  report: (now?: number) => MissedSaves | undefined;
  landed: () => void;
}

export function createMissedSaveCounter(): MissedSaveCounter {
  let saves = 0;
  let holesWaited = 0;
  let firstAt = 0;
  return {
    missed(holesWaiting, now = Date.now()) {
      if (saves === 0) firstAt = now;
      saves += 1;
      holesWaited = Math.max(holesWaited, holesWaiting);
    },
    report(now = Date.now()) {
      if (saves === 0) return undefined;
      return { saves, gapSeconds: Math.max(0, Math.round((now - firstAt) / 1000)), holesWaited };
    },
    landed() {
      saves = 0;
      holesWaited = 0;
    },
  };
}

function count(value: unknown, max: number): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? Math.min(value, max) : null;
}

/** The counts as the server may log them: a caller can send anything, so anything but plain counts is dropped. */
export function readMissedSaves(value: unknown): MissedSaves | null {
  if (typeof value !== 'object' || value === null) return null;
  const raw = value as Partial<Record<keyof MissedSaves, unknown>>;
  const saves = count(raw.saves, MAX_SAVES);
  const gapSeconds = count(raw.gapSeconds, MAX_GAP_SECONDS);
  const holesWaited = count(raw.holesWaited, MAX_HOLES);
  if (!saves || gapSeconds === null || holesWaited === null) return null;
  return { saves, gapSeconds, holesWaited };
}
