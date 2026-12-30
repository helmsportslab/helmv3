/**
 * An inactive player still counts as on the team (2026-12-22): one place on one team at a time, whatever its status. So
 * the refusal to join and the page that shows no team say the same thing, and name who can change it (login-04).
 */
export function stillOnTeam(teamName: string | null | undefined): string {
  return `You’re still on ${teamName?.trim() || 'your old team'}, marked inactive.`;
}

/** The way on from there: another team needs the old coach to take them off first; the same team needs a tap from its coach. */
export function inactiveNextStep(sameTeam = false): string {
  return sameTeam ? 'Ask your coach to make you active again.' : 'Ask your coach to remove you first.';
}

export function inactiveRefusal(teamName: string | null | undefined, sameTeam = false): string {
  return `${stillOnTeam(teamName)} ${inactiveNextStep(sameTeam)}`;
}
