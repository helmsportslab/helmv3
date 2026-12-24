/**
 * Whether a player can play right now (golf_team_members.availability). Display only: it never changes who is on the team
 * or what they can open. Kept apart from data/roster.ts so Home and Calendar can read it without the Roster loader.
 */
export type ChAvailability = 'available' | 'injured' | 'away' | 'redshirt';

/**
 * The column is CHECKed to available, injured and away; anything else reads as available rather than inventing a state. A
 * redshirt year has its own column (golf_team_members.redshirt, a held migration), and wins: the coach picks one word.
 */
export function parseAvailability(value: string | null | undefined, redshirt = false): ChAvailability {
  if (redshirt) return 'redshirt';
  return value === 'injured' || value === 'away' ? value : 'available';
}

/** Out, for now or for the season (redshirt): the coach already knows why, so nothing flags this player for a missing round or a reply. */
export function isOut(value: ChAvailability | null | undefined): boolean {
  return value === 'injured' || value === 'away' || value === 'redshirt';
}

/** The coach-only note's length, as the table's check allows it (golf_player_availability_coach_notes). */
export const AVAILABILITY_NOTE_MAX = 280;

/** PostgREST / Postgres codes for "that column is not there": the held redshirt migration has not been applied yet. */
export const COLUMN_MISSING_CODES: ReadonlySet<string> = new Set(['42703', 'PGRST204']);

/** PostgREST / Postgres codes for "that table is not there": the held migration has not been applied yet. */
export const NOTE_TABLE_MISSING_CODES: ReadonlySet<string> = new Set(['42P01', 'PGRST205']);
