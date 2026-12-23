/** One file a coach can download, and the page whose Export makes it. */
export interface ChTeamDataFile {
  label: string;
  holds: string;
  href: string;
  /** That page has its Export on the phone too. */
  phone: boolean;
}

/** Every download a coach has. Settings lists them; the page behind each link makes the file. */
export const TEAM_DATA: readonly ChTeamDataFile[] = [
  { label: 'Roster', holds: 'Every player and their season figures', href: '/golf/dashboard/roster', phone: false },
  { label: 'Stats', holds: 'Every player’s figures for the dates you pick', href: '/golf/dashboard/stats', phone: true },
  { label: 'Rounds', holds: 'This season’s rounds, hole by hole', href: '/golf/dashboard/rounds', phone: true },
  { label: 'Qualifiers', holds: 'Open one to export its standings', href: '/golf/dashboard/qualifiers', phone: true },
  { label: 'Tournaments', holds: 'Open one to export its results', href: '/golf/dashboard/tournaments', phone: true },
  { label: 'Practice hours', holds: 'Hours by player, one week at a time', href: '/golf/dashboard/calendar/hours', phone: true },
];
