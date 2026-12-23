/**
 * The golf words (CONS-18), one long form for a heading or a sentence and one short form for a tight cell. "Around
 * green" in tight cells waits on the owner. "Short game" as its own concept is the phone Stats section the owner approved
 * (stats-home v7, 31 Oct); today's screens keep their counted spellings.
 */
export const TERMS = {
  strokesGained: { long: 'Strokes gained', short: 'SG' },
  shortGame: { long: 'Short game', short: 'Short game' },
  sgArg: { long: 'Around the green', short: 'Around green' },
  /** The redesigned Roster's sort chip, drawn as Avg (classes-roster-home 06). */
  avg: { long: 'Scoring average', short: 'Avg' },
  scoringAvg: { long: 'Scoring average', short: 'Scoring avg' },
  /** One label for the handicap everywhere (L-044, L-103): "Handicap" in full, never "HCP" beside it. */
  handicap: { long: 'Handicap', short: 'Handicap' },
  gir: { long: 'Greens in regulation', short: 'GIR' },
  /** A round the figures count: finished, a whole 9 or 18, practice out. One word for it on every page. */
  countedRound: { long: 'Counted round', short: 'Counted' },
  fir: { long: 'Fairways hit', short: 'FIR' },
} as const;
