/** The part of a phone copy that names the holes the player reopened; nothing when there are none. */
export const reopenedOnCopy = (reopened: ReadonlySet<number>): { reopenedHoles?: number[] } =>
  reopened.size > 0 ? { reopenedHoles: [...reopened] } : {};
