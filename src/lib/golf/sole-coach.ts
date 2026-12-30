/** What someone is told when deleting their account would leave a golf team with no coach. */

export interface SoleCoachTeam {
  name: string;
  players: number;
}

/** "You're the only coach of Women's Golf (12 players)." Names every team that would be left with no coach. */
export function soleCoachLine(teams: readonly SoleCoachTeam[]): string {
  const named = teams.map((t) => `${t.name} (${t.players} ${t.players === 1 ? 'player' : 'players'})`);
  const list = named.length < 2 ? named.join('') : `${named.slice(0, -1).join(', ')} and ${named[named.length - 1]}`;
  return `You’re the only coach of ${list}.`;
}

const NOTE_ONE = 'If you delete your account, nobody can run it. Invite another coach first, or delete anyway: the players keep their rounds.';
const NOTE_MANY = 'If you delete your account, nobody can run them. Invite another coach to each first, or delete anyway: the players keep their rounds.';
/** The way out that keeps the team running, and the one that doesn't. */
export const soleCoachNote = (teams: readonly SoleCoachTeam[]): string => (teams.length > 1 ? NOTE_MANY : NOTE_ONE);
