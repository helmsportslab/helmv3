import 'server-only';

/** The one reader of a team's time zone lives in `src/lib/golf`, so the actions and CoachHelm keep the same clock as Clubhouse. */
export { readTeamTimezone, type TeamTimezoneRead } from '@/lib/golf/team-timezone';
