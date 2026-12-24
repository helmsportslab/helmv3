import type { Recipient } from './merge-tags';

/** Someone made up, for a preview without a recipient and for a test send. */
export const SAMPLE_COACH: Recipient = {
  id: 'preview',
  email: 'coach.sample@stateu.edu',
  name: 'Jordan Sample',
  title: 'Head Coach',
  school: 'State University',
  conference: 'Atlantic Coast',
  division: 'D1',
  program: 'mens',
  team_size: 10,
  current_software: 'spreadsheets',
  competitor: 'Clippd',
};
